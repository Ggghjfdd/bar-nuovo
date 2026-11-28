/* ============================================================
   AGGIUNGI PRODOTTI (dal Magazzino) - inserimento veloce
   - barcode: con la fotocamera (📷), con la pistola o a mano
   - Invio passa al campo dopo; all'ultimo Invio salva e si riparte col prodotto successivo
   - se scrivi il codice AAMS propone nome e prezzo dal catalogo Logista (si possono cambiare)
   - se il barcode esiste gia' somma i pezzi alla giacenza (come "carico manuale")
   Usa le funzioni globali dell'app: supa, S, $, esc, num, normCode, resolve, loadInventory,
   askConfirm, showWarning, showError, toast, errMsg
   ============================================================ */
(function(){
'use strict';
const N = { cat:null, fatti:[], busy:false, scanning:false, ex:null };
const ids = ['npCode','npAams','npNome','npPrezzo','npQty'];

async function catalogo(){
  if(N.cat) return N.cat;
  try{ const j=await (await fetch('./catalogo_logista.json')).json(); N.cat=new Map(); for(const r of j.rows){ const k=String(r[0]).trim().replace(/^0+/,''); if(k && !N.cat.has(k)) N.cat.set(k,r); } }catch(e){ N.cat=new Map(); }
  return N.cat;
}
/* prezzo al pubblico del pacchetto dal catalogo (€/kg convenzionale x peso del pacchetto) */
function prezzoPacco(r){
  const eurKg=parseFloat(r[4]); if(!(eurKg>0)) return null;
  const g=/\*\s*(\d+)\s*GR/i.exec(r[1]); if(g) return Math.round(eurKg*(+g[1]/1000)*100)/100;
  if(/^SIGARETTE$/.test(String(r[2]).trim()) && /\*(AST20|CART20|20PZ|2A)/i.test(r[1])) return Math.round(eurKg*0.02*100)/100;
  return null;
}

function ensure(){
  if($('npModal')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div id="npModal" class="modal hidden fixed inset-0 z-[255] flex flex-col text-white" style="background:#0A1A3A;padding-top:env(safe-area-inset-top)">
    <div class="px-4 py-3 flex items-center justify-between gap-2" style="background:#06122B">
      <div class="min-w-0"><h3 class="font-black text-[18px] leading-tight">AGGIUNGI PRODOTTI</h3><p id="npSub" class="text-[11px] text-slate-300 mt-1"></p></div>
      <button data-np="close" aria-label="Chiudi" class="shrink-0 w-12 h-12 min-h-0 bg-white/15 rounded-full font-black text-[22px]">✕</button>
    </div>
    <div id="npCamBox" class="hidden relative bg-black" style="height:26vh;min-height:150px">
      <video id="npVideo" playsinline muted class="w-full h-full object-cover"></video>
      <div class="absolute inset-0 pointer-events-none flex items-center justify-center"><div class="w-[78%] h-[50%] border-4 border-emerald-400/90 rounded-2xl"></div></div>
      <div id="npStatus" class="absolute left-0 right-0 bottom-0 bg-black/70 text-white text-[12px] font-bold px-3 py-1.5 text-center"></div>
    </div>
    <div class="flex-1 overflow-auto px-3 py-3 space-y-3">
      <div>
        <label class="text-[11px] font-black text-slate-300">BARCODE</label>
        <div class="flex gap-2 mt-1">
          <input id="npCode" inputmode="numeric" autocomplete="off" placeholder="Scansiona o scrivi il codice" class="flex-1 min-w-0 h-14 px-3 rounded-xl border-2 border-white bg-white text-slate-900 font-mono font-black text-[18px]">
          <button data-np="cam" aria-label="Fotocamera" class="shrink-0 w-14 h-14 min-h-0 rounded-xl bg-white text-slate-900 font-black text-[22px]">📷</button>
        </div>
        <p id="npEx" class="hidden mt-2 rounded-xl px-3 py-2 text-[12px] font-bold bg-yellow-300 text-slate-900"></p>
      </div>
      <div id="npCampi" class="space-y-3">
        <div><label class="text-[11px] font-black text-slate-300">CODICE AAMS (facoltativo: propone nome e prezzo)</label>
          <input id="npAams" inputmode="numeric" autocomplete="off" placeholder="es. 3014" class="mt-1 w-full h-12 px-3 rounded-xl border-2 border-slate-300 bg-white text-slate-900 font-bold text-[16px]"><p id="npCatNote" class="text-[11px] font-bold text-emerald-300 mt-1"></p></div>
        <div><label class="text-[11px] font-black text-slate-300">NOME</label>
          <input id="npNome" autocomplete="off" autocapitalize="characters" placeholder="es. MARLBORO GOLD KS" class="mt-1 w-full h-12 px-3 rounded-xl border-2 border-slate-300 bg-white text-slate-900 font-bold text-[16px] uppercase"></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="text-[11px] font-black text-slate-300">PREZZO € (pacchetto)</label>
            <input id="npPrezzo" inputmode="decimal" autocomplete="off" placeholder="0,00" class="mt-1 w-full h-12 px-3 rounded-xl border-2 border-slate-300 bg-white text-slate-900 font-black text-[18px]"></div>
          <div><label id="npQtyLbl" class="text-[11px] font-black text-slate-300">QUANTITÀ (pacchetti)</label>
            <input id="npQty" inputmode="numeric" autocomplete="off" placeholder="0" class="mt-1 w-full h-12 px-3 rounded-xl border-2 border-slate-300 bg-white text-slate-900 font-black text-[18px]"></div>
        </div>
        <details class="text-[12px] text-slate-300"><summary class="font-black cursor-pointer">Altro (categoria, codice Logista)</summary>
          <div class="grid grid-cols-2 gap-3 mt-2">
            <input id="npCat" placeholder="Categoria (KS)" class="h-12 px-3 rounded-xl border-2 border-slate-300 bg-white text-slate-900 font-bold uppercase">
            <input id="npLog" placeholder="Cod Logista 10c" class="h-12 px-3 rounded-xl border-2 border-slate-300 bg-white text-slate-900 font-bold">
          </div></details>
      </div>
      <p id="npFatti" class="text-[12px] font-bold text-slate-300"></p>
    </div>
    <div class="p-3 border-t" style="border-color:#25427A;background:#06122B">
      <button data-np="save" id="npSave" class="w-full rounded-2xl py-4 font-black text-[16px] min-h-0 bg-emerald-500 text-white">SALVA E AGGIUNGI IL PROSSIMO</button>
      <button data-np="close" class="w-full mt-2 rounded-2xl py-3 font-black text-[13px] min-h-0 border-2 border-slate-400 text-white">HO FINITO</button>
    </div>
  </div>`);
  const m=$('npModal');
  m.addEventListener('click', e=>{ const el=e.target.closest('[data-np]'); if(!el) return; const a=el.dataset.np; if(a==='close') close(); else if(a==='save') save(); else if(a==='cam') cam(); });
  m.addEventListener('input', e=>{
    const t=e.target;
    if(t.id==='npQty'||t.id==='npAams') t.value=t.value.replace(/\D/g,'');
    if(t.id==='npCode') t.value=t.value.replace(/\D/g,'').slice(0,20);
    if(t.id==='npAams') aamsLookup();
  });
  m.addEventListener('change', e=>{ if(e.target.id==='npCode') codeCheck(); });
  m.addEventListener('keydown', e=>{
    if(e.key!=='Enter' || !e.target.id || !ids.includes(e.target.id)) return;
    e.preventDefault();
    if(e.target.id==='npCode'){ codeCheck(); (N.ex?$('npQty'):$('npAams')).focus(); return; }
    let i=ids.indexOf(e.target.id);
    if(N.ex && e.target.id!=='npQty'){ $('npQty').focus(); return; }
    if(i<ids.length-1) $(ids[i+1]).focus(); else save();
  });
  m.addEventListener('focusin', e=>{ if(ids.includes(e.target.id)) setTimeout(()=>{ try{ if(document.activeElement===e.target) e.target.select(); }catch(x){} },30); });
}

async function aamsLookup(){
  const raw=$('npAams').value.trim(), k=raw.replace(/^0+/,''), note=$('npCatNote');
  if(raw.length<2||!k){ note.textContent=''; return; }
  const r=(await catalogo()).get(k);
  if(!r){ note.textContent='Codice non trovato nel catalogo: scrivi tu nome e prezzo'; note.className='text-[11px] font-bold text-orange-300 mt-1'; return; }
  note.className='text-[11px] font-bold text-emerald-300 mt-1'; note.textContent='Catalogo: '+String(r[1]).trim();
  if(!$('npNome').value.trim()) $('npNome').value=String(r[1]).replace(/\*(AST20|CART20|20PZ|2A)\b/i,'').trim().toUpperCase();
  const pr=prezzoPacco(r); if(pr && !$('npPrezzo').value.trim()){ $('npPrezzo').value=pr.toFixed(2).replace('.',','); note.textContent+=' · prezzo proposto '+pr.toFixed(2).replace('.',',')+' € (controllalo)'; }
}

function esistente(code){ return S.byCode.get(code) || (resolve([code]).prod) || null; }
function codeCheck(){
  const code=normCode($('npCode').value); const box=$('npEx');
  N.ex = code ? esistente(code) : null;
  if(N.ex){
    box.classList.remove('hidden');
    box.innerHTML='GIÀ IN MAGAZZINO: <b>'+esc(((N.ex.marca||'')+' '+(N.ex.nome||'')).trim())+'</b><br>Giacenza '+N.ex.qty+' pz. Scrivi solo la quantità da AGGIUNGERE.';
    $('npCampi').style.opacity='.55'; $('npQtyLbl').textContent='PEZZI DA AGGIUNGERE';
  }else{
    box.classList.add('hidden'); $('npCampi').style.opacity='1'; $('npQtyLbl').textContent='QUANTITÀ (pacchetti)';
  }
}

async function save(){
  if(N.busy) return;
  const code=normCode($('npCode').value);
  const nome=$('npNome').value.trim().toUpperCase(), prezzo=num($('npPrezzo').value), qtyS=$('npQty').value.trim(), qty=parseInt(qtyS,10);
  const aams=$('npAams').value.trim(), log=$('npLog').value.trim(), cat=($('npCat').value.trim()||'KS').toUpperCase();
  if(!code){ showWarning('Scrivi o scansiona il barcode.\nSenza codice il prodotto non si può vendere.','BARCODE MANCANTE'); $('npCode').focus(); return; }
  codeCheck(); const ex=N.ex;
  N.busy=true;
  try{
    if(ex){
      if(isNaN(qty)||qty<=0){ showWarning('Scrivi quanti pezzi aggiungere.','QUANTITÀ MANCANTE'); $('npQty').focus(); return; }
      const { data, error } = await supa.rpc('carica_giacenza',{ p_barcode:ex.code, p_qty:qty }); if(error) throw error;
      N.fatti.push(((ex.marca||'')+' '+(ex.nome||'')).trim()+' +'+qty);
    }else{
      if(!nome){ showWarning('Scrivi il nome del prodotto.','NOME MANCANTE'); $('npNome').focus(); return; }
      if(isNaN(prezzo)||prezzo<=0){ showWarning('Scrivi il prezzo (maggiore di 0).','PREZZO MANCANTE'); $('npPrezzo').focus(); return; }
      if(qtyS===''||isNaN(qty)||qty<0){ showWarning('Scrivi la quantità (anche 0).','QUANTITÀ MANCANTE'); $('npQty').focus(); return; }
      const { error } = await supa.from('prodotti_master').insert([{ barcode:code, marca:nome, nome:'', prezzo, quantita:qty, codice_aams:aams||null, codice_logista:log||null, categoria:cat, data_ultimo_carico:qty>0?new Date().toISOString():null, media_giornaliera:0, scorta:20 }]);
      if(error) throw error;
      N.fatti.push(nome+' ('+qty+' pz · '+String(prezzo.toFixed(2)).replace('.',',')+' €)');
    }
    toast('SALVATO', N.fatti[N.fatti.length-1], 1200);
    reset();
    loadInventory(true).catch(()=>{});     /* aggiorna l'elenco in secondo piano: intanto si puo' scrivere il prossimo */
  }catch(e){
    showError(e && e.code==='23505' ? 'Esiste già un prodotto con questo barcode.' : errMsg(e),'SALVATAGGIO');
  }finally{ N.busy=false; }
}
function reset(){
  ['npCode','npAams','npNome','npPrezzo','npQty','npLog','npCat'].forEach(i=>{ const e=$(i); if(e) e.value=''; });
  $('npCatNote').textContent=''; N.ex=null; codeCheck(); paint();
  $('npCode').focus();
}
function paint(){
  $('npSub').textContent = N.fatti.length ? 'Aggiunti adesso: '+N.fatti.length : 'Compila e premi Invio per passare al campo dopo';
  $('npFatti').innerHTML = N.fatti.slice(-5).reverse().map(x=>'✔ '+esc(x)).join('<br>');
}

/* ---------- fotocamera (stesso lettore dell'inventario) ---------- */
async function cam(){
  if(N.scanning){ stopCam(); return; }
  if(!window.icScanner){ showWarning('Lettore fotocamera non disponibile: scrivi il codice a mano.','FOTOCAMERA'); return; }
  N.scanning=true; $('npCamBox').classList.remove('hidden');
  const ok=await window.icScanner.start('npVideo', code=>{
    $('npCode').value=String(code).replace(/\D/g,''); stopCam(); codeCheck();
    try{ navigator.vibrate&&navigator.vibrate(60); }catch(e){}
    (N.ex?$('npQty'):$('npAams')).focus();
  }, t=>{ $('npStatus').textContent=t||''; });
  if(!ok){ /* errore gia' scritto nello stato: lascio il riquadro visibile */ }
}
function stopCam(){ N.scanning=false; if(window.icScanner) window.icScanner.stop(); const b=$('npCamBox'); if(b) b.classList.add('hidden'); }

function open(){
  if(!S.loaded){ showWarning('Catalogo non ancora caricato.','ATTENDI'); return; }
  ensure(); N.fatti=[]; reset(); $('npModal').classList.remove('hidden'); setTimeout(()=>$('npCode').focus(),80);
  catalogo();
}
function close(){ stopCam(); const m=$('npModal'); if(m) m.classList.add('hidden'); if(typeof refocus==='function') refocus(); }

window.nuovoProdottoOpen = open;
window.__npTest = { N, open, save, codeCheck, aamsLookup };
})();
