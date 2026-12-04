const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const document={activeElement:null,handlers:{},addEventListener(type,fn){this.handlers[type]=fn}};
const fields={};
for(const id of ['driver','cpf','email','phone'])fields[id]={id,value:'',handlers:{},matches(){return !!this.autofilled},addEventListener(type,fn){this.handlers[type]=fn}};
document.getElementById=id=>fields[id];const window={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../condutor_preenchimento_v1.js'),'utf8'),{document,window,Map});
const guard=window.driverAutofillGuard;
function focus(id){if(document.activeElement)document.activeElement.handlers.blur();document.activeElement=fields[id];fields[id].handlers.focus()}
function type(id,value){focus(id);fields[id].value=value;fields[id].handlers.input()}

fields.driver.value='CONDUTOR DO DOCUMENTO';fields.cpf.value='529.982.247-25';guard.rememberIdentity();
type('phone','(11) 90000-0000');focus('email');
fields.email.value='perfil@example.com';fields.driver.value='PERFIL DO NAVEGADOR';fields.phone.value='(11) 98888-8888';
fields.driver.autofilled=true;fields.email.autofilled=true;fields.phone.autofilled=true;
fields.email.handlers.input();fields.driver.handlers.change();fields.phone.handlers.input();
assert.equal(fields.driver.value,'CONDUTOR DO DOCUMENTO');assert.equal(fields.cpf.value,'529.982.247-25');assert.equal(fields.phone.value,'(11) 90000-0000');assert.equal(fields.email.value,'perfil@example.com');
assert(fields.driver.readOnly&&fields.phone.readOnly);assert(!fields.email.readOnly);

fields.driver.autofilled=false;type('driver','CONDUTOR CORRIGIDO MANUALMENTE');
fields.cpf.autofilled=false;type('cpf','123.456.789-09');
fields.phone.autofilled=false;type('phone','(11) 97777-7777');
fields.email.autofilled=false;type('email','digitado@example.com');
guard.restore();assert.equal(fields.driver.value,'CONDUTOR CORRIGIDO MANUALMENTE');assert.equal(fields.cpf.value,'123.456.789-09');assert.equal(fields.phone.value,'(11) 97777-7777');
fields.driver.value='PREENCHIMENTO SEM EVENTO';guard.restore();assert.equal(fields.driver.value,'CONDUTOR CORRIGIDO MANUALMENTE');
focus('driver');fields.driver.value='AUTOFILL NO CAMPO FOCADO';fields.driver.autofilled=true;fields.driver.handlers.input();assert.equal(fields.driver.value,'CONDUTOR CORRIGIDO MANUALMENTE');

// A second CNH replaces the first identity, and a new OS starts empty.
fields.driver.value='NOVO CONDUTOR';fields.cpf.value='529.982.247-25';guard.rememberIdentity();focus('email');guard.restore();assert.equal(fields.driver.value,'NOVO CONDUTOR');
guard.reset();assert(Object.values(fields).every(f=>f.value===''));guard.restore();assert.equal(fields.driver.value,'');
assert(Object.values(fields).every(f=>f.autocomplete==='off'));
console.log('PASS: email autofill preserves CNH/contact fields, manual editing and paste remain allowed, silent changes are restored and a new OS starts empty.');
