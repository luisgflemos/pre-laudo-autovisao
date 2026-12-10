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
 const home=document.querySelector('#history'),refresh=el('button'),historyStatus=el('p');
  refresh.type='button';refresh.id='operatorRefresh';refresh.className='operator-refresh';refresh.hidden=true;refresh.title='Atualizar acompanhamento';refresh.setAttribute('aria-label','Atualizar acompanhamento');
 refresh.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 6.1A8 8 0 0 1 19.6 9M4.4 15A8 8 0 0 0 17.9 17.9"/></svg>';
 const refreshStyle=el('style');refreshStyle.textContent='.operator-brand .operator-refresh{width:48px;min-width:48px;height:48px;min-height:48px;padding:10px;margin-left:auto;border:1px solid #ffffff80;border-radius:50%;background:transparent;color:#fff;display:grid;place-items:center;flex:0 0 48px}.operator-brand .operator-refresh[hidden]{display:none}.operator-brand .operator-refresh:hover{background:#ffffff24}.operator-brand .operator-refresh:focus-visible{outline:3px solid #fff;outline-offset:3px}.operator-refresh svg{width:26px;height:26px;pointer-events:none}';document.head.append(refreshStyle);
 document.querySelector('.operator-brand').append(refresh);home.before(historyStatus);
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
  return {version:1,owner,updated:Date.now(),requestId,editContext:window.operatorEditContext||null,step,clientId:client?.id_interno,selected:selected.map(s=>s.erp_id||s.id_interno||s.code),kind,loc,brand,model,paymentMode,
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
  writing=writing.catch(()=>{}).then(()=>disk('put',state.owner,snapshot)).then(()=>{if(owner===state.owner&&active){notice.textContent='Rascunho salvo neste aparelho.'}}).catch(()=>{notice.textContent=textSaved?'Texto salvo; não foi possível preservar os anexos. Mantenha a tela aberta.':'Não foi possível salvar o rascunho neste aparelho. Não feche a tela antes de enviar.'});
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
 async function removeDraft(key=owner){if(!key)return;storage.remove(PREFIX+key);await writing.catch(()=>{});try{await disk('delete',key)}catch(_){}}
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
   window.operatorEditContext=s.editContext||null;active=true;requestId=s.requestId;step=Math.max(1,Math.min(4,s.step||1));kind=s.kind||'Individual';loc=s.loc||'Base';brand=s.brand||'';model=s.model||'';paymentMode=s.paymentMode||'FATURADO';
   client=D.clients.find(c=>c.id_interno===s.clientId)||null;
   selected=(s.selected||[]).map(id=>D.services.find(v=>String(v.erp_id||v.id_interno||v.code)===String(id))).filter(Boolean);
   paymentParts=(s.paymentParts||[]).map(p=>({...p,proofReading:false,proofAttached:!!(p.proofDataUrl||p.proofFile)&&p.proofAttached}));nextPaymentPartId=Math.max(s.nextPaymentPartId||1,...paymentParts.map(p=>p.id+1));
   osOpenedAt=s.osOpenedAt?new Date(s.osOpenedAt):new Date();ensureOSOpenedAt();
   for(const [id,value] of Object.entries(s.fields||{})){const input=document.getElementById(id);if(input)input.value=value}
   if(window.driverAutofillGuard?.rememberCollected)window.driverAutofillGuard.rememberCollected();else window.driverAutofillGuard?.rememberIdentity();
   // Não reaproveita a identidade de outro perfil nem os dados de acesso.
   const chosen=document.getElementById('chosen');chosen.replaceChildren();chosen.classList.toggle('hidden',!client);if(client)chosen.append(el('b',clientDisplayName(client)));
   document.querySelectorAll('[data-kind]').forEach(b=>b.classList.toggle('on',b.dataset.kind===kind));document.querySelectorAll('[data-loc]').forEach(b=>b.classList.toggle('on',b.dataset.loc===loc));
   render();
   document.querySelectorAll('#pricerows .price').forEach(e=>{if(s.prices?.[e.dataset.code]!==undefined&&e.dataset.editable==='1')e.value=s.prices[e.dataset.code]});
   total();installFiles(record.files);show('flow');refreshOperatorRequirements();
   notice.textContent=s.editContext?'':'Preenchimento recuperado. Confira os dados e continue de onde parou.';
  }finally{restoring=false}
 }
 function statusInfo(o){return ({SINCRONIZADA_ERP:['Sincronizada no ERP','v9328-synced'],LIBERADA_ADMINISTRACAO:['Liberada pela administração','v9328-purple'],LIBERADA_AUTOMATICAMENTE:['Liberada automaticamente','approved'],REVISAO_ADMINISTRATIVA:['Pendente','pending'],PENDENTE:['Pendente','pending'],FALHA_SINCRONIZACAO:['Falha na sincronização','v9328-failure']})[o.status_conferencia]||['Pendente','pending']}
 function statusBadge(o){const [label,cls]=statusInfo(o),badge=el('span',label);badge.className='rev-badge '+cls;return badge}
 function paymentLabel(key){return (typeof D!=='undefined'?D.paymentConditions.find(p=>p.key===key)?.label:null)||String(key||'').replaceAll('_',' ')}
 function customerName(o){return nomeClienteOS(o,typeof D!=='undefined'?D.clients:[])}
 function vehicle(o){return [o.marca,o.modelo].filter(Boolean).join(' / ')||'Veículo não informado'}
 function summary(o){
  let dialog=document.getElementById('operatorOsSummary');if(dialog)dialog.remove();dialog=el('dialog');dialog.id='operatorOsSummary';dialog.className='operator-summary';dialog.setAttribute('aria-labelledby','operatorSummaryTitle');
  const header=el('header');header.className='operator-summary-header';const identity=el('div'),kicker=el('span','Resumo da vistoria'),title=el('h2',customerName(o));kicker.className='operator-order-label';title.id='operatorSummaryTitle';identity.append(kicker,title,statusBadge(o));
  const exit=el('button','×');exit.type='button';exit.className='operator-summary-close';exit.setAttribute('aria-label','Fechar resumo');exit.onclick=()=>dialog.close();header.append(identity,exit);dialog.append(header);
  const content=el('div');content.className='operator-summary-content';const car=el('section');car.className='operator-summary-vehicle';const plate=el('strong',o.placa||'—');plate.className='operator-order-plate';const plateLabel=el('span','Placa do veículo');plateLabel.className='operator-order-label';car.append(plateLabel,plate,el('p',vehicle(o)));content.append(car);
  const grid=el('dl');grid.className='operator-summary-grid';for(const [label,value] of [['Unidade',o.unidade_nome],['Vistoriador',o.vistoriador],['Enviada em',o.enviada_em?new Date(o.enviada_em).toLocaleString('pt-BR'):'—']]){const row=el('div');row.append(el('dt',label),el('dd',value||'—'));grid.append(row)}
  content.append(el('h3','Serviços'));for(const s of o.servicos||[]){const row=el('div');row.className='operator-summary-line';row.append(el('span',s.nome||'Serviço'),el('strong',money(s.valor_centavos)));content.append(row)}
  content.append(el('h3','Pagamento'));const mode=el('span',o.pagamento_os==='A_VISTA'?'À vista':'Faturado');mode.className='operator-summary-payment-mode';content.append(mode);
  for(const p of o.pagamentos||[]){const row=el('div');row.className='operator-summary-line';row.append(el('span',paymentLabel(p.forma)),el('strong',money(p.valor_centavos)));content.append(row)}
  const total=el('div');total.className='operator-summary-total';total.append(el('span','Total da vistoria'),el('strong',money(o.total_centavos)));content.insertBefore(total,content.children[1]);content.append(el('h3','Dados da vistoria'),grid);dialog.append(content);
  const footer=el('footer');footer.className='operator-summary-footer';footer.append(el('small','Referência: '+o.id_interno));const close=el('button','Fechar resumo');close.type='button';close.onclick=()=>dialog.close();footer.append(close);dialog.append(footer);document.body.append(dialog);dialog.showModal();
 }
 async function refreshHistory(){
  if(!authToken||!owner)return;const expected=owner;
  refresh.disabled=true;
  try{
   const response=await nativeFetch(API_BASE+'/api/minhas-os',{headers:{Authorization:'Bearer '+authToken},cache:'no-store'});
   if(response.status===404){historyStatus.textContent='Atualização do acompanhamento em preparação. Seus envios permanecem no servidor.';return}
   if(response.status===401){historyStatus.textContent='Entre novamente para atualizar. Seu rascunho está preservado.';return}
   const data=await response.json();if(!response.ok||!data.ok)throw Error();if(owner!==expected)return;
   const allRecords=data.registros||[],records=allRecords.filter(o=>o.status_conferencia!=='SINCRONIZADA_ERP');hist=records.map(o=>({...o,p:o.placa,c:customerName(o),pending:['PENDENTE','REVISAO_ADMINISTRATIVA'].includes(o.status_conferencia)}));
   home.replaceChildren();document.getElementById('pend').textContent=hist.filter(o=>o.pending).length;
   historyStatus.textContent=records.length?'':'Nenhuma vistoria aguardando acompanhamento. As sincronizadas podem ser consultadas no Relatório Diário.';
   if(records.length){const heading=el('div');heading.className='operator-history-heading';heading.append(el('h2','Vistorias em acompanhamento'),el('span',records.length+(records.length===1?' ordem':' ordens')));home.append(heading)}
   for(const o of records){
    const card=el('article');card.className='operator-order-card';card.dataset.os=o.id_interno;
    const top=el('div');top.className='operator-order-top';const date=el('time',o.enviada_em?new Date(o.enviada_em).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'');if(o.enviada_em)date.dateTime=o.enviada_em;top.append(statusBadge(o),date);card.append(top);
    const customer=el('h3',customerName(o));customer.className='operator-order-customer';card.append(customer);
    const car=el('div');car.className='operator-order-vehicle';const plate=el('strong',o.placa||'—');plate.className='operator-order-plate';const model=el('span',vehicle(o));model.className='operator-order-model';car.append(plate,model);card.append(car);
    const services=el('div');services.className='operator-order-services';const serviceLabel=el('span','Serviço'+((o.servicos?.length||0)>1?'s':''));serviceLabel.className='operator-order-label';services.append(serviceLabel);for(const s of o.servicos||[])services.append(el('p',s.nome||'Serviço'));card.append(services);
    const bottom=el('div');bottom.className='operator-order-bottom';const amount=el('div'),label=el('span','Total da vistoria'),value=el('strong',money(o.total_centavos));label.className='operator-order-label';value.className='operator-order-total';amount.append(label,value);const button=el('button','Ver resumo');button.type='button';button.className='operator-order-open';button.onclick=()=>summary(o);bottom.append(amount,button);if(o.pode_editar){const edit=el('button','Editar OS');edit.type='button';edit.className='operator-order-edit';edit.dataset.editOs=o.id;edit.setAttribute('aria-label','Editar OS '+o.id_interno);bottom.append(edit)}card.append(bottom);home.append(card);
   }
   if(requestId&&allRecords.some(o=>o.solicitacao_id===requestId)){active=false;await removeDraft();show('home');historyStatus.textContent='O envio anterior foi recebido. Não é necessário reenviá-lo; consulte o acompanhamento ou o Relatório Diário.'}
   return allRecords;
  }catch(_){historyStatus.textContent='Sem conexão para atualizar. A lista anterior e o rascunho foram preservados.'}finally{refresh.disabled=false}
 }
 refresh.onclick=async()=>{await checkpoint();await refreshHistory()};
 const authenticate=setAuthenticated;
 setAuthenticated=function(current,token){
  const nextOwner=[current.login,current.unidade_id,current.vistoriador_id].join('|');
  const previousOwner=owner||(user?[user.login,user.unidade_id,user.vistoriador_id].join('|'):null);
  if(previousOwner&&previousOwner!==nextOwner){window.operatorEditContext=null;active=false;files={};requestId=null;home.replaceChildren();client=null;selected=[];paymentParts=[];for(const id of fieldIds){const input=document.getElementById(id);if(input)input.value=''}window.driverAutofillGuard?.reset();document.querySelectorAll('input[type=file]').forEach(input=>{input.value=''})}
  owner=nextOwner;user=current;refresh.hidden=false;
  document.getElementById('loginUser').value=current.login||'';
  storage.put(AUTH,{token,user:current,until:Date.now()+12*60*60*1000});
  const result=authenticate.apply(this,arguments);
  Promise.resolve(result).then(async()=>{const record=await saved();if(record&&!active)requestId=record.state.requestId;const records=await refreshHistory();if(record&&!active){if(record.state.editContext){const context=record.state.editContext,received=records?.some(o=>String(o.id)===String(context.osId)&&o.ultima_edicao_operador_id===context.requestId);if(received){await removeDraft();window.operatorEditContext=null;notice.textContent='A edição anterior foi salva. Não é necessário reenviá-la.'}else await restoreDraft(record)}else if(!records?.some(o=>o.solicitacao_id===record.state.requestId))await restoreDraft(record)}}).catch(()=>{historyStatus.textContent='Não foi possível carregar os cadastros. O rascunho está preservado; tente novamente com conexão.'});
  return result;
 };
 const newOrder=document.getElementById('new').onclick;
 document.getElementById('new').onclick=async function(){
  const existing=await saved();if(existing&&!confirm('Há uma OS em preenchimento. Deseja descartar o rascunho e começar outra?'))return restoreDraft(existing);
  active=false;window.operatorEditContext=null;await removeDraft();files={};requestId=crypto.randomUUID?.()||'os_'+Date.now()+'_'+Math.random().toString(36).slice(2);document.getElementById('clientos').value='';await newOrder.apply(this,arguments);
  active=!document.getElementById('flow').classList.contains('hidden');if(active)await checkpoint();
 };
 const build=buildOSPayload;
 buildOSPayload=function(...args){const payload=build.apply(this,args);payload.solicitacao_id=requestId;return payload};
 window.fetch=async function(resource,options){
  const sendingOwner=owner,sendingId=requestId;
  const response=await nativeFetch(resource,options);const path=new URL(typeof resource==='string'?resource:resource.url,location.href).pathname;
  if(['/api/os','/api/minhas-os/editar'].includes(path)&&options?.method==='POST'&&response.ok){const data=await response.clone().json();if(data.ok&&owner===sendingOwner&&requestId===sendingId){active=false;await removeDraft(sendingOwner);files={};requestId=null;window.operatorEditContext=null;setTimeout(refreshHistory,0)}}
  if(response.status===401&&path.startsWith('/api/')&&!['/api/login','/api/logout'].includes(path)){
   await checkpoint();active=false;storage.remove(AUTH);show('config');document.getElementById('loginMessage').textContent='Acesso expirado. Seu preenchimento foi preservado; entre novamente para continuar.';
  }
  return response;
 };
 document.addEventListener('change',e=>{const input=e.target;if(input instanceof HTMLInputElement&&input.type==='file'&&input.files?.[0])files[input.id]=input.files[0];schedule()},true);
 document.addEventListener('input',schedule,true);document.addEventListener('click',()=>{setTimeout(schedule,0)},true);
 document.addEventListener('click',e=>{if(e.target.closest('#who button')){checkpoint();storage.remove(AUTH);active=false;owner=null;home.replaceChildren();refresh.hidden=true}},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint();else if(!active)refreshHistory()});
 window.addEventListener('pagehide',checkpoint);window.addEventListener('online',refreshHistory);
 const renderBase=render;render=function(...args){const result=renderBase.apply(this,args);schedule();return result};
 const readProof=readPaymentProof;readPaymentProof=async function(...args){await checkpoint();try{return await readProof.apply(this,args)}finally{await checkpoint()}};
 window.operatorContinuity={checkpoint,refreshHistory,summary,
  async beginEdit(state,context){const record=await saved();if(record&&!confirm('Há um preenchimento em andamento. Deseja descartá-lo e editar esta OS?')){await restoreDraft(record);return false}active=false;await removeDraft();files={};document.querySelectorAll('input[type=file]').forEach(i=>i.value='');await restoreDraft({state:{...state,owner,requestId:context.requestId,editContext:context},files:{}});await checkpoint();return true},
  async cancelEdit(){active=false;window.operatorEditContext=null;await removeDraft();files={};requestId=null;show('home');await refreshHistory()}
 };
 const access=storage.get(AUTH);
 if(access?.token&&access.until>Date.now()){
  document.getElementById('loginMessage').textContent='Recuperando acesso...';
  nativeFetch(API_BASE+'/api/sessao',{headers:{Authorization:'Bearer '+access.token},cache:'no-store'}).then(async response=>{
   if(response.status===401){storage.remove(AUTH);document.getElementById('loginMessage').textContent='Entre novamente. O rascunho será recuperado após o login.';return}
   if(!response.ok)throw Error();const data=await response.json();if(data.ok)setAuthenticated(data.usuario,access.token);
  }).catch(()=>{document.getElementById('loginMessage').textContent='Sem conexão para recuperar o acesso. Seu rascunho permanece salvo; tente novamente ao reconectar.'});
 }
})();
