"""Escopo e concorrência da edição operacional; nenhuma liberação especial."""
import hashlib
import json

def version(row):
    return hashlib.sha256((row['payload_json'] or '{}').encode()).hexdigest()

def authorize(con,user,os_id,expected=None,editable=True):
    row=con.execute('SELECT * FROM os WHERE id=?',(int(os_id),)).fetchone()
    if row is None: raise PermissionError('OS não disponível para edição.')
    row=dict(row);payload=json.loads(row.get('payload_json') or '{}')
    owner=payload.get('vistoriador_id')
    same_owner=str(owner)==str(user['vistoriador_id']) if owner else row.get('vistoriador')==user['vistoriador_nome']
    if str(row.get('unidade_id'))!=str(user['unidade_id']) or not same_owner:
        raise PermissionError('Você pode editar somente suas próprias ordens da unidade vinculada.')
    if not editable: return row,payload
    exists=con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='erp_saidas'").fetchone()
    if row.get('erp_id') or row.get('status_conferencia')=='SINCRONIZADA_ERP' or (exists and con.execute('SELECT 1 FROM erp_saidas WHERE os_id=?',(os_id,)).fetchone()):
        raise ValueError('O envio ao ERP já começou. Esta OS não pode mais ser editada.')
    if expected is not None and expected!=version(row):
        raise ValueError('Esta OS foi alterada enquanto você editava. Reabra a edição para carregar os dados atuais.')
    return row,payload

def detail(con,user,os_id):
    row,payload=authorize(con,user,os_id)
    fields=('cliente_id','cliente_erp_id','cliente_nome','placa','marca','modelo','local_vistoria','condutor','cpf','email','celular','requisicao_cliente','pagamento_os','aberta_em','itens','pagamentos','documentos_arquivos')
    result={k:payload.get(k,row.get(k)) for k in fields}
    for p in result.get('pagamentos') or []:
        for key in ('justificativa_divergencia','declaracao_recebimento_dinheiro','recebimento_dinheiro_auditoria','comprovante_anterior_auditoria'):
            p.pop(key,None)
    return {'os_id':row['id'],'id_interno':row['id_interno'],'versao':version(row),'payload':result}
