/* Nome para apresentação; não altera o cadastro nem o snapshot da OS. */
window.nomeClienteOS=function(order,clients){
 const text=v=>String(v??'').trim(),key=v=>text(v).toLocaleUpperCase('pt-BR');
 const list=Array.isArray(clients)?clients:[];
 let client;
 if(text(order.cliente_id))client=list.find(c=>text(c.id_interno)===text(order.cliente_id));
 if(!client&&text(order.cliente_erp_id))client=list.find(c=>text(c.erp_id)===text(order.cliente_erp_id));
 // Historical operator summaries may lack the client ID. Resolve only a
 // unique legal name so an ambiguous match never selects another client.
 if(!client&&key(order.cliente_nome)){
  const matches=list.filter(c=>key(c.name)===key(order.cliente_nome));
  if(matches.length===1)client=matches[0];
 }
 return text(client?.fantasy)||text(order.cliente_fantasia)||text(client?.name)||text(order.cliente_nome)||'—';
};
