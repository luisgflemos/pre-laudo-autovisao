"""Edição real em SQLite isolado. Nenhuma chamada ao ERP ou ao Vision."""
import copy
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.request import Request,urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
import edicao_operador

class Editing(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.patches=[patch.object(server,'DB_PATH',Path(self.tmp.name)/'isolated.db'),patch.object(server,'COMPROVANTES_DIR',Path(self.tmp.name)/'proofs')]
        for p in self.patches:p.start()
        server.init_db()
        self.user={'id':1,'login':'operador','unidade_id':'5294','vistoriador_id':'V1','vistoriador_nome':'OPERADOR'}
        self.catalog={'clients':[{'id_interno':'C1','erp_id':'100','name':'CLIENTE TESTE','period':'Mensal','price_index':0,'condicoes_pagamento_erp':[{'erp_id':'401'}]}],
          'services':[{'id_interno':'S1','erp_id':'200','code':'2.001','name':'SERVICO TESTE','kind':'Individual'}],
          'prices':{'2.001':{'standard':70}},'paymentConditions':[{'key':'FATURADO_DIA_05','Id_CondPgtoERP':'401','faturado':True,'selecionavel':True,'label':'Faturado Dia 05'},{'key':'DINHEIRO','Id_CondPgtoERP':'400','recebimento_imediato':True,'selecionavel':True}]}
        cfg=copy.deepcopy(server.policy.DEFAULTS);cfg['require_crlv']=False;cfg['clients']={'C1':{'price':True}}
        self.payload={'cliente_id':'C1','cliente_erp_id':'100','cliente_nome':'CLIENTE TESTE','vistoriador_id':'V1','vistoriador':'OPERADOR','unidade_id':'5294','unidade_nome':'Unidade Teste','id_interno':'OS-10001',
          'placa':'ABC1D23','marca':'VW','modelo':'GOL','local_vistoria':'Base','condutor':'CONDUTOR TESTE','cpf':'','email':'','celular':'','requisicao_cliente':'','aberta_em':'2026-12-10T10:00:00-03:00',
          'pagamento_os':'FATURADO','total_centavos':7000,'itens':[{'servico':'SERVICO TESTE','servico_erp_id':'200','preco_cobrado_centavos':7000}], 'pagamentos':[],'documentos_arquivos':{},'parametros_snapshot':cfg}
        with server.db() as con:
            server.policy.save(con,cfg,'fixture')
            columns={'id_interno':'OS-10001','unidade_id':'5294','unidade_nome':'Unidade Teste','vistoriador':'OPERADOR','cliente_id':'C1','cliente_nome':'CLIENTE TESTE','cliente_erp_id':'100','placa':'ABC1D23','marca':'VW','modelo':'GOL','condutor':'CONDUTOR TESTE','local_vistoria':'Base','pagamento_os':'FATURADO','total_centavos':7000,'status_conferencia':'LIBERADA_ADMINISTRACAO','payload_json':json.dumps(self.payload)}
            con.execute('INSERT INTO os('+','.join(columns)+') VALUES('+','.join('?' for _ in columns)+')',tuple(columns.values()))
        self.catalog_patch=patch.object(server,'admin_catalog',lambda:self.catalog);self.catalog_patch.start()

    def tearDown(self):
        self.catalog_patch.stop()
        for p in reversed(self.patches):p.stop()
        self.tmp.cleanup()

    def request(self):
        with server.db() as con:d=edicao_operador.detail(con,self.user,1)
        payload=copy.deepcopy(self.payload);payload['placa']='DEF4G56'
        return {'os_id':1,'versao':d['versao'],'edicao_id':'fixture-edit-request-12345','_operador_autenticado':'VISTORIADOR: operador','justificativa':'Edição realizada pelo próprio vistoriador.',
          'campos':{k:payload.get(k) for k in server.EDITABLE_FIELDS},'itens':payload['itens'],'pagamentos':payload['pagamentos'],'documentos':{}}

    def test_own_edit_revalidates_same_os_audits_and_is_idempotent(self):
        body=self.request();result=server.edit_os(body,self.user)
        self.assertEqual(result['registro']['id_interno'],'OS-10001')
        self.assertEqual(result['registro']['status_conferencia'],'LIBERADA_AUTOMATICAMENTE')
        self.assertTrue(server.edit_os(body,self.user)['edicao_ja_recebida'])
        with server.db() as con:
            self.assertEqual(con.execute('SELECT COUNT(*) FROM os').fetchone()[0],1)
            self.assertEqual(con.execute('SELECT COUNT(*) FROM auditoria_os').fetchone()[0],1)
            self.assertEqual(con.execute('SELECT placa FROM os').fetchone()[0],'DEF4G56')
        changed=copy.deepcopy(body);changed['edicao_id']='another-fixture-request-12345'
        with self.assertRaisesRegex(ValueError,'alterada'):server.edit_os(changed,self.user)

    def test_changed_payment_loses_release_and_returns_pending(self):
        body=self.request();body['campos']['pagamento_os']='A_VISTA'
        body['pagamentos']=[{'condicao_pagamento':'DINHEIRO','valor_centavos':7000,'Id_CondPgtoERP':'400','declaracao_recebimento_dinheiro':'Cliente confirmou','recebimento_dinheiro_auditoria':{'operador':'spoof'}}]
        result=server.edit_os(body,self.user)
        self.assertEqual(result['registro']['status_conferencia'],'PENDENTE')
        with server.db() as con:
            payload=json.loads(con.execute('SELECT payload_json FROM os').fetchone()[0])
            self.assertNotIn('declaracao_recebimento_dinheiro',payload['pagamentos'][0])
            self.assertNotIn('recebimento_dinheiro_auditoria',payload['pagamentos'][0])
            self.assertEqual(payload['status_pagamento'],'NAO_PAGO')

    def test_foreign_user_unit_and_prepared_send_are_blocked(self):
        body=self.request()
        for user in [{**self.user,'vistoriador_id':'V2'},{**self.user,'unidade_id':'5296'}]:
            with self.assertRaises(PermissionError):server.edit_os(body,user)
        with server.db() as con:
            server.saida_erp.init(con)
            con.execute("INSERT INTO erp_saidas(os_id,referencia,unidade_id,etapa,operador,atualizado_em) VALUES(1,'fixture','5294','PREPARADA','test','now')")
        with self.assertRaisesRegex(ValueError,'envio'):server.edit_os(body,self.user)
        with server.db() as con:self.assertEqual(con.execute('SELECT COUNT(*) FROM auditoria_os').fetchone()[0],0)

    def test_current_required_rules_and_duplicates_are_checked_atomically(self):
        body=self.request()
        with server.db() as con:
            cfg=server.policy.load(con);cfg['require_crlv']=True;server.policy.save(con,cfg,'fixture')
        with self.assertRaisesRegex(ValueError,'CRLV'):server.edit_os(body,self.user)
        with server.db() as con:self.assertEqual(con.execute('SELECT placa FROM os').fetchone()[0],'ABC1D23')

    def test_saved_proof_is_preserved_rechecked_and_cannot_be_forged(self):
        self.catalog['paymentConditions'].append({'key':'PIX','Id_CondPgtoERP':'402','recebimento_imediato':True,'selecionavel':True})
        self.payload['pagamento_os']='A_VISTA'
        payment={'condicao_pagamento':'PIX','Id_CondPgtoERP':'402','valor_centavos':7000,'comprovante_arquivo':'proof-original.png','comprovante_leitura':{'condicao':'PIX','valor_centavos':7000,'data_hora':self.payload['aberta_em'],'id_transacao':'FIXTURE-PIX-001'}}
        self.payload['pagamentos']=[payment]
        with server.db() as con:
            con.execute("UPDATE os SET pagamento_os='A_VISTA',payload_json=?",(json.dumps(self.payload),))
            con.execute('INSERT INTO pagamentos(os_id,ordem,condicao_pagamento,valor_centavos,comprovante_arquivo,pagamento_json) VALUES(1,1,?,?,?,?)',('PIX',7000,'proof-original.png',json.dumps(payment)))
        body=self.request();body['pagamentos'][0]['comprovante_leitura']['valor_centavos']=999999
        result=server.edit_os(body,self.user)
        self.assertEqual(result['registro']['status_conferencia'],'LIBERADA_AUTOMATICAMENTE')
        with server.db() as con:
            stored=json.loads(con.execute('SELECT payload_json FROM os').fetchone()[0])
            self.assertEqual(stored['pagamentos'][0]['comprovante_leitura']['valor_centavos'],7000)
            self.assertEqual(stored['pagamentos'][0]['comprovante_arquivo'],'proof-original.png')
        forged=self.request();forged['edicao_id']='different-proof-request-12345';forged['pagamentos'][0]['comprovante_arquivo']='another-user-proof.png'
        with self.assertRaisesRegex(ValueError,'Comprovante original'):server.edit_os(forged,self.user)
        with server.db() as con:
            con.execute("INSERT INTO os(id_interno,payload_json) VALUES('OTHER','{}')")
            other=con.execute("SELECT id FROM os WHERE id_interno='OTHER'").fetchone()[0]
            con.execute('INSERT INTO pagamentos(os_id,ordem,condicao_pagamento,valor_centavos,identificador_transacao) VALUES(?,1,?,?,?)',(other,'PIX',7000,'FIXTURE-PIX-001'))
        duplicate=self.request();duplicate['edicao_id']='duplicate-proof-request-12345';duplicate['campos']['modelo']='NOVO MODELO'
        with self.assertRaisesRegex(ValueError,'já utilizada'):server.edit_os(duplicate,self.user)

    def test_http_requires_session_and_ignores_claimed_identity(self):
        with server.db() as con:
            for login,vist in [('operador','V1'),('outro','V2')]:
                con.execute('INSERT INTO usuarios_vistoriadores(login,vistoriador_id,vistoriador_nome,unidade_id,unidade_nome,senha_hash) VALUES(?,?,?,?,?,?)',(login,vist,'OPERADOR','5294','Unidade Teste',server.hash_password('fixture-password')))
        http=server.ExclusiveHTTPServer(('127.0.0.1',0),server.Handler);thread=threading.Thread(target=http.serve_forever,daemon=True);thread.start()
        def call(path,body=None,token=None):
            headers={'Content-Type':'application/json'}
            if token:headers['Authorization']='Bearer '+token
            try:
                with urlopen(Request('http://127.0.0.1:'+str(http.server_port)+path,data=None if body is None else json.dumps(body).encode(),headers=headers)) as r:return r.status,json.loads(r.read())
            except HTTPError as e:
                try:return e.code,json.loads(e.read())
                finally:e.close()
        try:
            self.assertEqual(call('/api/minhas-os/editar?id=1')[0],401)
            token=call('/api/login',{'login':'operador','senha':'fixture-password'})[1]['token']
            other=call('/api/login',{'login':'outro','senha':'fixture-password'})[1]['token']
            self.assertEqual(call('/api/minhas-os/editar?id=1',token=other)[0],403)
            code,detail=call('/api/minhas-os/editar?id=1',token=token);self.assertEqual(code,200)
            payload=detail['payload'];payload['placa']='DEF4G56';payload['unidade_id']='5296';payload['vistoriador_id']='V2';payload['documentos']={}
            body={'os_id':1,'versao':detail['versao'],'edicao_id':'http-edit-fixture-request-12345','payload':payload}
            self.assertEqual(call('/api/minhas-os/editar',body,other)[0],403)
            code,data=call('/api/minhas-os/editar',body,token);self.assertEqual(code,200,data)
            with server.db() as con:
                row=con.execute('SELECT unidade_id,vistoriador FROM os').fetchone();self.assertEqual(tuple(row),('5294','OPERADOR'))
        finally:http.shutdown();http.server_close();thread.join()

if __name__=='__main__':unittest.main()
