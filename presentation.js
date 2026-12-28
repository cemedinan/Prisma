import {createModelProgress,readModelSource} from './progress.js?v=oneSecond5';
import * as THREE from 'three';
import {OrbitControls} from './vendor/OrbitControls.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {DRACOLoader} from './vendor/DRACOLoader.js';
import {RoomEnvironment} from './vendor/RoomEnvironment.js';
import {readGLB,renameGLB,writeGLB} from './glb.js';
const $=id=>document.getElementById(id), fmt=n=>Number(n).toLocaleString('es-CL'), el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const modelProgress=createModelProgress(document.body.dataset.defaultModel!=='Layout.glb',$('viewport'));
const initialViews={iso:[1,.72,1],frontal:[0,0,1],lateral:[1,0,0],planta:[0,1,.0001]};
const cameraParams=['x','y','z','zoom','azimut','elevacion','giro'];
let cameraRoll=0;
const normalizeRoll=degrees=>((degrees%360)+360)%360;
let cameraZoomReference=0,appliedViewSearch=null;
function viewNumber(params,key){const raw=params.get(key);if(raw===null||!raw.trim())return null;const n=Number(raw);return Number.isFinite(n)?n:null;}
function cameraState(){
  if(!root||!cameraZoomReference)return null;
  const t=controls.target,dx=camera.position.x-t.x,dy=camera.position.y-t.y,dz=camera.position.z-t.z,d=Math.hypot(dx,dy,dz);
  if(!d||!Number.isFinite(d))return null;
  return {x:t.x,y:t.y,z:t.z,zoom:cameraZoomReference/d,azimut:THREE.MathUtils.radToDeg(Math.atan2(dx,dz)),elevacion:THREE.MathUtils.radToDeg(Math.atan2(dy,Math.hypot(dx,dz))),giro:cameraRoll};
}
function updateCameraFoot(){
  const center=$('cameraCenter'),orientation=$('cameraOrientation');
  if(!center||!orientation)return;
  const v=cameraState();
  const a=v?`Centro (m): X ${v.x.toFixed(3)} · Y ${v.y.toFixed(3)} · Z ${v.z.toFixed(3)}`:'Centro (m): X — · Y — · Z —';
  const b=v?`Zoom: ${v.zoom.toFixed(4)}× · Azimut: ${v.azimut.toFixed(2)}° · Elevación: ${v.elevacion.toFixed(2)}°${$('rollView')?` · Giro: ${v.giro.toFixed(0)}°`:''}`:'Zoom: — · Azimut: — · Elevación: —';
  if(center.textContent!==a)center.textContent=a;
  if(orientation.textContent!==b)orientation.textContent=b;
}
const scene=new THREE.Scene();scene.background=new THREE.Color(document.body.classList.contains('presentation')&&document.querySelector('#background option[value="#191b1e"]')?0x191b1e:0x202c3b);
const camera=new THREE.PerspectiveCamera(42,1,.01,10000);camera.position.set(8,6,9);
let renderer;try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});}catch(e){$('notice').textContent='WebGL no está disponible en este navegador.';throw e;}
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;$('canvas').append(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.12;
// OrbitControls recomputes lookAt on every update. Apply the camera-local Z roll afterwards,
// without changing the orbit axis, model, target or camera distance.
const orbitUpdate=controls.update.bind(controls);
controls.update=(...args)=>{
  const changed=orbitUpdate(...args);
  if(cameraRoll)camera.rotateZ(THREE.MathUtils.degToRad(cameraRoll));
  camera.updateMatrixWorld(true);
  return changed;
};
const pmrem=new THREE.PMREMGenerator(renderer),envRoom=new RoomEnvironment();scene.environment=pmrem.fromScene(envRoom,.04).texture;envRoom.dispose();pmrem.dispose();
scene.add(new THREE.HemisphereLight(0xffffff,0x4c586c,1.45));const light=new THREE.DirectionalLight(0xffffff,2.0);light.position.set(10,20,15);scene.add(light);const fill=new THREE.DirectionalLight(0xb4d5ff,.65);fill.position.set(-10,5,-10);scene.add(fill);
let grid=new THREE.GridHelper(10,20,0x546982,0x344559);scene.add(grid);let axes=new THREE.AxesHelper(1);scene.add(axes);
const draco=new DRACOLoader();draco.setDecoderPath(new URL('./vendor/draco/',import.meta.url).href);draco.setDecoderConfig({type:'wasm'});draco.setWorkerLimit(2);
let root=null,parsed=null,entries=[],selected=null,changed=new Map(),sourceName='',loading=false,serial=0,fullBox=new THREE.Box3(),catalog=new Map(),owner=new WeakMap(),highlighted=[];
const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2();
new ResizeObserver(()=>{const {clientWidth:w,clientHeight:h}=$('canvas');if(w&&h){camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);}}).observe($('canvas'));
renderer.setAnimationLoop(()=>{controls.update();updateCameraFoot();renderer.render(scene,camera);updateDimensions();updateMassLabel();renderMeasureOverlay();});
function status(t){$('status').textContent=t;}
function notice(t){$('notice').textContent=t;$('notice').hidden=!t;}
function dirty(){ $('dirty').textContent=changed.size?`${changed.size} nombre(s) modificado(s)`:''; $('save').disabled=!parsed||loading; }
function disposeRoot(){clearViewerSelection();clearMeasures();restoreHighlight();if(!root)return;scene.remove(root);const geos=new Set(),mats=new Set(),tex=new Set();root.traverse(o=>{if(o.geometry)geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m){mats.add(m);for(const v of Object.values(m))if(v?.isTexture)tex.add(v);}});geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());tex.forEach(t=>t.dispose());root=null;}
function metadataLabel(e){return `Node ${e.i} · ${e.mesh===undefined?'Sin mesh':`Mesh ${e.mesh}`} · ${e.materials.length?e.materials.map(x=>`Material ${x}`).join(', '):'Sin material'}`;}
function nameOf(e){return changed.has(e.i)?changed.get(e.i):e.original;}
function effectiveVisible(obj){if(!obj)return false;for(let o=obj;o&&o!==scene;o=o.parent)if(!o.visible)return false;return true;}
function isUnder(o,parent){for(let p=o;p;p=p.parent)if(p===parent)return true;return false;}
function eye(open){return open?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9 5.5a10 10 0 0 1 3-.5c6.4 0 10 7 10 7a17 17 0 0 1-2.6 3.5M6 6.5C3.5 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></svg>';}
function buildEntries(gltf){const j=parsed.json, nodes=j.nodes||[], map=new Map();owner=new WeakMap();root.traverse(o=>{const assoc=gltf.parser.associations.get(o);if(assoc?.nodes!==undefined&&!map.has(assoc.nodes))map.set(assoc.nodes,o);});
  const depth=new Map();function walk(i,d,seen){if(seen.has(i))return;seen.add(i);depth.set(i,d);for(const c of nodes[i]?.children||[])walk(c,d+1,seen);}const seen=new Set();for(const i of j.scenes?.[j.scene||0]?.nodes||[])walk(i,0,seen);
  entries=nodes.map((n,i)=>{const ps=j.meshes?.[n.mesh]?.primitives||[],materials=[...new Set(ps.map(p=>p.material).filter(x=>x!==undefined))];let verts=0,tris=0;for(const p of ps){const v=j.accessors?.[p.attributes?.POSITION]?.count||0,c=j.accessors?.[p.indices]?.count??v;verts+=v;tris+=p.mode===undefined||p.mode===4?Math.floor(c/3):p.mode===5||p.mode===6?Math.max(0,c-2):0;}const col=j.materials?.[materials[0]]?.pbrMetallicRoughness?.baseColorFactor;const swatch=col?'#'+new THREE.Color(col[0],col[1],col[2]).getHexString(THREE.SRGBColorSpace):'#8090a3';return {i,original:n.name||'',mesh:n.mesh,materials,verts,tris,obj:map.get(i),depth:depth.get(i)||0,swatch};});
  // Assign renderable surfaces to the closest actual glTF node, not to the renderer's generated name.
  const rev=new Map(entries.filter(e=>e.obj).map(e=>[e.obj,e]));root.traverse(o=>{if(o.isMesh){for(let p=o;p;p=p.parent){if(rev.has(p)){owner.set(o,rev.get(p));break;}}}});
}
function renderRows(){const list=$('nodes'),scroll=list.scrollTop,q=$('search').value.toLowerCase().trim();list.replaceChildren();const frag=document.createDocumentFragment();for(const e of entries){const name=nameOf(e),meta=metadataLabel(e);if(q&&!`${name} ${meta}`.toLowerCase().includes(q))continue;const row=el('div','node'+(selected===e?' selected':'')+(!effectiveVisible(e.obj)?' hidden-node':''));row.dataset.node=e.i;row.setAttribute('role','listitem');row.tabIndex=0;row.style.marginLeft=Math.min(e.depth,5)*9+'px';const sw=el('span','swatch');sw.style.background=e.swatch;const label=el('div','label'),title=el('strong','',name||`Node ${e.i}`);title.title=name||`Node ${e.i}`;label.append(title,el('small','',meta));row.append(sw,label);const pen=el('button','iconbtn','✎');pen.title=`Renombrar Node ${e.i}`;pen.setAttribute('aria-label',pen.title);pen.onclick=ev=>{ev.stopPropagation();select(e);$('rename')?.focus();$('rename')?.select();};const toggle=el('button','iconbtn');const vis=effectiveVisible(e.obj);toggle.innerHTML=eye(vis);toggle.disabled=!e.obj;toggle.title=vis?'Ocultar nodo':'Mostrar nodo';toggle.setAttribute('aria-label',`${toggle.title} ${e.i}`);toggle.setAttribute('aria-pressed',String(vis));toggle.onclick=ev=>{ev.stopPropagation();if(!e.obj)return;if(vis)e.obj.visible=false;else{e.obj.visible=true;for(let o=e.obj.parent;o&&o!==scene;o=o.parent)o.visible=true;}refresh();};row.append(pen,toggle);row.onclick=()=>select(e);row.onkeydown=ev=>{if(ev.target===row&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();select(e);}};frag.append(row);}list.append(frag);list.scrollTop=scroll;$('count').textContent=entries.length;$('visibleCount').textContent=`${entries.filter(e=>effectiveVisible(e.obj)).length} / ${entries.length} nodos visibles · ${entries.filter(e=>e.obj).length} presentes en escena`;$('isolate').disabled=!selected?.obj;$('focus').disabled=!selected?.obj;$('clear').disabled=!selected;}
function restoreHighlight(){for(const {obj,original,clones} of highlighted){obj.material=original;clones.forEach(m=>m.dispose());}highlighted=[];}
function highlight(){restoreHighlight();if(!selected?.obj)return;selected.obj.traverse(o=>{if(!o.isMesh||!o.material)return;const orig=o.material,arr=Array.isArray(orig)?orig:[orig];const clones=arr.map(m=>{const n=m.clone();if(n.emissive){n.emissive.set(0x36a9ff);n.emissiveIntensity=.65;}if(n.color)n.color.lerp(new THREE.Color(0x7ccfff),.42);return n;});highlighted.push({obj:o,original:orig,clones});o.material=Array.isArray(orig)?clones:clones[0];});}
function boxFor(obj){const box=new THREE.Box3();if(obj){obj.updateWorldMatrix(true,true);box.setFromObject(obj);}return box;}
function renderDetails(){const d=$('details');d.replaceChildren(el('div','eyebrow','INSPECTOR'));if(!selected){d.append(el('p','subtle','Selecciona una fila o una superficie del modelo.'));return;}const e=selected;d.append(el('p','',metadataLabel(e)));const label=el('label','','Nombre del nodo (se guarda en el archivo)');label.htmlFor='rename';const input=el('input');input.id='rename';input.type='text';input.value=nameOf(e);input.placeholder=`Node ${e.i}`;input.maxLength=250;input.addEventListener('input',()=>{const val=input.value;if(val===e.original)changed.delete(e.i);else changed.set(e.i,val);const row=$('nodes').querySelector(`[data-node="${e.i}"] strong`);if(row){row.textContent=val||`Node ${e.i}`;row.title=row.textContent;}dirty();});input.addEventListener('change',()=>renderRows());d.append(label,input);const b=boxFor(e.obj),size=b.isEmpty()?null:b.getSize(new THREE.Vector3());const values=[['Vértices declarados',fmt(e.verts)],['Triángulos declarados',fmt(e.tris)],['Caja XYZ',size?`${size.x.toFixed(3)} × ${size.y.toFixed(3)} × ${size.z.toFixed(3)} m`:'Sin geometría'],['Visibilidad',effectiveVisible(e.obj)?'Visible':'Oculto']];const metrics=el('div','metrics');for(const [k,v] of values){const m=el('div','metric');m.append(el('span','',k),el('b','',v));metrics.append(m);}d.append(metrics,el('p','subtle','Un nodo puede contener varias piezas CAD agrupadas por apariencia. El renombrado no altera la geometría.'));}
function select(e,scroll=false){selected=e;highlight();renderRows();renderDetails();if(scroll&&e)$('nodes').querySelector(`[data-node="${e.i}"]`)?.scrollIntoView({block:'nearest'});}
function refresh(){renderRows();renderDetails();dirty();renderTree();}
function fitBox(box,dir){if(box.isEmpty())return;const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),r=Math.max(size.length()/2,.001),d=r/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))*Math.max(1,1/camera.aspect)*1.12;const vec=(dir||camera.position.clone().sub(controls.target)).normalize();if(vec.lengthSq()<.01)vec.set(1,.7,1).normalize();camera.position.copy(center).addScaledVector(vec,d);controls.target.copy(center);camera.near=Math.max(r/10000,.00001);camera.far=Math.max(r*100,d*10,1);camera.updateProjectionMatrix();controls.maxDistance=r*100;controls.update();}
function setGrid(){if(fullBox.isEmpty())return;const s=fullBox.getSize(new THREE.Vector3()),c=fullBox.getCenter(new THREE.Vector3()),max=Math.max(s.x,s.y,s.z,.01);scene.remove(grid,axes);grid.geometry.dispose();grid.material.dispose();axes.geometry.dispose();axes.material.dispose();grid=new THREE.GridHelper(max*2,20,0x546982,0x344559);grid.position.set(c.x,fullBox.min.y-max*.005,c.z);grid.visible=$('gridToggle').getAttribute('aria-pressed')==='true';axes=new THREE.AxesHelper(max*.2);axes.position.copy(grid.position);axes.visible=grid.visible;scene.add(grid,axes);}
function applyInitialView(search=location.search){
  if(fullBox.isEmpty())return;
  const params=new URLSearchParams(search);
  const requested=(params.get('vista')||'iso').trim().toLowerCase();
  const viewAliases={top:'planta',front:'frontal',side:'lateral'};
  const canonical=viewAliases[requested]||requested;
  const direction=Object.hasOwn(initialViews,canonical)?initialViews[canonical]:initialViews.iso;
  cameraRoll=normalizeRoll(viewNumber(params,'giro')??0);
  const damping=controls.enableDamping;
  controls.enableDamping=false;
  try{
    controls.update();
    fitBox(fullBox,new THREE.Vector3(...direction));
    const radius=Math.max(fullBox.getSize(new THREE.Vector3()).length()/2,.001);
    // Fixed reference (square viewport) so a URL preserves camera distance on any screen.
    cameraZoomReference=radius/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))*1.12;
    const base=cameraState();
    if(base&&cameraParams.some(key=>viewNumber(params,key)!==null)){
      const target=new THREE.Vector3(...['x','y','z'].map(key=>viewNumber(params,key)??base[key]));
      const az=THREE.MathUtils.degToRad((viewNumber(params,'azimut')??base.azimut)%360);
      const el=THREE.MathUtils.degToRad(THREE.MathUtils.clamp(viewNumber(params,'elevacion')??base.elevacion,-90,90));
      const zoom=viewNumber(params,'zoom');
      const distance=zoom>0?THREE.MathUtils.clamp(cameraZoomReference/zoom,Math.max(controls.minDistance,1e-12),controls.maxDistance):camera.position.distanceTo(controls.target);
      const offset=new THREE.Vector3(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)).multiplyScalar(distance);
      controls.target.copy(target);
      camera.position.copy(target).add(offset);
    }
    controls.update();
    appliedViewSearch=search;
    updateCameraFoot();
  }finally{controls.enableDamping=damping;}
}
async function load(buffer,name,viewSearch){const ticket=++serial;loading=true;dirty();notice('');status(`Cargando ${name}`);try{const p=readGLB(buffer), loader=new GLTFLoader();loader.setDRACOLoader(draco);let ktx=null;
  if(p.json.extensionsUsed?.includes('KHR_texture_basisu')){notice('');const mod=await import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/KTX2Loader.js');ktx=new mod.KTX2Loader();ktx.setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/basis/');ktx.detectSupport(renderer);loader.setKTX2Loader(ktx);}
  // Some Shapr3D files contain empty meshes with invalid bounding-box sentinels.
  // Exclude only those primitives from the render copy, never from the saved source.
  const viewJson=structuredClone(p.json);let sanitized=false;for(const mesh of viewJson.meshes||[]){const valid=mesh.primitives.filter(prim=>(viewJson.accessors?.[prim.attributes?.POSITION]?.count||0)>0);if(valid.length!==mesh.primitives.length){mesh.primitives=valid;sanitized=true;}}if(sanitized)for(const n of viewJson.nodes||[])if(n.mesh!==undefined&&!viewJson.meshes[n.mesh]?.primitives.length)delete n.mesh;
  let gltf;try{gltf=await loader.parseAsync(sanitized?writeGLB(p,viewJson).buffer:buffer,'');}finally{ktx?.dispose();}if(ticket!==serial)return;
  disposeRoot();parsed=p;sourceName=name;root=gltf.scene;root.updateMatrixWorld(true);scene.add(root);changed.clear();selected=null;buildEntries(gltf);for(const e of entries)if(e.obj)e.obj.visible=true;fullBox=boxFor(root);setGrid();applyInitialView(viewSearch);$('search').value='';$('fileInfo').textContent=`${name} · ${fmt(entries.length)} nodos · ${fmt(entries.reduce((s,e)=>s+e.tris,0))} triángulos`;refresh();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));applyInitialView(viewSearch);renderer.render(scene,camera);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));notice('');status(`${name} · ${entries.length} nodos cargados`);return true;
  }catch(err){if(ticket===serial){console.error(err);notice(`No se pudo abrir ${name}.\n${err.message||err}`);status('Error al cargar el modelo');}}finally{if(ticket===serial){loading=false;dirty();}}}
// Enlaces directos a modelos publicados: #nombre (sin extensión GLB).
let currentSource=null,defaultSource=null,catalogReady=false,opening=false,pendingHash=false;
const modelKey=name=>name.replace(/\.glb$/i,'');
const sourceHash=item=>item&&!item.file?'#'+modelKey(item.name).split('/').map(encodeURIComponent).join('/'):'';
function resolveHash(hash){
  if(!hash||hash==='#')return {item:defaultSource};
  let key;try{key=decodeURIComponent(hash.slice(1));}catch{return {error:'El enlace del modelo no es válido.'};}
  const items=[...catalog.values()].filter(item=>!item.file);
  const exact=items.filter(item=>modelKey(item.name)===key||item.name===key);
  if(exact.length===1)return {item:exact[0]};
  const lower=key.toLowerCase();
  const full=items.filter(item=>modelKey(item.name).toLowerCase()===lower||item.name.toLowerCase()===lower);
  if(full.length===1)return {item:full[0]};
  // Un nombre sin carpeta también es válido si identifica un único modelo.
  const basename=items.filter(item=>{const n=item.name.split('/').pop().toLowerCase();return n===lower||modelKey(n)===lower;});
  if(!full.length&&basename.length===1)return {item:basename[0]};
  return {error:full.length>1||basename.length>1?'Hay varios modelos con ese nombre. Incluye la carpeta en el enlace.':'No se encontró el modelo: '+key};
}
const copyLink=el('button');copyLink.id='copyModelLink';copyLink.type='button';copyLink.title='Copiar enlace del modelo';copyLink.setAttribute('aria-label',copyLink.title);
copyLink.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2"/></svg>';
copyLink.style.cssText='display:inline-flex;align-items:center;justify-content:center;flex-shrink:0';copyLink.querySelector('svg').style.cssText='width:20px;height:20px';$('catalog').after(copyLink);
function sourceControls(){
  for(const id of ['catalog','local','folder'])$(id).disabled=opening||!catalogReady;
  copyLink.disabled=opening||!currentSource||!!currentSource.file;
  if($('copyCameraView'))$('copyCameraView').disabled=copyLink.disabled;
  if($('rollView'))$('rollView').disabled=opening||!root;
  $('save').disabled=!parsed||loading||opening;
}
copyLink.onclick=async()=>{
  if(opening||!currentSource||currentSource.file)return;
  const url=new URL(location.href);url.hash=sourceHash(currentSource);
  for(const key of cameraParams)url.searchParams.delete(key);
  try{await navigator.clipboard.writeText(url.href);status('Enlace del modelo copiado.');}
  catch{window.prompt('Copia el enlace del modelo:',url.href);}
};
if($('copyCameraView'))$('copyCameraView').onclick=async()=>{
  if(opening||!currentSource||currentSource.file)return;
  const state=cameraState();if(!state)return;
  const url=new URL(location.href);url.hash=sourceHash(currentSource);
  url.search='';
  for(const [key,value] of Object.entries(state))url.searchParams.set(key,String(Number(value.toPrecision(14))));
  try{await navigator.clipboard.writeText(url.href);status('Enlace de la vista copiado.');}
  catch{window.prompt('Copia el enlace de la vista:',url.href);}
};
function updateSourceURL(item,clearPose=false){
  const url=new URL(location.href);url.hash=sourceHash(item);
  if(clearPose)for(const key of cameraParams)url.searchParams.delete(key);
  if(url.href!==location.href)history.pushState(null,'',url.href);
}
async function openSource(item,fromHash=false){
  if(opening){if(fromHash)pendingHash=true;return;}
  if(!item)return;
  if(item===currentSource){$('catalog').value=item.id;notice('');if(fromHash&&location.search!==appliedViewSearch)applyInitialView(location.search);if(!fromHash)updateSourceURL(item);return;}
  if(changed.size&&!confirm('Hay nombres modificados. ¿Abrir otro archivo sin guardar?')){
    $('catalog').value=currentSource?.id||'';
    if(fromHash&&currentSource){const url=new URL(location.href);url.hash=sourceHash(currentSource);history.replaceState(null,'',url.href);}
    return;
  }
  const viewURL=new URL(location.href);
  if(!fromHash)for(const key of cameraParams)viewURL.searchParams.delete(key);
  const viewSearch=viewURL.search;
  opening=true;sourceControls();$('catalog').value=item.id;modelProgress.start(item.name);
  try{
    const buffer=await readModelSource(item,modelProgress,()=>modelProgress.decode());
    if(await load(buffer,item.name,viewSearch)){currentSource=item;if(!fromHash&&!pendingHash)updateSourceURL(item,true);}
  }catch(e){notice('No se pudo abrir '+item.name+'. '+(e.message||e));status('Error al abrir archivo');}
  finally{
    modelProgress.done();
    opening=false;$('catalog').value=currentSource?.id||'';sourceControls();
    if(pendingHash){pendingHash=false;void openFromHash();}
  }
}
function addCatalog(items){
  for(const item of items)catalog.set(item.id,item);
  const s=$('catalog');s.replaceChildren(new Option('Seleccionar modelo…',''));
  for(const item of catalog.values())s.append(new Option(item.name,item.id));
  s.value=currentSource?.id||'';
}
async function openFromHash(){
  if(!catalogReady)return;
  if(opening){pendingHash=true;return;}
  const {item,error}=resolveHash(location.hash);
  if(error){notice(error);status('Enlace de modelo no disponible');return;}
  if(!item){notice('Sin modelos en el catálogo. Abre un archivo local.');return;}
  await openSource(item,true);
}
async function loadCatalog(){
  sourceControls();
  try{
    const r=await fetch('./models.json',{cache:'no-store'});if(!r.ok)throw new Error('Catálogo no disponible');
    const list=await r.json();addCatalog(list.map((x,i)=>({id:'repo:'+i,name:x.name,url:x.url})));
    const preferred=document.body.dataset.defaultModel;
    if(preferred){
      defaultSource=[...catalog.values()].find(item=>item.name.toLowerCase()===preferred.toLowerCase());
      if(!defaultSource){defaultSource={id:'preferred:layout',name:preferred,url:'./models/'+encodeURIComponent(preferred)};addCatalog([defaultSource]);}
    }else defaultSource=catalog.values().next().value;
    catalogReady=true;sourceControls();await openFromHash();
  }catch(e){addCatalog([]);catalogReady=true;sourceControls();notice('Abre un archivo local o selecciona una carpeta.');status('Catálogo no disponible');}
}
window.addEventListener('hashchange',()=>void openFromHash());
window.addEventListener('popstate',()=>void openFromHash());
$('catalog').onchange=()=>{const v=catalog.get($('catalog').value);if(v)void openSource(v);else $('catalog').value=currentSource?.id||'';};
$('local').onclick=()=>$('localInput').click();$('folder').onclick=()=>$('folderInput').click();
$('localInput').onchange=()=>{const f=$('localInput').files[0];if(f){const item={id:'local:'+f.name+':'+f.lastModified,name:f.name,file:f};addCatalog([item]);void openSource(item);}$('localInput').value='';};
$('folderInput').onchange=()=>{const items=[...$('folderInput').files].filter(f=>/\.glb$/i.test(f.name)).map(f=>({id:'folder:'+f.webkitRelativePath,name:f.webkitRelativePath||f.name,file:f}));addCatalog(items);if(items.length)void openSource(items[0]);else status('No se encontraron modelos.');$('folderInput').value='';};
$('search').oninput=renderRows;$('showAll').onclick=()=>{for(const e of entries)if(e.obj)e.obj.visible=true;refresh();};$('hideAll').onclick=()=>{for(const e of entries)if(e.obj)e.obj.visible=false;refresh();};$('isolate').onclick=()=>{if(!selected?.obj)return;for(const e of entries)if(e.obj)e.obj.visible=isUnder(e.obj,selected.obj)||isUnder(selected.obj,e.obj);refresh();};$('clear').onclick=()=>select(null);$('focus').onclick=()=>fitBox(boxFor(selected?.obj));$('fit').onclick=()=>fitBox(fullBox);$('gridToggle').onclick=()=>{grid.visible=!grid.visible;axes.visible=grid.visible;$('gridToggle').setAttribute('aria-pressed',String(grid.visible));};$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('viewport').requestFullscreen();}catch(e){status('Pantalla completa no disponible.');}};
const views={iso:[1,.72,1],front:[0,0,1],side:[1,0,0],top:[0,1,.0001]};document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{cameraRoll=0;fitBox(fullBox,new THREE.Vector3(...views[b.dataset.view]));});
if($('rollView'))$('rollView').onclick=()=>{
  if(!root||opening)return;
  cameraRoll=normalizeRoll(cameraRoll+90);
  controls.update();
  updateCameraFoot();
};
let down;renderer.domElement.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY,id:e.pointerId};});renderer.domElement.addEventListener('pointerup',e=>{if(!down||e.pointerId!==down.id||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5||e.button!==0||!root)return;const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObject(root,true).find(h=>effectiveVisible(h.object)&&owner.has(h.object));if(measuring){if(hit)measurePoint(hit.point);return;}if($('selectionTools')&&hit)toggleViewerSelection(owner.get(hit.object));else if(!$('selectionTools'))select(null);});
$('save').onclick=async()=>{if(!parsed||loading)return;try{const bytes=renameGLB(parsed,changed),base=sourceName.split('/').pop().replace(/\.glb$/i,''),name=`${base}_editado.glb`;const blob=new Blob([bytes],{type:'model/gltf-binary'});if(typeof window.showSaveFilePicker==='function'){try{const handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'Modelo',accept:{'model/gltf-binary':['.glb']}}]});const w=await handle.createWritable();await w.write(blob);await w.close();status(`Modelo guardado: ${handle.name}`);}catch(e){if(e.name==='AbortError')return;throw e;}}else{const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status(`Modelo generado: ${name}`);}parsed=readGLB(bytes.buffer);for(const e of entries)e.original=parsed.json.nodes[e.i]?.name||'';changed.clear();refresh();}catch(e){status(`Error al guardar: ${e.message}`);}};

let measuring=false, firstPoint=null, marks=[], dimensions=[];
const measureOverlay=new THREE.Scene();
const measureBufferSize=new THREE.Vector2(),measureOrigin=new THREE.Vector2();
let measureFrame=null;
function measureMaterial(){return new THREE.ShaderMaterial({
 uniforms:{backgroundFrame:{value:null},frameSize:{value:measureBufferSize}},
 vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
 fragmentShader:'uniform sampler2D backgroundFrame; uniform vec2 frameSize; void main(){vec3 bg=texture2D(backgroundFrame,gl_FragCoord.xy/frameSize).rgb; vec3 inv=1.0-bg; float y=dot(bg,vec3(0.2126,0.7152,0.0722)); float contrast=length(inv-bg); if(contrast<0.65){inv=mix(inv,y>0.5?vec3(0.0):vec3(1.0),1.0-smoothstep(0.15,0.65,contrast));} gl_FragColor=vec4(inv,1.0);}',
 depthTest:false,depthWrite:false,toneMapped:false
});}
function renderMeasureOverlay(){
 if(!marks.length)return;
 renderer.getDrawingBufferSize(measureBufferSize);
 const w=measureBufferSize.x,h=measureBufferSize.y;
 if(!w||!h)return;
 if(!measureFrame||measureFrame.image.width!==w||measureFrame.image.height!==h){
  if(measureFrame)measureFrame.dispose();
  measureFrame=new THREE.FramebufferTexture(w,h);
  measureFrame.minFilter=THREE.NearestFilter;measureFrame.magFilter=THREE.NearestFilter;
 }
 renderer.copyFramebufferToTexture(measureOrigin,measureFrame);
 for(const o of marks)o.material.uniforms.backgroundFrame.value=measureFrame;
 const auto=renderer.autoClear;renderer.autoClear=false;
 try{renderer.render(measureOverlay,camera);}finally{renderer.autoClear=auto;}
}
const hint=$('measureHint');
function clearMeasures(){for(const o of marks){measureOverlay.remove(o);o.geometry.dispose();o.material.dispose();}marks=[];for(const d of dimensions)d.label.remove();dimensions=[];firstPoint=null;if(measuring)hint.textContent='Selecciona el primer punto sobre el modelo';}
function marker(p){const o=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),measureMaterial());o.position.copy(p);o.userData.measureMarker=true;o.renderOrder=100;measureOverlay.add(o);marks.push(o);}
function measurePoint(p){marker(p);if(!firstPoint){firstPoint=p.clone();hint.textContent='Selecciona el segundo punto';return;}const a=firstPoint,b=p.clone();const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([a,b]),measureMaterial());line.renderOrder=99;measureOverlay.add(line);marks.push(line);const label=el('div','measureLabel', (a.distanceTo(b)*1000).toLocaleString('es-CL',{maximumFractionDigits:2})+' mm');$('viewport').append(label);dimensions.push({label,mid:a.clone().lerp(b,.5)});firstPoint=null;hint.textContent='Selecciona dos puntos para otra medición';}
function updateDimensions(){const w=$('canvas').clientWidth,h=$('canvas').clientHeight;for(const o of marks){if(!o.userData.measureMarker)continue;const depth=-o.position.clone().applyMatrix4(camera.matrixWorldInverse).z;o.scale.setScalar(Math.max(depth,0.00001)*Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()/2))*10/Math.max(h,1));}for(const d of dimensions){const p=d.mid.clone().project(camera);d.label.hidden=p.z>1||p.z< -1||Math.abs(p.x)>1||Math.abs(p.y)>1;d.label.style.left=((p.x+1)*w/2)+'px';d.label.style.top=((1-p.y)*h/2)+'px';}}
$('measure').onclick=()=>{measuring=!measuring;firstPoint=null;$('measure').setAttribute('aria-pressed',String(measuring));hint.hidden=!measuring;hint.textContent='Selecciona el primer punto sobre el modelo';renderer.domElement.style.cursor=measuring?'crosshair':'';};
$('clearMeasure').onclick=clearMeasures;
$('background').onchange=()=>scene.background.setHex(parseInt($('background').value.replace('#',''),16));

const viewerSelection=new Set();let massMarker=null,massLabel=null;
const STEEL_DENSITY=7850;
// Volume and centroid in local metres, cached for the immutable viewer geometry.
const localMassCache=new WeakMap();
let selectionMass=null, massRequest=0;
const massNumber=n=>n.toLocaleString('es-CL',{maximumSignificantDigits:7});
const selectionProperties=el('div');selectionProperties.id='selectionProperties';
selectionProperties.setAttribute('role','status');
selectionProperties.style.cssText='margin-top:10px;padding-top:8px;border-top:1px solid #41454b;display:grid;gap:4px;font-size:13px;font-variant-numeric:tabular-nums;line-height:1.4';
$('massResult')?.before(selectionProperties);
function clearMass(){if(massMarker){scene.remove(massMarker);massMarker.geometry.dispose();massMarker.material.dispose();massMarker=null;}massLabel?.remove();massLabel=null;if($('massResult'))$('massResult').textContent='';}
function resetSelectionMass(){massRequest++;selectionMass=null;selectionProperties.replaceChildren();}
function clearViewerSelection(){viewerSelection.clear();restoreHighlight();clearMass();resetSelectionMass();if($('selectionTools'))$('selectionTools').hidden=true;if($('hiddenPanel'))$('hiddenPanel').hidden=true;renderTree();}
function selectedMeshes(){const meshes=new Set();for(const e of viewerSelection)e.obj?.traverse(o=>{if(o.isMesh&&o.geometry&&effectiveVisible(o))meshes.add(o)});return meshes;}
function toggleViewerSelection(e){if(viewerSelection.has(e))viewerSelection.delete(e);else viewerSelection.add(e);refreshViewerSelection();}
function refreshViewerSelection(){clearMass();restoreHighlight();const meshes=selectedMeshes();for(const o of meshes){const original=o.material;if(!original)continue;const clones=(Array.isArray(original)?original:[original]).map(m=>{const n=m.clone();if(n.emissive){n.emissive.set(0xffa000);n.emissiveIntensity=.85;}if(n.color)n.color.lerp(new THREE.Color(0xffc400),.85);return n;});highlighted.push({obj:o,original,clones});o.material=Array.isArray(original)?clones:clones[0];}$('selectionTools').hidden=!viewerSelection.size;$('selectionCount').textContent=viewerSelection.size+' seleccionado(s)';renderTree();scheduleSelectionMass(meshes);}
function localMassProperties(g){
 if(localMassCache.has(g))return localMassCache.get(g);
 const p=g.attributes.position,idx=g.index;
 let result=null;
 if(p){
  if(!g.boundingBox)g.computeBoundingBox();
  if(g.boundingBox&&!g.boundingBox.isEmpty()){
   const origin=g.boundingBox.getCenter(new THREE.Vector3()),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),cross=new THREE.Vector3(),moment=new THREE.Vector3();
   let v=0,abs=0;const count=idx?idx.count:p.count;
   for(let i=0;i+2<count;i+=3){
    a.fromBufferAttribute(p,idx?idx.getX(i):i).sub(origin);b.fromBufferAttribute(p,idx?idx.getX(i+1):i+1).sub(origin);c.fromBufferAttribute(p,idx?idx.getX(i+2):i+2).sub(origin);
    const t=a.dot(cross.crossVectors(b,c))/6;v+=t;abs+=Math.abs(t);
    moment.addScaledVector(a,t/4).addScaledVector(b,t/4).addScaledVector(c,t/4);
   }
   if(Number.isFinite(v)&&Math.abs(v)>Math.max(abs*1e-10,1e-24))result={volume:Math.abs(v),center:moment.divideScalar(v).add(origin)};
  }
 }
 localMassCache.set(g,result);return result;
}
function calculateSelectionMass(meshes){
 const center=new THREE.Vector3(),worldCenter=new THREE.Vector3();let volume=0,invalid=0;
 for(const mesh of meshes){
  if(mesh.isInstancedMesh||mesh.isSkinnedMesh||mesh.morphTargetInfluences?.some(n=>n!==0)){invalid++;continue;}
  const local=localMassProperties(mesh.geometry);
  if(!local){invalid++;continue;}
  mesh.updateWorldMatrix(true,false);
  const v=local.volume*Math.abs(mesh.matrixWorld.determinant());
  if(!Number.isFinite(v)||v<=0){invalid++;continue;}
  worldCenter.copy(local.center).applyMatrix4(mesh.matrixWorld);
  if(!Number.isFinite(worldCenter.x)||!Number.isFinite(worldCenter.y)||!Number.isFinite(worldCenter.z)){invalid++;continue;}
  center.addScaledVector(worldCenter,v);volume+=v;
 }
 if(volume)center.divideScalar(volume);
 return {volume,center,invalid};
}
function showSelectionMass(result){
 selectionProperties.replaceChildren();
 if(!result.volume){selectionProperties.append(el('span','','No se pudo estimar un volumen válido.'));return;}
 const metric=(label,value)=>{const row=el('div');row.style.cssText='display:flex;justify-content:space-between;gap:12px;align-items:baseline';row.append(el('span','',label),el('strong','',value));return row;};
 selectionProperties.append(metric('Volumen',massNumber(result.volume)+' m³'),metric('Masa en acero',massNumber(result.volume*STEEL_DENSITY)+' kg'));
 const note=el('small','','ρ = 7.850 kg/m³ · Estimación para mallas cerradas, orientadas y sin solapes.');note.style.cssText='opacity:.75;font-size:11px';selectionProperties.append(note);
 if(result.invalid)selectionProperties.append(el('small','','Resultado parcial: '+result.invalid+' malla(s) omitida(s).'));
}
function scheduleSelectionMass(meshes=selectedMeshes()){
 resetSelectionMass();if(!viewerSelection.size)return;
 const request=massRequest;selectionProperties.textContent='Calculando volumen y masa…';
 // Let the selection highlight and progress message render before traversing large models.
 requestAnimationFrame(()=>setTimeout(()=>{
  if(request!==massRequest)return;
  selectionMass=calculateSelectionMass(meshes);showSelectionMass(selectionMass);
 },0));
}
function computeMass(){
 clearMass();const result=selectionMass||calculateSelectionMass(selectedMeshes());
 selectionMass=result;showSelectionMass(result);const {volume,center,invalid}=result;
 if(!volume){$('massResult').textContent='No se pudo estimar un centro de masa válido.';return;}
 const radius=Math.max(fullBox.getSize(new THREE.Vector3()).length()*.004,.0001);massMarker=new THREE.Mesh(new THREE.SphereGeometry(radius,20,12),new THREE.MeshBasicMaterial({color:0x00e5ff,depthTest:false}));massMarker.position.copy(center);massMarker.renderOrder=110;scene.add(massMarker);massLabel=el('div','measureLabel','CM');$('viewport').append(massLabel);
 const f=n=>(n*1000).toLocaleString('es-CL',{maximumFractionDigits:2});$('massResult').textContent='X: '+f(center.x)+' mm · Y: '+f(center.y)+' mm · Z: '+f(center.z)+' mm'+(invalid?' (resultado parcial)':'');
}
function updateMassLabel(){if(!massMarker||!massLabel)return;const p=massMarker.position.clone().project(camera);massLabel.hidden=p.z>1||p.z< -1||Math.abs(p.x)>1||Math.abs(p.y)>1;massLabel.style.left=((p.x+1)*$('canvas').clientWidth/2)+'px';massLabel.style.top=((1-p.y)*$('canvas').clientHeight/2-18)+'px';}
if($('selectionTools')){$('massCompute').onclick=computeMass;$('selectionClear').onclick=clearViewerSelection;}

if($('viewerAll')){
 const renderable=()=>{const map=new Map();root?.traverse(o=>{if(o.isMesh&&owner.has(o)){const e=owner.get(o);if(!map.has(e))map.set(e,[]);map.get(e).push(o);}});return map;};
 const visibleEntries=()=>[...renderable()].filter(([e,ms])=>ms.some(effectiveVisible)).map(([e])=>e);
 function updateHidden(){renderTree();const list=$('hiddenList');list.replaceChildren();let n=0;for(const [e,ms] of renderable()){if(ms.every(effectiveVisible))continue;n++;const b=el('button','',nameOf(e)||'Objeto '+(e.i+1));b.title='Mostrar objeto';b.onclick=()=>{for(const m of ms)for(let p=m;p&&p!==scene;p=p.parent)p.visible=true;refreshViewerSelection();updateHidden();};list.append(b);}if(!n)list.append(el('p','','No hay objetos ocultos'));$('viewerHidden').setAttribute('aria-label','Objetos ocultos: '+n);}
 function applyVisibility(isolate){if(!viewerSelection.size)return;const chosen=selectedMeshes();clearViewerSelection();root?.traverse(o=>{if(o.isMesh){if(isolate)o.visible=chosen.has(o);else if(chosen.has(o))o.visible=false;}});updateHidden();}
 $('viewerHide').onclick=()=>applyVisibility(false);
 $('viewerIsolate').onclick=()=>applyVisibility(true);
 $('viewerShow').onclick=()=>{root?.traverse(o=>o.visible=true);clearViewerSelection();updateHidden();};
 $('viewerAll').onclick=()=>{viewerSelection.clear();for(const e of visibleEntries())viewerSelection.add(e);refreshViewerSelection();};
 $('viewerInvert').onclick=()=>{const previous=new Set(viewerSelection);viewerSelection.clear();for(const e of visibleEntries())if(!previous.has(e))viewerSelection.add(e);refreshViewerSelection();};
 $('viewerHidden').onclick=()=>{const p=$('hiddenPanel');p.hidden=!p.hidden;if(!p.hidden)updateHidden();};
 $('hiddenClose').onclick=()=>{$('hiddenPanel').hidden=true;};
}


const treePanel=el('div');treePanel.id='hierarchyPanel';treePanel.hidden=true;
treePanel.style.cssText='position:absolute;left:12px;top:112px;z-index:7;width:min(310px,85%);max-height:65%;overflow:auto;background:#23262bf5;color:#d5d8dd;border:1px solid #41454b;border-radius:8px;padding:10px;font-size:13px;pointer-events:auto';
const treeHead=el('div');treeHead.style.cssText='display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:#23262b;z-index:1';
const treeClose=el('button','','×');treeClose.setAttribute('aria-label','Cerrar jerarquía');treeHead.append(el('strong','','Jerarquía'),treeClose);
const treeList=el('div');treePanel.append(treeHead,treeList);$('viewport').append(treePanel);
const treeButton=el('button');treeButton.id='hierarchyToggle';treeButton.title='Árbol de jerarquía';treeButton.setAttribute('aria-label',treeButton.title);treeButton.setAttribute('aria-pressed','false');treeButton.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/><path d="M12 7v5H5v4m7-4h7v4"/></svg>';
document.querySelector('.viewtools').insertBefore(treeButton,$('fullscreen'));
let treeSource=null;const expanded=new Set();
function toggleTree(open){treePanel.hidden=!open;treeButton.setAttribute('aria-pressed',String(open));if(open)renderTree();}
treeButton.onclick=()=>toggleTree(treePanel.hidden);treeClose.onclick=()=>toggleTree(false);
function renderTree(){if(treePanel.hidden)return;if(treeSource!==parsed){treeSource=parsed;expanded.clear();}const scroll=treePanel.scrollTop;treeList.replaceChildren();if(!parsed||!entries.length){treeList.textContent='Sin modelo';return;}const nodes=parsed.json.nodes||[],byId=new Map(entries.map(e=>[e.i,e])),seen=new Set();
function add(i,depth){if(seen.has(i))return;seen.add(i);const e=byId.get(i);if(!e?.obj)return;const children=(nodes[i]?.children||[]).filter(c=>byId.get(c)?.obj);const row=el('div');row.style.cssText='display:flex;align-items:center;gap:4px;margin:3px 0;padding-left:'+Math.min(depth,12)*10+'px';
const arrow=el('button','',children.length?(expanded.has(i)?'▾':'▸'):'·');arrow.style.cssText='min-width:24px;padding:3px';arrow.disabled=!children.length;arrow.setAttribute('aria-label',expanded.has(i)?'Contraer':'Expandir');arrow.onclick=()=>{if(expanded.has(i))expanded.delete(i);else expanded.add(i);renderTree();};
const label=el('button','',nameOf(e)||('Objeto '+(i+1)));label.style.cssText='flex:1;min-width:0;text-align:left;overflow-wrap:anywhere;white-space:normal;padding:5px;'+(viewerSelection.has(e)?'background:#775c19;color:white;':'');label.setAttribute('aria-pressed',String(viewerSelection.has(e)));label.onclick=()=>toggleViewerSelection(e);
const meshes=[];e.obj.traverse(o=>{if(o.isMesh)meshes.push(o)});const vis=meshes.some(effectiveVisible);const eyeButton=el('button');eyeButton.innerHTML=eye(vis);eyeButton.title=vis?'Ocultar':'Mostrar';eyeButton.setAttribute('aria-label',eyeButton.title);eyeButton.style.cssText='width:30px;flex-shrink:0;padding:3px';eyeButton.disabled=!meshes.length;eyeButton.onclick=()=>{for(const m of meshes){m.visible=!vis;if(!vis)for(let p=m.parent;p&&p!==scene;p=p.parent)p.visible=true;}refreshViewerSelection();$('hiddenPanel').hidden=true;};row.append(arrow,label,eyeButton);treeList.append(row);if(expanded.has(i))for(const c of children)add(c,depth+1);}
for(const i of parsed.json.scenes?.[parsed.json.scene||0]?.nodes||[])add(i,0);treePanel.scrollTop=scroll;}

window.addEventListener('beforeunload',e=>{if(changed.size){e.preventDefault();e.returnValue='';}});loadCatalog();