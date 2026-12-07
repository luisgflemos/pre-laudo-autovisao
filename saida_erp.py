"""Saída por empresa, com confirmação administrativa e etapas persistentes.

Nunca usa as credenciais de sincronização. Um POST de resultado incerto nunca
é repetido automaticamente: a conferência passa a ser somente de leitura.
"""
import base64
import json
import threading
import uuid
from datetime import datetime, timezone, timedelta
from decimal import Decimal
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from urllib.parse import urlencode
import empresas_erp
import pagamentos_erp


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def now():
    return datetime.now(timezone.utc).isoformat()


def money(cents):
    return format(Decimal(int(cents)) / 100, '.2f')


def amount(value):
    return int((Decimal(str(value)) * 100).quantize(Decimal('1')))


def init(con):
    con.execute('CREATE TABLE IF NOT EXISTS erp_lote_falhas(os_id INTEGER PRIMARY KEY, erro TEXT, atualizado_em TEXT)')
    con.execute('''CREATE TABLE IF NOT EXISTS erp_saidas_acessos (
      unidade_id TEXT PRIMARY KEY, usuario TEXT NOT NULL, senha TEXT NOT NULL,
      operador TEXT NOT NULL, atualizado_em TEXT NOT NULL)''')
    con.execute('''CREATE TABLE IF NOT EXISTS erp_saidas (
      os_id INTEGER PRIMARY KEY REFERENCES os(id) ON DELETE CASCADE,
      referencia TEXT UNIQUE NOT NULL, unidade_id TEXT NOT NULL, etapa TEXT NOT NULL,
      operador TEXT NOT NULL, atualizado_em TEXT NOT NULL,
      orcamento_id TEXT, pedido TEXT, receita_id TEXT, titulos_json TEXT,
      envio_json TEXT, erro TEXT)''')


def request(access, path, payload=None):
    # Host fixo, sem redirecionamento: não encaminha a senha a outros destinos.
    token=base64.b64encode((access['usuario']+':'+access['senha']).encode()).decode()
    req=Request('https://api.erpflex.com.br'+path,
        data=None if payload is None else json.dumps(payload,ensure_ascii=False).encode(),
        headers={'Authorization':'Basic '+token,'Content-Type':'application/json','Accept':'application/json'})
    try:
        with build_opener(NoRedirect).open(req,timeout=120) as response:
            return json.loads(response.read().decode('utf-8-sig'))
    except HTTPError as error:
        try:
            detail=json.loads(error.read().decode('utf-8-sig'))
            message=str(detail.get('message') or detail.get('erro') or 'Solicitação recusada')[:800]
        except (ValueError,UnicodeError): message='Solicitação recusada'
        finally: error.close()
        raise ValueError('ERP HTTP '+str(error.code)+': '+message) from None


def rows(data):
    result=data.get('data',[])
    return result if isinstance(result,list) else [result] if isinstance(result,dict) else []


def validate_access(access, unit, api=request):
    data=api(access,'/api/venda/solicitacoes/0')
    found=rows(data)
    companies={str(r.get('id_empresa')) for r in found}
    if not found or companies != {str(unit)}:
        raise ValueError('A API não confirmou acesso exclusivo à empresa selecionada. Nenhuma gravação foi realizada.')
    return found


def corporate_vendor(access,unit,probe,api=request):
    # Consulta o cadastro da sessão da unidade; histórico antigo pode ter vendedor 0.
    data=rows(api(access,'/api/vendedores'))
    vendors={str(r.get('id')) for r in data if str(r.get('descricao') or '').strip().casefold()=='corporativo' and str(r.get('ativo'))=='1' and str(r.get('id') or '').isdigit() and str(r.get('id'))!='0'}
    if len(vendors)==1: return vendors.pop()
    raise ValueError('Não foi possível confirmar o vendedor Corporativo da unidade. Confira o cadastro no ERP antes do envio.')


def save_access(db, body, operator, api=request):
    unit=str(body.get('unidade_id') or '')
    with db() as con:
        init(con)
        valid={u['id'] for u in empresas_erp.unidades(con) or []}
        if unit not in valid: raise ValueError('Selecione uma unidade operacional.')
        old=con.execute('SELECT * FROM erp_saidas_acessos WHERE unidade_id=?',(unit,)).fetchone()
    username=str(body.get('usuario') or '').strip()
    suffix={'5294':'andradeneves','5295':'imperatriz','5296':'abolicao','5297':'domiciopacheco','5299':'amoreiras'}
    if username!='api.autovisao.campinas.'+suffix.get(unit,''):
        raise ValueError('Use o usuário exclusivo desta unidade no padrão api.autovisao.campinas.unidade.')
    password=str(body.get('senha') or '')
    if not password and old and username==old['usuario']: password=old['senha']
    if not username or not password: raise ValueError('Informe o usuário e a senha da API desta unidade.')
    validate_access({'usuario':username,'senha':password},unit,api)
    with db() as con:
        con.execute('INSERT OR REPLACE INTO erp_saidas_acessos VALUES(?,?,?,?,?)',(unit,username,password,operator,now()))


def status(db):
    with db() as con:
        init(con)
        accesses=[dict(r) for r in con.execute('SELECT unidade_id,usuario,operador,atualizado_em FROM erp_saidas_acessos')]
        pending=[dict(r) for r in con.execute('''SELECT o.id,o.id_interno,o.unidade_id,o.unidade_nome,
          o.cliente_nome,o.total_centavos,o.pagamento_os,o.status_conferencia,
          s.etapa,s.pedido,s.orcamento_id,s.receita_id,s.titulos_json,COALESCE(s.erro,f.erro) AS erro
          FROM os o LEFT JOIN erp_saidas s ON s.os_id=o.id LEFT JOIN erp_lote_falhas f ON f.os_id=o.id ORDER BY o.id DESC LIMIT 200''')]
        return {'acessos':accesses,'ordens':pending,'unidades':empresas_erp.unidades(con) or []}


def weekday_due(base,mode,period=''):
    """Approved rule: weekends roll forward; holidays are not considered."""
    if mode=='A_VISTA': due=base+timedelta(days=1)
    elif pagamentos_erp.normalize(period)=='QUINZENAL' and base.day<=15:
        due=base.replace(day=20)
    elif pagamentos_erp.normalize(period) in ('QUINZENAL','MENSAL'):
        due=(base.replace(day=28)+timedelta(days=4)).replace(day=5)
    else: raise ValueError('Periodicidade do cliente não reconhecida para calcular o vencimento.')
    while due.weekday()>=5: due+=timedelta(days=1)
    return due


def prepare(payload,catalog,reference):
    total=int(payload.get('total_centavos') or 0)
    if total<=0: raise ValueError('O total da OS deve ser positivo.')
    client=next((c for c in catalog['clients'] if str(c['id_interno'])==str(payload.get('cliente_id'))),None)
    if not client or not str(client.get('erp_id') or '').isdigit(): raise ValueError('Cliente sem vínculo ERP válido.')
    if str(payload.get('cliente_erp_id'))!=str(client['erp_id']): raise ValueError('Vínculo ERP do cliente divergente.')
    inspector=str(payload.get('vistoriador_erp_id') or payload.get('vistoriador_id') or '')
    if not inspector.isdigit(): raise ValueError('Vistoriador sem vínculo ERP válido.')
    date=datetime.now(timezone(timedelta(hours=-3))).date()
    emission=date.strftime('%d/%m/%Y')
    items=[]
    for it in payload.get('itens') or []:
        service=next((s for s in catalog['services'] if str(s.get('erp_id'))==str(it.get('servico_erp_id'))),None)
        if not service: raise ValueError('Serviço sem vínculo ERP válido.')
        price=catalog['prices'].get(service['code'],{})
        variant=(it.get('preco_erp_snapshot') or {}).get('variant_erp_id') or price.get('variant_erp_id')
        value=int(it.get('preco_cobrado_centavos') or 0)
        if not str(variant or '').isdigit() or value<=0: raise ValueError('Serviço sem variante ou preço válido.')
        items.append({'produto_id':str(service['erp_id']),'variante_id':str(variant),
            'quantidade':'1','preco_unitario':money(value),'valor_desconto':'0.00','observacao':reference})
    if not items or sum(amount(i['preco_unitario']) for i in items)!=total:
        raise ValueError('Total dos serviços diverge do total da OS.')
    mode=payload.get('pagamento_os')
    if mode=='A_VISTA':
        pays=payload.get('pagamentos') or []
        if not pays or sum(int(p.get('valor_centavos') or 0) for p in pays)!=total:
            raise ValueError('Pagamentos não fecham o total da OS.')
        available={str(p['Id_CondPgtoERP']):p for p in catalog['paymentConditions'] if p.get('recebimento_imediato') and p.get('selecionavel')}
        installments=[]
        for i,p in enumerate(pays,1):
            method=available.get(str(p.get('Id_CondPgtoERP')))
            if not method or method['key']!=p['condicao_pagamento'] or int(p.get('valor_centavos') or 0)<=0:
                raise ValueError('Forma de pagamento sem vínculo ERP válido.')
            installments.append({'parcela_numero':i,'pagamento_tipo':'PRZ','formas_pags_id':str(method['Id_CondPgtoERP']),
                'vencimento':weekday_due(date,mode).strftime('%d/%m/%Y'),'valor':money(p['valor_centavos'])})
    elif mode=='FATURADO':
        condition=pagamentos_erp.invoice_for_export(client,catalog['paymentConditions'])
        due=weekday_due(date,mode,client.get('period'))
        installments=[{'parcela_numero':1,'pagamento_tipo':'PRZ','formas_pags_id':condition['erp_id'],'vencimento':due.strftime('%d/%m/%Y'),'valor':money(total)}]
    else: raise ValueError('Condição de pagamento inválida.')
    return {'documento':'','data_emissao':emission,'cliente_id':str(client['erp_id']),
        'historico':reference+' | '+str(payload.get('id_interno'))+' | Vistoria '+str(payload.get('local_vistoria') or ''),
        'status_aprovacao':2,'transportadora':inspector,'pedido_compra':payload.get('requisicao_cliente') or '',
        'campo1':payload.get('placa') or '', 'campo2':payload.get('tipo_veiculo') or '',
        'campo3':payload.get('marca') or '', 'campo4':payload.get('modelo') or '',
        'campo7':payload.get('condutor') or '', 'campo8':payload.get('celular') or '',
        'campo9':payload.get('email') or '', 'campo10':payload.get('cpf') or '',
        'itens':json.dumps(items,ensure_ascii=False),'parcelas':json.dumps(installments,ensure_ascii=False)}


def verify_order(order, unit, sent):
    if str(order.get('id_empresa'))!=str(unit): raise ValueError('Empresa retornada pelo ERP divergente. Envio interrompido.')
    if str(order.get('id_cliente'))!=sent['cliente_id']: raise ValueError('Cliente retornado pelo ERP divergente.')
    expected=json.loads(sent['itens']);actual=order.get('produtos') or []
    if len(expected)!=len(actual): raise ValueError('Quantidade de serviços gravados divergente.')
    def signature(it): return (str(it.get('produto_id')),str(it.get('variante_id')),Decimal(str(it.get('quantidade'))),amount(it.get('preco_unitario')))
    if sorted(map(signature,expected))!=sorted(map(signature,actual)): raise ValueError('Serviços ou valores gravados divergentes.')
    if amount(order.get('total_pedido'))!=sum(amount(i['preco_unitario']) for i in expected): raise ValueError('Total gravado divergente.')


LOCK=threading.Lock()


class Export:
    def __init__(self,db,catalog,api=request):
        self.db,self.catalog,self.api=db,catalog,api

    def set(self,os_id,**values):
        values['atualizado_em']=now()
        with self.db() as con:
            con.execute('UPDATE erp_saidas SET '+','.join(k+'=?' for k in values)+' WHERE os_id=?',(*values.values(),os_id))

    def claim(self,os_id,before,after):
        with self.db() as con:
            con.execute('BEGIN IMMEDIATE')
            changed=con.execute('UPDATE erp_saidas SET etapa=?,atualizado_em=?,erro=NULL WHERE os_id=? AND etapa=?',(after,now(),os_id,before))
            if changed.rowcount!=1: raise ValueError('Esta etapa já foi iniciada. Atualize a tela antes de continuar.')

    def check_receipt(self,os_id,operator):
        """Confere resposta perdida por leitura; nunca cria receita ou orçamento."""
        if not LOCK.acquire(False): raise ValueError('Um envio está em andamento. Aguarde.')
        try:
            with self.db() as con:
                row=con.execute('SELECT * FROM erp_saidas WHERE os_id=?',(int(os_id),)).fetchone()
                if not row or row['etapa']!='CONFERIR_RECEITA' or row['receita_id'] or not row['orcamento_id']:
                    raise ValueError('Esta OS não tem receita de resultado incerto para conferir.')
                row=dict(row)
                access=dict(con.execute('SELECT * FROM erp_saidas_acessos WHERE unidade_id=?',(row['unidade_id'],)).fetchone())
            validate_access(access,row['unidade_id'],self.api)
            order=rows(self.api(access,'/api/venda/solicitacao/'+row['orcamento_id']))[0]
            verify_order(order,row['unidade_id'],json.loads(row['envio_json']))
            document='PL'+row['orcamento_id']
            result=self.api(access,'/api_v2/receita?'+urlencode({'documento':'eq:'+document,'limit':'50'}))
            receipts=result.get('receitas') or result.get('data') or []
            if result.get('status') is not True: raise ValueError('O ERP não confirmou a consulta de receitas.')
            matches=[r for r in receipts if str(r.get('documento'))==document and str(r.get('orcamento_id'))==row['orcamento_id']]
            if len(matches)==1 and len(receipts)==1:
                self.set(os_id,receita_id=str(matches[0]['receita_id']),etapa='RECEITA_GRAVADA',erro=None,operador=operator)
                return {'encontrada':True,'receita_id':str(matches[0]['receita_id'])}
            if not receipts and int(result.get('total',-1))==0 and order.get('faturado')=='N':
                self.set(os_id,etapa='ORCAMENTO_GRAVADO',erro='Conferência administrativa: orçamento não faturado e nenhuma receita com seu identificador. Liberada uma nova tentativa de receita.',operador=operator)
                return {'encontrada':False,'nova_tentativa_liberada':True}
            raise ValueError('Conferência inconclusiva. Nenhuma nova gravação foi liberada.')
        finally: LOCK.release()

    def send(self,os_id,operator,due=None):
        if not LOCK.acquire(False): raise ValueError('Um envio já está em andamento. Aguarde e atualize a tela.')
        try: return self._send(int(os_id),operator,due)
        finally: LOCK.release()

    def _send(self,os_id,operator,due):
        with self.db() as con:
            init(con)
            con.execute('BEGIN IMMEDIATE')
            row=con.execute('SELECT * FROM os WHERE id=?',(os_id,)).fetchone()
            if not row: raise ValueError('OS não encontrada.')
            row=dict(row)
            state=con.execute('SELECT * FROM erp_saidas WHERE os_id=?',(os_id,)).fetchone()
            if state and state['etapa']=='CONCLUIDA': return dict(state)
            if state and state['etapa'].startswith(('ENVIANDO_','CONFERIR_')):
                raise ValueError('Resultado do último envio incerto. Não reenvie: confira o registro no ERP antes de qualquer nova gravação.')
            if row['status_conferencia'] not in ('LIBERADA_ADMINISTRACAO','LIBERADA_AUTOMATICAMENTE','SINCRONIZADA_ERP'):
                raise ValueError('A OS precisa estar liberada antes do envio ao ERP.')
            access=con.execute('SELECT * FROM erp_saidas_acessos WHERE unidade_id=?',(str(row['unidade_id']),)).fetchone()
            if not access: raise ValueError('Configure a API de gravação da unidade desta OS. A API da Consolidadora não é utilizada para gravar.')
            access=dict(access)
            payload=json.loads(row['payload_json'])
            payload['vencimento_erp']=due
            if str(payload.get('unidade_id'))!=str(row['unidade_id']): raise ValueError('Unidade da OS inconsistente.')
            if not state:
                if row.get('erp_id'): raise ValueError('OS já vinculada ao ERP fora deste fluxo; confira antes de enviar.')
                ref='PRELAUDO-'+uuid.uuid4().hex
                sent=prepare(payload,self.catalog(),ref)
                con.execute('INSERT INTO erp_saidas(os_id,referencia,unidade_id,etapa,operador,atualizado_em,envio_json) VALUES(?,?,?,?,?,?,?)',
                    (os_id,ref,str(row['unidade_id']),'PREPARADA',operator,now(),json.dumps(sent,ensure_ascii=False)))
                state={'etapa':'PREPARADA','orcamento_id':None,'receita_id':None,'envio_json':json.dumps(sent)}
            else: state=dict(state)
        sent=json.loads(state['envio_json'])
        probe=validate_access(access,row['unidade_id'],self.api)
        if state['etapa']=='PREPARADA':
            sent['vendedor_id']=corporate_vendor(access,row['unidade_id'],probe,self.api)
            self.set(os_id,envio_json=json.dumps(sent,ensure_ascii=False))
        try:
            order_id=state.get('orcamento_id')
            if not order_id:
                self.claim(os_id,'PREPARADA','ENVIANDO_ORCAMENTO')
                result=self.api(access,'/api/venda/solicitacao',sent)
                order_id=str((result.get('data') or {}).get('id') or '')
                if result.get('success')!=1 or not order_id.isdigit(): raise ValueError('Orçamento: '+str(result.get('message') or 'O ERP não confirmou o ID.')[:800])
                self.set(os_id,orcamento_id=order_id,etapa='ORCAMENTO_GRAVADO')
                with self.db() as con: con.execute('UPDATE os SET erp_id=? WHERE id=?',(order_id,os_id))
            order=rows(self.api(access,'/api/venda/solicitacao/'+order_id))[0]
            verify_order(order,row['unidade_id'],sent)
            self.set(os_id,pedido=str(order['documento']))
            if payload.get('pagamento_os')=='FATURADO':
                self.set(os_id,etapa='CONCLUIDA',erro=None)
                with self.db() as con:
                    con.execute("UPDATE os SET status_conferencia='SINCRONIZADA_ERP' WHERE id=?",(os_id,))
                    return dict(con.execute('SELECT * FROM erp_saidas WHERE os_id=?',(os_id,)).fetchone())
            receipt_id=state.get('receita_id')
            if not receipt_id:
                if order.get('faturado')=='S': raise ValueError('Pedido já faturado fora deste fluxo. Confira a receita antes de continuar.')
                receipt={'data_emissao':sent['data_emissao'],'documento':'PL'+order_id,
                    'cliente_id':sent['cliente_id'],'orcamento_id':order_id,'historico':sent['historico'],
                    'itens':[{'produto_id':it['produto_id'],'variante_id':it['variante_id'],
                        'quantidade':it['quantidade'],'preco_unitario':money(amount(it['preco_unitario'])),
                        'vendedor_id':sent['vendedor_id'],
                        'produto_orcamento_id':it['item_orc_id'],'orcamento_id':order_id,
                        'variante_chave':'0','preco_total_item':money(amount(it['valor_item'])),'baixa_estoque':2,'sem_titulo':'N'} for it in order['produtos']],
                    'parcelas':json.loads(sent['parcelas'])}
                self.claim(os_id,'ORCAMENTO_GRAVADO','ENVIANDO_RECEITA')
                result=self.api(access,'/api_v2/receita',receipt)
                receipt_id=str(result.get('receita_id') or '')
                if result.get('status') is not True or not receipt_id.isdigit(): raise ValueError('Receita: '+str(result.get('message') or 'O ERP não confirmou o ID.')[:800])
                self.set(os_id,receita_id=receipt_id,etapa='RECEITA_GRAVADA')
            order=rows(self.api(access,'/api/venda/solicitacao/'+order_id))[0]
            verify_order(order,row['unidade_id'],sent)
            query=urlencode({'filter[0][field]':'id_nota_saida','filter[0][operator]':'=','filter[0][value]':receipt_id})
            titles=rows(self.api(access,'/api/titulos_receber/?'+query))
            if order.get('faturado')!='S' or not titles or sum(amount(t['valor']) for t in titles)!=row['total_centavos']:
                raise ValueError('Receita registrada; faturamento ou títulos ainda não conferidos. Atualize para conferir, sem repetir a gravação.')
            if any(str(t.get('id_cliente'))!=sent['cliente_id'] or str(t.get('id_nota_saida'))!=receipt_id or amount(t.get('valor_pago') or 0)!=0 for t in titles):
                raise ValueError('Contas a receber retornado divergente. Confira no ERP.')
            self.set(os_id,etapa='CONCLUIDA',titulos_json=json.dumps([str(t['id']) for t in titles]),erro=None)
            with self.db() as con:
                con.execute("UPDATE os SET status_conferencia='SINCRONIZADA_ERP' WHERE id=?",(os_id,))
                return dict(con.execute('SELECT * FROM erp_saidas WHERE os_id=?',(os_id,)).fetchone())
        except Exception as error:
            with self.db() as con: current=con.execute('SELECT etapa FROM erp_saidas WHERE os_id=?',(os_id,)).fetchone()[0]
            stage='CONFERIR_'+current[9:] if current.startswith('ENVIANDO_') else current
            detail=str(error)[:900] if isinstance(error,ValueError) else 'Falha de comunicação; o resultado precisa ser conferido no ERP.'
            self.set(os_id,etapa=stage,erro=detail)
            raise ValueError(detail+' Nenhuma repetição automática foi realizada.') from None
