// Shared model loading indicator for the viewer, layout and editor.
export function createModelProgress(enabled=true,parent=null){
  if(!enabled)return {start(){},transfer(){},decode(){},done(){}};
  const box=document.createElement('div');
  box.setAttribute('role','status');box.setAttribute('aria-live','polite');
  box.style.cssText='position:fixed;left:50%;bottom:max(24px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(420px,calc(100vw - 32px));padding:14px 16px;background:#171b22ee;color:#fff;border:1px solid #58616e;border-radius:12px;box-shadow:0 12px 36px #0008;z-index:1000;font:14px system-ui,sans-serif;pointer-events:none';
  const label=document.createElement('div');label.style.cssText='overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-bottom:9px';
  const track=document.createElement('div');track.style.cssText='height:8px;border-radius:8px;background:#434a52;overflow:hidden';
  const bar=document.createElement('div');bar.style.cssText='height:100%;width:0;background:#9aea40;border-radius:8px;transition:width .15s ease';
  const animation=document.createElement('style');animation.textContent='@keyframes prismaProcessingDot0{0%,100%{opacity:1}}@keyframes prismaProcessingDot1{0%,32%{opacity:0}33%,100%{opacity:1}}@keyframes prismaProcessingDot2{0%,65%{opacity:0}66%,100%{opacity:1}}@keyframes prismaLoading{from{transform:translateX(-100%)}to{transform:translateX(400%)}}';
  track.append(bar);box.append(label,track,animation);box.hidden=true;(parent||document.body).append(box);
  if(parent){box.style.position='absolute';box.style.top='50%';box.style.bottom='auto';box.style.transform='translate(-50%,-50%)';box.style.width='min(420px,calc(100% - 32px))';}
  return {
    start(name){track.hidden=false;label.style.marginBottom='9px';box.hidden=false;label.textContent='0 %';bar.style.animation='none';bar.style.width='0';},
    transfer(loaded,total){if(total>0){const percent=Math.min(99,Math.floor(loaded/total*100));label.textContent=percent+' %';bar.style.animation='none';bar.style.width=percent+'%';}else{label.textContent='0 %';bar.style.width='25%';bar.style.animation='prismaLoading 1.5s linear infinite';}},
    async decode(){
      if(!parent){label.textContent='99 %';bar.style.animation='none';bar.style.width='99%';return;}
      label.textContent='100 %';bar.style.animation='none';bar.style.width='100%';
      await new Promise(resolve=>setTimeout(resolve,1000));
      track.hidden=true;label.style.marginBottom='0';
      label.textContent='Procesando Modelo';
      const dots=document.createElement('span');dots.setAttribute('aria-hidden','true');
      for(let i=0;i<3;i++){const dot=document.createElement('span');dot.textContent='.';dot.style.cssText='animation:prismaProcessingDot'+i+' 1.5s steps(1,end) infinite';dots.append(dot);}
      label.append(dots);
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    },
    done(){box.hidden=true;bar.style.animation='none';},
  };
}
export async function readModelSource(item,progress,beforeAssemble=null){
  let reader,total;
  if(item.file){total=item.file.size;reader=item.file.stream().getReader();}
  else{const response=await fetch(item.url);if(!response.ok)throw new Error('HTTP '+response.status);
    total=Number(response.headers.get('Content-Length'))||0;
    if(!response.body){const buffer=await response.arrayBuffer();if(beforeAssemble)await beforeAssemble();return buffer;}
    reader=response.body.getReader();}
  const parts=[];let loaded=0;const header=new Uint8Array(12);let headerBytes=0;
  while(true){const {done,value}=await reader.read();if(done)break;parts.push(value);loaded+=value.byteLength;
    if(beforeAssemble&&headerBytes<12){const n=Math.min(12-headerBytes,value.byteLength);header.set(value.subarray(0,n),headerBytes);headerBytes+=n;if(headerBytes===12){const view=new DataView(header.buffer);if(view.getUint32(0,true)===0x46546c67)total=view.getUint32(8,true);}}
    progress.transfer(loaded,total);
    if(beforeAssemble&&total>0&&loaded>=total){await beforeAssemble();beforeAssemble=null;}
  }
  if(beforeAssemble)await beforeAssemble();
  const buffer=new Uint8Array(loaded);let offset=0;
  for(const part of parts){buffer.set(part,offset);offset+=part.byteLength;}
  return buffer.buffer;
}
