"""Sessões persistentes e acompanhamento restrito ao vistoriador autenticado."""
import hashlib
import json
from datetime import datetime, timezone


def init(con):
    con.execute('''CREATE TABLE IF NOT EXISTS sessoes_operador (
      token_hash TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL,
      expira_em TEXT NOT NULL)''')
    con.execute('''CREATE TABLE IF NOT EXISTS solicitacoes_os (
      usuario_id INTEGER NOT NULL, solicitacao_id TEXT NOT NULL,
      os_id INTEGER NOT NULL REFERENCES os(id) ON DELETE CASCADE,
      PRIMARY KEY(usuario_id,solicitacao_id))''')


def digest(token): return hashlib.sha256(token.encode()).hexdigest()


def remember(con,token,user,expires):
    init(con)
    con.execute('DELETE FROM sessoes_operador WHERE expira_em<=?',(datetime.now(timezone.utc).isoformat(),))
    con.execute('INSERT OR REPLACE INTO sessoes_operador VALUES(?,?,?)',(digest(token),user,expires.isoformat()))


def find(con,token):
    init(con)
    row=con.execute('SELECT usuario_id,expira_em FROM sessoes_operador WHERE token_hash=?',(digest(token),)).fetchone()
    if not row: return None
    expires=datetime.fromisoformat(row[1])
    if expires<=datetime.now(timezone.utc):
        forget(con,token)
        return None
    return {'id':row[0],'expires':expires}


def forget(con,token):
    init(con)
    con.execute('DELETE FROM sessoes_operador WHERE token_hash=?',(digest(token),))


def history(con,user,limit=200):
    init(con)
    result=[]
    has_exports=con.execute("SELECT 1 FROM sqlite_master WHERE name='erp_saidas' AND type='table'").fetchone()
    exports={r[0] for r in con.execute('SELECT os_id FROM erp_saidas')} if has_exports else set()
    for row in con.execute('SELECT * FROM os WHERE unidade_id=? ORDER BY id DESC',(str(user['unidade_id']),)):
        item=dict(row)
        try: payload=json.loads(item.get('payload_json') or '{}')
        except (TypeError,ValueError): continue
        owner=payload.get('vistoriador_id')
        if owner:
            if str(owner)!=str(user['vistoriador_id']): continue
        elif item.get('vistoriador')!=user['vistoriador_nome']: continue
        entry={k:item.get(k) for k in ('id','id_interno','erp_id','cliente_id','cliente_nome','placa','total_centavos','pagamento_os','status_pagamento','status_conferencia','enviada_em')}
        entry['solicitacao_id']=payload.get('solicitacao_id')
        entry['pode_editar']=item['id'] not in exports and not item.get('erp_id') and item.get('status_conferencia')!='SINCRONIZADA_ERP'
        entry['ultima_edicao_operador_id']=payload.get('_ultima_edicao_operador_id')
        entry['servicos']=[{'nome':i.get('servico'),'valor_centavos':i.get('preco_cobrado_centavos')} for i in payload.get('itens') or []]
        entry['pagamentos']=[{'forma':p.get('condicao_pagamento'),'valor_centavos':p.get('valor_centavos')} for p in payload.get('pagamentos') or []]
        entry['unidade_nome']=item.get('unidade_nome')
        entry['vistoriador']=item.get('vistoriador')
        entry['marca']=item.get('marca')
        entry['modelo']=item.get('modelo')
        result.append(entry)
        if limit is not None and len(result)>=limit: break
    return result
