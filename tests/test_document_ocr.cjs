// Run with: node tests/test_document_ocr.cjs
// Synthetic documents only. No API, production database, or personal documents.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'../Pre_Laudo_Versao_Vistoriador.html'),'utf8');
const code=html.slice(html.indexOf('function cpfValid('),html.indexOf("['#crlvcam','#crlvfile']"));
const cpf='52998224725'; // Public example used only as synthetic checksum fixture.
function fixture(){
 const els={},responses=[];let creates=0,terminates=0,reads=0,whitelist='';
 const canvas=()=>({width:100,height:100,getContext:()=>({drawImage(){}}),toDataURL:()=>''});
 const element=()=>({value:'',innerHTML:'',textContent:'',style:{},classList:{remove(){},add(){}},appendChild(){},querySelector:()=>null});
 for(const id of ['cnhstatus','crlvstatus','driver','cpf','plate','brandModel','brandq','modelq','cnhpreview','ocrprog','crlvprog'])els['#'+id]=element();
 const page={getViewport:()=>({width:100,height:100}),render:()=>({promise:Promise.resolve()}),getTextContent:async()=>({items:[]})};
 const context={performance,console,window:{addEventListener(){}},document:{querySelector:s=>els[s],createElement:tag=>tag==='canvas'?canvas():element()},
  setTimeout:()=>1,clearTimeout(){},createImageBitmap:async()=>({width:100,height:100}),
  Tesseract:{createWorker:async()=>{
   creates++;return {setParameters:async p=>{whitelist=p.tessedit_char_whitelist},terminate:async()=>{terminates++},recognize:async()=>{
    reads++;const response=responses.shift();if(response instanceof Error)throw response;
    return {data:typeof response==='function'?await response():{text:response||''}};
   }};
  }}
 };
 context.$=s=>els[s];context.window.pdfjsLib={getDocument:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>page})})};
 vm.createContext(context);vm.runInContext(code,context);
 // Geometry is covered by the real-browser benchmark; these tests exercise the
 // queue, fallback decisions, validated values, errors and text-only PDF route.
 context.detectDigitalCnhFront=canvas;context.cnhFixedRois=()=>({name:canvas(),cpf:canvas()});context.enhanceCanvas=x=>x;context.cropRel=canvas;
 return {ctx:context,els,responses,page,stats:()=>({creates,terminates,reads,whitelist})};
}
const pdf={type:'application/pdf',arrayBuffer:async()=>new ArrayBuffer(0)};
const image={type:'image/png'};
(async()=>{
 // A merged label line must stop at the adjacent first-license field.
 let geometry=fixture();
 const photoAnchor=geometry.ctx.findNameAnchor({lines:[{text:'NOME E SOBRENOME 1 HABILITACAO',bbox:{x0:100,y0:100,x1:650,y1:112}}],words:[{text:'HABILITACAO',bbox:{x0:600,y0:101,x1:650,y1:113}}]});
 assert.equal(photoAnchor.fieldRight,590.4);
 assert.equal(geometry.ctx.extractPhysicalCnhName('NOME E SOBRENOME\nCONDUTOR DE TESTE\nFILIACAO\nPARENTE DE TESTE'),'CONDUTOR DE TESTE');
 const raw={width:900,height:1600},enhanced={width:900,height:1600,cnhOriginal:raw};let draw;
 geometry.ctx.document.createElement=()=>({getContext:()=>({fillRect(){},drawImage(...args){draw=args}})});
 assert(geometry.ctx.cnhCpfRoiFromName(enhanced,photoAnchor));
 assert.equal(draw[0],raw,'targeted CPF uses original pixels without applying contrast twice');
 assert.equal(geometry.ctx.cnhCpfRoiFromName(raw,{x0:100,y0:100,y1:112}),null,'no guessed CPF crop without the adjacent official label');
 // Different digital-PDF margins shift the name box: locate its bottom border
 // instead of clipping letters with one calibrated vertical position.
 for(const border of [210,225]){
   const pixels=new Uint8ClampedArray(1000*700*4).fill(255);
   for(let x=220;x<770;x++){const i=(border*1000+x)*4;pixels[i]=pixels[i+1]=pixels[i+2]=0}
   const card={width:1000,height:700,getContext:()=>({getImageData:()=>({data:pixels})})};let crop;
   geometry.ctx.cropCanvas=(...args)=>{crop=args;return {}};
   geometry.ctx.cnhPdfNameRoi(card);
   assert.equal(crop[2],border-700*.045);
   assert.equal(crop[4],700*.038);
   assert.equal(crop[6],false,'PDF name retains original pixels');
 }
 let f=fixture();f.responses.push('CONDUTOR DE TESTE',cpf);
 await f.ctx.runCnhOCR(pdf);
 assert.equal(f.els['#driver'].value,'CONDUTOR DE TESTE');assert.equal(f.els['#cpf'].value.replace(/\D/g,''),cpf);
 assert.equal(f.stats().reads,2,'complete targeted fields skip expensive full-page OCR');
 f.responses.push('PLACA ABC1D23\nMARCA / MODELO\nFIAT/UNO');await f.ctx.runCrlvOCR(image);
 assert.equal(f.els['#plate'].value,'ABC1D23');assert.equal(f.els['#brandModel'].value,'FIAT/UNO');
 assert.equal(f.stats().creates,1,'CNH and CRLV reuse one worker');assert.equal(f.stats().whitelist,'','CRLV must not inherit the CPF whitelist');

 f=fixture();f.responses.push('', '', 'CONDUTOR<<DE<TESTE\n'+cpf);
 await f.ctx.runCnhOCR(pdf);assert.equal(f.els['#driver'].value,'CONDUTOR DE TESTE');assert.equal(f.stats().reads,3,'partial targeted read falls back to the full card');
 f=fixture();f.responses.push('', '', '', 'CONDUTOR<<DE<TESTE\n'+cpf);
 await f.ctx.runCnhOCR(pdf);assert.equal(f.els['#driver'].value,'CONDUTOR DE TESTE');assert.equal(f.stats().reads,4,'unresolved card retains full-page fallback');

 f=fixture();f.responses.push('CONDUTOR DE TESTE','00000000000','','');
 await f.ctx.runCnhOCR(pdf);assert(!f.els['#cnhstatus'].innerHTML.includes('LEITURA CONCLUÍDA'),'invalid CPF cannot be marked as a successful read');
 assert.equal(f.ctx.extractCpfAggressive('15/08/2022 15/08/2032'),'','dates must not be combined into a checksum-valid CPF');
 assert.equal(f.ctx.extractCpfAggressive('529.982.247-25'),cpf);
 assert.equal(f.ctx.extractCpfAggressive('1529982247259'),'','do not take a CPF substring from a longer document number');
 const anchor={x0:100,y0:100,x1:400,y1:120};
 assert.equal(f.ctx.nameFromAnchoredData({lines:[{text:'[ CONDUTOR DE TESTE ) [ 20/09/2006 )',confidence:92,bbox:{x0:95,y0:121,x1:800,y1:150}}]},anchor),'CONDUTOR DE TESTE');
 assert.equal(f.ctx.nameFromAnchoredData({lines:[{text:'NOME DO PAI',confidence:95,bbox:{x0:100,y0:500,x1:400,y1:520}}]},anchor),'','do not read a parent as the driver');

 // Camera files first use a bounded preview. An uncertain preview must fall
 // back to the larger image, rather than accept a plausible but wrong name.
 const photoData=(name,confidence)=>({text:'NOME E SOBRENOME\n'+name+'\nCPF\n'+cpf,lines:[
  {text:'NOME E SOBRENOME',confidence:95,bbox:anchor},
  {text:name,confidence,bbox:{x0:100,y0:125,x1:450,y1:150}}
 ]});
 f=fixture();f.ctx.createImageBitmap=async()=>({width:3000,height:4000});
 f.responses.push(()=>photoData('CONDUTOR DE TESTE',95));await f.ctx.runCnhOCR(image);
 assert.equal(f.els['#driver'].value,'CONDUTOR DE TESTE');assert.equal(f.stats().reads,1);
 f=fixture();f.ctx.createImageBitmap=async()=>({width:3000,height:4000});
 f.responses.push(()=>photoData('CONDUTOR INCERTO',70),()=>photoData('CONDUTOR DE TESTE',95));await f.ctx.runCnhOCR(image);
 assert.equal(f.els['#driver'].value,'CONDUTOR DE TESTE');assert.equal(f.stats().reads,2,'uncertain preview uses the higher-resolution fallback');

 f=fixture();f.page.getTextContent=async()=>({items:['NOME','CONDUTOR DE TESTE','CPF',cpf].map(str=>({str}))});
 await f.ctx.runCnhOCR(pdf);assert.equal(f.stats().creates,0,'native PDF text does not initialize OCR');assert.equal(f.els['#driver'].value,'CONDUTOR DE TESTE');
 f.page.getTextContent=async()=>({items:['PLACA','ABC1D23','MARCA / MODELO','FIAT/UNO'].map(str=>({str}))});
 await f.ctx.runCrlvOCR(pdf);assert.equal(f.stats().creates,0);assert.equal(f.els['#plate'].value,'ABC1D23');

 // All labels precede all values in some digital PDFs. Column and vertical
 // positions, rather than stream order, must determine the right vehicle.
 const block=(str,x,y,height=6)=>({str,transform:[height,0,0,height,x,y],height});
 const unordered=[block('PLACA',30,720),block('MARCA / MODELO / VERSÃO',30,564),block('PLACA ANTERIOR / UF',30,490),
  block('ZZZ9Z99',320,707),block('ABC1D23',30,707,10),block('FIAT/UNO',30,541,10),block('DEF4G56',30,477,10)];
 f=fixture();f.page.getTextContent=async()=>({items:unordered});await f.ctx.runCrlvOCR(pdf);
 assert.equal(f.stats().creates,0);assert.equal(f.els['#plate'].value,'ABC1D23');assert.equal(f.els['#brandModel'].value,'FIAT/UNO');
 const split=[block('MARCA / MODELO',30,564),block('FIAT/',30,541,10),block('UNO',60,541,10)];
 assert.equal(f.ctx.extractCrlvPdfFields(split).brandModel,'FIAT/ UNO');
 assert.equal(f.ctx.extractCrlvPdfFields([]).plate,'');
 assert.equal(f.ctx.extractCrlvFields('TEXTO DO DOCUMENTO\nAOS2015').plate,'','an unrelated word cannot become a plate');
 assert.equal(f.ctx.extractCrlvFields('PLACA ANTERIOR / UF\nABC1D23/SP').plate,'','do not use the previous plate as the current plate');
 assert.equal(f.ctx.validCrlvBrandModel('PLACA ANTERIOR / UF'),false);assert.equal(f.ctx.validCrlvBrandModel('CHASSI'),false);

 f=fixture();f.page.getTextContent=async()=>({items:[block('PLACA',30,720),block('ABC1D23',30,707,10)]});
 f.responses.push('MARCA / MODELO\nFIAT/UNO');await f.ctx.runCrlvOCR(pdf);
 assert.equal(f.els['#plate'].value,'ABC1D23');assert.equal(f.els['#brandModel'].value,'FIAT/UNO');assert.equal(f.stats().reads,1,'partial native PDF retains OCR fallback');

 f=fixture();f.responses.push(new Error('synthetic OCR failure'));
 await f.ctx.runCnhOCR(pdf);assert(f.els['#cnhstatus'].innerHTML.includes('NÃO FOI POSSÍVEL'));assert.equal(f.stats().terminates,1);
 f.responses.push('CONDUTOR DE TESTE',cpf);await f.ctx.runCnhOCR(pdf);assert.equal(f.stats().creates,2,'failed worker is replaced on retry');assert.equal(f.els['#driver'].value,'CONDUTOR DE TESTE');

 f=fixture();let release,started;const entered=new Promise(r=>started=r),gate=new Promise(r=>release=r);
 f.responses.push(async()=>{started();await gate;return {text:'CONDUTOR ANTIGO'}},cpf,'CONDUTOR ATUAL',cpf);
 const old=f.ctx.runCnhOCR(pdf);await entered;
 const fresh=f.ctx.runCnhOCR(pdf);release();await old;
 assert.equal(f.els['#driver'].value,'','replaced file cannot fill stale data');await fresh;
 assert.equal(f.els['#driver'].value,'CONDUTOR ATUAL');assert.equal(f.stats().creates,1);

 f=fixture();const a=f.ctx.runCnhOCR(pdf),b=f.ctx.runCrlvOCR(image);
 f.responses.push('CONDUTOR DE TESTE',cpf,'PLACA ABC1D23\nMARCA / MODELO\nFIAT/UNO');await Promise.all([a,b]);
 assert.equal(f.els['#driver'].value,'CONDUTOR DE TESTE');assert.equal(f.els['#plate'].value,'ABC1D23');assert.equal(f.stats().creates,1);
 console.log('PASS: CNH/CRLV, targeted read, fallbacks, invalid CPF, native PDF, worker reuse, error recovery and concurrent file replacement.');
})().catch(e=>{console.error(e);process.exitCode=1});
