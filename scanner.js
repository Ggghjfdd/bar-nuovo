/* Lettore di barcode con la fotocamera, riusabile: window.icScanner.start(idVideo, onCode, onStatus) / stop()
   BarcodeDetector del telefono, oppure ZXing (scaricato solo se serve). */
(function(){
'use strict';
const ZXING_URL='https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
const K={ stream:null, det:null, zx:null, cv:null, timer:0, working:false, last:'', lastTs:0, vid:null, cb:null, st:null };
const say=t=>{ try{ K.st&&K.st(t); }catch(e){} };
async function engine(){
  if(K.det||K.zx) return;
  if('BarcodeDetector' in window){ try{ K.det=new window.BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e']}); return; }catch(e){} }
  if(!window.ZXing) await caricaScript(ZXING_URL);
  const Z=window.ZXing, h=new Map();
  h.set(Z.DecodeHintType.POSSIBLE_FORMATS,[Z.BarcodeFormat.EAN_13,Z.BarcodeFormat.EAN_8,Z.BarcodeFormat.UPC_A,Z.BarcodeFormat.UPC_E]);
  h.set(Z.DecodeHintType.TRY_HARDER,true);
  K.zx=new Z.MultiFormatReader(); K.zx.setHints(h); K.cv=document.createElement('canvas');
}
async function detect(){
  const v=K.vid; if(!v||!v.videoWidth) return null;
  if(K.det){ const r=await K.det.detect(v); return r&&r[0]?r[0].rawValue:null; }
  const sc=Math.min(1,1000/v.videoWidth), w=Math.round(v.videoWidth*sc), h=Math.round(v.videoHeight*sc);
  K.cv.width=w; K.cv.height=h; K.cv.getContext('2d',{willReadFrequently:true}).drawImage(v,0,0,w,h);
  const Z=window.ZXing;
  try{ return K.zx.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(K.cv)))).getText(); }catch(e){ return null; }
}
async function loop(){
  if(!K.stream) return;
  if(!K.working){ K.working=true; try{ const c=await detect(); if(c){ const code=String(c).replace(/\D/g,''); const now=Date.now(); if(code.length>=6 && !(code===K.last && now-K.lastTs<2500)){ K.last=code; K.lastTs=now; K.cb&&K.cb(code); } } }catch(e){} K.working=false; }
  K.timer=setTimeout(loop, K.det?120:200);
}
async function start(idVideo, onCode, onStatus){
  stop(); K.vid=document.getElementById(idVideo); K.cb=onCode; K.st=onStatus; K.last='';
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){ say('Fotocamera non disponibile su questa pagina: scrivi il codice a mano.'); return false; }
  say('Accendo la fotocamera…');
  try{ K.stream=await navigator.mediaDevices.getUserMedia({ video:{ facingMode:{ideal:'environment'}, width:{ideal:1280}, height:{ideal:720} }, audio:false }); }
  catch(e){ say(e&&e.name==='NotAllowedError'?'Permesso negato: consenti la fotocamera a questo sito nelle impostazioni del telefono.':'Fotocamera non disponibile ('+((e&&e.name)||'errore')+').'); return false; }
  K.vid.srcObject=K.stream; K.vid.muted=true; K.vid.setAttribute('playsinline',''); try{ await K.vid.play(); }catch(e){}
  try{ await engine(); }catch(e){ say('Non riesco a caricare il lettore (serve internet): scrivi il codice a mano.'); return false; }
  say('Inquadra il barcode'); loop(); return true;
}
function stop(){ clearTimeout(K.timer); K.timer=0; if(K.stream){ K.stream.getTracks().forEach(t=>t.stop()); K.stream=null; } if(K.vid) K.vid.srcObject=null; }
window.icScanner={ start, stop };
})();
