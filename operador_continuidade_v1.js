/* Recuperação por usuário; arquivos em IndexedDB, sem guardar senha ou reenviar OS. */
(()=>{
 const AUTH='av.operador.acesso.v1',PREFIX='av.operador.rascunho.v1:',TTL=24*60*60*1000;
 const fieldIds=['q','driver','cpf','email','phone','plate','brandModel','brandq','modelq','clientos','serviceq'];
 const money=n=>(Number(n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 let owner=null,user=null,active=false,restoring=false,requestId=null,files={},timer=null,writing=Promise.resolve(),dbPromise=null;
 const nativeFetch=window.fetch.bind(window);
 const storage={get(k){try{return JSON.parse(localStorage.getItem(k))}catch(_){return null}},put(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(_){return false}},remove(k){try{localStorage.removeItem(k)}catch(_){}}};
 const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
 const notice=el('p');notice.id='operatorContinuityStatus';notice.role='status';notice.style.cssText='font-size:14px;line-height:1.5';document.querySelector('#flow').prepend(notice);
 const home=document.querySelector('#history'),bar=el('div'),refresh=el('button','Atualizar acompanhamento'),resume=el('button','Retomar OS em preenchimento'),historyStatus=el('p');
 refresh.type=resume.type='button';refresh.className=resume.className='choice';resume.hidden=true;bar.append(resume,refresh,historyStatus);home.before(bar);
 function database(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open('av-operador-rascunhos',1);req.onupgradeneeded=()=>req.result.createObjectStore('drafts');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  return dbPromise;
 }
 async function disk(action,key,value){
  const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('drafts',action==='get'?'readonly':'readwrite'),store=tx.objectStore('drafts'),req=action==='get'?store.get(key):action==='delete'?store.delete(key):store.put(value,key);tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
 }
 function capture(){
  if(!owner||!active||restoring)return null;
  const fields={};for(const id of fieldIds){const input=document.getElementById(id);if(input)fields[id]=input.value}
  const prices={};document.querySelectorAll('#pricerows .price').forEach(e=>prices[e.dataset.code]=e.value);
  return {version:1,owner,updated:Date.now(),requestId,step,clientId:client?.id_interno,selected:selected.map(s=>s.erp_id||s.id_interno||s.code),kind,loc,brand,model,paymentMode,
   osOpenedAt:osOpenedAt?.toISOString(),fields,prices,nextPaymentPartId,
   paymentParts:paymentParts.map(p=>({...p,proofReading:false})),active:true};
 }
 async function checkpoint(){
  clearTimeout(timer);const state=capture();if(!state)return;
  const key=PREFIX+state.owner;
  // Texto síncrono antes de câmera/OCR; imagens ficam no armazenamento de arquivos.
  const lightweight={...state,paymentParts:state.paymentParts.map(p=>({...p,proofDataUrl:null,proofRead:p.proofRead}))};
  const textSaved=storage.put(key,lightweight);
  if(!textSaved)notice.textContent='Não foi possível salvar o rascunho neste aparelho. Não feche a tela antes de enviar.';
  const snapshot={state,files:{...files}};
  writing=writing.catch(()=>{}).then(()=>disk('put',state.owner,snapshot)).then(()=>{if(owner===state.owner&&active){notice.textContent='Rascunho salvo neste aparelho.';resume.hidden=false}}).catch(()=>{notice.textContent=textSaved?'Texto salvo; não foi possível preservar os anexos. Mantenha a tela aberta.':'Não foi possível salvar o rascunho neste aparelho. Não feche a tela antes de enviar.'});
  return writing;
 }
 function schedule(){if(!restoring&&active){clearTimeout(timer);timer=setTimeout(checkpoint,180)}}
 async function saved(){
  if(!owner)return null;
  let record=null;try{record=await disk('get',owner)}catch(_){}
  const text=storage.get(PREFIX+owner);
  if(text&&(!record||text.updated>record.state.updated))record={state:text,files:record?.files||{}};
  if(!record||record.state.owner!==owner||Date.now()-record.state.updated>TTL)return null;
  return record;
 }
 async function removeDraft(key=owner){if(!key)return;storage.remove(PREFIX+key);await writing.catch(()=>{});try{await disk('delete',key)}catch(_){}resume.hidden=true}
 function installFiles(snapshot){
  files=snapshot||{};
  for(const [id,file] of Object.entries(files)){
   const input=document.getElementById(id);if(!input||!file)continue;
   try{const transfer=new DataTransfer();transfer.items.add(file instanceof File?file:new File([file],file.name||'documento',{type:file.type}));input.files=transfer.files}catch(_){notice.textContent='Dados recuperados. Reanexe os documentos antes de enviar.'}
  }
  for(const [ids,label] of [[['cnhfile','cnhcam'],'cnhfilename'],[['osfile','oscam'],'osfilename']]){const input=ids.map(id=>document.getElementById(id)).find(i=>i?.files?.length);if(input&&document.getElementById(label))document.getElementById(label).textContent='Arquivo recuperado: '+input.files[0].name}
 }
 async function restoreDraft(record){
  if(!record||record.state.owner!==owner)return;
  const s=record.state;restoring=true;
  try{
   active=true;requestId=s.requestId;step=Math.max(1,Math.min(4,s.step||1));kind=s.kind||'Individual';loc=s.loc||'Base';brand=s.brand||'';model=s.model||'';paymentMode=s.paymentMode||'FATURADO';
   client=D.clients.find(c=>c.id_interno===s.clientId)||null;
   selected=(s.selected||[]).map(id=>D.services.find(v=>String(v.erp_id||v.id_interno||v.code)===String(id))).filter(Boolean);
   paymentParts=(s.paymentParts||[]).map(p=>({...p,proofReading:false,proofAttached:!!p.proofDataUrl&&p.proofAttached}));nextPaymentPartId=Math.max(s.nextPaymentPartId||1,...paymentParts.map(p=>p.id+1));
   osOpenedAt=s.osOpenedAt?new Date(s.osOpenedAt):new Date();
   for(const [id,value] of Object.entries(s.fields||{})){const input=document.getElementById(id);if(input)input.value=value}
   if(window.driverAutofillGuard?.rememberCollected)window.driverAutofillGuard.rememberCollected();else window.driverAutofillGuard?.rememberIdentity();
   // Não reaproveita a identidade de outro perfil nem os dados de acesso.
   const chosen=document.getElementById('chosen');chosen.replaceChildren();chosen.classList.toggle('hidden',!client);if(client)chosen.append(el('b',clientDisplayName(client)));
   document.querySelectorAll('[data-kind]').forEach(b=>b.classList.toggle('on',b.dataset.kind===kind));document.querySelectorAll('[data-loc]').forEach(b=>b.classList.toggle('on',b.dataset.loc===loc));
   render();
   document.querySelectorAll('#pricerows .price').forEach(e=>{if(s.prices?.[e.dataset.code]!==undefined&&e.dataset.editable==='1')e.value=s.prices[e.dataset.code]});
   total();installFiles(record.files);show('flow');refreshOperatorRequirements();
   notice.textContent='Preenchimento recuperado. Confira os dados e continue de onde parou.';
  }finally{restoring=false}
 }
 function statusLabel(o){return ({SINCRONIZADA_ERP:'Sincronizada no ERP',LIBERADA_ADMINISTRACAO:'Liberada pela administração',LIBERADA_AUTOMATICAMENTE:'Liberada automaticamente',REVISAO_ADMINISTRATIVA:'Em revisão administrativa',PENDENTE:'Pendente',FALHA_SINCRONIZACAO:'Conferência de integração necessária'})[o.status_conferencia]||'Enviada para conferência'}
 function summary(o){
  let dialog=document.getElementById('operatorOsSummary');if(dialog)dialog.remove();dialog=el('dialog');dialog.id='operatorOsSummary';dialog.style.cssText='width:min(560px,calc(100vw - 32px));box-sizing:border-box;max-height:85vh;overflow:auto;border:1px solid #DED8DC;border-radius:14px;padding:20px';
  dialog.append(el('h2',o.id_interno),el('p',statusLabel(o)));
  const fields=[['Cliente',o.cliente_nome],['Placa',o.placa],['Veículo',[o.marca,o.modelo].filter(Boolean).join(' / ')],['Unidade',o.unidade_nome],['Vistoriador',o.vistoriador],['Enviada em',o.enviada_em?new Date(o.enviada_em).toLocaleString('pt-BR'):'—'],['Total',money(o.total_centavos)],['Pagamento',o.pagamento_os==='A_VISTA'?'À VISTA':'FATURADO']];
  for(const [label,value] of fields){const p=el('p');p.append(el('b',label+': '),document.createTextNode(value||'—'));dialog.append(p)}
  dialog.append(el('h3','Serviços'));for(const s of o.servicos||[])dialog.append(el('p',s.nome+' · '+money(s.valor_centavos)));
  if(o.pagamentos?.length){dialog.append(el('h3','Pagamentos'));for(const p of o.pagamentos)dialog.append(el('p',p.forma.replaceAll('_',' ')+' · '+money(p.valor_centavos)))}
  const close=el('button','Fechar resumo');close.type='button';close.onclick=()=>dialog.close();dialog.append(close);document.body.append(dialog);dialog.showModal();
 }
 async function refreshHistory(){
  if(!authToken||!owner)return;const expected=owner;
  refresh.disabled=true;
  try{
   const response=await nativeFetch(API_BASE+'/api/minhas-os',{headers:{Authorization:'Bearer '+authToken},cache:'no-store'});
   if(response.status===404){historyStatus.textContent='Atualização do acompanhamento em preparação. Seus envios permanecem no servidor.';return}
   if(response.status===401){historyStatus.textContent='Entre novamente para atualizar. Seu rascunho está preservado.';return}
   const data=await response.json();if(!response.ok||!data.ok)throw Error();if(owner!==expected)return;
   const records=data.registros||[];hist=records.map(o=>({...o,p:o.placa,c:o.cliente_nome,pending:['PENDENTE','REVISAO_ADMINISTRATIVA'].includes(o.status_conferencia)}));
   home.replaceChildren();document.getElementById('pend').textContent=hist.filter(o=>o.pending).length;
   historyStatus.textContent=records.length?'Ordens enviadas pelo seu usuário — atualizadas do servidor.':'Nenhuma OS enviada por este usuário.';
   for(const o of records){const card=el('article');card.className='card';const date=o.enviada_em?new Date(o.enviada_em).toLocaleString('pt-BR'):'';card.append(el('h3',o.id_interno+' · '+o.placa),el('p',o.cliente_nome),el('p',date+' · '+money(o.total_centavos)),el('p',statusLabel(o)));const button=el('button','Ver resumo');button.type='button';button.className='choice';button.onclick=()=>summary(o);card.append(button);home.append(card)}
   if(requestId&&records.some(o=>o.solicitacao_id===requestId)){active=false;await removeDraft();show('home');historyStatus.textContent='O envio anterior foi recebido. A OS está no acompanhamento; não é necessário reenviá-la.'}
   return records;
  }catch(_){historyStatus.textContent='Sem conexão para atualizar. A lista anterior e o rascunho foram preservados.'}finally{refresh.disabled=false}
 }
 refresh.onclick=refreshHistory;resume.onclick=async()=>restoreDraft(await saved());
 const authenticate=setAuthenticated;
 setAuthenticated=function(current,token){
  const nextOwner=[current.login,current.unidade_id,current.vistoriador_id].join('|');
  const previousOwner=owner||(user?[user.login,user.unidade_id,user.vistoriador_id].join('|'):null);
  if(previousOwner&&previousOwner!==nextOwner){active=false;files={};requestId=null;home.replaceChildren();client=null;selected=[];paymentParts=[];for(const id of fieldIds){const input=document.getElementById(id);if(input)input.value=''}window.driverAutofillGuard?.reset();document.querySelectorAll('input[type=file]').forEach(input=>{input.value=''})}
  owner=nextOwner;user=current;
  document.getElementById('loginUser').value=current.login||'';
  storage.put(AUTH,{token,user:current,until:Date.now()+12*60*60*1000});
  const result=authenticate.apply(this,arguments);
  Promise.resolve(result).then(async()=>{const record=await saved();resume.hidden=!record;if(record&&!active)requestId=record.state.requestId;const records=await refreshHistory();if(record&&!active&&!records?.some(o=>o.solicitacao_id===record.state.requestId))await restoreDraft(record)}).catch(()=>{historyStatus.textContent='Não foi possível carregar os cadastros. O rascunho está preservado; tente novamente com conexão.'});
  return result;
 };
 const newOrder=document.getElementById('new').onclick;
 document.getElementById('new').onclick=async function(){
  const existing=await saved();if(existing&&!confirm('Há uma OS em preenchimento. Deseja descartar o rascunho e começar outra?'))return restoreDraft(existing);
  active=false;await removeDraft();files={};requestId=crypto.randomUUID?.()||'os_'+Date.now()+'_'+Math.random().toString(36).slice(2);document.getElementById('clientos').value='';await newOrder.apply(this,arguments);
  active=!document.getElementById('flow').classList.contains('hidden');if(active)await checkpoint();
 };
 const build=buildOSPayload;
 buildOSPayload=function(...args){const payload=build.apply(this,args);payload.solicitacao_id=requestId;return payload};
 window.fetch=async function(resource,options){
  const sendingOwner=owner,sendingId=requestId;
  const response=await nativeFetch(resource,options);const path=new URL(typeof resource==='string'?resource:resource.url,location.href).pathname;
  if(path==='/api/os'&&options?.method==='POST'&&response.ok){const data=await response.clone().json();if(data.ok&&owner===sendingOwner&&requestId===sendingId){active=false;await removeDraft(sendingOwner);files={};requestId=null;setTimeout(refreshHistory,0)}}
  if(response.status===401&&path.startsWith('/api/')&&!['/api/login','/api/logout'].includes(path)){
   await checkpoint();active=false;storage.remove(AUTH);show('config');document.getElementById('loginMessage').textContent='Acesso expirado. Seu preenchimento foi preservado; entre novamente para continuar.';
  }
  return response;
 };
 document.addEventListener('change',e=>{const input=e.target;if(input instanceof HTMLInputElement&&input.type==='file'&&input.files?.[0])files[input.id]=input.files[0];schedule()},true);
 document.addEventListener('input',schedule,true);document.addEventListener('click',()=>{setTimeout(schedule,0)},true);
 document.addEventListener('click',e=>{if(e.target.closest('#who button')){checkpoint();storage.remove(AUTH);active=false;owner=null;home.replaceChildren();resume.hidden=true}},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint();else if(!active)refreshHistory()});
 window.addEventListener('pagehide',checkpoint);window.addEventListener('online',refreshHistory);
 const renderBase=render;render=function(...args){const result=renderBase.apply(this,args);schedule();return result};
 const readProof=readPaymentProof;readPaymentProof=async function(...args){await checkpoint();try{return await readProof.apply(this,args)}finally{await checkpoint()}};
 window.operatorContinuity={checkpoint,refreshHistory,summary};
 const access=storage.get(AUTH);
 if(access?.token&&access.until>Date.now()){
  document.getElementById('loginMessage').textContent='Recuperando acesso...';
  nativeFetch(API_BASE+'/api/sessao',{headers:{Authorization:'Bearer '+access.token},cache:'no-store'}).then(async response=>{
   if(response.status===401){storage.remove(AUTH);document.getElementById('loginMessage').textContent='Entre novamente. O rascunho será recuperado após o login.';return}
   if(!response.ok)throw Error();const data=await response.json();if(data.ok)setAuthenticated(data.usuario,access.token);
  }).catch(()=>{document.getElementById('loginMessage').textContent='Sem conexão para recuperar o acesso. Seu rascunho permanece salvo; tente novamente ao reconectar.'});
 }
})();
