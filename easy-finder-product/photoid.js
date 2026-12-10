/* efp-v39: photo identification — barcode, then on-device OCR (bundled Tesseract), fuzzy match on real catalogue numbers.
   MobileNet visual similarity is only a fallback labelled "Similar looking". Real data only: nothing is invented. */
(function(){
  'use strict';
  const norm=s=>String(s==null?'':s).toUpperCase().replace(/[^A-Z0-9]/g,'');
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const CONF=[
    {'0':'OQD','O':'0QD','Q':'0O','D':'0O'},
    {'1':'IL','I':'1L','L':'1I'},
    {'5':'S','S':'5'},
    {'8':'B','B':'8'},
    {'2':'Z','Z':'2'},
    {'6':'G','G':'6'}
  ];
  function variants1(n){
    const out=new Set();
    for(let i=0;i<n.length;i++){
      for(const m of CONF){
        const rep=m[n[i]];
        if(rep) for(const c of rep) out.add(n.slice(0,i)+c+n.slice(i+1));
      }
    }
    return out;
  }

  /* ---------- Index ---------- */
  let IDX=null, idxPromise=null;
  const PN_TOKEN=/^[A-Z0-9][A-Z0-9\-.\/]*[A-Z0-9]$/;
  function tokensOf(v){
    const out=[];
    String(v||'').split(/[\s,;\/]+/).forEach(t=>{
      t=t.trim().replace(/^[(\[]+|[)\]]+$/g,'');
      if(!t || !PN_TOKEN.test(t.toUpperCase())) return;
      if(!/\d/.test(t)) return;
      if(norm(t).length<5) return;
      out.push(t);
    });
    return out;
  }
  async function loadFinder(){
    try{
      const r=await fetch('finder-data.json',{cache:'force-cache'});
      if(!r.ok) return [];
      const d=await r.json();
      return d.records||[];
    }catch(e){ return []; }
  }
  function buildIndex(finderRecs){
    const RAW=window.RAW||{};
    const rows=RAW.rows||[];
    const brands=RAW.brands||[];
    const xrefs=RAW.xrefs||{};
    const bySku=new Map();
    rows.forEach(r=>bySku.set(r._sku||r[0], r));
    const brandOf=r=>{
      let b=r._brand!=null?r._brand:(brands[r[2]]||'');
      if(/^new\s*east$/i.test(b)) b='';
      if(String(b).toUpperCase()==='UNIDENTIFIED') b='';
      return b;
    };
    const skuByNorm=new Map();   // norm -> Set(sku)
    const oeByNorm=new Map();    // norm -> display OE
    const oeToSkus=new Map();    // norm OE -> Set(sku)
    const skuToOe=new Map();     // sku -> [{n, disp}]
    const add=(map,k,v)=>{ if(!map.has(k)) map.set(k,new Set()); map.get(k).add(v); };
    rows.forEach(r=>{
      const sku=r._sku||r[0];
      const n=norm(sku);
      if(n.length>=3) add(skuByNorm, n, sku);
      // brand/size suffix form: 13718518111-HEN -> also index 13718518111
      const m=String(sku).match(/^(.+)-([A-Z]{2,4}|\d{3}|STD)$/i);
      if(m){
        const b=norm(m[1]);
        if(b.length>=5 && /\d/.test(b)) add(skuByNorm, b, sku);
      }
    });
    Object.keys(xrefs).forEach(sku=>{
      (xrefs[sku]||[]).forEach(v=>{
        tokensOf(v).forEach(t=>{
          const n=norm(t);
          if(!oeByNorm.has(n)) oeByNorm.set(n, t);
          add(oeToSkus, n, sku);
          if(!skuToOe.has(sku)) skuToOe.set(sku, []);
          if(!skuToOe.get(sku).some(o=>o.n===n)) skuToOe.get(sku).push({n, disp:t});
        });
      });
    });
    // finder records (application text + OE list)
    const finderByOe=new Map();
    const makesByLower=new Map();
    (RAW.makes||[]).forEach(m=>makesByLower.set(String(m).toLowerCase(), m));
    finderRecs.forEach(rec=>{
      (rec.oe||[]).forEach(o=>{
        tokensOf(o).forEach(t=>{
          const n=norm(t);
          if(!oeByNorm.has(n)) oeByNorm.set(n, t);
          if(!finderByOe.has(n)) finderByOe.set(n, []);
          finderByOe.get(n).push(rec);
        });
      });
    });
    // models per make (from catalogue applications) for grouping finder application text
    const modelsByMake=new Map();
    rows.forEach(r=>(r._apps||[]).forEach(a=>{
      if(a.model){ if(!modelsByMake.has(a.make)) modelsByMake.set(a.make,new Set()); modelsByMake.get(a.make).add(a.model); }
    }));
    const allKeys=new Set([...skuByNorm.keys(), ...oeByNorm.keys()]);
    const byLen=new Map();
    allKeys.forEach(k=>{ const L=k.length; if(!byLen.has(L)) byLen.set(L,[]); byLen.get(L).push(k); });
    return {rows, bySku, brandOf, skuByNorm, oeByNorm, oeToSkus, skuToOe, finderByOe, modelsByMake, allKeys, byLen, makesByLower};
  }
  function ensureIndex(){
    if(IDX) return Promise.resolve(IDX);
    if(idxPromise) return idxPromise;
    idxPromise=(async()=>{
      if(!(window.RAW&&RAW.rows&&RAW.rows.length)){
        await new Promise(res=>{
          const t=setTimeout(res,15000);
          document.addEventListener('efp-data-ready',()=>{clearTimeout(t);res();},{once:true});
        });
      }
      const fr=await loadFinder();
      IDX=buildIndex(fr);
      return IDX;
    })();
    return idxPromise;
  }

  /* ---------- Resolve a catalogue key to OEM numbers + alternatives ---------- */
  function resolveKey(n){
    const I=IDX;
    const oem=new Map();   // norm -> display
    const alts=new Set();  // catalogue skus
    const finder=new Set();
    const directSkus=[...(I.skuByNorm.get(n)||[])];
    const isOe=I.oeByNorm.has(n);
    // 1. OEM numbers
    if(isOe) oem.set(n, I.oeByNorm.get(n));
    directSkus.forEach(s=>{
      (I.skuToOe.get(s)||[]).forEach(o=>{ if(!oem.has(o.n)) oem.set(o.n, o.disp); });
      const m=String(s).match(/^(.+)-OE$/i);
      if(m && norm(m[1]).length>=5){ const bn=norm(m[1]); if(!oem.has(bn)) oem.set(bn, m[1]); }
    });
    // 2. Aftermarket alternatives: directly matched catalogue items + catalogue items listing the identified OEM number
    directSkus.forEach(s=>alts.add(s));
    (I.oeToSkus.get(n)||[]).forEach(s=>alts.add(s));
    if(!isOe){
      // matched an aftermarket item: also items sharing its listed OEM numbers
      oem.forEach((d,on)=>{ (I.oeToSkus.get(on)||[]).forEach(s=>alts.add(s)); });
    }
    // 3. Finder records (application text) for the identified number and the OEM numbers
    (I.finderByOe.get(n)||[]).forEach(r=>finder.add(r));
    oem.forEach((d,on)=>{ (I.finderByOe.get(on)||[]).forEach(r=>finder.add(r)); });
    directSkus.forEach(s=>{ (I.finderByOe.get(norm(s))||[]).forEach(r=>finder.add(r)); });
    // identified OEM first
    const oemArr=[...oem.entries()];
    oemArr.sort((a,b)=>(b[0]===n)-(a[0]===n));
    return {key:n, oem:new Map(oemArr), alts:[...alts], finder:[...finder]};
  }
  function signature(res){
    return [...res.alts].sort().join('|')+'#'+[...res.oem.keys()].sort().join('|')+'#'+res.finder.map(r=>r.id).sort().join('|');
  }

  /* ---------- Matching OCR text ---------- */
  function lev(a,b,max){
    if(Math.abs(a.length-b.length)>max) return max+1;
    let prev=new Array(b.length+1);
    for(let j=0;j<=b.length;j++) prev[j]=j;
    for(let i=1;i<=a.length;i++){
      const cur=[i];
      let rowMin=i;
      for(let j=1;j<=b.length;j++){
        const c=Math.min(prev[j]+1, cur[j-1]+1, prev[j-1]+(a[i-1]===b[j-1]?0:1));
        cur.push(c); if(c<rowMin) rowMin=c;
      }
      if(rowMin>max) return max+1;
      prev=cur;
    }
    return prev[b.length];
  }
  function textCandidates(text){
    const lines=String(text||'').toUpperCase().split(/\n+/);
    const grams=new Set();
    const addG=g=>{ const n=norm(g); if(n.length>=5 && n.length<=22 && /\d/.test(n)) grams.add(n); };
    lines.forEach(line=>{
      const toks=line.split(/\s+/).filter(Boolean);
      for(let i=0;i<toks.length;i++){
        addG(toks[i]);
        if(i+1<toks.length) addG(toks[i]+toks[i+1]);
        if(i+2<toks.length) addG(toks[i]+toks[i+1]+toks[i+2]);
      }
      // pieces separated by punctuation other than - . /
      line.split(/[^A-Z0-9\-.\/]+/).forEach(addG);
    });
    return [...grams];
  }
  function matchText(text){
    const I=IDX;
    const grams=textCandidates(text);
    const found=new Map(); // key -> {score, how, gram}
    const note=(k,score,how,gram)=>{
      const prev=found.get(k);
      if(!prev || score>prev.score) found.set(k,{score, how, gram});
    };
    grams.forEach(g=>{
      if(I.allKeys.has(g)){ note(g,1,'exact',g); return; }
      // OCR confusion (O/0, I/1, S/5, B/8, Z/2, G/6) — one or two characters
      let hit=false;
      for(const v of variants1(g)){ if(I.allKeys.has(v)){ note(v,0.9,'ocr-confusion',g); hit=true; } }
      if(hit) return;
      // a known number printed inside a longer OCR string (e.g. with a prefix)
      if(g.length>=8){
        I.allKeys.forEach(k=>{
          if(k.length>=7 && k.length<g.length && g.includes(k)) note(k, 0.72+0.2*(k.length/g.length), 'contained', g);
        });
      }
      // OCR dropped the end of a number: the read text is the start of a known number -> candidate only
      if(g.length>=7){
        for(let L=g.length+1; L<=g.length+4; L++){
          (I.byLen.get(L)||[]).forEach(k=>{ if(k.startsWith(g)) note(k, 0.66, 'partial', g); });
        }
      }
      // edit distance 1 for longer numbers
      if(g.length>=7){
        for(const L of [g.length-1, g.length, g.length+1]){
          (I.byLen.get(L)||[]).forEach(k=>{
            if(lev(g,k,1)<=1) note(k, 0.78, 'fuzzy', g);
          });
        }
      }
    });
    // group by product signature
    const groups=new Map();
    found.forEach((info,k)=>{
      const res=resolveKey(k);
      const sig=signature(res);
      const g=groups.get(sig);
      if(!g) groups.set(sig,{sig, score:info.score, keys:[{k, ...info}], res});
      else{ g.keys.push({k, ...info}); if(info.score>g.score) g.score=info.score; }
    });
    return [...groups.values()].sort((a,b)=>b.score-a.score || b.keys.length-a.keys.length);
  }
  function matchCode(code){
    const n=norm(code);
    if(!n) return null;
    if(IDX.allKeys.has(n)) return {score:1, how:'exact', key:n, res:resolveKey(n)};
    for(const v of variants1(n)){ if(IDX.allKeys.has(v)) return {score:0.9, how:'ocr-confusion', key:v, res:resolveKey(v)}; }
    return null;
  }

  /* ---------- Fitment ---------- */
  const MAKE_ALIAS={TOY:'Toyota',NIS:'Nissan',HON:'Honda',MIT:'Mitsubishi',MAZ:'Mazda',MAZDA:'Mazda',SUZ:'Suzuki',LEX:'Lexus',LEXUS:'Lexus',HYU:'Hyundai',KIA:'Kia',ISZ:'Isuzu'};
  function yearLab(a,b){ if(!a&&!b) return ''; return b? a+'\u2013'+b : a+'\u2013'; }
  function finderMake(rec){
    let m=String(rec.make||'').trim();
    if(m){
      const canon=IDX.makesByLower.get(m.toLowerCase());
      return canon||m;
    }
    const app=String(rec.app||'').trim().split(/\s+/)[0]||'';
    return MAKE_ALIAS[app.toUpperCase()]||'Other makes';
  }
  function finderModels(make, app){
    const set=IDX.modelsByMake.get(make);
    if(!set) return [];
    const U=' '+String(app||'').toUpperCase().replace(/[^A-Z0-9\-\/ ]/g,' ')+' ';
    const hits=[];
    [...set].sort((a,b)=>b.length-a.length).forEach(md=>{
      const M=md.toUpperCase();
      const re=new RegExp('(^|[^A-Z0-9])'+M.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'([^A-Z0-9]|$)');
      if(re.test(U) && !hits.some(h=>h.toUpperCase().includes(M))) hits.push(md);
    });
    return hits;
  }
  function buildFitment(res){
    const tree=new Map(); // make -> Map(model -> Set(variant))
    const add=(make, model, variant)=>{
      make=make||'Other makes';
      if(!tree.has(make)) tree.set(make,new Map());
      const mm=tree.get(make);
      model=model||'';
      if(!mm.has(model)) mm.set(model,new Set());
      if(variant) mm.get(model).add(variant);
    };
    const seenRows=new Set();
    res.alts.forEach(sku=>{
      const r=IDX.bySku.get(sku);
      if(!r || seenRows.has(sku)) return;
      seenRows.add(sku);
      const apps=r._apps||[];
      const engs=r._eng||[];
      const years=(r._years||[]).map(([a,b])=>yearLab(a,b)).filter(Boolean);
      const variants=[...engs.map(e=>'Engine '+e), ...years];
      if(!apps.length){
        if(variants.length) variants.forEach(v=>add('Make not specified','',v));
        return;
      }
      apps.forEach(a=>{
        if(variants.length) variants.forEach(v=>add(a.make, a.model||'', v));
        else add(a.make, a.model||'', '');
      });
    });
    res.finder.forEach(rec=>{
      const app=String(rec.app||'').replace(/\s*\n\s*/g,' ').replace(/\*+/g,'').trim();
      if(!app && !rec.make) return;
      const make=finderMake(rec);
      const models=finderModels(make, app);
      const pos=rec.pos && /^(FRONT|REAR)$/i.test(rec.pos)? ' · '+rec.pos.toUpperCase() : '';
      const variant=(app||'')+pos;
      if(models.length) models.forEach(md=>add(make, md, variant));
      else add(make, '', variant);
    });
    // counts
    let vehicles=0, variants=0;
    tree.forEach(mm=>{
      vehicles+=mm.size;
      mm.forEach(vs=>{ variants+=vs.size; });
    });
    return {tree, makes:tree.size, vehicles, variants};
  }

  /* ---------- Images ---------- */
  function imageForSku(sku){
    const r=IDX.bySku.get(sku);
    const im=r && r._imgs && r._imgs[0];
    return (im && !/\/approx\//.test(im.f||'') && !/^approx/i.test(im.k||''))?im:null;
  }
  function imageLabel(im){
    if(!im) return '';
    if(im.own) return 'My photo';
    const k=String(im.k||'photo').toLowerCase();
    if(k==='diagram') return 'Line diagram';
    return 'Photo';
  }
  function imgHtml(sku, cls){
    const im=imageForSku(sku);
    if(!im||!im.f){
      const r=IDX.bySku.get(sku);
      const ph=(typeof window.efpPlaceholderFor==='function')?window.efpPlaceholderFor(r):[window.EFP_NOPHOTO||'','No exact photo yet'];
      return `<figure class="${cls}"><img src="${esc(ph[0])}" alt="${esc(ph[1])}" loading="lazy"><figcaption><span class="badge" style="background:#6b7280">${esc(ph[1])}</span></figcaption></figure>`;
    }
    return `<figure class="${cls}"><img src="${esc(im.f)}" alt="${esc(imageLabel(im))}" data-full="${esc(im.f)}" loading="lazy"><figcaption><span class="badge">${esc(imageLabel(im))}</span></figcaption></figure>`;
  }

  /* ---------- OCR (lazy, local) ---------- */
  let ocrWorker=null, ocrLoading=null;
  function abs(p){ return new URL(p, location.href).href; }
  function loadScript(src){
    return new Promise((res,rej)=>{
      if([...document.scripts].some(s=>s.src===src)){ res(); return; }
      const s=document.createElement('script'); s.src=src; s.onload=()=>res(); s.onerror=()=>rej(new Error('Could not load '+src));
      document.head.appendChild(s);
    });
  }
  async function getOcr(onProgress){
    if(ocrWorker) return ocrWorker;
    if(ocrLoading) return ocrLoading;
    ocrLoading=(async()=>{
      if(!window.Tesseract) await loadScript(abs('vendor/tesseract/tesseract.min.js'));
      const w=await window.Tesseract.createWorker('eng', 1, {
        workerPath: abs('vendor/tesseract/worker.min.js'),
        corePath: abs('vendor/tesseract/tesseract-core-lstm.wasm.js'),
        langPath: abs('vendor/tesseract'),
        workerBlobURL: false,
        gzip: true,
        logger: m=>{ if(onProgress && m && m.status) onProgress(m); }
      });
      try{ await w.setParameters({ tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-./ ' }); }catch(e){}
      ocrWorker=w;
      return w;
    })().catch(err=>{ ocrLoading=null; throw err; });
    return ocrLoading;
  }
  async function fileToImage(file){
    if(window.createImageBitmap){
      try{ return await createImageBitmap(file); }catch(e){}
    }
    const url=URL.createObjectURL(file);
    try{
      return await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url; });
    }finally{ setTimeout(()=>URL.revokeObjectURL(url), 30000); }
  }
  function prepCanvas(img, target, mode){
    const w=img.width||img.naturalWidth, h=img.height||img.naturalHeight;
    const scale=Math.min(3, Math.max(1, target/Math.max(w,h)));
    const c=document.createElement('canvas');
    c.width=Math.round(w*scale); c.height=Math.round(h*scale);
    const ctx=c.getContext('2d', {willReadFrequently:true});
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,c.width,c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    if(mode==='gray' || mode==='thresh'){
      const d=ctx.getImageData(0,0,c.width,c.height);
      const px=d.data;
      let sum=0;
      for(let i=0;i<px.length;i+=4){
        const g=0.299*px[i]+0.587*px[i+1]+0.114*px[i+2];
        px[i]=px[i+1]=px[i+2]=g; sum+=g;
      }
      if(mode==='thresh'){
        const mean=sum/(px.length/4);
        const th=mean*0.85;
        for(let i=0;i<px.length;i+=4){ const v=px[i]<th?0:255; px[i]=px[i+1]=px[i+2]=v; }
      }
      ctx.putImageData(d,0,0);
    }
    return c;
  }
  /* efp-v43: true when OCR text has something that could be a part number (a 4+ character token with a digit) */
  function plausibleText(t){
    const toks=String(t||'').toUpperCase().match(/[A-Z0-9][A-Z0-9\-\/.]{3,}/g)||[];
    return toks.some(x=>/\d/.test(x));
  }
  async function runOcr(file, status, hooks){
    const img=await fileToImage(file);
    status('Loading text reader (first time only)\u2026');
    const w=await getOcr();
    mark('ocr-ready');
    const passes=[
      {target:1600, mode:'gray', psm:'6'},
      {target:1600, mode:'plain', psm:'11'},
      {target:2200, mode:'thresh', psm:'6'}
    ];
    const texts=[];
    for(let i=0;i<passes.length;i++){
      const p=passes[i];
      status('Reading the label text\u2026 ('+(i+1)+'/'+passes.length+')');
      try{ await w.setParameters({ tessedit_pageseg_mode: p.psm }); }catch(e){}
      const c=prepCanvas(img, p.target, p.mode);
      const r=await w.recognize(c);
      const t=(r && r.data && r.data.text)||'';
      texts.push(t);
      mark('ocr-pass'+(i+1));
      const groups=matchText(texts.join('\n'));
      if(groups.length && groups[0].score>=1) break;
      // not an exact read: start the photo model beside the remaining OCR passes
      if(i===0 && hooks && hooks.afterFirst) hooks.afterFirst();
      // nothing that looks like a part number after the first pass: stop reading
      if(i===0 && !groups.length && !plausibleText(t)){ mark('ocr-nothing'); break; }
    }
    return texts.join('\n');
  }

  /* efp-v43: timing marks (window.__pidTimes) so speed can be measured on a real phone */
  const PT=window.__pidTimes={};
  function mark(n){ try{ PT[n]=Math.round(performance.now()); }catch(e){} }

  /* ---------- efp-v41: part-type visual guess (DINOv2-small, on-device, lazy) ----------
     Used only when no barcode / part number could be read. The photo is embedded at three
     views (full, centre square, centre 70%), compared with DINOv2 embeddings of the catalogue
     reference images (real photos where they exist + typical-part images + one pencil-coil
     reference used only for matching, never displayed), and scores are grouped by part type. */
  const DINO_EMB_URL='dino-embeddings.json';
  const DINO_MODEL_URL='vendor/dino/dinov2-small-q4.onnx';
  const ORT_MODULE_URL='vendor/ort/ort.wasm.min.mjs';
  const ORT_WASM_DIR='vendor/ort/';
  let dinoOrt=null, dinoSess=null, dinoSessP=null, dinoRefs=null, dinoRefsP=null;
  const DINO_MODEL_BYTES=15034473;
  let dinoProgress=null;      // current download progress text, shown while a photo is waiting
  let dinoProgressCb=null;
  async function fetchModelBytes(url){
    const r=await fetch(url);
    if(!r.ok) throw new Error('model download failed');
    if(!r.body || !r.body.getReader){ return new Uint8Array(await r.arrayBuffer()); }
    const reader=r.body.getReader();
    const chunks=[]; let got=0, lastPct=-1;
    for(;;){
      const {done,value}=await reader.read();
      if(done) break;
      chunks.push(value); got+=value.length;
      const pct=Math.min(99, Math.floor(got*100/DINO_MODEL_BYTES));
      if(pct!==lastPct){
        lastPct=pct;
        dinoProgress='Downloading the photo model\u2026 '+pct+'%';
        if(dinoProgressCb) try{ dinoProgressCb(dinoProgress); }catch(e){}
      }
    }
    const out=new Uint8Array(got); let o=0;
    for(const c of chunks){ out.set(c,o); o+=c.length; }
    return out;
  }
  async function loadDinoSession(status){
    if(status){ dinoProgressCb=status; if(dinoProgress && !dinoSess) status(dinoProgress); }
    if(dinoSess) return dinoSess;
    if(dinoSessP) return dinoSessP;
    dinoSessP=(async()=>{
      if(status) status('Loading on-device image model\u2026');
      mark('model-start');
      const [ort, bytes]=await Promise.all([ import(abs(ORT_MODULE_URL)), fetchModelBytes(abs(DINO_MODEL_URL)) ]);
      mark('model-downloaded');
      dinoProgress='Preparing the photo model\u2026';
      if(dinoProgressCb) try{ dinoProgressCb(dinoProgress); }catch(e){}
      ort.env.wasm.wasmPaths=abs(ORT_WASM_DIR);
      ort.env.wasm.numThreads=1;
      dinoOrt=ort;
      // run the model in a background worker so the page stays responsive and OCR can run beside it
      try{
        ort.env.wasm.proxy=true;
        dinoSess=await ort.InferenceSession.create(bytes, {executionProviders:['wasm']});
      }catch(e){
        console.warn('photo model worker unavailable, using main thread', e);
        ort.env.wasm.proxy=false;
        dinoSess=await ort.InferenceSession.create(bytes, {executionProviders:['wasm']});
      }
      mark('model-ready');
      dinoProgress=null;
      return dinoSess;
    })();
    try{ return await dinoSessP; }catch(e){ dinoSessP=null; throw e; }
  }
  async function loadDinoRefs(){
    if(dinoRefs) return dinoRefs;
    if(dinoRefsP) return dinoRefsP;
    dinoRefsP=(async()=>{
      const r=await fetch(DINO_EMB_URL,{cache:'force-cache'});
      if(!r.ok) throw new Error('no dino embeddings');
      const j=await r.json();
      const bin=Uint8Array.from(atob(j.embeddings_f16), c=>c.charCodeAt(0));
      const view=new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
      const dim=j.dim, n=j.count, vecs=new Float32Array(n*dim);
      let o=0;
      for(let i=0;i<n*dim;i++,o+=2) vecs[i]=view.getFloat16(o,true);
      dinoRefs={items:j.items, vecs, dim, n};
      return dinoRefs;
    })();
    try{ return await dinoRefsP; }catch(e){ dinoRefsP=null; throw e; }
  }
  const DINO_MEAN=[0.485,0.456,0.406], DINO_STD=[0.229,0.224,0.225];
  function dinoTensorFromCanvas(c){
    const size=224;
    const px=c.getContext('2d').getImageData(0,0,size,size).data;
    const f=new Float32Array(3*size*size);
    for(let i=0;i<size*size;i++){
      for(let k=0;k<3;k++) f[k*size*size+i]=(px[i*4+k]/255-DINO_MEAN[k])/DINO_STD[k];
    }
    return new dinoOrt.Tensor('float32', f, [1,3,size,size]);
  }
  /* view: source rect of the photo. Resize so the shorter side is 224, then centre-crop 224. */
  function dinoViewCanvas(img, v){
    const size=224;
    const c=document.createElement('canvas'); c.width=c.height=size;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,size,size);
    const s=size/Math.min(v.sw, v.sh);
    const dw=v.sw*s, dh=v.sh*s;
    ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high';
    ctx.drawImage(img, v.sx, v.sy, v.sw, v.sh, (size-dw)/2, (size-dh)/2, dw, dh);
    return c;
  }
  function dinoViews(img){
    const W=img.width||img.naturalWidth, H=img.height||img.naturalHeight;
    const views=[{name:'full', sx:0, sy:0, sw:W, sh:H}];
    const s=Math.min(W,H);
    views.push({name:'csq', sx:(W-s)/2, sy:(H-s)/2, sw:s, sh:s});
    const cw=W*0.7, ch=H*0.7;
    views.push({name:'c70', sx:(W-cw)/2, sy:(H-ch)/2, sw:cw, sh:ch});
    return views;
  }
  async function dinoEmbedCanvas(c){
    const out=await dinoSess.run({pixel_values:dinoTensorFromCanvas(c)});
    const o=out.last_hidden_state.data;
    const dim=384;
    const v=new Float32Array(dim);
    let n=0;
    for(let i=0;i<dim;i++){ v[i]=o[i]; n+=o[i]*o[i]; }
    n=Math.sqrt(n)||1;
    for(let i=0;i<dim;i++) v[i]/=n;
    return v;
  }
  async function visualTypeGuess(file, status, ctl){
    await loadDinoSession(status);
    const refs=await loadDinoRefs();
    if(ctl && ctl.cancel) return null;
    if(status) status('Comparing the photo with catalogue pictures\u2026');
    mark('visual-start');
    const img=await createImageBitmap(file);
    const views=dinoViews(img);
    const typeSum=new Map();
    const refSum=new Float32Array(refs.n);
    let used=0, types=[], gap=1;
    for(const v of views){
      if(ctl && ctl.cancel) return null;
      const q=await dinoEmbedCanvas(dinoViewCanvas(img, v));
      used++;
      const best=new Map();
      for(let i=0;i<refs.n;i++){
        let s=0; const off=i*refs.dim;
        for(let d=0;d<refs.dim;d++) s+=q[d]*refs.vecs[off+d];
        refSum[i]+=s;
        const t=refs.items[i].t||'other';
        if(!best.has(t) || s>best.get(t)) best.set(t, s);
      }
      best.forEach((s,t)=>typeSum.set(t,(typeSum.get(t)||0)+s));
      types=[...typeSum.entries()].map(([type,score])=>({type,score:score/used})).sort((a,b)=>b.score-a.score);
      gap=types.length>1?types[0].score-types[1].score:1;
    }
    for(let i=0;i<refs.n;i++) refSum[i]/=used;
    mark('visual-done');
    // reference images ranked within each type
    const refsByType=new Map();
    for(let i=0;i<refs.n;i++){
      const it=refs.items[i];
      const t=it.t||'other';
      if(!refsByType.has(t)) refsByType.set(t,[]);
      refsByType.get(t).push({i, score:refSum[i], sku:it.sku||null, k:it.k, f:it.f||null});
    }
    refsByType.forEach(list=>list.sort((a,b)=>b.score-a.score));
    const confident=gap>=0.045 && types[0].score>=0.42;
    return {types, gap, confident, refsByType, views:used};
  }
  /* v43: all 3 views are always used so the ranking inside a type is identical to v42 */
  /* catalogue parts belonging to a part type: parts whose typical-part image is that type,
     plus parts with their own photo whose description says that type */
  let typeSkus=null;
  async function loadTypeSkus(){
    if(typeSkus) return typeSkus;
    typeSkus=new Map();
    try{
      const r=await fetch('embeddings.json',{cache:'force-cache'});
      const j=await r.json();
      (j.items||[]).forEach(it=>{
        if(it.k==='approx' && it.typ){
          if(!typeSkus.has(it.typ)) typeSkus.set(it.typ,[]);
          (it.skus||[]).forEach(s=>{ if(IDX.bySku.has(s)) typeSkus.get(it.typ).push(s); });
        }
      });
    }catch(e){}
    return typeSkus;
  }
  const TYPE_LABEL={
    'ignition coil':'Ignition coil','spark plug':'Spark plug','glow plug':'Glow plug','brake pad':'Brake pad',
    'brake disc':'Brake disc','brake shoe':'Brake shoe','oil filter':'Oil filter','air filter':'Air filter',
    'cabin filter':'Cabin filter','fuel filter':'Fuel filter','engine oil':'Engine oil','chemical / additive':'Chemical / additive',
    'shock absorber':'Shock absorber','strut':'Strut / strut bearing','bearing':'Bearing','other':'Other part'
  };
  function typeLabel(t){ if(TYPE_LABEL[t]) return TYPE_LABEL[t]; return String(t||'part').charAt(0).toUpperCase()+String(t).slice(1); }

  /* ---------- Similar looking fallback (MobileNet) ---------- */
  async function similarLooking(file){
    if(typeof window.efpSimilarParts!=='function') return [];
    try{ return await window.efpSimilarParts(file, 6); }catch(e){ return []; }
  }

  /* ---------- UI ---------- */
  function ensureDom(){
    if(document.getElementById('pid')) return;
    const el=document.createElement('div');
    el.id='pid';
    el.setAttribute('role','dialog');
    el.setAttribute('aria-modal','true');
    el.setAttribute('aria-labelledby','pid-title');
    el.hidden=true;
    el.innerHTML=`<div class="pid-hd"><button type="button" class="pid-back" id="pid-back" aria-label="Back">\u2039</button><h2 id="pid-title">Photo identification</h2><button type="button" class="pid-x" id="pid-close" aria-label="Close">\u2715</button></div><div class="pid-body" id="pid-body"></div>`;
    document.body.appendChild(el);
    el.querySelector('#pid-close').onclick=closePage;
    el.querySelector('#pid-back').onclick=()=>{
      if(historyState && historyState.length){ const prev=historyState.pop(); prev(); }
      else closePage();
    };
    el.addEventListener('click', e=>{
      const full=e.target.closest('img[data-full]');
    if(full && typeof window.efpOpenLightbox==='function'){ e.stopPropagation(); window.efpOpenLightbox(full.dataset.full); return; }
    const pick=e.target.closest('[data-pid-pick]');
      if(pick){ const i=+pick.getAttribute('data-pid-pick'); const g=currentGroups[i]; if(g){ historyState.push(()=>renderCandidates(currentGroups, currentMeta)); renderResult(g.res, {method:currentMeta.method, picked:true, score:g.score}); } return; }
      const sku=e.target.closest('[data-pid-sku]');
      if(sku && !e.target.closest('img[data-full]')){
        const s=sku.getAttribute('data-pid-sku');
        closePage();
        if(typeof window.efpOpenPart==='function') window.efpOpenPart(s);
        return;
      }
      const tp=e.target.closest('[data-pid-typepart]');
      if(tp){
        closePage();
        if(window.efpOpenSheet) window.efpOpenSheet('scan-sheet');
        const inp=document.getElementById('scan-pn');
        if(inp){ setTimeout(()=>{ try{ inp.focus(); }catch(err){} }, 60); }
        return;
      }
      const cp=e.target.closest('[data-pid-copy]');
      if(cp){ const v=cp.getAttribute('data-pid-copy'); try{ navigator.clipboard.writeText(v); }catch(err){} if(window.efpToast) window.efpToast('Copied '+v); }
    });
  }
  let historyState=[];
  let currentGroups=[], currentMeta={};
  function openPage(){
    ensureDom();
    const el=document.getElementById('pid');
    el.hidden=false;
    document.body.classList.add('pid-open');
    el.querySelector('#pid-body').scrollTop=0;
  }
  function closePage(){
    const el=document.getElementById('pid');
    if(el) el.hidden=true;
    document.body.classList.remove('pid-open');
    historyState=[];
  }
  function setBody(html){
    const b=document.getElementById('pid-body');
    b.innerHTML=html;
    b.scrollTop=0;
  }
  function photoHtml(meta){
    if(!meta || !meta.photoUrl) return '';
    return `<figure class="pid-photo"><img src="${esc(meta.photoUrl)}" alt="Your photo"><figcaption>Your photo</figcaption></figure>`;
  }
  function statusHtml(text){
    return `<div class="pid-status" role="status"><span class="pid-spin" aria-hidden="true"></span>${esc(text)}</div>`;
  }

  function methodLabel(meta){
    if(meta.method==='barcode') return 'Matched by barcode';
    if(meta.method==='ocr') return 'Matched by label text (on-device OCR)';
    if(meta.method==='similar') return 'Similar looking';
    return '';
  }

  function renderResult(res, meta){
    openPage();
    const oem=[...res.oem.values()];
    const altRows=res.alts.map(sku=>{
      const r=IDX.bySku.get(sku);
      if(!r) return null;
      return {sku, brand:IDX.brandOf(r), desc:r._desc||r[1]||''};
    }).filter(Boolean);
    // group alternatives by brand
    altRows.sort((a,b)=>(a.brand||'~').localeCompare(b.brand||'~') || a.sku.localeCompare(b.sku));
    const heroSku=altRows.length?altRows[0].sku:null;
    // prefer a sku that has a real (non-approx) image
    let hero=heroSku;
    for(const a of altRows){ const im=imageForSku(a.sku); if(im){ hero=a.sku; break; } }
    const fit=buildFitment(res);
    let fitHtml='';
    if(!fit.tree.size){
      fitHtml='<p class="pid-empty">Fitment not available</p>';
    }else{
      const makes=[...fit.tree.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
      fitHtml=makes.map(([make, mm])=>{
        const models=[...mm.entries()].sort((a,b)=>(a[0]||'~').localeCompare(b[0]||'~'));
        const modelCount=models.length;
        const inner=models.map(([model, vs])=>{
          const vars=[...vs];
          const label=model||'Model not specified';
          if(!vars.length) return `<div class="pid-model pid-leaf"><span>${esc(label)}</span></div>`;
          return `<details class="pid-model"><summary><span>${esc(label)}</span><small>${vars.length} variant${vars.length===1?'':'s'}</small></summary><ul>${vars.map(v=>`<li>${esc(v)}</li>`).join('')}</ul></details>`;
        }).join('');
        return `<details class="pid-make" ${makes.length<=2?'open':''}><summary><span>${esc(make)}</span><small>${modelCount} model${modelCount===1?'':'s'}</small></summary>${inner}</details>`;
      }).join('');
    }
    const summary=fit.tree.size? [`Fits ${fit.vehicles} vehicle${fit.vehicles===1?'':'s'}`, `${fit.makes} make${fit.makes===1?'':'s'}`].concat(fit.variants? [`${fit.variants} variant${fit.variants===1?'':'s'}`] : []).join(' \u00b7 ') : 'Fitment not available';
    const oemHtml=oem.length? `<div class="pid-chips">${oem.map(o=>`<button type="button" class="pid-chip" data-pid-copy="${esc(o)}">${esc(o)}</button>`).join('')}</div>` : '<p class="pid-empty">OEM number not available</p>';
    const altHtml=altRows.length? `<ul class="pid-alts">${altRows.map(a=>`
        <li><button type="button" class="pid-alt" data-pid-sku="${esc(a.sku)}">
          ${imgHtml(a.sku,'pid-alt-img')}
          <span class="pid-alt-txt"><b>${esc(a.sku)}</b><small>${esc(a.brand||'Brand not listed')}</small><span>${esc(a.desc)}</span></span>
        </button></li>`).join('')}</ul>` : '<p class="pid-empty">No aftermarket alternatives listed</p>';
    setBody(`
      ${meta.picked?'<p class="pid-method">Selected from the candidates</p>':(methodLabel(meta)?`<p class="pid-method">${esc(methodLabel(meta))}</p>`:'')}
      ${hero?`<div class="pid-hero">${imgHtml(hero,'pid-hero-img')}</div>`:''}
      <section class="pid-sec"><h3>OEM number${oem.length===1?'':'s'}</h3>${oemHtml}</section>
      <section class="pid-sec"><h3>Aftermarket alternatives${altRows.length?' <small>'+altRows.length+'</small>':''}</h3>${altHtml}</section>
      <section class="pid-sec"><h3>Vehicle fitment</h3><p class="pid-fit-sum">${esc(summary)}</p>${fitHtml}<p class="pid-note">Fitment comes from the catalogue data. Confirm before sale.</p></section>
      ${photoHtml(meta)}
    `);
  }

  function candidateCard(g, i, label){
    const res=g.res;
    const oem=[...res.oem.values()];
    let sku=res.alts[0]||null;
    for(const s of res.alts){ const im=imageForSku(s); if(im){ sku=s; break; } }
    const r=sku?IDX.bySku.get(sku):null;
    const altTxt=res.alts.slice(0,3).map(s=>{ const rr=IDX.bySku.get(s); const b=rr?IDX.brandOf(rr):''; return esc(s)+(b?' <small>'+esc(b)+'</small>':''); }).join(', ');
    return `<li><button type="button" class="pid-cand" data-pid-pick="${i}">
      ${sku?imgHtml(sku,'pid-cand-img'):'<div class="pid-cand-img pid-noimg">No picture</div>'}
      <span class="pid-cand-txt">
        ${oem.length?`<b>OEM ${esc(oem.slice(0,3).join(', '))}</b>`:(sku?`<b>${esc(sku)}</b>`:'')}
        ${altTxt?`<span>Alternatives: ${altTxt}${res.alts.length>3?' \u2026':''}</span>`:''}
        ${r?`<small>${esc(r._desc||r[1]||'')}</small>`:''}
      </span></button></li>`;
  }

  function renderCandidates(groups, meta){
    openPage();
    currentGroups=groups; currentMeta=meta;
    const top=groups.slice(0,6);
    setBody(`
      <p class="pid-method">No confident match. Pick the right product from these candidates.</p>
      <ul class="pid-cands">${top.map((g,i)=>candidateCard(g,i,'cand')).join('')}</ul>
      ${photoHtml(meta)}
    `);
  }

  function typePartButton(type){
    return `<button type="button" class="pid-type-btn" data-pid-typepart="${esc(type)}">Type the part number</button>`;
  }
  function refImageHtml(ref, cls){
    if(ref.sku) return imgHtml(ref.sku, cls);
    /* efp-v44: internal reference pictures are never shown */
    return `<figure class="${cls}"><img src="${esc(window.EFP_NODIAG||'')}" alt="No diagram yet" loading="lazy"><figcaption><span class="badge" style="background:#6b7280">No diagram yet</span></figcaption></figure>`;
  }
  /* parts to show for a guessed type: real-photo references of that type ranked by similarity first,
     then catalogue parts that share the type's typical-part image */
  /* efp-v42: keep only listed parts whose description matches the guessed part type.
     include = words that must appear; exclude = words that mean a different part (gasket, seal, sensor...).
     Types without a rule are left as they are. */
  const TYPE_DESC_RULES={
    'spark plug':[/SPARK PLUG|IRIDIUM|PLATINUM|\bPLUG\b/, /GASKET|TUBE|COIL|SEAL|WIRE|CABLE/],
    'ignition coil':[/IGNITION COIL|COIL ASSY|COIL IGN|\bIGNITION\b/, /CABLE|WIRE|SWITCH|LOCK|SENSOR|MODULE/],
    'glow plug':[/GLOW PLUG|\bGLOW\b/, /RELAY|AID|CLEANER|DISMANT/],
    'brake pad':[/BRAKE PAD|PAD KIT|PAD SET|DISC PAD|DISK PAD|BREAK PAD/, /WEAR SENSOR/],
    'brake disc':[/BRAKE DISC|BRAKE ROTOR|\bROTOR\b/, /CALIPER|PAD|SHOE/],
    'brake drum':[/BRAKE DRUM|\bDRUM\b/, /LINING/],
    'brake shoe':[/BRAKE SHOE|\bSHOE\b/, /SPRING/],
    'oil filter':[/OIL FILTER/, /^(?!.*OIL FILTER (WITH|W\/|KIT)).*(GASKET|SEAL|HOUSING)|GASKET FOR|TRANSMISSION|WRENCH/],
    'air filter':[/AIR FILTER|AIR CLEANER/, /CABIN|CAB AIR|POLLEN|HOUSING|GASKET/],
    'cabin filter':[/CABIN|CAB AIR|POLLEN/, null],
    'fuel filter':[/FUEL FILTER|FILTER,? ?FUEL/, /LINE|GAGE|GAUGE|DELIVERY|FEED|HOSE|PUMP|SENDER/],
    'engine oil':[/ENGINE OIL|MOTOR OIL|MOTOR ?BIKE.*\d+W|\d+W-?\d+/, /GEAR OIL|FORK OIL|FOAM FILTER|FILTER OIL|TRANSMISSION|ATF/],
    'bearing':[/BEARING/, null],
    'wheel hub / bearing hub':[/HUB/, /SEAL/],
    'shock absorber':[/SHOCK|ABSORBER/, /CABIN/],
    'strut':[/STRUT/, null],
    'coil spring':[/COIL SPRING/, /INSULATOR|RUBBER|SUPPORT|SEAT/],
    'timing belt':[/TIMING BELT/, /PULLEY|TENSIONER|COVER|IDLER/],
    'serpentine / v-ribbed belt':[/FAN BELT|V-RIBBED|RIBBED|V.?BELT|DRIVE BELT|\bBELT\b/, /TENSIONER|PULLEY|TIMING/],
    'belt tensioner':[/TENSIONER/, null],
    'timing chain / kit':[/TIMING CHAIN/, /COVER|SEAL|GUIDE/],
    'alternator':[/ALTERNATOR/, /BRUSH|REGULATOR|BELT|PULLEY/],
    'starter':[/STARTER/, /BUSHING|RELAY|SOLENOID/],
    'radiator':[/\bRADIATOR\b/, /HOSE|FAN|GRILLE|CAP|SUPPORT|MOUNT|EXPANSION|RESERVOIR|CORE/],
    'radiator cap':[/RADIATOR CAP/, null],
    'thermostat':[/THERMOSTAT/, /GASKET|HOUSING/],
    'fuel pump':[/FUEL PUMP/, /GASKET|RESISTER|RESISTOR|RELAY|FILTER/],
    'fuel injector':[/INJECTOR/, /CLEANER|SEAL|O-RING/],
    'piston':[/PISTON/, /RING|PIN|MOUNTING|INSULATOR/],
    'engine valve':[/VALVE/, /SEAL|STEM|COVER|SEAT/],
    'head gasket':[/HEAD GASKET|GASKET,? ?HEAD|CYL.*HEAD/, null],
    'full gasket set':[/GASKET/, /STEERING/],
    'gasket / seal':[/GASKET|SEAL/, null],
    'wiper blade':[/WIPER|FLAT|U-HOOK|BLADE/, null],
    'horn':[/HORN/, /WASHER/],
    'battery':[/BATTERY/, /CLAMP|TERMINAL|CABLE/],
    'bulb (other)':[/BULB|LAMP/, /COVER|DOOR|WINDOW|CABLE|SUPPORT|PANEL/],
    'bulb h11 / hb':[/BULB|LAMP/, null],
    'bulb h7':[/BULB|LAMP/, null],
    'ball joint':[/BALL JOINT/, null],
    'tie rod':[/TIE.?ROD|DRAG LINK/, null],
    'control arm':[/CONTROL ARM|TRACK CONTROL|\bARM\b/, /^(BEARING|BUSH|BUSHING)|STABILIZER/],
    'bushing':[/BUSH/, null],
    'clutch (other)':[/CLUTCH/, /FAN|SYNCHRON/],
    'clutch':[/CLUTCH/, /OIL|FLUID|FAN/],
    'oil pump':[/OIL PUMP/, /SPRING|VALVE/],
    'oil cooler':[/OIL COOLER/, /GASKET|SEAL|HOSE|PIPE/],
    'turbocharger':[/TURBOCHARGER/, /RELAY|LINER|KIT|COUPLING/],
    'exhaust part':[/EXHAUST|SILENCER|MUFFLER/, /SPRING/],
    'cv joint / axle':[/CV JOINT|DRIVE ?SHAFT|AXLE|BOOT|BELLOW/, /BEARING|SEAL|SUPPORT|NUT|BOLT|WASHER|GREASE/],
    'camshaft / crankshaft':[/CAMSHAFT|CRANKSHAFT/, /SEAL|SENSOR|PULLEY|METAL/],
    'atf / transmission fluid':[/ATF|TRANSMISSION|GEAR OIL/, null],
    'transmission / gearbox part':[/TRANSMISSION|GEARBOX|GEAR|SYNCHRO/, /SEAL|MOUNT/]
  };
  function skuDescText(sku){
    const r=IDX && IDX.bySku.get(sku);
    return String(r ? (r._desc||r[1]||'') : '').toUpperCase().replace(/\s+/g,' ');
  }
  function descMatchesType(type, sku){
    const rule=TYPE_DESC_RULES[String(type||'').toLowerCase()];
    if(!rule) return true;
    const d=skuDescText(sku);
    if(!d) return true;
    if(rule[0] && !rule[0].test(d)) return false;
    if(rule[1] && rule[1].test(d)) return false;
    return true;
  }
  async function partsForType(type, refsByType, limit){
    const out=[]; const seen=new Set();
    const list=refsByType.get(type)||[];
    list.forEach(r=>{
      if(r.sku && IDX.bySku.has(r.sku) && !seen.has(r.sku) && descMatchesType(type, r.sku)){ seen.add(r.sku); out.push({sku:r.sku, score:r.score, real:true}); }
    });
    const ts=await loadTypeSkus();
    const typeList=(ts.get(type)||[]).concat(String(type).toLowerCase()==='clutch'?(ts.get('clutch (other)')||[]):[]);
    typeList.forEach(sku=>{
      if(!seen.has(sku) && IDX.bySku.has(sku) && descMatchesType(type, sku)){ seen.add(sku); out.push({sku, score:null, real:false}); }
    });
    return out.slice(0, limit||4);
  }
  function guessPartCard(p, i){
    const res=resolveKey(norm(p.sku));
    if(!res.alts.includes(p.sku) && IDX.bySku.has(p.sku)) res.alts.unshift(p.sku);
    currentGroups.push({res, score:p.score});
    const gi=currentGroups.length-1;
    return candidateCard({res, score:p.score}, gi, 'guess');
  }
  async function renderTypeGuess(file, meta, g){
    const top=g.types[0];
    const others=g.types.slice(1,3);
    currentGroups=[]; currentMeta=meta;
    let html='';
    if(g.confident){
      const parts=await partsForType(top.type, g.refsByType, 4);
      const cards=parts.map((p,i)=>guessPartCard(p,i)).join('');
      html=`
        <p class="pid-method pid-similar">Guess from the photo</p>
        <p class="pid-guess-type">Likely part type: <b>${esc(typeLabel(top.type))}</b></p>
        <p class="pid-note">No barcode or part number could be read. This part type is a guess from how the photo looks, and the parts below are catalogue ${esc(typeLabel(top.type).toLowerCase())} parts \u2014 not a confirmed match. Confirm by part number.</p>
        ${typePartButton(top.type)}
        <section class="pid-sec pid-type-sec"><h3>${esc(typeLabel(top.type))} parts in the catalogue</h3>
          <ul class="pid-cands">${cards}</ul></section>
        ${others.length?`<details class="pid-other-types"><summary>Other possible part types</summary><ul>${others.map(o=>`<li>${esc(typeLabel(o.type))}</li>`).join('')}</ul></details>`:''}
      `;
    }else{
      const cand=g.types.slice(0,3);
      const secs=[];
      for(const c of cand){
        const parts=await partsForType(c.type, g.refsByType, 3);
        const cards=parts.map((p,i)=>guessPartCard(p,i)).join('');
        secs.push(`<section class="pid-sec pid-type-sec"><h3>Possible: ${esc(typeLabel(c.type))}</h3><ul class="pid-cands">${cards}</ul></section>`);
      }
      html=`
        <p class="pid-method pid-similar">Guess from the photo</p>
        <p class="pid-guess-type">Could not tell the part type confidently.</p>
        <p class="pid-note">No barcode or part number could be read. The photo could be one of these part types \u2014 these are guesses, not matches. Type the part number to find the exact part.</p>
        ${typePartButton('')}
        ${secs.join('')}
      `;
    }
    setBody(html + photoHtml(meta));
  }
  async function renderSimilar(file, meta, vis, statusFn){
    openPage();
    const status=statusFn||(t=>setBody(`${statusHtml(t)}${photoHtml(meta)}`));
    status('Looking at the photo\u2026');
    try{
      let g;
      if(vis){
        const r=await vis.p;
        if(r.err) throw r.err;
        g=r.g;
        if(!g) throw new Error('visual check was cancelled');
      }else{
        g=await visualTypeGuess(file, status);
      }
      window.__pidLastVisual=g;
      meta.method='guess';
      await renderTypeGuess(file, meta, g);
      mark('rendered');
      return;
    }catch(err){
      console.warn('visual type guess', err);
    }
    // fallback: previous MobileNet "similar looking" list
    status('Looking for similar looking parts\u2026');
    const sims=await similarLooking(file);
    const groups=sims.map(s=>{
      const res=resolveKey(norm(s.sku));
      if(!res.alts.includes(s.sku) && IDX.bySku.has(s.sku)) res.alts.unshift(s.sku);
      return {score:s.score, res};
    });
    if(!groups.length){
      setBody(`<p class="pid-method">No match found</p><p class="pid-empty">No barcode, readable part number or similar looking part was found. Try a sharper photo of the label, or type the number in Scan.</p>${typePartButton('')}${photoHtml(meta)}`);
      return;
    }
    currentGroups=groups; currentMeta=meta;
    setBody(`
      <p class="pid-method pid-similar">Similar looking</p>
      <p class="pid-note">No barcode or part number could be read. These parts only look similar \u2014 confirm by part number.</p>
      ${typePartButton('')}
      <ul class="pid-cands">${groups.map((g,i)=>candidateCard(g,i,'similar')).join('')}</ul>
      ${photoHtml(meta)}
    `);
  }

  /* ---------- Pipeline ---------- */
  async function decodeBarcode(file){
    if(typeof window.efpDecodeImageFile==='function'){
      try{ return await window.efpDecodeImageFile(file); }catch(e){ return null; }
    }
    return null;
  }
  let runId=0;
  /* efp-v43: start loading the heavy parts (text reader first, then the photo model) before they are needed.
     Called when the scan sheet opens, when a photo arrives, and quietly after the app has loaded. */
  let prewarmP=null;
  function prewarm(){
    if(prewarmP) return prewarmP;
    prewarmP=(async()=>{
      mark('prewarm');
      ensureIndex().then(()=>loadTypeSkus()).catch(()=>{});
      loadDinoRefs().catch(()=>{});
      try{ await getOcr(); }catch(e){}
      try{ await loadDinoSession(); }catch(e){}
    })().catch(()=>{});
    return prewarmP;
  }
  window.efpPhotoPrewarm=prewarm;
  async function identifyPhoto(file, opts){
    opts=opts||{};
    if(!file) return;
    const my=++runId;
    historyState=[];
    mark('photo-start');
    openPage();
    let photoUrl='';
    try{ photoUrl=URL.createObjectURL(file); }catch(e){}
    const meta={photoUrl};
    // one status line; the text reader and the photo model can report at the same time
    const msgs={};
    const show=()=>{ const t=msgs.ocr||msgs.model||msgs.base; if(t && my===runId) setBody(`${statusHtml(t)}${photoHtml(meta)}`); };
    const say=(k,t)=>{ msgs[k]=t; show(); };
    const status=t=>say('base',t);
    status(opts.barcodeTried?'Reading the photo\u2026':'Checking for a barcode\u2026');
    prewarm();
    await ensureIndex();
    if(my!==runId) return;
    // 1. barcode (the scan sheet has usually tried already)
    let code=opts.barcode||null;
    if(!code && !opts.barcodeTried) code=await decodeBarcode(file);
    mark('barcode-done');
    if(my!==runId) return;
    if(code){
      const compact=String(code).replace(/\s+/g,'');
      if(opts.isVinLike && opts.isVinLike(compact)){
        closePage();
        if(window.efpRunVin) window.efpRunVin(compact);
        return {vin:compact};
      }
      const m=matchCode(code);
      if(m){ meta.method='barcode'; renderResult(m.res, meta); mark('rendered'); return {method:'barcode', key:m.key}; }
    }
    // 2. OCR. If nothing readable shows up in the first pass, the photo model starts at once,
    //    and it runs beside any further OCR passes.
    let vis=null;
    const startVis=()=>{
      if(vis) return vis;
      const ctl={cancel:false};
      vis={ctl, p:visualTypeGuess(file, t=>say('model',t), ctl).then(g=>({g}),err=>({err}))};
      return vis;
    };
    let text='';
    try{
      text=await runOcr(file, t=>say('ocr',t), {afterFirst:startVis});
    }catch(err){
      console.warn('OCR', err);
    }
    msgs.ocr=null;
    mark('ocr-done');
    if(my!==runId){ if(vis) vis.ctl.cancel=true; return; }
    const groups=text?matchText(text):[];
    if(code){
      // barcode read but not a known number: try matching the barcode text fuzzily
      const g2=matchText(String(code));
      g2.forEach(g=>{ if(!groups.some(x=>x.sig===g.sig)) groups.push(g); });
      groups.sort((a,b)=>b.score-a.score);
    }
    window.__pidLastOcr=text;
    if(groups.length){
      if(vis) vis.ctl.cancel=true;
      const best=groups[0], second=groups[1];
      const confident=best.score>=0.9 && (!second || second.score<best.score);
      if(confident){
        meta.method=code && best.keys.some(k=>norm(code)===k.gram)?'barcode':'ocr';
        renderResult(best.res, meta); mark('rendered'); return {method:meta.method, key:best.keys[0].k, score:best.score, groups:groups.length};
      }
      meta.method='ocr';
      renderCandidates(groups, meta); mark('rendered');
      return {method:'candidates', score:best.score, groups:groups.length};
    }
    // 3. visual part-type guess (already running if the first OCR pass found nothing)
    meta.method='similar';
    msgs.base='Looking at the photo\u2026';
    startVis();
    await renderSimilar(file, meta, vis, t=>{ msgs.base=t; show(); });
    return {method:'similar'};
  }
  window.efpIdentifyPhoto=identifyPhoto;
  window.efpPhotoIdMatchText=async t=>{ await ensureIndex(); return matchText(t); };
  window.efpClosePhotoId=closePage;

  /* live scan / typed code: open the identification result for a known part number */
  window.efpIdentifyCode=async function(code){
    await ensureIndex();
    const m=matchCode(code);
    if(!m) return false;
    historyState=[];
    renderResult(m.res, {method:'barcode'});
    return true;
  };

  function injectCss(){
    if(document.getElementById('pid-css')) return;
    const s=document.createElement('style');
    s.id='pid-css';
    s.textContent=`
#pid{position:fixed;inset:0;z-index:45;background:var(--bg,#f6f7fb);color:var(--tx,#1b1f24);display:flex;flex-direction:column}
#pid[hidden]{display:none}
.pid-hd{display:flex;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;background:var(--card,#fff);border-bottom:1px solid var(--bd,#e4e4e4)}
.pid-hd h2{flex:1;margin:0;font-size:18px;color:var(--cu,#0A5BD3)}
.pid-back,.pid-x{width:40px;height:40px;border-radius:50%;border:1px solid var(--bd,#e4e4e4);background:var(--card,#fff);font-size:22px;cursor:pointer;color:var(--tx,#1b1f24)}
.pid-body{flex:1;overflow:auto;padding:12px 14px calc(28px + env(safe-area-inset-bottom,0px));-webkit-overflow-scrolling:touch}
.pid-method{display:inline-block;margin:2px 0 10px;padding:4px 10px;border-radius:999px;background:#e8f0fe;color:#0A5BD3;font-size:12px;font-weight:700}
.pid-method.pid-similar{background:#fff4d6;color:#7a5b00}
.pid-status{display:flex;align-items:center;gap:10px;padding:14px;border-radius:12px;background:var(--card,#fff);border:1px solid var(--bd,#e4e4e4);font-weight:600}
.pid-spin{width:18px;height:18px;border-radius:50%;border:3px solid #c9d6ee;border-top-color:#0A5BD3;animation:pidspin .8s linear infinite}
@keyframes pidspin{to{transform:rotate(360deg)}}
.pid-sec{background:var(--card,#fff);border:1px solid var(--bd,#e4e4e4);border-radius:14px;padding:12px;margin:0 0 12px}
.pid-sec h3{margin:0 0 8px;font-size:15px}
.pid-sec h3 small{font-weight:600;color:var(--mu,#6b7380)}
.pid-hero{display:flex;justify-content:center;margin:0 0 12px}
.pid-hero-img,.pid-photo{margin:0;max-width:100%;text-align:center}
.pid-hero-img img,.pid-photo img{display:block;width:auto;max-width:100%;height:auto;max-height:min(60vh,560px);margin:0 auto;object-fit:contain;object-position:center;background:#fff;border:1px solid var(--bd,#e4e4e4);border-radius:12px;padding:8px;box-sizing:border-box}
.pid-hero-img figcaption,.pid-photo figcaption,.pid-alt-img figcaption,.pid-cand-img figcaption{font-size:10px;margin-top:4px;position:static;display:block}
.pid-alt-img .badge,.pid-cand-img .badge,.pid-hero-img .badge{display:inline-block;white-space:normal;line-height:1.25;text-align:center;margin:0}
.pid-photo{margin-top:8px}
.pid-photo img{max-height:220px}
.pid-chips{display:flex;flex-wrap:wrap;gap:6px}
.pid-chip{font:700 15px ui-monospace,Menlo,Consolas,monospace;padding:6px 10px;border-radius:8px;border:1px solid #c9d6ee;background:#f3f7ff;color:#0b2a5b;cursor:pointer}
.pid-empty{margin:4px 0;color:var(--mu,#6b7380)}
.pid-alts,.pid-cands{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.pid-alt,.pid-cand{display:flex;gap:10px;align-items:center;width:100%;text-align:left;padding:8px;border-radius:12px;border:1px solid var(--bd,#e4e4e4);background:var(--card,#fff);cursor:pointer;font:inherit;color:inherit}
.pid-alt-img,.pid-cand-img{margin:0;flex:0 0 96px;width:96px;text-align:center;align-self:flex-start}
.pid-alt-img img,.pid-cand-img img{display:block;width:96px;height:96px;object-fit:contain;object-position:center;background:#fff;border:1px solid var(--bd,#e4e4e4);border-radius:8px;padding:3px;box-sizing:border-box}
.pid-noimg{display:flex;align-items:center;justify-content:center;width:84px;height:84px;font-size:11px;color:var(--mu,#6b7380);background:#f4f7fb;border-radius:8px}
.pid-alt-txt,.pid-cand-txt{display:flex;flex-direction:column;gap:2px;min-width:0}
.pid-alt-txt b,.pid-cand-txt b{font-size:15px;word-break:break-all}
.pid-alt-txt small,.pid-cand-txt small{color:var(--mu,#6b7380);font-size:12px}
.pid-alt-txt span,.pid-cand-txt span{font-size:12px;color:var(--tx,#1b1f24)}
.pid-fit-sum{margin:0 0 8px;font-weight:800;color:#0b2a5b}
.pid-make,.pid-model{border:1px solid var(--bd,#e4e4e4);border-radius:10px;margin:6px 0;background:#fafbfe}
.pid-make>summary,.pid-model>summary{display:flex;justify-content:space-between;gap:8px;padding:10px;cursor:pointer;font-weight:700;list-style:none}
.pid-make>summary::-webkit-details-marker,.pid-model>summary::-webkit-details-marker{display:none}
.pid-make>summary::after,.pid-model>summary::after{content:'\\25BE';color:var(--mu,#6b7380)}
.pid-make[open]>summary::after,.pid-model[open]>summary::after{content:'\\25B4'}
.pid-make>summary small,.pid-model>summary small{margin-left:auto;color:var(--mu,#6b7380);font-weight:600}
.pid-model{margin:6px 10px}
.pid-leaf{padding:10px;font-weight:700}
.pid-model ul{margin:0;padding:0 12px 10px 26px}
.pid-model li{margin:3px 0;font-size:13px}
.pid-note{font-size:12px;color:var(--mu,#6b7380);margin:8px 0 0}
.pid-guess-type{margin:0 0 6px;font-size:17px}
.pid-type-btn{display:inline-block;margin:10px 0 12px;padding:10px 16px;border-radius:10px;border:0;background:#0A5BD3;color:#fff;font:700 15px inherit;cursor:pointer}
.pid-type-sec{margin-top:4px}
.pid-other-types{margin:4px 0 12px;font-size:13px;color:var(--mu,#6b7380)}
.pid-other-types summary{cursor:pointer;font-weight:700}
.pid-other-types ul{margin:6px 0 0 18px;padding:0}
`;
    document.head.appendChild(s);
  }
  injectCss();
  /* efp-v43: quiet background preload once the catalogue is ready (skipped on Data Saver / mobile data / slow links) */
  function idlePrewarm(){
    try{
      const c=navigator.connection;
      if(c && (c.saveData || c.type==='cellular' || /^(slow-2g|2g|3g)$/.test(c.effectiveType||''))) return;
    }catch(e){}
    const go=()=>setTimeout(()=>{ if(document.visibilityState!=='hidden') prewarm(); else document.addEventListener('visibilitychange',()=>prewarm(),{once:true}); }, 2500);
    if(window.requestIdleCallback) requestIdleCallback(go,{timeout:6000}); else go();
  }
  if(window.RAW&&RAW.rows&&RAW.rows.length) idlePrewarm();
  else document.addEventListener('efp-data-ready', idlePrewarm, {once:true});
})();
