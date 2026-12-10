const C='efp-v44';const M='efp-models';const HEAVY=/\/vendor\/(dino|ort|tesseract)\//;const A=['./', './index.html', './manifest.json', './icon-192.png', './icon-384.png', './icon-512.png', './icon-512-maskable.png', './icon-180.png', './favicon.png', './favicon.ico', './logo.png', './images/land-hero.webp', './images/brand-emblem.webp', './images/brand-emblem@2x.webp', './images/brand-emblem.jpg', './diagrams.js', './extras.js', './scan.js', './vendor/zxing.min.js', './cart.js', './finder.js', './vin.js', './finder-data.json', './vendor/jspdf.umd.min.js', './battery-photos.json', './images/batteries/fiamm.webp', './images/batteries/tuflong.webp', './images/batteries/camel.webp', './images/batteries/bmw.webp', './aisin-cats.json', './images/caltex/havoline-formula-20w50.webp', './images/caltex/havoline-synthetic-blend-10w40.webp', './images/caltex/havoline-fully-synthetic-5w40.webp', './images/caltex/havoline-fully-synthetic-5w30.webp', './images/caltex/havoline-prods-eco5-0w20.webp', './caltex-photos.json', './embeddings.json', './pf-data.json', './images/20793L_fdcc57524d071f13.webp', './images/2451L_c1b185efb82e97a5.webp', './images/21590L_bf18406bb6d73625.webp', './images/21161L_cc09e4b0f307ae37.webp', './images/21146L_bc9acf18289eda34.webp', './images/W_719_30_421dc336a2a5028f.webp', './images/C_15_143_1_f07e715324e08b3b.webp', './images/CU_24_004_2122215db5a5c319.webp', './images/WK_69_502b1fe49b1e8bd7.webp', './images/KYB-SM5201_6a78bac2051de5ef.webp', './images/KYB-SM5148_269d66e961d122ab.webp'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(A)));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{
  const keys=await caches.keys();
  const m=await caches.open(M);
  for(const k of keys){
    if(k===C||k===M) continue;
    /* keep the large photo model / text reader files from an older version so they are not downloaded again */
    try{
      const old=await caches.open(k);
      const rq=await old.keys();
      for(const r of rq){
        if(HEAVY.test(r.url) && !(await m.match(r))){ const resp=await old.match(r); if(resp) await m.put(r,resp); }
      }
    }catch(err){}
    await caches.delete(k);
  }
  await self.clients.claim();
})());});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);
  const local=u.origin===location.origin;
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{
    if(local && res.ok){const cp=res.clone();caches.open(HEAVY.test(u.pathname)?M:C).then(c=>c.put(e.request,cp));}
    return res;
  }).catch(()=>caches.match('./index.html'))));
});
