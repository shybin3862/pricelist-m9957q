/* efp-v35: robust Scan — live camera + BarcodeDetector/ZXing + Take photo fallback */
(function(){
  var FORMATS_BD=['qr_code','code_128','code_39','code_93','ean_13','ean_8','upc_a','upc_e','itf','codabar','data_matrix','pdf417','aztec'];
  var zxingP=null, stream=null, timer=null, running=false, detector=null, lastVal='';

  function $(id){ return document.getElementById(id); }
  function isSecure(){ return !!(window.isSecureContext || location.protocol==='https:' || location.hostname==='localhost' || location.hostname==='127.0.0.1'); }
  function isVin(s){
    var t=String(s).replace(/\s+/g,'').toUpperCase();
    return t.length===17 && /^[A-HJ-NPR-Z0-9]{17}$/.test(t);
  }
  /* Toyota/Nissan-style frame (GRJ200-1234567, KDH2230001234). Digit-only OE numbers like 48510-26010 are parts, not chassis. */
  function isChassis(s){
    var t=String(s).replace(/\s+/g,'').toUpperCase();
    if(/^[A-Z]{2,4}\d{2,3}[A-Z]?-?\d{4,8}$/.test(t)) return true;
    if(/^[A-Z]{2,4}\d{2,3}[A-Z]?$/.test(t) && t.length>=5 && t.length<=8) return true;
    if(/^Y6[0-2]$/.test(t)) return true;
    return false;
  }

  function setMsg(text, kind){
    var el=$('scan-msg'); if(!el) return;
    el.textContent=text||'';
    el.classList.remove('scan-err','scan-ok','scan-info','efp-empty','efp-loading');
    if(kind) el.classList.add(kind);
  }

  function stopCamera(){
    running=false;
    if(timer){ clearTimeout(timer); timer=null; }
    var v=$('scan-video');
    if(v){
      try{ v.pause(); }catch(e){}
      try{ v.srcObject=null; }catch(e){}
    }
    if(stream){
      try{ stream.getTracks().forEach(function(t){ try{ t.stop(); }catch(e){} }); }catch(e){}
      stream=null;
    }
    var box=$('scan-preview'); if(box) box.classList.remove('on');
    var btn=$('scan-live-btn'); if(btn) btn.setAttribute('aria-pressed','false');
  }
  window.efpStopScanCamera=stopCamera;

  function loadZXing(){
    if(window.ZXing) return Promise.resolve(window.ZXing);
    if(zxingP) return zxingP;
    zxingP=new Promise(function(res,rej){
      var s=document.createElement('script');
      s.src='vendor/zxing.min.js';
      s.async=true;
      s.onload=function(){ window.ZXing ? res(window.ZXing) : rej(new Error('ZXing missing')); };
      s.onerror=function(){ zxingP=null; rej(new Error('The barcode reader could not be loaded.')); };
      document.head.appendChild(s);
    });
    return zxingP;
  }
  window.efpPrepareScan=function(){ loadZXing().catch(function(){}); if(window.efpPhotoPrewarm) try{ window.efpPhotoPrewarm(); }catch(e){} };

  function zxFormats(Z){
    var F=Z.BarcodeFormat;
    return [F.QR_CODE,F.CODE_128,F.CODE_39,F.CODE_93,F.EAN_13,F.EAN_8,F.UPC_A,F.UPC_E,F.ITF,F.CODABAR,F.DATA_MATRIX,F.PDF_417,F.AZTEC].filter(Boolean);
  }

  function decodeCanvasZXing(canvas, Z, deadline){
    var hints=new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, zxFormats(Z));
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    var reader=new Z.MultiFormatReader();
    reader.setHints(hints);
    function attempt(src){
      var bmp=new Z.BinaryBitmap(new Z.HybridBinarizer(src));
      var r=reader.decode(bmp, hints);
      return r && (r.getText ? r.getText() : r.text);
    }
    var src=new Z.HTMLCanvasElementLuminanceSource(canvas);
    try{ return attempt(src); }catch(e){}
    if(deadline && performance.now()>deadline) return null;
    try{ if(src.invert) return attempt(src.invert()); }catch(e){}
    return null;
  }

  function drawToCanvas(src, maxW){
    var w=src.videoWidth||src.naturalWidth||src.width;
    var h=src.videoHeight||src.naturalHeight||src.height;
    if(!w||!h) return null;
    var scale=1;
    if(maxW && w>maxW) scale=maxW/w;
    var c=document.createElement('canvas');
    c.width=Math.max(1, Math.round(w*scale));
    c.height=Math.max(1, Math.round(h*scale));
    var ctx=c.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  async function decodeWithDetector(source){
    if(typeof BarcodeDetector!=='function') return null;
    try{
      if(!detector){
        var supported=BarcodeDetector.getSupportedFormats ? await BarcodeDetector.getSupportedFormats() : FORMATS_BD;
        var use=FORMATS_BD.filter(function(f){ return !supported || supported.indexOf(f)>=0; });
        detector=new BarcodeDetector({formats: use.length?use:undefined});
      }
      var codes=await detector.detect(source);
      if(codes && codes.length && codes[0].rawValue) return String(codes[0].rawValue);
    }catch(e){ detector=null; }
    return null;
  }

  async function decodeSource(source, budgetMs){
    var t0=performance.now();
    var text=await decodeWithDetector(source);
    if(text) return text;
    var Z=await loadZXing();
    var canvases=[];
    var c=drawToCanvas(source, 1280);
    if(c) canvases.push(c);
    var c2=drawToCanvas(source, 800);
    if(c2 && (!c || c2.width!==c.width)) canvases.push(c2);
    // also a slightly cropped centre (helps busy photos)
    if(c && c.width>80 && c.height>80){
      var crop=document.createElement('canvas');
      var mx=Math.round(c.width*0.08), my=Math.round(c.height*0.08);
      crop.width=c.width-mx*2; crop.height=c.height-my*2;
      crop.getContext('2d').drawImage(c, -mx, -my);
      canvases.push(crop);
    }
    // efp-v43: for a still photo, stop trying more crops once the time budget is used (slow phones only)
    var deadline=budgetMs? t0+budgetMs : 0;
    for(var i=0;i<canvases.length;i++){
      if(deadline && i>0 && performance.now()>deadline) break;
      var t=decodeCanvasZXing(canvases[i], Z, deadline);
      if(t) return String(t);
    }
    return null;
  }

  async function decodeImageFile(file){
    if(!file) return null;
    var url=URL.createObjectURL(file);
    try{
      var img=await new Promise(function(res,rej){
        var i=new Image();
        i.onload=function(){ res(i); };
        i.onerror=function(){ rej(new Error('The photo could not be opened.')); };
        i.src=url;
      });
      return await decodeSource(img, 2500);
    }finally{
      URL.revokeObjectURL(url);
    }
  }
  window.efpDecodeImageFile=decodeImageFile;

  function applyResult(text, autoGo){
    text=String(text||'').trim();
    if(!text) return;
    lastVal=text;
    var compact=text.replace(/\s+/g,'');
    var vinLike=isVin(compact) || (isChassis(compact) && compact.length>=11);
    if(vinLike){
      if($('scan-vin')) $('scan-vin').value=compact;
      setMsg('Found chassis / VIN: '+compact, 'scan-ok');
      if(autoGo){
        stopCamera();
        if(window.efpCloseSheets) window.efpCloseSheets();
        if(window.efpRunVin) window.efpRunVin(compact);
      }
    }else{
      if($('scan-pn')) $('scan-pn').value=text;
      if($('dock-q')) $('dock-q').value=text;
      setMsg('Found: '+text, 'scan-ok');
      if(autoGo){
        stopCamera();
        if(window.efpCloseSheets) window.efpCloseSheets();
        if(typeof window.efpIdentifyCode==='function'){
          window.efpIdentifyCode(text).then(function(ok){
            if(!ok && typeof window.efpRunDockQuery==='function') window.efpRunDockQuery(text, true);
          }).catch(function(){ if(typeof window.efpRunDockQuery==='function') window.efpRunDockQuery(text, true); });
        }else if(typeof window.efpRunDockQuery==='function') window.efpRunDockQuery(text, true);
      }
    }
  }
  window.efpApplyScanResult=applyResult;

  function permissionHelp(){
    return 'Camera access was blocked. On iPhone: Settings → Safari (or Settings → Easy Finder) → Camera → Allow. You can also check Settings → Privacy & Security → Camera. On Android: Settings → Apps → Chrome (or Easy Finder) → Permissions → Camera → Allow. Then open Scan again. Or use Take photo, or type the number instead.';
  }
  function describeError(err){
    var name=(err && (err.name||err.code)) || '';
    var msg=(err && err.message) || '';
    if(!isSecure()) return 'The live camera needs a secure (https) page. Open this app from its https address, or use Take photo / type the number instead.';
    if(name==='NotAllowedError' || name==='PermissionDeniedError' || /permission|denied|allowed/i.test(msg)) return permissionHelp();
    if(name==='NotFoundError' || name==='DevicesNotFoundError') return 'No camera was found on this device. Use Take photo, choose a photo from the gallery, or type the number instead.';
    if(name==='NotReadableError' || name==='TrackStartError' || name==='AbortError') return 'The camera could not be started. It may be in use by another app. Close that app and try again, or use Take photo / type the number instead.';
    if(name==='OverconstrainedError' || name==='ConstraintNotSatisfiedError') return 'The rear camera could not be used. Try again, or use Take photo / type the number instead.';
    if(name==='SecurityError' || name==='NotSupportedError' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'This browser cannot use the live camera. Use Take photo, choose a photo from the gallery, or type the number instead.';
    return 'The camera could not be started. Use Take photo, choose a photo from the gallery, or type the number instead.';
  }

  function getUserMediaWithFallback(){
    var md=navigator.mediaDevices;
    if(!md || typeof md.getUserMedia!=='function') return Promise.reject(Object.assign(new Error('unsupported'), {name:'NotSupportedError'}));
    var tries=[
      {video:{facingMode:{ideal:'environment'}, width:{ideal:1280}, height:{ideal:720}}, audio:false},
      {video:{facingMode:'environment'}, audio:false},
      {video:true, audio:false}
    ];
    var i=0;
    function next(err){
      if(i>=tries.length) return Promise.reject(err||new Error('no camera'));
      var c=tries[i++];
      return md.getUserMedia(c).catch(function(e){
        if(e && (e.name==='NotAllowedError' || e.name==='PermissionDeniedError' || e.name==='SecurityError')) return Promise.reject(e);
        return next(e);
      });
    }
    return next();
  }

  function loopDecode(){
    if(!running) return;
    var v=$('scan-video');
    if(v && v.readyState>=2){
      decodeSource(v).then(function(text){
        if(!running) return;
        if(text && text!==lastVal) applyResult(text, true);
      }).catch(function(){}).then(function(){
        if(running) timer=setTimeout(loopDecode, 220);
      });
    }else{
      timer=setTimeout(loopDecode, 220);
    }
  }

  async function startCamera(){
    if(running && stream) return;
    setMsg('Starting camera…', 'scan-info');
    if(!isSecure()){ setMsg(describeError({name:'SecurityError'}), 'scan-err'); return; }
    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
      setMsg(describeError({name:'NotSupportedError'}), 'scan-err'); return;
    }
    stopCamera();
    try{
      loadZXing().catch(function(){});
      stream=await getUserMediaWithFallback();
      var v=$('scan-video');
      var box=$('scan-preview');
      if(!v){ stopCamera(); setMsg('The camera view is missing. Use Take photo or type the number instead.', 'scan-err'); return; }
      v.setAttribute('playsinline','');
      v.setAttribute('webkit-playsinline','');
      v.setAttribute('muted','');
      v.setAttribute('autoplay','');
      v.playsInline=true;
      v.muted=true;
      v.autoplay=true;
      v.srcObject=stream;
      if(box) box.classList.add('on');
      try{ await v.play(); }catch(e){}
      running=true;
      lastVal='';
      var btn=$('scan-live-btn'); if(btn) btn.setAttribute('aria-pressed','true');
      setMsg('Point the camera at a barcode, QR code or part number. Keep it steady and well lit.', 'scan-info');
      loopDecode();
    }catch(err){
      stopCamera();
      setMsg(describeError(err), 'scan-err');
    }
  }
  window.efpStartScanCamera=startCamera;

  async function onPhotoFile(file){
    if(!file) return;
    setMsg('Reading the photo…', 'scan-info');
    try{
      var text=await decodeImageFile(file);
      if(typeof window.efpIdentifyPhoto==='function'){
        var compact=String(text||'').replace(/\s+/g,'');
        var vinLike=!!text && (isVin(compact) || (isChassis(compact) && compact.length>=11));
        if(vinLike){ applyResult(text, true); return; }
        stopCamera();
        if(window.efpCloseSheets) window.efpCloseSheets();
        window.efpIdentifyPhoto(file, {barcode:text||null, barcodeTried:true});
        return;
      }
      if(text){ applyResult(text, true); return; }
      setMsg('No barcode or QR code was found in that photo. Try a sharper, well-lit picture, or type the number instead.', 'scan-err');
    }catch(err){
      setMsg((err && err.message) || 'The photo could not be read. Type the number instead.', 'scan-err');
    }
  }
  window.efpScanPhotoFile=onPhotoFile;

  function typeInstead(){
    stopCamera();
    setMsg('Type the chassis, VIN or part number below.', 'scan-info');
    var inp=$('scan-pn')||$('scan-vin');
    if(inp){ inp.focus(); try{ inp.scrollIntoView({block:'center', behavior:'smooth'}); }catch(e){} }
  }

  function bind(){
    var live=$('scan-live-btn');
    if(live) live.addEventListener('click', function(e){ e.preventDefault(); startCamera(); });
    var typ=$('scan-type-instead');
    if(typ) typ.addEventListener('click', function(e){ e.preventDefault(); typeInstead(); });
    var cam=$('scan-cam-btn');
    if(cam) cam.onclick=function(){ $('scan-cam') && $('scan-cam').click(); };
    var gal=$('scan-gal-btn');
    if(gal) gal.onclick=function(){ $('scan-gal') && $('scan-gal').click(); };
    function onFile(ev){
      var f=ev.target.files && ev.target.files[0];
      ev.target.value='';
      if(f) onPhotoFile(f);
    }
    if($('scan-cam')) $('scan-cam').addEventListener('change', onFile);
    if($('scan-gal')) $('scan-gal').addEventListener('change', onFile);
    document.addEventListener('visibilitychange', function(){ if(document.hidden) stopCamera(); });
    window.addEventListener('pagehide', stopCamera);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
