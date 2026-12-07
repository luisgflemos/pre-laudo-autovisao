import contextlib
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import saida_erp as export
import empresas_erp


class Flow(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.path=Path(self.tmp.name)/'isolated.db'
        self.posts=[]
        self.billed=False
        self.fail=None
        self.catalog={'clients':[{'id_interno':'C1','erp_id':'100'}],
          'services':[{'erp_id':'200','code':'2.001'}],
          'prices':{'2.001':{'variant_erp_id':'300'}},
          'paymentConditions':[{'key':'PIX','Id_CondPgtoERP':'400','recebimento_imediato':True,'selecionavel':True}]}
        self.payload={'cliente_id':'C1','cliente_erp_id':'100','vistoriador_erp_id':'500',
          'unidade_id':'5294','id_interno':'OS-10001','pagamento_os':'A_VISTA','total_centavos':7000,
          'itens':[{'servico_erp_id':'200','preco_cobrado_centavos':7000}],
          'pagamentos':[{'condicao_pagamento':'PIX','Id_CondPgtoERP':'400','valor_centavos':7000}]}
        with self.db() as con:
            con.execute('CREATE TABLE os(id INTEGER PRIMARY KEY,id_interno TEXT,erp_id TEXT,unidade_id TEXT,status_conferencia TEXT,payload_json TEXT,total_centavos INTEGER)')
            empresas_erp.carregar_cadastro_inicial(con)
            export.init(con)
            con.execute('INSERT INTO os VALUES(1,?,NULL,?,?,?,7000)',('OS-10001','5294','LIBERADA_ADMINISTRACAO',json.dumps(self.payload)))
            con.execute('INSERT INTO erp_saidas_acessos VALUES(?,?,?,?,?)',('5294','unit-api','not-a-real-password','admin',export.now()))
        self.worker=export.Export(self.db,lambda:self.catalog,self.api)

    @contextlib.contextmanager
    def db(self):
        con=sqlite3.connect(self.path)
        con.row_factory=sqlite3.Row
        try:
            with con: yield con
        finally: con.close()

    def tearDown(self): self.tmp.cleanup()

    def api(self,access,path,payload=None):
        if payload is not None:
            self.posts.append(path)
            if self.fail==path: raise TimeoutError()
            if path=='/api/venda/solicitacao': return {'success':1,'data':{'id':600}}
            if path=='/api_v2/receita':
                self.billed=True
                self.receipt=payload
                return {'status':True,'receita_id':700}
            self.failTest('Unexpected write '+path)
        if path.startswith('/api/venda/solicitacoes/'): return {'data':[{'id_empresa':'5294','vendedor':'Corporativo','vendedor_id':'501'}]}
        if path=='/api/vendedores': return {'data':[{'id':'501','descricao':'Corporativo','ativo':'1'}]}
        if path.startswith('/api_v2/receita?'):
            return {'status':True,'total':1 if self.billed else 0,'receitas':[{'receita_id':'700','documento':'PL600','orcamento_id':'600'}] if self.billed else []}
        if path=='/api/venda/solicitacao/600': return {'data':[{'id_empresa':'5294','id_cliente':'100','documento':'0000123','faturado':'S' if self.billed else 'N','total_pedido':70,'produtos':[{'produto_id':'200','variante_id':'300','quantidade':'1','preco_unitario':'70.00000000','valor_item':'70.00','item_orc_id':'800'}]}]}
        if path.startswith('/api/titulos_receber/'): return {'data':[{'id':'900','id_cliente':'100','id_nota_saida':'700','valor':'70','valor_pago':'0'}]}
        self.failTest('Unexpected read '+path)

    def test_complete_then_repeat_has_no_writes(self):
        result=self.worker.send(1,'admin')
        self.assertEqual(result['etapa'],'CONCLUIDA')
        self.assertEqual(json.loads(result['titulos_json']),['900'])
        self.assertEqual(self.receipt['itens'][0]['produto_orcamento_id'],'800')
        self.assertEqual(self.receipt['itens'][0]['sem_titulo'],'N')
        self.assertEqual(self.receipt['itens'][0]['preco_unitario'],'70.00')
        self.assertEqual(self.receipt['itens'][0]['preco_total_item'],'70.00')
        self.assertNotIn('nfe',self.receipt)
        self.worker.send(1,'admin')
        self.assertEqual(self.posts,['/api/venda/solicitacao','/api_v2/receita'])

    def test_uncertain_budget_is_never_repeated(self):
        self.fail='/api/venda/solicitacao'
        for _ in range(2):
            with self.assertRaises(ValueError): self.worker.send(1,'admin')
        self.assertEqual(self.posts,['/api/venda/solicitacao'])

    def test_uncertain_receipt_is_never_repeated(self):
        self.fail='/api_v2/receita'
        for _ in range(2):
            with self.assertRaises(ValueError): self.worker.send(1,'admin')
        self.assertEqual(len(self.posts),2)
        with self.db() as con: self.assertEqual(con.execute('SELECT erp_id FROM os').fetchone()[0],'600')

    def test_wrong_unit_and_missing_api_fail_closed(self):
        with self.db() as con: con.execute("UPDATE os SET unidade_id='5296'")
        with self.assertRaises(ValueError): self.worker.send(1,'admin')
        self.assertFalse(self.posts)

    def test_pending_review_is_not_exported(self):
        with self.db() as con: con.execute("UPDATE os SET status_conferencia='REVISAO_ADMINISTRATIVA'")
        with self.assertRaises(ValueError): self.worker.send(1,'admin')
        self.assertFalse(self.posts)

    def test_wrong_scope_never_posts(self):
        original=self.worker.api
        self.worker.api=lambda a,p,b=None: {'data':[{'id_empresa':'5300'}]} if p.startswith('/api/venda/solicitacoes/') else original(a,p,b)
        with self.assertRaises(ValueError): self.worker.send(1,'admin')
        self.assertFalse(self.posts)

    def test_invalid_total_and_variant_are_blocked(self):
        self.payload['total_centavos']=1
        with self.assertRaises(ValueError): export.prepare(self.payload,self.catalog,'test')
        self.payload['total_centavos']=7000
        self.catalog['prices']['2.001'].pop('variant_erp_id')
        with self.assertRaises(ValueError): export.prepare(self.payload,self.catalog,'test')

    def test_faturado_only_records_budget(self):
        self.payload['pagamento_os']='FATURADO'
        self.catalog['clients'][0]['period']='Mensal'
        self.catalog['clients'][0]['condicoes_pagamento_erp']=[{'erp_id':'401'}]
        self.catalog['paymentConditions'].append({'key':'FATURADO_DIA_05','Id_CondPgtoERP':'401','faturado':True,'selecionavel':True,'label':'Faturado dia 05'})
        with self.db() as con: con.execute('UPDATE os SET payload_json=?',(json.dumps(self.payload),))
        result=self.worker.send(1,'admin','2099-01-05')
        self.assertEqual(result['etapa'],'CONCLUIDA')
        self.assertEqual(self.posts,['/api/venda/solicitacao'])

    def test_post_claim_is_durable_and_exclusive(self):
        with self.db() as con:
            con.execute('INSERT INTO erp_saidas(os_id,referencia,unidade_id,etapa,operador,atualizado_em) VALUES(1,?,?,?,?,?)',('ref','5294','PREPARADA','admin',export.now()))
        self.worker.claim(1,'PREPARADA','ENVIANDO_ORCAMENTO')
        with self.assertRaises(ValueError): self.worker.claim(1,'PREPARADA','ENVIANDO_ORCAMENTO')
        with self.assertRaises(ValueError): self.worker.send(1,'admin')
        self.assertFalse(self.posts)

    def test_vendor_uses_active_registration_only(self):
        calls=[]
        def api(access,path,payload=None):
            self.assertIsNone(payload)
            calls.append(path)
            return {'data':[{'id':'501','descricao':'Corporativo','ativo':'1'},{'id':'502','descricao':'Corporativo','ativo':'0'}]}
        vendor=export.corporate_vendor({},'5294',[{'id':'600','id_empresa':'5294','vendedor':'Corporativo'}],api)
        self.assertEqual(vendor,'501')
        self.assertEqual(calls,['/api/vendedores'])

    def test_receipt_check_absent_allows_only_remaining_step(self):
        self.fail='/api_v2/receita'
        with self.assertRaises(ValueError): self.worker.send(1,'admin')
        result=self.worker.check_receipt(1,'admin')
        self.assertTrue(result['nova_tentativa_liberada'])
        self.assertEqual(len(self.posts),2)
        self.fail=None
        self.worker.send(1,'admin')
        self.assertEqual(self.posts.count('/api/venda/solicitacao'),1)

    def test_receipt_check_found_does_not_repeat_post(self):
        self.fail='/api_v2/receita'
        with self.assertRaises(ValueError): self.worker.send(1,'admin')
        self.billed=True
        self.assertTrue(self.worker.check_receipt(1,'admin')['encontrada'])
        self.worker.send(1,'admin')
        self.assertEqual(len(self.posts),2)


if __name__=='__main__': unittest.main()
