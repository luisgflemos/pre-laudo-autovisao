/* Dados da OS pertencem ao condutor, não ao perfil pessoal do navegador. */
(function(){
  const ids=['driver','cpf','email','phone'];
  const fields=ids.map(id=>document.getElementById(id)).filter(Boolean);
  const accepted=new Map(fields.map(field=>[field.id,field.value]));
  function autofilled(field){
    for(const selector of [':autofill',':-webkit-autofill']){
      try{if(field.matches(selector))return true}catch(_){}
    }
    return false;
  }
  function restore(except){
    for(const field of fields){
      if(field!==except&&field.value!==accepted.get(field.id))field.value=accepted.get(field.id);
    }
  }
  function rememberIdentity(){
    for(const id of ['driver','cpf']){
      const field=document.getElementById(id);if(field)accepted.set(id,field.value);
    }
  }
  function reset(){
    for(const field of fields){accepted.set(field.id,'');field.value='';field.readOnly=field!==document.activeElement}
  }
  for(const field of fields){
    field.autocomplete='off';
    field.readOnly=field!==document.activeElement;
    // Unlock before focus so the on-screen keyboard opens on phones as usual.
    const unlock=()=>{restore();field.readOnly=false};
    field.addEventListener('pointerdown',unlock);
    field.addEventListener('touchstart',unlock,{passive:true});
    field.addEventListener('focus',unlock);
    field.addEventListener('blur',()=>{restore();field.readOnly=true});
    const changed=()=>{
      const focused=document.activeElement===field;
      // An email suggestion may fill the selected email, but must never replace
      // identity/contact fields elsewhere in the form.
      if(focused&&(!autofilled(field)||field.id==='email'))accepted.set(field.id,field.value);
      else field.value=accepted.get(field.id);
      restore(field);
    };
    field.addEventListener('input',changed);
    field.addEventListener('change',changed);
  }
  // Also cover browsers/extensions which change values without input events.
  document.addEventListener('click',()=>restore(document.activeElement),true);
  function rememberCollected(){for(const field of fields)accepted.set(field.id,field.value)}
  window.driverAutofillGuard={rememberIdentity,rememberCollected,reset,restore:()=>restore()};
})();
