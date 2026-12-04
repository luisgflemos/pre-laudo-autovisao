const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),seen=new Set();
function asset(file){
 assert(file.startsWith(root+path.sep),'Dependency outside application: '+file);
 assert(fs.existsSync(file),'Missing stylesheet dependency: '+path.relative(root,file));
 if(seen.has(file))return;seen.add(file);
 if(path.extname(file)!=='.css')return;
 const css=fs.readFileSync(file,'utf8');
 for(const match of css.matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/g)){
  const url=match[1];if(/^(?:https?:|data:|#)/.test(url))continue;
  asset(path.resolve(path.dirname(file),url.split(/[?#]/)[0]));
 }
}
for(const page of ['Pre_Laudo_Auto_Visao_v370_Precos_ERP.html','Camada_Intermediaria_v9346_Precos_ERP.html']){
 const html=fs.readFileSync(path.join(root,page),'utf8');
 for(const tag of html.matchAll(/<link\b[^>]*>/g)){
  if(!/rel=["']stylesheet["']/.test(tag[0]))continue;
  const href=tag[0].match(/href=["']([^"']+)/)?.[1];
  if(href&&!/^https?:/.test(href))asset(path.resolve(root,href));
 }
}
console.log('PASS: stylesheet imports, fonts and local visual dependencies are included ('+seen.size+' assets).');
