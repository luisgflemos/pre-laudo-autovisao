/* Padroniza dados coletados, sem alterar credenciais, IDs ou valores de seleção. */
(()=>{
 const ids=new Set(['q','driver','email','phone','cpf','plate','brandModel','brandq','modelq','clientos','serviceq']);
 const bound=new WeakSet();
 function eligible(field){
  if(!(field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement))return false;
  if(field.matches('[data-manual-id],[data-pay-id],.price,[data-preservar-caixa]'))return false;
  if(field instanceof HTMLInputElement&&!['text','email','tel','search'].includes(field.type))return false;
  return ids.has(field.id)||!!field.closest('.v92-edit')||field instanceof HTMLTextAreaElement&&!!field.closest('[data-name="Revisão administrativa"]');
 }
 function upper(value){return String(value??'').toLocaleUpperCase('pt-BR')}
 function normalize(field){
  if(!eligible(field))return;
  const before=field.value,after=upper(before);if(before===after)return;
  const start=field.selectionStart,end=field.selectionEnd,direction=field.selectionDirection;
  field.value=after;
  if(start!==null&&end!==null)try{field.setSelectionRange(upper(before.slice(0,start)).length,upper(before.slice(0,end)).length,direction)}catch(_){}
 }
 function bind(field){
  if(!eligible(field)||bound.has(field))return;
  bound.add(field);field.autocapitalize='characters';
  field.style.textTransform='uppercase';
  const prototype=field instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  const native=Object.getOwnPropertyDescriptor(prototype,'value');
  // Também cobre atribuições do OCR e de colagem programática.
  Object.defineProperty(field,'value',{configurable:true,get(){return native.get.call(this)},set(value){native.set.call(this,upper(value))}});
  normalize(field);
 }
 function scan(root){if(root instanceof Element)bind(root);root.querySelectorAll?.('input,textarea').forEach(bind)}
 for(const event of ['input','change','compositionend'])document.addEventListener(event,e=>{if(!e.isComposing){bind(e.target);normalize(e.target)}},true);
 document.addEventListener('focusin',e=>bind(e.target),true);
 scan(document);
 if(typeof window.buildOSPayload==='function'){
  const build=window.buildOSPayload;
  window.buildOSPayload=function(...args){
   const payload=build.apply(this,args);
   for(const key of ['condutor','cpf','email','celular','placa','marca','modelo','tipo_veiculo','requisicao_cliente'])
    if(typeof payload[key]==='string')payload[key]=upper(payload[key]);
   return payload;
  };
 }
 new MutationObserver(changes=>{for(const change of changes)for(const node of change.addedNodes)if(node instanceof Element)scan(node)}).observe(document.body,{subtree:true,childList:true});
})();
