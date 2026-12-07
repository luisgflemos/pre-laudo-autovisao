import json
import sqlite3
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import relatorio_vistoriador as report

class Report(unittest.TestCase):
    def test_period_owner_and_more_than_200_orders(self):
        con=sqlite3.connect(':memory:');con.row_factory=sqlite3.Row
        con.execute('CREATE TABLE os(id INTEGER PRIMARY KEY,id_interno TEXT,unidade_id TEXT,vistoriador TEXT,payload_json TEXT,cliente_id TEXT,cliente_nome TEXT,enviada_em TEXT,total_centavos INTEGER)')
        def add(i,owner='V1',unit='5294',sent='2026-12-07T12:00:00-03:00'):
            con.execute('INSERT INTO os VALUES(?,?,?,?,?,?,?,?,?)',(i,'OS-'+str(i),unit,'OPERADOR',json.dumps({'vistoriador_id':owner}), 'C1','RAZAO SOCIAL',sent,100))
        for i in range(1,206):add(i)
        add(206,owner='V2');add(207,unit='5295');add(208,sent='2026-12-08T02:59:00Z');add(209,sent='2026-12-08T03:00:00Z')
        user={'unidade_id':'5294','vistoriador_id':'V1','vistoriador_nome':'OPERADOR'}
        catalog={'clients':[{'id_interno':'C1','name':'RAZAO SOCIAL','fantasy':'FANTASIA'}]}
        rows=report.records(con,user,'2026-12-07','2026-12-07',catalog)
        self.assertEqual(len(rows),206)
        self.assertTrue(all(r['cliente_exibicao']=='FANTASIA' for r in rows))
        self.assertNotIn(206,[r['id'] for r in rows]);self.assertNotIn(207,[r['id'] for r in rows]);self.assertNotIn(209,[r['id'] for r in rows])
        self.assertEqual(report.records(con,user,'2025-01-01','2025-01-01',catalog),[])
        with self.assertRaises(ValueError):report.records(con,user,'2026-12-08','2026-12-07',catalog)
        with self.assertRaises(ValueError):report.records(con,user,'invalid','2026-12-07',catalog)
        con.close()

if __name__=='__main__':unittest.main()
