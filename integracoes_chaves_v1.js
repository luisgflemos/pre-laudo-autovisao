/* Administração — Integração IA: cadastro da chave usada na leitura de comprovantes (Vision).
   A chave é enviada ao servidor e nunca volta inteira para a tela. */
(function(){
  const PAGINAS={'Integração IA':'vision'};
  const el=(tag,props,...kids)=>{const n=document.createElement(tag);Object.assign(n,props||{});kids.forEach(k=>n.append(k));return n};
  function campo(id,rotulo,input){return el('div',{className:'user-field'},el('label',{htmlFor:id,textContent:rotulo}),input)}
  function montar(nome){
    const sec=document.querySelector('section.page[data-integracao="'+nome+'"]');if(!sec||sec.dataset.pronto)return sec;
    const vision=nome==='vision';
    const estado=el('div',{className:'integ-status',id:'integ-status-'+nome});
    const chave=el('input',{id:'integ-chave-'+nome,type:'password',autocomplete:'new-password',spellcheck:false,placeholder:'Cole a chave aqui'});
    const modelo=el('input',{id:'integ-modelo-'+nome,type:'text',autocomplete:'off',spellcheck:false,placeholder:vision?'gpt-5.5':'Ex.: nome do modelo'});
    const campos=el('div',{className:'user-grid'});
    let provedor=null;
    if(!vision){provedor=el('select',{id:'integ-provedor-'+nome});['','OpenAI','Anthropic (Claude)','Google (Gemini)','Outro'].forEach(v=>provedor.append(el('option',{value:v,textContent:v||'Selecione o provedor'})));campos.append(campo(provedor.id,'Provedor',provedor))}
    campos.append(campo(chave.id,'Chave de API',chave),campo(modelo.id,'Modelo',modelo));
    const msg=el('div',{className:'feedback',role:'status'});
    const salvar=el('button',{type:'submit',className:'primary',textContent:'Salvar chave'});
    const remover=el('button',{type:'button',className:'secondary',textContent:'Remover chave'});
    const acoes=el('div',{className:'integ-actions'},remover);
    let testar=null;
    if(vision){testar=el('button',{type:'button',className:'secondary',textContent:'Testar conexão'});acoes.append(testar)}
    acoes.append(salvar);
    const form=el('form',{className:'integ-form'},campos,el('small',{className:'integ-help',textContent:'Deixe o campo da chave vazio para manter a chave atual e alterar só o modelo.'}),acoes,msg);
    const aviso=(texto,tipo)=>{msg.textContent=texto;msg.className='feedback'+(tipo?' '+tipo:'')};
    const ocupar=on=>[salvar,remover,testar].forEach(b=>{if(b)b.disabled=on});
    async function enviar(caminho,corpo){const r=await fetch(API+caminho,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(corpo)});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.erro||'Erro de comunicação');return d}
    form.addEventListener('submit',async e=>{e.preventDefault();ocupar(true);aviso('Salvando...');
      try{await enviar('/api/admin/integracoes',{integracao:nome,chave:chave.value,modelo:modelo.value,provedor:provedor?provedor.value:''});chave.value='';await carregar(nome);aviso('Configuração salva.','ok')}
      catch(err){aviso(err.message,'error')}finally{ocupar(false)}});
    remover.addEventListener('click',async()=>{if(!confirm('Remover a chave cadastrada no painel?'))return;ocupar(true);
      try{await enviar('/api/admin/integracoes/remover',{integracao:nome});await carregar(nome);aviso('Chave removida do painel.','ok')}
      catch(err){aviso(err.message,'error')}finally{ocupar(false)}});
    if(testar)testar.addEventListener('click',async()=>{ocupar(true);aviso('Testando a chave em uso...');
      try{const d=await enviar('/api/admin/integracoes/testar',{integracao:nome});aviso('Conexão confirmada. Modelo '+d.modelo+' disponível.','ok')}
      catch(err){aviso(err.message,'error')}finally{ocupar(false)}});
    sec.querySelector('.integ-mount').append(estado,form);sec.dataset.pronto='1';return sec;
  }
  async function carregar(nome){
    montar(nome);const estado=document.getElementById('integ-status-'+nome);if(!estado)return;
    try{
      const r=await fetch(API+'/api/admin/integracoes');const d=await r.json();if(!r.ok||!d.ok)throw Error(d.erro||'Erro de comunicação');
      const i=d.integracoes[nome];estado.replaceChildren();
      const tag=el('span',{className:'tag '+(i.configurada?'on':'off'),textContent:i.configurada?'Chave configurada':'Sem chave'});
      const partes=[];
      if(i.configurada){partes.push(i.final_chave?'final ••••'+i.final_chave:'chave cadastrada');partes.push(i.origem==='painel'?'cadastrada neste painel'+(i.operador?' por '+i.operador:''):'vinda da configuração do servidor')}
      if(i.modelo)partes.push('modelo '+i.modelo);
      estado.append(tag,el('span',{className:'integ-detail',textContent:partes.join(' · ')}));
      const modelo=document.getElementById('integ-modelo-'+nome);if(modelo&&!modelo.value)modelo.value=i.modelo||'';
      const provedor=document.getElementById('integ-provedor-'+nome);if(provedor&&!provedor.value&&i.provedor)provedor.value=i.provedor;
    }catch(err){estado.replaceChildren(el('span',{className:'tag off',textContent:'Não foi possível consultar'}),el('span',{className:'integ-detail',textContent:err.message}))}
  }
  document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button.nav');if(b&&PAGINAS[b.dataset.page])carregar(PAGINAS[b.dataset.page]);if(b&&b.dataset.page==='Integração ERP')carregarErp()});

  /* Cadastro único: Consolidadora para cargas e APIs exclusivas por unidade. */
  let erp=null;
  function montarErp(){
    if(erp)return erp;
    const page=document.querySelector('section.page[data-name="Integração ERP"]');if(!page)return null;
    const empresa=el('select',{id:'erp-acesso-empresa'}),usuario=el('input',{id:'erp-acesso-usuario',autocomplete:'off',spellcheck:false}),senha=el('input',{id:'erp-acesso-senha',type:'password',autocomplete:'new-password',placeholder:'Senha da API'});
    const estado=el('div',{className:'integ-status'}),msg=el('div',{className:'feedback',role:'status'}),salvar=el('button',{type:'submit',className:'primary',textContent:'Salvar acesso'}),remover=el('button',{type:'button',className:'secondary',textContent:'Remover acesso da Consolidadora'});
    const rows=el('tbody',{id:'erp-acessos-rows'}),table=el('table',{className:'erp-access-table'}),head=el('tr');
    ['Empresa / unidade','Finalidade','Usuário / chave da API','Senha','Situação','Ações'].forEach(t=>head.append(el('th',{scope:'col',textContent:t})));table.append(el('thead',{},head),rows);
    const scroll=el('div',{className:'erp-access-scroll'},table);
    const form=el('form',{className:'integ-form'},el('div',{className:'user-grid'},campo(empresa.id,'Empresa / unidade',empresa),campo(usuario.id,'Usuário / chave da API',usuario),campo(senha.id,'Senha da API',senha)),el('small',{className:'integ-help',textContent:'O nome vem do cadastro da unidade. Deixe a senha vazia para manter a atual. As senhas já cadastradas não são exibidas.'}),el('div',{className:'integ-actions'},remover,salvar),msg);
    const card=el('article',{className:'erp-acesso-card',id:'erpAcessosUnificados'},el('h3',{textContent:'Acessos à API do ERP'}),el('p',{textContent:'Consolidadora: origem de todos os cadastros e cargas. Unidades: gravação das ordens conforme a unidade vinculada ao vistoriador.'}),estado,form,el('h4',{textContent:'Integrações configuradas'}),scroll);
    const style=el('style',{textContent:'.erp-access-scroll{overflow-x:auto;margin-top:16px}.erp-access-table{width:100%;border-collapse:collapse;text-align:left;font-size:14px}.erp-access-table th{background:#F6F4F5;color:#656565}.erp-access-table th,.erp-access-table td{padding:14px 12px;border-bottom:1px solid #DED8DC;vertical-align:middle}.erp-access-table td:first-child{font-weight:800}.erp-access-table button{width:auto;min-height:40px}.erp-access-table .erp-api-user{overflow-wrap:anywhere}.erp-acesso-card .integ-status{margin:16px 0}'});card.append(style);
    const titulo=page.querySelector('h1');if(titulo)titulo.after(card);else page.prepend(card);
    erp={empresa,usuario,senha,estado,rows,msg,salvar,remover,acessos:[],unidades:[],global:null};
    empresa.onchange=()=>selecionarErp();
    form.onsubmit=async e=>{e.preventDefault();const unit=empresa.value;if(!unit)return;ocuparErp(true);msg.textContent=unit==='consolidadora'?'Salvando acesso da Consolidadora...':'Validando o acesso exclusivo à unidade...';try{
      await fetchJSON(unit==='consolidadora'?'/api/admin/erp/acesso':'/api/admin/erp/saidas/acesso',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...(unit==='consolidadora'?{}:{unidade_id:unit}),usuario:usuario.value,senha:senha.value})});senha.value='';await carregarErp();document.dispatchEvent(new Event('erp-acessos-atualizados'));msg.textContent=unit==='consolidadora'?'Acesso da Consolidadora salvo.':'API validada e salva para a unidade.';
    }catch(err){msg.textContent=err.message}finally{ocuparErp(false)}};
    remover.onclick=async()=>{if(empresa.value!=='consolidadora'||!confirm('Remover o acesso da Consolidadora cadastrado no painel? As cargas dependem deste acesso.'))return;ocuparErp(true);try{await fetchJSON('/api/admin/erp/acesso/remover',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});senha.value='';await carregarErp();msg.textContent='Acesso da Consolidadora removido do painel.'}catch(err){msg.textContent=err.message}finally{ocuparErp(false)}};
    return erp;
  }
  function ocuparErp(on){[erp.empresa,erp.usuario,erp.senha,erp.salvar,erp.remover,...erp.rows.querySelectorAll('button')].forEach(n=>n.disabled=on)}
  function selecionarErp(){
    const ui=erp,global=ui.empresa.value==='consolidadora',a=global?ui.global:ui.acessos.find(a=>String(a.unidade_id)===ui.empresa.value);
    ui.usuario.value=a?.usuario||'';ui.senha.value='';ui.remover.hidden=!global;ui.salvar.textContent=global?'Salvar acesso da Consolidadora':'Validar e salvar API da unidade';
    ui.estado.replaceChildren(el('span',{className:'tag '+((global?a?.configurado:!!a)?'on':'off'),textContent:(global?a?.configurado:!!a)?'Acesso configurado':'Sem acesso configurado'}),el('span',{textContent:global?'Consolidadora · todos os cadastros e cargas':'Unidade · gravação exclusiva das suas ordens'}));
  }
  async function carregarErp(){
    const ui=montarErp();if(!ui||typeof adminToken==='undefined'||!adminToken)return;
    try{
      const [g,d]=await Promise.all([fetchJSON('/api/admin/erp/acesso'),fetchJSON('/api/admin/erp/saidas')]);ui.global=g.acesso;ui.acessos=d.acessos||[];ui.unidades=d.unidades||[];
      const selected=ui.empresa.value||'consolidadora';ui.empresa.replaceChildren(el('option',{value:'consolidadora',textContent:'Consolidadora'}),...ui.unidades.map(u=>el('option',{value:String(u.id),textContent:u.nome})));ui.empresa.value=selected;if(!ui.empresa.value)ui.empresa.value='consolidadora';selecionarErp();ui.rows.replaceChildren();
      const configured=[];if(g.acesso.configurado)configured.push({id:'consolidadora',nome:'Consolidadora',finalidade:'Cadastros e cargas',...g.acesso});
      for(const a of ui.acessos){const unit=ui.unidades.find(u=>String(u.id)===String(a.unidade_id));configured.push({...a,id:String(a.unidade_id),nome:unit?.nome||'Unidade '+a.unidade_id,finalidade:'Gravação de ordens'})}
      for(const a of configured){const row=el('tr');for(const text of [a.nome,a.finalidade,a.usuario,'••••••••','Configurada'])row.append(el('td',{textContent:text}));row.children[2].className='erp-api-user';const edit=el('button',{type:'button',className:'secondary',textContent:'Editar',ariaLabel:'Editar acesso '+a.nome});edit.onclick=()=>{ui.empresa.value=a.id;selecionarErp();ui.usuario.focus()};row.append(el('td',{},edit));ui.rows.append(row)}
      if(!configured.length)ui.rows.append(el('tr',{},el('td',{colSpan:6,textContent:'Nenhuma integração configurada. Selecione a Consolidadora ou uma unidade para cadastrar.'})));
    }catch(err){ui.msg.textContent='Não foi possível consultar os acessos: '+err.message}
  }
})();
