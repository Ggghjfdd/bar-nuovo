/* ============================================================
   INVENTARIO CON FOTOCAMERA DEL TELEFONO
   - legge i barcode con la telecamera (BarcodeDetector del telefono, oppure ZXing se manca)
   - pagina blu come l'ordine: elenco di TUTTI i prodotti, su ogni riga si scrive solo la quantità (−/+), niente pop-up
   - la fotocamera è facoltativa: il barcode letto porta alla riga giusta
   - la conta si salva sul telefono (stessa chiave dell'inventario con pistola)
   - APPLICA corregge le giacenze con rettifica_giacenza, come l'inventario normale
   Usa le funzioni globali dell'app: supa, S, $, esc, resolve, askConfirm, showWarning,
   showError, showSuccess, toast, loadInventory, errMsg, caricaScript, refocus
   ============================================================ */
(function(){
'use strict';
const KEY = 'bt_inventario_v1';
const ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
const nomeP = p => ((p.marca||'')+' '+(p.nome||'')).trim();
const C = { counts:new Map(), tab:'all', q:'', stream:null, det:null, zx:null, cv:null, timer:0,
            paused:false, working:false, last:'', lastTs:0, notFound:'', notFoundTs:0, cur:null, applying:false,
            invId:null, srv:'?', syncT:0, syncBusy:false, dirty:false };

function load(){ try{ const j=JSON.parse(localStorage.getItem(KEY)||'[]'); C.counts=new Map(Array.isArray(j)?j:[]); }catch(e){ C.counts=new Map(); } }
function save(){ try{ localStorage.setItem(KEY, JSON.stringify([...C.counts])); }catch(e){} queueSync(); }

/* ---------- salvataggio sul server (sopravvive a blocchi, telefono cambiato, app chiusa) ---------- */
const conteObj = () => Object.fromEntries(C.counts);
function srvLabel(){
  return C.srv==='ok' ? '☁ salvato' : C.srv==='pending' ? '☁ salvo…' : C.srv==='off' ? '⚠ solo su questo telefono' : C.srv==='err' ? '⚠ non salvato online, riprovo' : '';
}
function queueSync(delay){
  C.dirty=true; clearTimeout(C.syncT);
  if(C.srv==='off') return;
  C.srv='pending'; paintSub();
  C.syncT=setTimeout(doSync, delay===undefined?400:delay);
}
async function doSync(){
  if(C.syncBusy){ C.syncT=setTimeout(doSync,600); return; }
  if(C.srv==='off' || !C.dirty) return;
  C.syncBusy=true; const mine=conteObj(); C.dirty=false;
  try{
    if(!C.invId){
      if(!C.counts.size){ C.srv='ok'; C.syncBusy=false; paintSub(); return; }
      const snap=S.inv.map(p=>({c:p.code,n:nomeP(p),q:p.qty}));
      const r=await supa.rpc('inventario_nuovo',{p_snapshot:snap}); if(r.error) throw r.error; C.invId=r.data;
    }
    const r=await supa.rpc('inventario_salva',{p_id:C.invId,p_conte:mine}); if(r.error) throw r.error;
    if(r.data===false){ C.invId=null; C.dirty=true; throw new Error('conta chiusa'); }
    C.srv='ok';
  }catch(e){
    const m=String((e&&e.message)||e);
    if(/inventario_|function|schema cache|does not exist|PGRST20/i.test(m)){ C.srv='off'; }
    else { C.srv='err'; C.dirty=true; C.syncT=setTimeout(doSync,10000); }
  }
  C.syncBusy=false; paintSub();
}
async function flush(){ clearTimeout(C.syncT); if(C.dirty && C.srv!=='off'){ await doSync(); } }
function paintSub(){ const el=$('icSub'); if(el) el.textContent = srvLabel() || 'Scrivi solo i pacchetti: si salva da solo'; }
/* all'apertura: riprende la conta lasciata a metà dal server e la unisce a quella locale */
async function resumeFromServer(){
  try{
    const r=await supa.rpc('inventario_corrente'); if(r.error) throw r.error;
    C.srv='ok';
    if(r.data && r.data.id){
      C.invId=r.data.id;
      const srv=r.data.conte||{};
      for(const [k,v] of Object.entries(srv)){
        const loc=C.counts.get(k); if(!loc || (v.ts||0)>(loc.ts||0)) C.counts.set(k,v);
      }
      try{ localStorage.setItem(KEY, JSON.stringify([...C.counts])); }catch(e){}
      if(Object.keys(conteObj()).length>Object.keys(srv).length){ C.dirty=true; doSync(); }
    }
  }catch(e){
    const m=String((e&&e.message)||e);
    C.srv = /inventario_|function|schema cache|does not exist|PGRST20/i.test(m) ? 'off' : 'err';
  }
}

/* ---------- schermata (stile "ordine": blu scuro, elenco completo, si scrive solo la quantita') ---------- */
function ensure(){
  if($('icModal')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div id="icModal" class="modal hidden fixed inset-0 z-[260] flex flex-col text-white" style="background:#0A1A3A;padding-top:env(safe-area-inset-top)">
    <div class="px-4 py-3 flex items-center justify-between gap-2" style="background:#06122B">
      <div class="min-w-0"><h3 class="font-black text-[18px] leading-tight">INVENTARIO DI ANDREA</h3><p id="icSub" class="text-[11px] text-slate-300 mt-1"></p></div>
      <button data-ic="close" aria-label="Salva ed esci" class="shrink-0 w-12 h-12 min-h-0 bg-white/15 rounded-full font-black text-[22px]">✕</button>
    </div>
    <div class="px-3 py-2 bg-yellow-300 flex items-center justify-between gap-3">
      <div><p class="text-[11px] font-black text-slate-700">CONTATI</p><p id="icTot" class="font-black text-[24px] leading-tight text-slate-900"></p></div>
      <p id="icMiss" class="font-black text-[15px] text-slate-900 text-right"></p>
    </div>
    <div class="h-1.5 bg-slate-700"><div id="icBar" class="h-1.5 bg-emerald-400" style="width:0%"></div></div>
    <div id="icCamBox" class="hidden relative bg-black" style="height:26vh;min-height:150px">
      <video id="icVideo" playsinline muted class="w-full h-full object-cover"></video>
      <div class="absolute inset-0 pointer-events-none flex items-center justify-center"><div class="w-[78%] h-[50%] border-4 border-emerald-400/90 rounded-2xl relative"><div class="absolute left-2 right-2 top-1/2 h-[3px] bg-red-500/80"></div></div></div>
      <div id="icStatus" class="absolute left-0 right-0 bottom-0 bg-black/70 text-white text-[12px] font-bold px-3 py-1.5 text-center"></div>
    </div>
    <div class="px-3 pt-2 flex gap-2">
      <input id="icSearch" type="search" placeholder="Cerca per nome..." class="flex-1 min-w-0 bg-white text-slate-900 border-2 border-white rounded-xl px-3 py-3 font-bold text-[14px]">
      <button id="icCamBtn" data-ic="cam" aria-label="Fotocamera" class="shrink-0 w-12 min-h-0 rounded-xl font-black text-[20px] bg-white text-slate-900">📷</button>
      <button id="icToggle" data-ic="toggle" class="shrink-0 px-3 rounded-xl font-black text-[12px] min-h-0 bg-white text-slate-900"></button>
    </div>
    <div id="icList" class="flex-1 overflow-auto px-3 py-2 space-y-2"></div>
    <div class="p-3 border-t" style="border-color:#25427A;background:#06122B">
      <div class="grid grid-cols-2 gap-2">
        <button data-ic="zero" class="border-2 border-slate-400 text-white rounded-xl py-3 font-black text-[12px] min-h-0">NON CONTATI = 0</button>
        <button data-ic="apply" id="icApply" class="rounded-xl py-3 font-black text-[13px] min-h-0">HO FINITO · APPLICA</button>
      </div>
      <p class="text-center mt-1"><button data-ic="restart" class="text-[11px] underline text-slate-400 min-h-0">Ricomincia la conta da zero</button></p>
    </div>
  </div>`);
  const m=$('icModal');
  m.addEventListener('click', e=>{ const el=e.target.closest('[data-ic]'); if(!el) return; const f=ACT[el.dataset.ic]; if(f) f(el.dataset.c); });
  m.addEventListener('input', e=>{
    const t=e.target;
    if(t.id==='icSearch'){ C.q=t.value; renderList(); return; }
    if(t.dataset && t.dataset.icq){ t.value=t.value.replace(/\D/g,'').slice(0,5); setQ(t.dataset.icq, t.value, true); }
  });
  m.addEventListener('keydown', e=>{
    if(e.key==='Enter' && e.target.dataset && e.target.dataset.icq){
      e.preventDefault();
      const all=[...document.querySelectorAll('#icList input[data-icq]')], i=all.indexOf(e.target);
      if(all[i+1]) all[i+1].focus(); else e.target.blur();
    }
  });
  m.addEventListener('focusin', e=>{ if(e.target.dataset && e.target.dataset.icq) setTimeout(()=>{ try{ e.target.select(); }catch(x){} },30); });
}

function status(t){ const s=$('icStatus'); if(s) s.textContent=t||''; }
const nContati = () => [...C.counts.keys()].filter(k=>S.byCode.has(k)).length;

function paintTot(){
  if(!$('icModal')) return;
  const tot=S.inv.length, n=nContati();
  paintSub();
  $('icTot').textContent = n+' su '+tot;
  $('icMiss').innerHTML = (tot-n>0? 'ne mancano '+(tot-n) : '🎉 tutti contati');
  $('icBar').style.width = (tot? Math.round(n*100/tot):0)+'%';
  $('icToggle').textContent = C.tab==='todo' ? 'TUTTI I PRODOTTI' : 'SOLO DA CONTARE ('+Math.max(0,tot-n)+')';
  $('icApply').className='rounded-xl py-3 font-black text-[13px] min-h-0 '+(n?'bg-emerald-500 text-white':'bg-slate-600 text-slate-300');
}
function render(){ paintTot(); renderList(); }

const rowCls = done => done ? 'bg-emerald-900 border-emerald-400' : 'border-[#25427A]';
function rowHtml(p){
  const c=esc(p.code), k=C.counts.get(p.code), done=!!k, noBc=/^NOBARCODE_/.test(p.code);
  return `<div data-row="${c}" style="${done?'':'background:#13294F'}" class="${rowCls(done)} border rounded-xl p-2.5 flex items-center gap-2">
    <div class="min-w-0 flex-1"><p class="font-bold text-[13px] break-words text-white">${esc(nomeP(p))}</p>${noBc?'<p class="text-[10px] font-bold text-slate-400">senza barcode: cercalo per nome</p>':''}</div>
    <button data-ic="minus" data-c="${c}" aria-label="Uno in meno" class="w-12 h-12 min-h-0 bg-white text-slate-900 rounded-full font-black text-[22px]">−</button>
    <input data-icq="${c}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="5" autocomplete="off" placeholder="–" value="${done?k.counted:''}" aria-label="Pacchetti contati" class="w-16 h-12 text-center border-2 border-slate-300 rounded-xl font-black text-[20px] bg-white text-slate-900">
    <button data-ic="plus" data-c="${c}" aria-label="Uno in più" class="w-12 h-12 min-h-0 bg-yellow-400 text-slate-900 rounded-full font-black text-[22px]">+</button>
  </div>`;
}
function renderList(){
  const box=$('icList'); if(!box) return;
  const q=(C.q||'').toLowerCase().trim();
  let rows=S.inv.filter(p=>{
    if(C.tab==='todo' && C.counts.has(p.code)) return false;
    return !q || (nomeP(p)+' '+(p.codice_aams||'')).toLowerCase().includes(q);
  }).sort((a,b)=>nomeP(a).localeCompare(nomeP(b)));
  box.innerHTML = rows.map(rowHtml).join('') ||
    `<p class="text-center text-[13px] font-bold text-slate-300 py-10">${C.tab==='todo'&&!q?'🎉 Hai contato tutto!':'Nessun prodotto trovato'}</p>`;
}
/* scrive la quantita' di UN prodotto: vuoto = non contato, 0 = contato zero. Non ridisegna l'elenco (si scrive veloce). */
function setQ(code, v, fromInput){
  const p=S.byCode.get(code); if(!p) return;
  const s=String(v).trim();
  if(s===''){ C.counts.delete(code); }
  else { const n=Math.max(0,Math.min(99999,parseInt(s,10)||0)); const old=C.counts.get(code); C.counts.set(code,{counted:n,sys:old?old.sys:p.qty,ts:Date.now()}); }
  save(); paintTot();
  const row=document.querySelector('#icList [data-row="'+CSS.escape(code)+'"]');
  if(row){
    const k=C.counts.get(code), inp=row.querySelector('input');
    if(inp && !fromInput) inp.value = k?String(k.counted):'';
    row.className = rowCls(!!k)+' border rounded-xl p-2.5 flex items-center gap-2';
    row.style.background = k ? '' : '#13294F';
  }
}
function bump(code,d){ const k=C.counts.get(code); setQ(code, k? Math.max(0,k.counted+d) : (d>0?1:0)); }
/* il barcode letto porta alla riga: la evidenzia e mette il cursore sulla quantita' */
function goRow(p){
  C.q=''; const s=$('icSearch'); if(s) s.value='';
  if(C.tab==='todo' && C.counts.has(p.code)) C.tab='all';
  renderList(); paintTot();
  const row=document.querySelector('#icList [data-row="'+CSS.escape(p.code)+'"]'); if(!row) return;
  row.scrollIntoView({block:'center'});
  row.style.outline='4px solid #FACC15'; setTimeout(()=>{ row.style.outline=''; },1800);
  const i=row.querySelector('input'); if(i){ i.focus(); try{ i.select(); }catch(e){} }
}

/* ---------- fotocamera ---------- */
async function engineInit(){
  if(C.det || C.zx) return;
  if('BarcodeDetector' in window){
    try{ C.det=new window.BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e']}); return; }catch(e){}
  }
  if(!window.ZXing) await caricaScript(ZXING_URL);
  const Z=window.ZXing, hints=new Map();
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS,[Z.BarcodeFormat.EAN_13,Z.BarcodeFormat.EAN_8,Z.BarcodeFormat.UPC_A,Z.BarcodeFormat.UPC_E]);
  hints.set(Z.DecodeHintType.TRY_HARDER,true);
  C.zx=new Z.MultiFormatReader(); C.zx.setHints(hints);
  C.cv=document.createElement('canvas');
}
async function camStart(){
  if(C.stream) return;
  $('icCamBox').classList.remove('hidden');
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ status('Fotocamera non disponibile su questo telefono/pagina: usa la ricerca per nome.'); return; }
  status('Accendo la fotocamera…');
  try{
    C.stream=await navigator.mediaDevices.getUserMedia({ video:{ facingMode:{ideal:'environment'}, width:{ideal:1280}, height:{ideal:720} }, audio:false });
  }catch(e){
    status(e && e.name==='NotAllowedError' ? 'Permesso negato: consenti la fotocamera a questo sito nelle impostazioni del telefono.' : 'Fotocamera non disponibile ('+((e&&e.name)||'errore')+'). Usa la ricerca per nome.');
    return;
  }
  const v=$('icVideo'); v.srcObject=C.stream; v.muted=true; v.setAttribute('playsinline','');
  try{ await v.play(); }catch(e){}
  try{ await engineInit(); }catch(e){ status('Non riesco a caricare il lettore di barcode (serve internet). Usa la ricerca per nome.'); return; }
  status('Inquadra il barcode: ti porto alla riga');
  loop();
}
function camStop(){
  clearTimeout(C.timer); C.timer=0;
  if(C.stream){ C.stream.getTracks().forEach(t=>t.stop()); C.stream=null; }
  const v=$('icVideo'); if(v) v.srcObject=null;
  const b=$('icCamBox'); if(b) b.classList.add('hidden');
}
async function detect(){
  const v=$('icVideo'); if(!v || !v.videoWidth) return null;
  if(C.det){ const r=await C.det.detect(v); return r && r[0] ? r[0].rawValue : null; }
  const sc=Math.min(1, 1000/v.videoWidth), w=Math.round(v.videoWidth*sc), h=Math.round(v.videoHeight*sc);
  C.cv.width=w; C.cv.height=h;
  C.cv.getContext('2d',{willReadFrequently:true}).drawImage(v,0,0,w,h);
  const Z=window.ZXing;
  try{ return C.zx.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(C.cv)))).getText(); }
  catch(e){ return null; }
}
async function loop(){
  if(!C.stream) return;
  if(!C.paused && !C.working && true){
    C.working=true;
    try{ const code=await detect(); if(code) onCode(code); }catch(e){}
    C.working=false;
  }
  C.timer=setTimeout(loop, C.det?120:200);
}
function onCode(raw){
  const code=String(raw||'').replace(/\D/g,''); if(code.length<6) return;
  const now=Date.now();
  if(code===C.last && now-C.lastTs<2500){ return; }
  C.last=code; C.lastTs=now;
  const r=resolve([code]);
  if(r.ambiguous){ status('Codice '+code+': più prodotti corrispondono, cercalo per nome'); return; }
  if(!r.prod){
    if(!(C.notFound===code && now-C.notFoundTs<4000)){ C.notFound=code; C.notFoundTs=now; status('Codice '+code+' non trovato: cercalo per nome'); try{ navigator.vibrate&&navigator.vibrate([80,60,80]); }catch(e){} }
    return;
  }
  try{ navigator.vibrate&&navigator.vibrate(60); }catch(e){}
  status('Trovato: '+nomeP(r.prod));
  goRow(r.prod);
}

/* ---------- applica ---------- */
async function apply(){
  if(C.applying || !C.counts.size) return;
  const finito=await askConfirm('Hai finito di contare TUTTE le sigarette?\n\nSÌ: controllo le differenze e aggiorno il magazzino.\nNO: salvo quello che hai contato e potrai continuare quando vuoi.',{title:'HAI FINITO L\'INVENTARIO?',ok:'SÌ, HO FINITO',cancel:'NO, CONTINUO DOPO'});
  if(!finito){ await uscitaSalvata(); return; }
  const todo=[...C.counts].map(([code,c])=>({code,c,p:S.byCode.get(code),d:c.counted-c.sys})).filter(x=>x.p && x.d!==0);
  const uguali=C.counts.size-todo.length;
  const mancano=Math.max(0, S.inv.length-[...C.counts.keys()].filter(k=>S.byCode.has(k)).length);
  if(!todo.length){
    if(await askConfirm('Nessuna differenza: le quantità contate coincidono con il sistema.\nChiudere e cancellare la conta?',{title:'TUTTO ALLINEATO',ok:'CHIUDI'})){ try{ if(C.invId) await supa.rpc('inventario_chiudi',{p_id:C.invId,p_stato:'applicato',p_conte:conteObj()}); }catch(e){} C.invId=null; C.counts=new Map(); try{ localStorage.removeItem(KEY); }catch(e){} C.dirty=false; close(); }
    return;
  }
  const tot=todo.reduce((s,x)=>s+x.d,0);
  const righe=todo.slice(0,8).map(x=>'• '+nomeP(x.p)+': '+x.c.sys+' → '+x.c.counted).join('\n')+(todo.length>8?'\n… e altri '+(todo.length-8):'');
  if(!(await askConfirm('Correggo '+todo.length+' prodotti (differenza totale '+(tot>0?'+':'')+tot+' pz).\n'+uguali+' già giusti.\n'+(mancano?'ATTENZIONE: '+mancano+' prodotti non sono stati contati e restano invariati.\n':'')+'\n'+righe,{title:'APPLICA INVENTARIO',ok:'APPLICA'}))) return;
  C.applying=true; let fatti=0; const errori=[];
  for(const x of todo){
    try{
      const { error } = await supa.rpc('rettifica_giacenza', { p_barcode:x.code, p_delta:x.d });
      if(error) throw error;
      C.counts.delete(x.code); fatti++; save();
    }catch(e){ errori.push(nomeP(x.p)+': '+errMsg(e)); }
  }
  for(const [code,c] of [...C.counts]){ if(c.counted===c.sys) C.counts.delete(code); }
  save(); C.applying=false;
  await loadInventory(true);
  if(errori.length){ render(); showError('Corretti '+fatti+' prodotti.\nNon riusciti:\n'+errori.slice(0,5).join('\n')+'\n\nI non riusciti restano nella conta: riprova.','INVENTARIO PARZIALE'); }
  else {
    try{ if(C.invId){ await supa.rpc('inventario_chiudi',{p_id:C.invId,p_stato:'applicato',p_conte:conteObj()}); } }catch(e){}
    C.invId=null; C.dirty=false; close(); showSuccess('Inventario applicato: '+fatti+' prodotti corretti.\nLa fotografia di prima resta salvata nello storico.','FATTO');
  }
}
async function zero(){
  const resto=S.inv.filter(p=>!C.counts.has(p.code));
  if(!resto.length){ toast('Hai già contato tutto','',1200); return; }
  if(!(await askConfirm('Segno a 0 pezzi i '+resto.length+' prodotti NON ancora contati?\n(Fallo solo se hai passato tutto lo scaffale: poi puoi sempre correggere uno per uno.)',{title:'NON CONTATI = 0',ok:'METTI A 0',danger:true}))) return;
  resto.forEach(p=>C.counts.set(p.code,{counted:0,sys:p.qty,ts:Date.now()}));
  save(); render();
}

async function uscitaSalvata(){
  await flush(); const n=C.counts.size;
  close();
  if(n) toast('Conta salvata', n+' prodotti: la riprendi quando vuoi', 2600);
}
async function restart(){
  if(!(await askConfirm('Cancello tutta la conta fatta finora e ricomincio da zero?',{title:'RICOMINCIA',ok:'CANCELLA',danger:true}))) return;
  try{ if(C.invId) await supa.rpc('inventario_chiudi',{p_id:C.invId,p_stato:'annullato',p_conte:conteObj()}); }catch(e){}
  C.invId=null; C.counts=new Map(); try{ localStorage.removeItem(KEY); }catch(e){} C.dirty=false; render();
}
const ACT = {
  restart: ()=>restart(),
  close: ()=>uscitaSalvata(),
  cam: ()=>{ if(C.stream) camStop(); else camStart(); },
  toggle: ()=>{ C.tab = C.tab==='todo'?'all':'todo'; render(); },
  minus: c=>bump(c,-1),
  plus: c=>bump(c,1),
  apply: ()=>apply(),
  zero: ()=>zero()
};

async function start(){
  if(!S.loaded){ showWarning('Catalogo non ancora caricato.','ATTENDI'); return; }
  ensure(); load(); C.tab='all'; C.q=''; $('icSearch').value=''; C.paused=false; C.last='';
  C.invId=null; C.srv='pending'; C.dirty=false;
  $('icModal').classList.remove('hidden');
  render();
  await resumeFromServer();
  render();
}
function close(){ camStop(); const m=$('icModal'); if(m) m.classList.add('hidden'); if(typeof refocus==='function') refocus(); }

document.addEventListener('visibilitychange', ()=>{ if(document.hidden && C.dirty) flush(); });
window.invCamStart = start;
window.__icTest = { C, onCode, render, setQ, goRow };
})();
