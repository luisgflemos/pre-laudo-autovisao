"""Rotas reais, SQLite temporário, nenhum acesso ao ERP."""
import json,os,sys,tempfile,threading,unittest
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))


class HttpContinuity(unittest.TestCase):
    def test_session_restart_history_scope_and_submission_idempotency(self):
        with tempfile.TemporaryDirectory() as folder:
            os.environ['DATA_DIR']=folder
            import server
            server.DB_PATH=Path(folder)/'isolado.db'
            server.init_db()
            with server.db() as con:
                for login,vist in [('primeiro','V1'),('segundo','V2')]:
                    con.execute('INSERT INTO usuarios_vistoriadores(login,vistoriador_id,vistoriador_nome,unidade_id,unidade_nome,senha_hash) VALUES(?,?,?,?,?,?)',(login,vist,login,'5294','Unidade teste',server.hash_password('fixture-password')))
            http=server.ExclusiveHTTPServer(('127.0.0.1',0),server.Handler)
            thread=threading.Thread(target=http.serve_forever,daemon=True);thread.start()
            base='http://127.0.0.1:'+str(http.server_port)
            def call(path,body=None,token=None):
                headers={'Content-Type':'application/json'}
                if token:headers['Authorization']='Bearer '+token
                try:
                    with urlopen(Request(base+path,data=None if body is None else json.dumps(body).encode(),headers=headers)) as r:return r.status,json.loads(r.read())
                except HTTPError as e:
                    try:return e.code,json.loads(e.read())
                    finally:e.close()
            try:
                token=call('/api/login',{'login':'primeiro','senha':'fixture-password'})[1]['token']
                second=call('/api/login',{'login':'segundo','senha':'fixture-password'})[1]['token']
                server.SESSOES.clear()
                self.assertEqual(call('/api/sessao',token=token)[0],200)
                body={'solicitacao_id':'fixture-submission-unique','cliente_id':'C1','cliente_erp_id':'100','cliente_nome':'CLIENTE TESTE','placa':'ABC1D23','total_centavos':12300,'pagamento_os':'FATURADO','unidade_id':'5296','vistoriador_id':'V2','itens':[{'servico':'SERVIÇO TESTE','servico_erp_id':'200','preco_cobrado_centavos':12300}],'pagamentos':[]}
                with patch.object(server,'admin_catalog',lambda:{'clients':[{'id_interno':'C1','erp_id':'100'}]}),patch.object(server.policy,'evaluate',lambda *a,**k: {'errors':[],'reviews':[],'status':'LIBERADA_AUTOMATICAMENTE'}):
                    first=call('/api/os',body,token)
                    repeated=call('/api/os',body,token)
                self.assertEqual(first[0],200,str(first))
                self.assertEqual(repeated[0],200,str(repeated))
                self.assertEqual(first[1]['registro']['id'],repeated[1]['registro']['id'])
                self.assertTrue(repeated[1]['registro']['envio_ja_recebido'])
                own=call('/api/minhas-os',token=token)
                self.assertEqual(own[0],200)
                self.assertEqual(len(own[1]['registros']),1)
                self.assertEqual(own[1]['registros'][0]['servicos'][0]['nome'],'SERVIÇO TESTE')
                self.assertEqual(call('/api/minhas-os',token=second)[1]['registros'],[])
                report_path='/api/minhas-os/relatorio.pdf?inicio=2000-01-01&fim=2100-01-01'
                self.assertEqual(call(report_path)[0],401)
                self.assertEqual(call('/api/minhas-os/relatorio.pdf?inicio=2026-12-08&fim=2026-12-07',token=token)[0],400)
                with urlopen(Request(base+report_path,headers={'Authorization':'Bearer '+token})) as response:
                    self.assertEqual(response.status,200)
                    self.assertIn('application/pdf',response.headers['Content-Type'])
                    self.assertTrue(response.read().startswith(b'%PDF-'))

                with server.db() as con:
                    self.assertEqual(con.execute('SELECT COUNT(*) FROM os').fetchone()[0],1)
                    self.assertEqual(con.execute('SELECT unidade_id FROM os').fetchone()[0],'5294')
                call('/api/logout',{},token);server.SESSOES.clear()
                self.assertEqual(call('/api/sessao',token=token)[0],401)
            finally:http.shutdown();http.server_close();thread.join()


if __name__=='__main__':unittest.main()
