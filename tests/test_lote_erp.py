import contextlib
import json
import sqlite3
import tempfile
import threading
import unittest
from datetime import date
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from saida_erp import weekday_due,init as init_export
from lote_erp import Batch

class Due(unittest.TestCase):
    def test_weekend_and_cutoff(self):
        cases=[('2026-12-04','A_VISTA','','2026-12-07'),
          ('2026-12-05','A_VISTA','','2026-12-07'),
          ('2026-12-07','A_VISTA','','2026-12-08'),
          ('2026-12-15','FATURADO','Quinzenal','2026-12-21'),
          ('2026-12-16','FATURADO','Quinzenal','2027-01-05'),
          ('2026-12-01','FATURADO','Mensal','2027-01-05'),
          ('2026-12-31','FATURADO','Mensal','2027-01-05'),
          ('2027-05-16','FATURADO','Mensal','2027-06-07'),
          ('2027-08-16','FATURADO','Quinzenal','2027-09-06'),
          ('2028-02-29','FATURADO','Mensal','2028-03-06')]
        for base,mode,period,expected in cases:
            with self.subTest(base=base,period=period):
                self.assertEqual(weekday_due(date.fromisoformat(base),mode,period).isoformat(),expected)
        with self.assertRaises(ValueError):weekday_due(date(2026,12,7),'FATURADO','desconhecido')

class Queue(unittest.TestCase):
    def test_only_ready_new_orders_and_no_repeated_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'isolated.db'
            @contextlib.contextmanager
            def db():
                con=sqlite3.connect(path);con.row_factory=sqlite3.Row
                try:
                    with con:yield con
                finally:con.close()
            with db() as con:
                con.execute('CREATE TABLE os(id INTEGER PRIMARY KEY,erp_id TEXT,status_conferencia TEXT)')
                init_export(con)
                for i,status in [(1,'LIBERADA_ADMINISTRACAO'),(2,'LIBERADA_AUTOMATICAMENTE'),(3,'PENDENTE'),(4,'SINCRONIZADA_ERP'),(5,'LIBERADA_ADMINISTRACAO')]:
                    con.execute('INSERT INTO os VALUES(?,NULL,?)',(i,status))
                con.execute("INSERT INTO erp_saidas(os_id,referencia,unidade_id,etapa,operador,atualizado_em) VALUES(5,'ref','5294','CONFERIR_ORCAMENTO','test','now')")
            called=[];entered=threading.Event();release=threading.Event()
            class Export:
                def send(self,os_id,operator):
                    called.append(os_id)
                    if os_id==1:
                        entered.set();release.wait(5)
                        with db() as con:con.execute("UPDATE os SET status_conferencia='SINCRONIZADA_ERP' WHERE id=1")
                    else:raise ValueError('synthetic failure')
            batch=Batch(db,lambda:{},Export())
            self.assertTrue(batch.trigger('test'));self.assertTrue(entered.wait(5))
            self.assertFalse(batch.trigger('duplicate'));release.set()
            self.assertTrue(batch.lock.acquire(timeout=5));batch.lock.release()
            self.assertEqual(called,[1,2]);self.assertEqual(json.loads(batch.status()['ultima_execucao']['resultado']),{'enviadas':1,'falhas':1,'ignoradas':0})
            self.assertTrue(batch.trigger('second'));self.assertTrue(batch.lock.acquire(timeout=5));batch.lock.release()
            self.assertEqual(called,[1,2],'pending, uncertain, completed and failed orders never get automatic duplicate writes')

if __name__=='__main__':unittest.main()
