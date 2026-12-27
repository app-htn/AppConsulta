(()=>{'use strict';
const C=window.HTNContracts,I=window.HTNInsights;
const $=(q,r=document)=>r.querySelector(q), $$=(q,r=document)=>[...r.querySelectorAll(q)];
const E=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const pick=(o,keys,alt='')=>{for(const k of keys){if(o&&o[k]!=null&&String(o[k]).trim()!=='')return o[k];}return alt;};
const content=$('#content'),A={session:{}},state={generation:1,branches:[],grants:new Set(['product']),cleanup:null,modalCleanup:null};
const AR={code:x=>/^\d{1,8}$/.test(String(x??'').trim())?String(Number(x)):''};
const isAdmin=()=>false,activeBranch=()=> '34',selectedBranch=()=> '34';
function current(n){return n===state.generation;}
function branchField(){return '<label class="field branch-field locked">Filial<div class="branch-control"><i class="bi bi-lock-fill"></i><input name="filial" id="filial" value="34" readonly aria-readonly="true" inputmode="none" tabindex="-1"></div><small>Filial fixa</small></label>';}
function screen(title,desc,icon,html){$('#page-title').textContent=title;content.innerHTML=html;content.scrollTop=0;}
function go(){state.cleanup?.();state.generation++;productScreen();}
function friendly(e){return String(e?.message||e||'Não foi possível concluir.').slice(0,240);}
function alertBox(e,heading='Não foi possível carregar'){return '<div class="error"><i class="bi bi-exclamation-circle"></i><strong>'+E(heading)+'</strong><p>'+E(friendly(e))+'</p></div>';}
const empty=(msg='Nenhum registro encontrado.')=>'<div class="empty"><i class="bi bi-inbox"></i><strong>'+E(msg)+'</strong></div>';
const loading=(msg='Carregando…')=>'<div class="loading"><div class="spinner"></div><span>'+E(msg)+'</span></div>';
function toast(msg){const t=$('#toast');t.textContent=friendly(msg);t.classList.add('visible');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>t.classList.remove('visible'),3200);}
function modal(title,html){closeModal();const shell=$('#modal');shell.classList.remove('photo-centered');$('#modal-title').textContent=title;$('#modal-body').innerHTML=html;shell.hidden=false;return $('#modal-body');}
function photoModal(title,html){const box=modal(title,html);$('#modal').classList.add('photo-centered');return box;}
function closeModal(){state.modalCleanup?.();state.modalCleanup=null;$('#modal').hidden=true;$('#modal').classList.remove('photo-centered');$('#modal-body').innerHTML='';}
$('#modal-close').onclick=closeModal;$('#modal').onclick=e=>{if(e.target===$('#modal'))closeModal()};document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#modal').hidden)closeModal()});
function imageSource(s){try{const u=new URL(s);return u.protocol==='https:'&&(u.hostname==='htn.com.br'||u.hostname.endsWith('.htn.com.br'))&&!u.username&&!u.password?u.href:'';}catch{return '';}}
let connection=null,ready=false,lastConnectionError=null;
const originalApi=window.HTNApi;
function connect(force=false){
 if(connection)return connection;
 if(ready&&!force)return Promise.resolve(true);
 if(navigator.onLine===false){$('#connection-label').textContent='Offline';return Promise.resolve(false);}
 $('#connection-label').textContent='Conectando…';$('#connection-dot').classList.remove('online');ready=false;
 connection=(async()=>{
   await window.HTN_WEB_GATEWAY.check();
   if(force){originalApi.clearSession();window.HTN_WEB_GATEWAY.reset();}
   // Placeholder is substituted by the authorized ID in the original PHP auth request.
   await originalApi.loginWithId('consulta-servidor',{remember:false,environment:'production'});
   state.grants=new Set(['product','similar']);ready=true;lastConnectionError=null;
   $('#connection-label').textContent='Conectado';$('#connection-dot').classList.add('online');$('#connection-info').hidden=true;return true;
 })().catch(e=>{ready=false;lastConnectionError=e;$('#connection-label').textContent='Indisponível';$('#connection-dot').classList.remove('online');$('#connection-info').hidden=false;$('#connection-error').textContent=friendly(e);return false;}).finally(()=>{connection=null;});
 return connection;
}
$('#retry-connection').onclick=()=>{ready=false;connect(true);};
window.addEventListener('online',()=>{ready=false;connect()});window.addEventListener('offline',()=>{ready=false;$('#connection-label').textContent='Offline';$('#connection-dot').classList.remove('online');});
let requestQueue=Promise.resolve();
async function performPath(path,timeout){
 if(!ready&&!await connect())throw lastConnectionError||Error('Não foi possível conectar ao serviço HTN.');
 try{const data=await originalApi.get(path,{timeout});return data.data;}
 catch(e){if(e.status===401){ready=false;if(await connect(true))return (await originalApi.get(path,{timeout})).data;}throw e;}
}
function apiGet(path,{timeout=30000}={}){
 const work=requestQueue.then(()=>performPath(path,Math.max(timeout,18000)));requestQueue=work.catch(()=>{});return work;
}
// Settings from the previous app cannot change the fixed branch.
try{localStorage.removeItem('htn_consulta_filial');localStorage.removeItem('htn_web_session_v1');sessionStorage.removeItem('htn_web_session_v1');}catch{}

function scanInto(input){if(!('BarcodeDetector' in window)){toast('Leitura automática indisponível. Digite o código ou use um coletor.');input.focus();return}const m=modal('Ler código de barras','<video id="scan-video" autoplay playsinline muted style="width:100%;border-radius:12px"></video><p>Posicione o código dentro da imagem.</p><div id="scan-error"></div>');let stream,timer,stopped=false;state.modalCleanup=()=>{stopped=true;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop())};(async()=>{try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});if(stopped){stream.getTracks().forEach(t=>t.stop());return}const v=$('#scan-video',m);v.srcObject=stream;const detector=new BarcodeDetector();const tick=async()=>{if(stopped)return;try{const codes=await detector.detect(v);if(codes.length){input.value=codes[0].rawValue;input.dataset.scanned='1';closeModal();input.dispatchEvent(new Event('input',{bubbles:true}));return}}catch{}timer=setTimeout(tick,240)};tick()}catch(e){$('#scan-error',m).innerHTML=alertBox(e,'Câmera indisponível')}})();}

function productPhotoSource(data,depth=0){
 if(!data||depth>5)return '';
 if(typeof data==='string'){
  const raw=data.trim();
  if(/^["[{]/.test(raw)){try{return productPhotoSource(JSON.parse(raw),depth+1);}catch{}}
  return materialImageSource(raw);
 }
 if(Array.isArray(data)){
  if(data.length===1)return productPhotoSource(data[0],depth+1);
  return data.every(x=>typeof x==='string')?materialImageSource(data):'';
 }
 if(typeof data!=='object')return '';
 const obj=normalizedKeys(data);
 for(const k of ['foto_base64','produto_foto','produto_foto_base64','produto_imagem','base64','foto','imagem','imagem_base64','url_imagem','foto_url','listhelper','data','result','dados','value','valor']){
  if(obj[k]){
   const src=productPhotoSource(obj[k],depth+1);
   if(src)return src;
  }
 }
 return '';
}
function shoePictures(){
 const gen=state.generation,session=A.session,cache=new Map(),requests=new Map(),watches=new Map();
 let active=true,running=0,bytes=0,queue=[];
 const alive=()=>active&&current(gen)&&A.session===session;
 const visible=btn=>alive()&&btn.isConnected&&content.contains(btn);
 const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{
  for(const entry of entries){
   if(!entry.isIntersecting)continue;
   const btn=entry.target,job=watches.get(btn);
   observer.unobserve(btn);watches.delete(btn);
   if(job&&visible(btn))enqueue(job);
  }
 },{root:content,rootMargin:'400px 0px'}):null;
 function clean(){
  for(const btn of watches.keys())if(!visible(btn)){observer?.unobserve(btn);watches.delete(btn);}
  queue=queue.filter(job=>visible(job.btn));
 }
 async function loadPath(path){
  if(cache.has(path))return cache.get(path);
  if(requests.has(path))return requests.get(path);
  const task=(async()=>{
   const data=await apiGet(C.q('/produto_foto',[['produto_caminhofoto',path]]),{timeout:18000});
   const src=productPhotoSource(data);
   if(alive()&&src&&src.length<=3000000){
    while(cache.size&&(bytes+src.length>8000000||cache.size>=20)){
     const first=cache.keys().next().value;bytes-=cache.get(first).length;cache.delete(first);
    }
    cache.set(path,src);bytes+=src.length;
   }
   return src;
  })();
  requests.set(path,task);
  try{return await task;}finally{requests.delete(path);}
 }
 async function resolve(job){
  const {btn,row,branch}=job;
  const photoPath=r=>I.text(pick(r,['produto_caminhofoto','produto_caminho_foto','caminho_foto','caminhofoto']));
  const embedded=r=>productPhotoSource(r);
  const direct=embedded(row);
  if(direct)return direct;
  let path=photoPath(row);
  return path?loadPath(path):'';
 }
 function missing(job,retry){
  const {btn}=job;if(!visible(btn))return;
  btn.classList.remove('ready','waiting');
  const label=retry?'Tentar de novo':'Sem foto';
  btn.innerHTML='<i class="bi '+(retry?'bi-arrow-clockwise':'bi-image')+'"></i><small>'+label+'</small>';
  btn.disabled=!retry;
  btn.setAttribute('aria-label',retry?'Tentar carregar a foto novamente':'Foto indisponível');
  btn.onclick=retry?()=>enqueue(job):null;
 }
 async function run(job){
  const {btn,row}=job;
  const src=await resolve(job);
  if(!visible(btn))return;
  if(!src){missing(job,false);return;}
  const alt=[I.text(row.marca_descr),I.text(row.modelo_descr),I.text(row.produto_descr)].filter(Boolean).join(' · ')||'Foto do produto';
  const img=new Image();img.alt=alt;img.decoding='async';
  await new Promise((ok,fail)=>{img.onload=ok;img.onerror=fail;img.src=src;});
  if(!visible(btn))return;
  btn.replaceChildren(img);
  const zoom=document.createElement('span');zoom.className='shoe-expand';zoom.innerHTML='<i class="bi bi-arrows-angle-expand"></i>';btn.append(zoom);
  if(job.offer)btn.append(job.offer);
  btn.classList.remove('waiting');btn.classList.add('ready');btn.disabled=false;
  btn.setAttribute('aria-label','Ampliar foto de '+alt);
  btn.onclick=()=>{
   if(!visible(btn))return;
   const box=photoModal('Foto do produto','<figure class="shoe-zoom"></figure>');
   const cap=document.createElement('figcaption');cap.textContent=alt;
   $('figure',box).append(img.cloneNode(),cap);
  };
 }
 function pump(){
  while(running<3&&queue.length&&alive()){
   const job=queue.shift();if(!visible(job.btn))continue;
   running++;
   run(job).catch(()=>missing(job,true)).finally(()=>{running--;pump();});
  }
 }
 function enqueue(job){
  job.btn.disabled=true;job.btn.onclick=null;job.btn.classList.add('waiting');
  job.btn.innerHTML='<span class="spinner" aria-hidden="true"></span>';
  job.btn.setAttribute('aria-label','Carregando foto do produto');
  queue.push(job);pump();
 }
 function mount(node,list,branch=''){
  clean();
  const all=$$('[data-photo]',node);
  all.forEach((btn,i)=>{
   const row=list[Number(btn.dataset.photo)];
   if(!row)return;
   const job={btn,row,branch,offer:$('.consulta-offer',btn)};
   if(!observer||i<2)enqueue(job);
   else {watches.set(btn,job);observer.observe(btn);}
  });
 }
 return {mount,clean,dispose(){active=false;observer?.disconnect();queue=[];watches.clear();cache.clear();requests.clear();}};
}


function productScreen(){
 const D=window.HTNConsultaData,gen=state.generation,pk='htn.consulta.options.v1';
 let pref={auto:true,proximity:true,similar:false,vibrate:true,sound:true,compact:false,economy:false,remember:true,accent:'lime'};try{pref={...pref,...JSON.parse(localStorage.getItem(pk)||'{}')}}catch{}
 let timer,req=0,relatedReq=0,last=null,cursor=0,nearby=[],nearBusy=false;
 screen('Consulta Produto','','bi-upc-scan','<div class="consulta-original"><div class="consulta-status"><span class="consulta-status-dot"></span><span id="consulta-status-text">Filial '+E(activeBranch()||'—')+'</span><button type="button" id="consulta-settings" class="icon-btn" aria-label="Ajustes da consulta"><i class="bi bi-gear"></i></button></div><form class="panel query-form consulta-query"><div class="consulta-heading"><h3>Localizar produto</h3><span class="consulta-query-kicker">Busca rápida</span></div><div class="consulta-fields lookup-fields">'+branchField()+'<div class="field lookup-code"><label for="lookup-code">Marca + código</label><div class="consulta-input"><input name="codigo" id="lookup-code" inputmode="numeric" enterkeyhint="search" autocomplete="off" placeholder="1234 567" maxlength="24" required><button type="button" id="consulta-clear" hidden class="icon-btn" aria-label="Limpar código"><i class="bi bi-x-lg"></i></button><button type="button" id="scan-product" class="icon-btn" aria-label="Ler código de barras"><i class="bi bi-camera"></i></button></div></div></div><div class="lookup-options"><div id="consulta-auto-hint" class="consulta-hint"></div><label class="consulta-mode"><input type="checkbox" id="consulta-barcode"> Código de barras</label></div><button class="btn primary full consulta-submit" type="submit"><i class="bi bi-search"></i> Consultar produto</button></form><div id="result" aria-live="polite"><div class="consulta-empty"><i class="bi bi-upc-scan"></i><strong>Pronto para consultar</strong><span>Digite a marca e o código ou use a câmera.</span></div></div></div>');
 const f=$('.consulta-query'),host=$('#result'),inp=$('input[name=codigo]',f),checker=$('#consulta-barcode');
 inp.inputMode='numeric'; inp.autocomplete='off';const root=$('.consulta-original');function applyPref(){root.dataset.accent=pref.accent;root.classList.toggle('consulta-compact',!!pref.compact);root.classList.toggle('consulta-economy',!!pref.economy);$('#consulta-auto-hint').innerHTML='<i class="bi bi-lightning-charge"></i> '+(pref.auto?'Busca automática':'Busca manual');}applyPref();function beep(ok=true){if(pref.vibrate)navigator.vibrate?.(ok?22:[30,40,30]);if(!pref.sound)return;try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;const c=new AC(),o=c.createOscillator(),g=c.createGain();o.frequency.value=ok?690:190;g.gain.value=.025;o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+.10);setTimeout(()=>c.close(),200);}catch{}}
 function parse(){const x=inp.value.trim();if(checker.checked)return C.parseBarcode(x);const parts=x.split(/[^0-9]+/).filter(Boolean);if(parts.length===2&&/^\d{1,8}$/.test(parts[0])&&/^\d{1,14}$/.test(parts[1]))return {marca:parts[0],produto:parts[1]};if(!/^\d{5,14}$/.test(x))throw Error('Informe a marca e o código do produto.');return {marca:x.slice(0,4),produto:x.slice(4)};}
 const pictures=shoePictures();
 const code=r=>AR.code(I.text(D.filial(r))),qty=r=>I.num(D.stock(r)),sz=r=>I.text(D.size(r));
 function products(raw){
  const list=htnCollection(raw,['produtos','registros','results','produto']);
  return list.map(footwearRow);
 }
 function sizesFrom(list){
  // O retorno da v29 associa o saldo da grade à filial de cada item.
  const out=[],fallback=[];
  for(const row of list){
   const stock=normalizedKeys(row.estoque),items=stock?.listhelper??(Array.isArray(stock)?stock:null);
   if(!Array.isArray(items)){fallback.push(row);continue;}
   for(const raw of items){
    if(!raw||typeof raw!=='object')continue;
    const item=normalizedKeys(raw);
    const n=I.text(pick(item,['estoque_num','numero','numeracao','tamanho','produto_tamanho','grade_num','num']));
    const q=I.num(pick(item,['estoque_qtde','estoque_qt','qtd_estoque','estoque_quantidade','quantidade','qtd','saldo']));
    if(!n||q===null)continue;
    out.push({...item,filial_cod:code(item)||code(row),filial_fantasia:D.filialName(item)||D.filialName(row),estoque_num:n,estoque_qtde:q});
   }
  }
  return out.concat(D.gradeRowsFromProducts(fallback));
 }
 function grade(list,b){
  const all=sizesFrom(list),explicit=all.some(r=>code(r));
  return all.filter(r=>(!explicit||code(r)===b)&&sz(r)&&qty(r)!==null&&qty(r)>=0);
 }
 function gradeHtml(list){
  const sizes=new Map();
  for(const x of list)sizes.set(sz(x),(sizes.get(sz(x))||0)+qty(x));
  if(!sizes.size)return empty('A consulta não retornou a grade de numerações.');
  return '<div class="consulta-grade" role="list">'+[...sizes.entries()].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR',{numeric:true})).map(([n,q])=>
   '<div role="listitem" data-size="'+E(n)+'" class="'+(q===0?'out-of-stock':'')+'"><small>Nº '+E(n)+'</small><strong>'+E(I.pt(q,0))+' <span>un.</span></strong></div>').join('')+'</div>';
 }
 function productSummary(r,v,branch,stock,total){
  const sale=I.num(D.promo(r)),price=I.num(D.price(r));
  const brand=r.marca_descr||I.text(D.brand(r)),model=r.modelo_descr;
  const name=r.produto_descr||model||'Produto '+v.produto;
  const tags=[model&&model!==name?model:'',I.text(D.color(r)),I.text(D.line(r))].filter(Boolean);
  const productCode=(r.marca_cod||v.marca)+' · '+(r.produto_cod||v.produto);
  const count=new Set(stock.map(sz)).size;
  return '<div class="lookup-found" id="lookup-found">'+
   '<div class="lookup-top"><span><i class="bi bi-shop"></i> Filial '+E(branch)+'</span><button type="button" id="lookup-again"><i class="bi bi-arrow-up"></i> Nova consulta</button></div>'+
   '<div class="lookup-body"><article class="panel consulta-product lookup-product">'+
   '<button type="button" data-photo="0" class="consulta-photo lookup-photo" disabled aria-label="Foto do produto">'+(sale>0?'<span class="consulta-offer">OFERTA</span>':'')+'</button>'+
   '<div class="lookup-meta"><div class="lookup-row"><span>'+E(brand||'Produto')+'</span><small aria-label="Marca e código">'+E(productCode)+'</small></div>'+
   '<h3>'+E(name)+'</h3>'+(tags.length?'<p>'+E([...new Set(tags)].join(' · '))+'</p>':'')+
   '<div class="lookup-cost">'+(sale>0&&price!==null?'<del>'+E(I.brl(price))+'</del>':'')+
   (sale>0||price!==null?'<strong>'+E(I.brl(sale>0?sale:price))+'</strong>':'<small>Preço não informado</small>')+
   (D.barcode(r)?'<small><i class="bi bi-upc"></i> '+E(I.text(D.barcode(r)))+'</small>':'')+'</div></div></article>'+
   '<section class="panel consulta-stock lookup-stock"><div class="consulta-heading"><div><h3>Grade por numeração</h3><small>Filial '+E(branch)+(count?' · '+count+(count===1?' tamanho':' tamanhos'):'')+'</small></div>'+
   '<span class="lookup-total"><small>Estoque</small><strong class="consulta-total">'+(total===null?'—':E(I.pt(total,0))+' un.')+'</strong></span></div>'+
   gradeHtml(stock)+'</section></div></div>';
 }
 function showProduct(id){
  const target=$('#lookup-found',host);
  const behavior=pref.economy||window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
  if(f.contains(document.activeElement))document.activeElement.blur();
  requestAnimationFrame(()=>{
   if(!target?.isConnected||!current(gen)||id!==req||!$('#modal').hidden)return;
   const top=content.scrollTop+target.getBoundingClientRect().top-content.getBoundingClientRect().top-7;
   content.scrollTo({top:Math.max(0,top),behavior});
  });
  $('#lookup-again',host).onclick=()=>{
   content.scrollTo({top:0,behavior});
   inp.focus({preventScroll:true});inp.select();
  };
 }
 function item(r,i){const p=D.price(r),promo=D.promo(r),col=D.color(r),model=D.model(r),line=D.line(r);return '<article class="panel consulta-product apk-product-card"><button type="button" data-photo="'+i+'" class="consulta-photo apk-product-media" aria-label="Ver foto do produto"><i class="bi bi-image"></i><small>Foto do produto</small>'+(promo!==''&&I.num(promo)>0?'<span class="consulta-offer">OFERTA</span>':'')+'</button><div class="consulta-product-body"><small class="consulta-kicker">'+E(D.brand(r)||'Produto')+'</small><h3>'+E(D.description(r))+'</h3><div class="consulta-tags">'+[D.productCode(r)?['bi-box',D.productCode(r)]:null,col?['bi-palette',col]:null,model?['bi-tag',model]:null,line?['bi-tag',line]:null,D.barcode(r)?['bi-upc',D.barcode(r)]:null].filter(Boolean).map(([ic,v])=>'<span><i class="bi '+ic+'"></i>'+E(v)+'</span>').join('')+'</div><div class="consulta-price">'+(promo!==''&&I.num(promo)>0?'<del>'+E(I.brl(I.num(p)))+'</del><strong>'+E(I.brl(I.num(promo)))+'</strong>':p!==''&&I.num(p)!==null?'<strong>'+E(I.brl(I.num(p)))+'</strong>':'<span>Preço não informado</span>')+'</div></div></article>';}
 function bindPhotos(node,list){pictures.mount(node,list);}
 function allowedStores(){return [...new Map(state.branches.map(r=>[AR.code(pick(r,['filial_cod','filial','codigo','cod_filial'])),pick(r,['filial_fantasia','filial_nome','descricao','nome'])]).filter(([c])=>c)).entries()];}
 function nearDisplay(){if(!last||!current(gen))return;const node=$('#consulta-near-results');if(!node)return;const shops=new Map();for(const row of nearby){const b=code(row);if(!b||b===last.branch||qty(row)<=0||!sz(row))continue;if(!shops.has(b))shops.set(b,[]);shops.get(b).push(row);}node.innerHTML=[...shops.entries()].sort((a,b)=>Number(a[0])-Number(b[0])).map(([br,list])=>'<article class="panel consulta-store"><div class="consulta-heading"><div><h3>'+E(allowedStores().find(([b])=>b===br)?.[1]||D.filialName(list[0])||'Filial '+br)+'</h3><small>Filial '+E(br)+'</small></div><strong class="consulta-total">'+E(list.reduce((a,r)=>a+qty(r),0))+' un.</strong></div>'+gradeHtml(list)+'</article>').join('')||(nearBusy?loading('Consultando lojas…'):empty('Nenhum saldo em outras lojas encontrado.'));const btn=$('#consulta-near');if(btn){btn.disabled=nearBusy;btn.hidden=false;btn.innerHTML='<i class="bi bi-geo-alt"></i> '+(nearBusy?'Consultando…':cursor?'Atualizar proximidades':'Consultar outras lojas');}}
 async function proximity(){
  if(!last||nearBusy)return;const ref=last,id=++relatedReq;nearBusy=true;
  const otherStocks=list=>sizesFrom(list).filter(r=>code(r)&&code(r)!==ref.branch&&qty(r)>0);
  nearby=otherStocks(ref.list);nearDisplay();
  try{
   // Reuse existing returned grades first, otherwise same product-specific endpoint as original.
   if(!nearby.length){const data=await apiGet(C.q('/produto',[['marca_cod',ref.code.marca],['produto_cod',ref.code.produto]]));if(!current(gen)||last!==ref||id!==relatedReq)return;nearby=otherStocks(products(data));}
   cursor=1;
  }catch(e){if(current(gen)&&last===ref&&id===relatedReq){nearBusy=false;nearDisplay();$('#consulta-near-results').innerHTML=alertBox(e);return;}}
  if(!current(gen)||last!==ref||id!==relatedReq)return;nearBusy=false;nearDisplay();
 }
 async function similar(){
  if(!last)return;const ref=last,node=$('#consulta-similar-results');
  node.innerHTML=loading();
  try{const list=products(await apiGet(C.q('/produto_similar',[['e.filial_cod','34'],['produto_cod',ref.code.produto]]))).filter(r=>String(D.productCode(r))!==String(ref.code.produto)||String(pick(r,['marca_cod']))!==String(ref.code.marca));if(!current(gen)||last!==ref)return;const shown=list.slice(0,40);node.innerHTML=shown.length?shown.map(item).join(''):empty('Nenhum produto similar encontrado.');bindPhotos(node,shown);}catch(e){if(current(gen)&&last===ref)node.innerHTML=alertBox(e);}
 }
 async function run(){clearTimeout(timer);if(!f.reportValidity())return;const id=++req;relatedReq++;nearBusy=false;last=null;cursor=0;nearby=[];applyPref();const b=$('button[type=submit]',f);b.disabled=true;host.innerHTML=loading('Consultando produto…');pictures.clean();try{const branch='34',v=parse(),data=await apiGet(C.q('/produto',[['marca_cod',v.marca],['filial_cod','34'],['produto_cod',v.produto]]));if(!current(gen)||id!==req)return;const list=products(data);if(!list.length){host.innerHTML=empty('Produto não encontrado.');$('#consulta-status-text').textContent='Filial '+branch;return;}
 const stock=grade(list,branch),same=list.some(x=>code(x))?list.filter(x=>code(x)===branch):list,r=same[0]||list[0];
 const total=stock.length?stock.reduce((a,x)=>a+qty(x),0):same.length&&(code(r)===branch||!sizesFrom(list).some(x=>code(x)))?(I.num(r.qtd_estoque)??qty(r)):null;
 last={branch,code:v,list,seen:new Set()};
 host.innerHTML=productSummary(r,v,branch,stock,total)+'<section class="consulta-related original-related"><div class="consulta-heading"><div><span class="consulta-kicker"><i class="bi bi-geo-alt"></i> PROXIMIDADES</span><h3>Estoque em outras lojas</h3></div><button type="button" id="consulta-near" class="btn secondary small"><i class="bi bi-arrow-clockwise"></i> Consultar</button></div><div class="consulta-context"><i class="bi bi-shop-window"></i><div><small>Produto consultado</small><strong>'+E(v.marca+' '+v.produto)+' · '+E(D.description(r))+'</strong><span>Filial '+E(branch)+'</span></div></div><div id="consulta-near-results"></div></section>'+(state.grants.has('similar')?'<button class="consulta-similar-link" type="button" id="consulta-similar"><i class="bi bi-boxes"></i><span><strong>Produtos similares</strong><small>Ver alternativas e fotos</small></span><i class="bi bi-chevron-right"></i></button><section id="consulta-similar-panel" class="consulta-related original-related" hidden><div class="consulta-heading"><button class="icon-btn" id="consulta-similar-back" type="button" aria-label="Voltar"><i class="bi bi-arrow-left"></i></button><h3>Produtos similares</h3><button class="icon-btn" id="consulta-similar-refresh" type="button" aria-label="Atualizar"><i class="bi bi-arrow-clockwise"></i></button></div><div id="consulta-similar-results"></div></section>':'');bindPhotos(host,[r]);showProduct(id);$('#consulta-near').onclick=proximity;if($('#consulta-similar')){$('#consulta-similar').onclick=()=>{$('#consulta-similar-panel').hidden=false;similar();$('#consulta-similar-panel').scrollIntoView({behavior:pref.economy?'auto':'smooth',block:'start'});};$('#consulta-similar-refresh').onclick=similar;$('#consulta-similar-back').onclick=()=>{$('#consulta-similar-panel').hidden=true;$('#consulta-similar').scrollIntoView({block:'center'});};}beep(true);$('#consulta-status-text').textContent='Filial '+branch+' · Consulta concluída';if(pref.proximity)proximity();if(pref.similar&&$('#consulta-similar'))similar();}catch(e){if(current(gen)&&id===req){host.innerHTML=alertBox(e);beep(false);$('#consulta-status-text').textContent='Não foi possível consultar';}}finally{if(id===req)b.disabled=false;}}
 f.onsubmit=e=>{e.preventDefault();run()};function auto(){clearTimeout(timer);if(pref.auto&&inp.value.replace(/\D/g,'').length>=7){$('#consulta-auto-hint').innerHTML='<i class="bi bi-lightning-charge"></i> Consultando automaticamente…';timer=setTimeout(()=>{if(current(gen)){applyPref();run();}},850);}}function changed(){
   req++;relatedReq++;last=null;nearBusy=false;clearTimeout(timer);
   $('button[type=submit]',f).disabled=false;$('#consulta-clear').hidden=!inp.value;applyPref();
   if($('.lookup-found',host)||$('.loading',host)){
    host.innerHTML=empty('Consulte para ver a grade desta unidade.');pictures.clean();
   }
   $('#consulta-status-text').textContent='Filial 34';$('[name=filial]',f).value='34';
  }
  inp.oninput=()=>{if(inp.dataset.scanned){checker.checked=true;delete inp.dataset.scanned;}changed();auto();};
  checker.onchange=()=>{changed();auto();};
  $('input[name=filial]',f).oninput=changed;
  $('#scan-product').onclick=()=>scanInto(inp);
  $('#consulta-clear').onclick=()=>{inp.value='';changed();host.innerHTML=empty('Informe a marca e o código do produto.');inp.focus();};
 $('#consulta-settings').onclick=()=>{const m=modal('Ajustes da consulta','<div class="settings-group-label">Cor de destaque</div><div class="theme-colors">'+[['lime','HTN','#b7e51f'],['cyan','Azul','#22d3ee'],['violet','Violeta','#a78bfa'],['orange','Laranja','#fb923c']].map(([k,title,c])=>'<button class="accent-choice '+(pref.accent===k?'selected':'')+'" data-col="'+k+'" style="--swatch:'+c+'"><span></span>'+title+'</button>').join('')+'</div><div class="consulta-options">'+[['auto','Pesquisa automática','Consulta ao terminar de digitar'],['proximity','Proximidades automáticas','Carregar outras lojas com saldo'],['similar','Pré-carregar similares','Buscar alternativas em segundo plano'],['compact','Modo compacto','Espaçamento reduzido'],['economy','Modo econômico','Menos efeitos visuais'],['sound','Sons de retorno','Aviso ao concluir a consulta'],['vibrate','Vibração','Retorno tátil']].filter(([k])=>k!=='remember'||isAdmin()).map(([k,title,desc])=>'<label class="setting-switch"><span><strong>'+title+'</strong><small>'+desc+'</small></span><input type="checkbox" data-pref="'+k+'" '+(pref[k]?'checked':'')+'><i></i></label>').join('')+'</div><button class="btn secondary full" id="consulta-reset">Restaurar configurações</button>');const save=()=>{localStorage.setItem(pk,JSON.stringify(pref));applyPref();};$$('[data-pref]',m).forEach(e=>e.onchange=()=>{pref[e.dataset.pref]=e.checked;save()});$$('[data-col]',m).forEach(e=>e.onclick=()=>{pref.accent=e.dataset.col;save();$$('[data-col]',m).forEach(b=>b.classList.toggle('selected',b===e))});$('#consulta-reset',m).onclick=()=>{localStorage.removeItem(pk);closeModal();go('product');};};
 state.refresh=()=>{if(inp.value.trim())run();};state.cleanup=()=>{clearTimeout(timer);req++;relatedReq++;pictures.dispose();};
}

function footwearRow(raw){
 const r=normalizedKeys(raw);
 const label=(...fields)=>{for(const k of fields){const v=I.text(r[k]);if(v)return v;}return '';};
 const number=(...fields)=>{for(const k of fields){const v=I.num(r[k]);if(v!=null)return v;}return null;};
 return {...r,
  marca_descr:label('marca_descr','marca_descricao','marca_nome','nome_marca','produto_marca','marca'),
  modelo_descr:label('modelo_descr','modelo_descricao','modelo_nome','produto_modelo','modelo','referencia'),
  produto_descr:label('produto_descr','produto_descricao','descricao','produto_nome','nome','desc_produto'),
  produto_cod:label('produto_cod','cod_produto','codigo_produto','produto_codigo','codigo'),
  marca_cod:label('marca_cod','cod_marca','codigo_marca'),
  qtd_estoque:number('qtd_estoque','estoque_qtde','estoque_qt','saldo_estoque','estoque_quantidade','quantidade_estoque','qtd_disponivel','estoque'),
  qtd_vendas:number('qtd_vendas','quantidade_vendida','quantidade_vendas','qtde_vendas','vendas_qtde','qtd_vendida','vendas')
 };
}

function normalizedKeys(row){
 if(!row||Array.isArray(row)||typeof row!=='object')return row;
 const out={...row};
 for(const k of Object.keys(row)){
  const field=k.trim().toLowerCase();
  if(field!==k&&!Object.hasOwnProperty.call(out,field)&&field!=='__proto__')out[field]=row[k];
 }
 return out;
}
function emptyCollectionMessage(v){
 return typeof v==='string'&&/^(?:sem (?:dados|registros|resultados)|nenhum(?:a)? (?:dado|item|registro|produto|resultado|informação|operação)(?: encontrad[oa])?|fim da (?:lista|consulta)|no data|null)[.!\s]*$/iu.test(v.trim());
}
function htnCollection(input,extra=[]){
 const wrappers=[...extra,'listhelper','rows','itens','items','records','dados','resultados','lista','collection','payload','content','result','data'];
 let val=input;
 for(let i=0;i<10;i++){
  if(val==null||val===''||emptyCollectionMessage(val))return [];
  if(typeof val==='string'){
   try{val=JSON.parse(val.trim());continue;}catch{throw Error('O serviço devolveu uma lista ilegível.');}
  }
  if(Array.isArray(val)){
   if(val.length===1&&(Array.isArray(val[0])||typeof val[0]==='string'&&/^\s*[\[{]/.test(val[0]))){val=val[0];continue;}
   if(val.length===1&&val[0]&&typeof val[0]==='object'){
    const r=normalizedKeys(val[0]);
    if(wrappers.some(k=>Array.isArray(r[k])||r[k]?.listHelper)){val=r;continue;}
   }
   return val.map(r=>{
    if(typeof r==='string'&&/^\s*\{/.test(r)){try{r=JSON.parse(r);}catch{}}
    return normalizedKeys(r);
   }).filter(r=>r&&typeof r==='object'&&!Array.isArray(r));
  }
  if(typeof val!=='object')throw Error('O serviço devolveu uma lista inesperada.');
  const obj=normalizedKeys(val);
  if(!Object.keys(obj).length)return [];
  if(obj.error||obj.erro||obj.success===false||obj.ok===false||Number(obj.status)>=400)throw Error('O serviço recusou a consulta.');
  const prop=wrappers.find(k=>Object.hasOwnProperty.call(obj,k)&&
    (obj[k]===null||typeof obj[k]==='object'||typeof obj[k]==='string'&&(/^\s*[\[{]/.test(obj[k])||emptyCollectionMessage(obj[k]))));
  if(prop){val=obj[prop];continue;}
  if(emptyCollectionMessage(obj.message||obj.mensagem||obj.msg))return [];
  return [obj];
 }
 throw Error('A resposta tem listas aninhadas demais.');
}

function materialImageSource(value,level=0){
 if(!value||level>4)return '';
 if(Array.isArray(value)){
  if(value.length===1)return materialImageSource(value[0],level+1);
  if(value.length&&value.length<=10000&&value.every(p=>typeof p==='string'))return materialImageSource(value.join(''),level+1);
  return '';
 }
 if(typeof value==='object')return materialImageSource(pick(value,['foto_base64','base64','data','valor','value','listHelper']),level+1);
 if(typeof value!=='string')return '';
 let s=value.trim();
 if(/^https:\/\//i.test(s))return imageSource(s);
 if(s.length>16000000)return '';
 if(/^["[{]/.test(s)){try{return materialImageSource(JSON.parse(s),level+1);}catch{}}
 s=s.replace(/^data:image\/(?:jpe?g|png|webp|gif)\s*;\s*base64\s*,/i,'')
    .replace(/\\[rn]|\s/g,'').replace(/\\\//g,'/').replace(/-/g,'+').replace(/_/g,'/');
 const kind=s.startsWith('/9j/')?'jpeg':s.startsWith('iVBORw0')?'png':s.startsWith('UklGR')?'webp':s.startsWith('R0lGOD')?'gif':'';
 if(!kind||s.length<16||s.length%4===1||!/^[a-zA-Z0-9+/]+={0,2}$/.test(s))return '';
 return 'data:image/'+kind+';base64,'+s.padEnd(s.length+(4-s.length%4)%4,'=');
}

productScreen();connect();
})();
