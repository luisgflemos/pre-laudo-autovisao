/* Decodifica fotos em tamanho limitado antes de OCR/preview. Originais são preservados. */
(()=>{
 const cache=new WeakMap(),urls=new WeakMap();
 const MAX=1800,MAX_PIXELS=2600000;
 function jpegSize(bytes){
  const v=new DataView(bytes);if(v.byteLength<4||v.getUint16(0)!==0xffd8)return null;
  let orientation=1,width=0,height=0;
  for(let p=2;p+4<v.byteLength;){
   if(v.getUint8(p)!==0xff){p++;continue}const marker=v.getUint8(p+1);p+=2;
   if(marker===0xd9||marker===0xda)break;if(marker===0xd8||marker===0x01)continue;
   const length=v.getUint16(p);if(length<2||p+length>v.byteLength)break;
   if(marker===0xe1&&length>16&&v.getUint32(p+2)===0x45786966){
    try{const t=p+8,le=v.getUint16(t)===0x4949,ifd=t+v.getUint32(t+4,le),n=v.getUint16(ifd,le);for(let i=0;i<n;i++){const off=ifd+2+i*12;if(v.getUint16(off,le)===274){orientation=v.getUint16(off+8,le);break}}}catch(_){}
   }
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){height=v.getUint16(p+3);width=v.getUint16(p+5)}p+=length;
  }
  if(!width||!height)return null;return [5,6,7,8].includes(orientation)?{width:height,height:width}:{width,height};
 }
 async function size(file){const bytes=await file.slice(0,262144).arrayBuffer(),v=new DataView(bytes);const jpeg=jpegSize(bytes);if(jpeg)return jpeg;if(v.byteLength>=24&&v.getUint32(0)===0x89504e47)return {width:v.getUint32(16),height:v.getUint32(20)};return null}
 window.prepareDocumentImage=function(file){
  if(cache.has(file))return cache.get(file);
  const task=(async()=>{
   await window.operatorContinuity?.checkpoint();
   const dimensions=await size(file);const max=navigator.deviceMemory&&navigator.deviceMemory<=4?1600:MAX;
   let options={imageOrientation:'from-image',resizeQuality:'high'};
   if(dimensions){const factor=Math.min(1,max/Math.max(dimensions.width,dimensions.height),Math.sqrt(MAX_PIXELS/(dimensions.width*dimensions.height)));options.resizeWidth=Math.max(1,Math.round(dimensions.width*factor));options.resizeHeight=Math.max(1,Math.round(dimensions.height*factor))}else options.resizeWidth=max;
   const bitmap=await createImageBitmap(file,options);
   try{const factor=Math.min(1,max/Math.max(bitmap.width,bitmap.height),Math.sqrt(MAX_PIXELS/(bitmap.width*bitmap.height)));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*factor));canvas.height=Math.max(1,Math.round(bitmap.height*factor));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);return canvas}finally{bitmap.close?.()}
  })();cache.set(file,task);task.catch(()=>cache.delete(file));return task;
 };
 window.documentHeaderOrientation=function(source){
  const sample=document.createElement('canvas'),scale=Math.min(1,360/Math.max(source.width,source.height));sample.width=Math.round(source.width*scale);sample.height=Math.round(source.height*scale);
  const ctx=sample.getContext('2d');ctx.drawImage(source,0,0,sample.width,sample.height);const data=ctx.getImageData(0,0,sample.width,sample.height).data,W=sample.width,H=sample.height;
  function pixel(x,y,angle){let px=x,py=y;if(angle===90){px=y;py=H-1-x}else if(angle===270){px=W-1-y;py=x}else if(angle===180){px=W-1-x;py=H-1-y}const i=(Math.max(0,Math.min(H-1,Math.round(py)))*W+Math.max(0,Math.min(W-1,Math.round(px))))*4;return [data[i],data[i+1],data[i+2]]}
  const scores=[0,90,270,180].map(angle=>{const w=angle%180?H:W,h=angle%180?W:H;let best=0;for(let fy=.025;fy<.24;fy+=.008){let dark=0,light=0,n=0;for(let fx=.1;fx<.9;fx+=.015){const [r,g,b]=pixel(fx*w,fy*h,angle),below=pixel(fx*w,(fy+.06)*h,angle);const luminance=.299*r+.587*g+.114*b;if(luminance<150&&b>=r*.98&&g>=r*.95)dark++;if((below[0]+below[1]+below[2])/3>155)light++;n++}best=Math.max(best,(dark/n)*(.5+.5*light/n))}return {angle,score:best}}).sort((a,b)=>b.score-a.score);
  sample.width=sample.height=1;return scores[0].score>.5?scores.map(s=>s.angle):[0,90,270,180];
 };
 const received=showReceived;
 showReceived=function(input,box,nameId){
  const file=input.files?.[0];if(!file)return null;
  if(file.type==='application/pdf')return received(input,box,nameId);
  const container=document.querySelector(box),img=container?.querySelector('img');container?.classList.remove('hidden');if(nameId&&document.querySelector(nameId))document.querySelector(nameId).textContent=file.name;
  if(img)prepareDocumentImage(file).then(canvas=>new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.86))).then(blob=>{if(!blob||input.files?.[0]!==file)return;const old=urls.get(img);if(old)URL.revokeObjectURL(old);const url=URL.createObjectURL(blob);urls.set(img,url);img.classList.remove('hidden');img.src=url}).catch(()=>{img.classList.add('hidden')});
  return file;
 };
 window.addEventListener('pagehide',()=>{document.querySelectorAll('img').forEach(img=>{const url=urls.get(img);if(url){URL.revokeObjectURL(url);urls.delete(img)}})});
})();
