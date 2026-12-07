import contextlib
import json
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime,timezone,timedelta
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import continuidade_operador as continuity


class Continuity(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.path=Path(self.tmp.name)/'isolado.db'
        with self.db() as con:
            con.execute('CREATE TABLE os(id INTEGER PRIMARY KEY,unidade_id TEXT,vistoriador TEXT,payload_json TEXT,id_interno TEXT,placa TEXT)')
            continuity.init(con)
    def tearDown(self): self.tmp.cleanup()
    @contextlib.contextmanager
    def db(self):
        con=sqlite3.connect(self.path);con.row_factory=sqlite3.Row
        try:
            with con:yield con
        finally:con.close()
    def test_restart_logout_and_hash_storage(self):
        with self.db() as con:
            continuity.remember(con,'token-fixture-only',12,datetime.now(timezone.utc)+timedelta(hours=12))
            raw=con.execute('SELECT token_hash FROM sessoes_operador').fetchone()[0]
            self.assertNotEqual(raw,'token-fixture-only')
        with self.db() as con:self.assertEqual(continuity.find(con,'token-fixture-only')['id'],12)
        with self.db() as con:continuity.forget(con,'token-fixture-only')
        with self.db() as con:self.assertIsNone(continuity.find(con,'token-fixture-only'))
    def test_expired_token_rejected(self):
        with self.db() as con:
            continuity.remember(con,'expired-fixture',12,datetime.now(timezone.utc)-timedelta(seconds=1))
            self.assertIsNone(continuity.find(con,'expired-fixture'))
    def test_history_is_scoped_and_includes_summary(self):
        with self.db() as con:
            for ident,unit,inspector in [(1,'5294','V1'),(2,'5294','V2'),(3,'5296','V1')]:
                payload={'vistoriador_id':inspector,'itens':[{'servico':'SERVIÇO TESTE','preco_cobrado_centavos':12300}],'pagamentos':[{'condicao_pagamento':'PIX','valor_centavos':12300,'identificador_manual':'NOT-EXPOSED'}],'cpf':'NOT-EXPOSED','documentos_arquivos':{'CNH':'NOT-EXPOSED'}}
                con.execute('INSERT INTO os VALUES(?,?,?,?,?,?)',(ident,unit,'Nome',json.dumps(payload),'OS-'+str(ident),'ABC1D23'))
            records=continuity.history(con,{'unidade_id':'5294','vistoriador_id':'V1','vistoriador_nome':'Nome'})
            self.assertEqual([r['id'] for r in records],[1])
            self.assertEqual(records[0]['servicos'][0]['valor_centavos'],12300)
            self.assertNotIn('NOT-EXPOSED',json.dumps(records))


if __name__=='__main__':unittest.main()
