"""Exercita as rotas reais com banco temporário e ERP simulado, sem rede externa."""
import json
import os
import tempfile
import threading
import unittest
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from unittest.mock import patch
from test_saida_erp import Flow


class HttpFlow(Flow):
    def test_http_authorization_confirmation_and_idempotency(self):
        with tempfile.TemporaryDirectory() as folder:
            os.environ['DATA_DIR']=folder
            import server
            server.DB_PATH=self.path
            server.init_db()
            with server.db() as con:
                con.execute('INSERT INTO usuarios_administrativos(nome,login,senha_hash) VALUES(?,?,?)',('Teste isolado','isolado',server.hash_password('test-only-password')))
            http=server.ExclusiveHTTPServer(('127.0.0.1',0),server.Handler)
            thread=threading.Thread(target=http.serve_forever,daemon=True)
            thread.start()
            base='http://127.0.0.1:'+str(http.server_port)
            def call(path,body=None,token=None):
                headers={'Content-Type':'application/json'}
                if token: headers['Authorization']='Bearer '+token
                request=Request(base+path,data=None if body is None else json.dumps(body).encode(),headers=headers)
                try:
                    with urlopen(request) as r:return r.status,json.loads(r.read())
                except HTTPError as e:
                    try: return e.code,json.loads(e.read())
                    finally: e.close()
            try:
                with patch.object(server.saida_erp,'Export',lambda db,catalog:self.worker):
                    self.assertEqual(call('/api/admin/erp/saidas')[0],401)
                    self.assertEqual(call('/api/admin/erp/lote')[0],401)
                    self.assertEqual(call('/api/admin/erp/lote/enviar',{'confirmado':True})[0],401)
                    code,login=call('/api/admin/login',{'login':'isolado','senha':'test-only-password'})
                    self.assertEqual(code,200)
                    token=login['token']
                    from types import SimpleNamespace
                    batch=SimpleNamespace(status=lambda:{'horario':'03:40','ultima_execucao':None,'executando':False},trigger=lambda operator:True)
                    with patch.object(server,'erp_batch',return_value=batch):
                        self.assertEqual(call('/api/admin/erp/lote',token=token)[0],200)
                        self.assertEqual(call('/api/admin/erp/lote/enviar',{},token)[0],400)
                        self.assertEqual(call('/api/admin/erp/lote/enviar',{'confirmado':True},token)[0],202)
                    self.assertEqual(call('/api/admin/erp/saidas/enviar',{'os_id':1},token)[0],400)
                    code,result=call('/api/admin/erp/saidas/enviar',{'os_id':1,'confirmado':True},token)
                    self.assertEqual(code,200)
                    self.assertEqual(result['titulos'],['900'])
                    self.assertEqual(call('/api/admin/erp/saidas/enviar',{'os_id':1,'confirmado':True},token)[0],200)
                    code,state=call('/api/admin/erp/saidas',token=token)
                    self.assertEqual(code,200)
                    self.assertNotIn('senha',json.dumps(state))
                    self.assertEqual(len(self.posts),2)
            finally:
                http.shutdown();http.server_close();thread.join()


if __name__=='__main__': unittest.main()
