"""Lote diário persistente. Não repete falhas nem POSTs de resultado incerto."""
import json
import threading
from datetime import datetime, timedelta, timezone
import saida_erp

TZ=timezone(timedelta(hours=-3))

def init(con):
    con.execute('CREATE TABLE IF NOT EXISTS erp_lotes(id INTEGER PRIMARY KEY, inicio TEXT, fim TEXT, operador TEXT, estado TEXT, resultado TEXT)')
    con.execute('CREATE TABLE IF NOT EXISTS erp_lote_falhas(os_id INTEGER PRIMARY KEY, erro TEXT, atualizado_em TEXT)')

class Batch:
    def __init__(self,db,catalog,exporter=None):
        self.db=db
        self.exporter=exporter or saida_erp.Export(db,catalog)
        self.stop_event=threading.Event()
        self.lock=threading.Lock()
        with db() as con:
            init(con)
            con.execute("UPDATE erp_lotes SET estado='INTERROMPIDO',fim=? WHERE estado='EXECUTANDO'",(datetime.now(TZ).isoformat(),))

    def status(self):
        with self.db() as con:
            row=con.execute('SELECT * FROM erp_lotes ORDER BY id DESC LIMIT 1').fetchone()
        return {'horario':'03:40','fuso':'America/Sao_Paulo','ultima_execucao':dict(row) if row else None,'executando':self.lock.locked()}

    def trigger(self,operator):
        if saida_erp.LOCK.locked() or not self.lock.acquire(False): return False
        try:
            with self.db() as con:
                cur=con.execute("INSERT INTO erp_lotes(inicio,operador,estado) VALUES(?,?,'EXECUTANDO')",(datetime.now(TZ).isoformat(),operator))
                run_id=cur.lastrowid
            threading.Thread(target=self.run,args=(run_id,operator),daemon=True).start()
            return True
        except Exception:
            self.lock.release()
            raise

    def run(self,run_id,operator):
        result={'enviadas':0,'falhas':0,'ignoradas':0}
        state='CONCLUIDO'
        try:
            with self.db() as con:
                saida_erp.init(con)
                ids=[r[0] for r in con.execute("""SELECT o.id FROM os o
                  LEFT JOIN erp_saidas s ON s.os_id=o.id
                  LEFT JOIN erp_lote_falhas f ON f.os_id=o.id
                  WHERE o.status_conferencia IN ('LIBERADA_ADMINISTRACAO','LIBERADA_AUTOMATICAMENTE')
                  AND (o.erp_id IS NULL OR o.erp_id='') AND f.os_id IS NULL
                  AND (s.os_id IS NULL OR (s.etapa IN ('PREPARADA','ORCAMENTO_GRAVADO','RECEITA_GRAVADA') AND s.erro IS NULL))
                  ORDER BY o.id""")]
            for os_id in ids:
                if self.stop_event.is_set(): state='INTERROMPIDO';break
                try:
                    self.exporter.send(os_id,operator)
                    with self.db() as con: con.execute('DELETE FROM erp_lote_falhas WHERE os_id=?',(os_id,))
                    result['enviadas']+=1
                except Exception as error:
                    with self.db() as con:
                        con.execute('INSERT OR REPLACE INTO erp_lote_falhas VALUES(?,?,?)',(os_id,str(error)[:800],datetime.now(TZ).isoformat()))
                    result['falhas']+=1
        except Exception:
            state='FALHOU'
        finally:
            try:
                with self.db() as con: con.execute('UPDATE erp_lotes SET fim=?,estado=?,resultado=? WHERE id=?',(datetime.now(TZ).isoformat(),state,json.dumps(result),run_id))
            finally: self.lock.release()

    def start(self):
        # A deployment after 03:40 never launches an unrequested catch-up batch.
        def loop():
            current=datetime.now(TZ)
            target=current.replace(hour=3,minute=40,second=0,microsecond=0)
            if target<=current: target+=timedelta(days=1)
            while not self.stop_event.wait(20):
                current=datetime.now(TZ)
                if current<target: continue
                with self.db() as con:
                    done=con.execute("SELECT 1 FROM erp_lotes WHERE operador='AGENDAMENTO' AND substr(inicio,1,10)=?",(current.date().isoformat(),)).fetchone()
                if not done and not self.trigger('AGENDAMENTO'): continue
                target=current.replace(hour=3,minute=40,second=0,microsecond=0)+timedelta(days=1)
        threading.Thread(target=loop,daemon=True).start()
