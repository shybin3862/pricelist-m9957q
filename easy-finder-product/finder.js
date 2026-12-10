/* Easy Finder Product — Product Finder (efp-v23). Cross-reference catalogue, no invented prices. */
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const N = s => String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');

  let DATA=null, RECS=[], CAT='', MAKE='', Q='', PRICE_IDX=null, shown=40;

  function injectCss(){
    if($('efp-finder-css')) return;
    const s=document.createElement('style');
    s.id='efp-finder-css';
    s.textContent=`
#finder-sec .pf-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:8px;margin:10px 0 14px}
.pf-tile{display:flex;gap:8px;align-items:center;text-align:left;padding:8px;border:1px solid var(--bd,#ddd);border-radius:12px;background:var(--card,#fff);cursor:pointer;font:inherit;color:inherit;box-shadow:var(--shadow-sm,0 1px 2px rgba(0,0,0,.06))}
.pf-tile:hover,.pf-tile.on{border-color:var(--cu,#0A5BD3)}
.pf-tile.on{box-shadow:0 0 0 2px rgba(10,91,211,.2)}
.pf-tile img{width:56px;height:56px;object-fit:contain;object-position:center;padding:4px;box-sizing:border-box;border-radius:8px;background:#f7f7f7;border:1px solid var(--bd,#eee);flex-shrink:0}
.pf-tile b{display:block;font-size:12px;line-height:1.25}
.pf-tile small{display:block;color:var(--mu,#666);font-size:11px;margin-top:2px}
#finder-sec .pf-search{display:flex;gap:8px;align-items:center;border:1px solid var(--bd);border-radius:12px;padding:0 12px;background:var(--card);margin:0 0 8px}
#finder-sec .pf-search input{flex:1;border:0;background:transparent;padding:12px 0;font:inherit;min-width:0}
#finder-sec .pf-search input:focus{outline:0}
#pf-cat-chips,#pf-make-chips{display:flex;flex-wrap:nowrap;gap:6px;margin:0 0 6px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:2px 0 4px}
#pf-cat-chips::-webkit-scrollbar,#pf-make-chips::-webkit-scrollbar{display:none}
#pf-cat-chips .chip,#pf-make-chips .chip{flex:0 0 auto;white-space:nowrap}
#pf-status{font-size:12px;color:var(--mu);margin:0 0 8px}
.pf-card{display:flex;gap:10px;align-items:flex-start;padding:10px;border:1px solid var(--bd);border-radius:12px;background:var(--card);box-shadow:var(--shadow-sm);min-width:0}
.pf-card img{width:88px;height:88px;object-fit:contain;object-position:center;padding:6px;box-sizing:border-box;border-radius:8px;background:#f7f7f7;border:1px solid var(--bd);flex-shrink:0}
.pf-card .body{min-width:0;flex:1}
.pf-card .cat{font-size:11px;font-weight:700;color:var(--cu,#0A5BD3);text-transform:uppercase;letter-spacing:.02em}
.pf-card .oes{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0}
.pf-oe{border:1px solid var(--bd);background:var(--hl,#f6f6f6);border-radius:6px;padding:2px 6px;font:650 11px ui-monospace,Menlo,Consolas,monospace;cursor:pointer;color:var(--tx,#0F1A2B);box-shadow:none}
.pf-oe.hit{background:#e8f5e9;border-color:#1B8A3A;color:#145c2a}
.pf-card .app{font-size:12px;color:var(--tx);margin:2px 0}
.pf-card .meta{font-size:11px;color:var(--mu);margin:2px 0}
.pf-card .badge.approx{display:inline-block;font-size:10px;font-weight:700;background:var(--hl);color:var(--mu);border-radius:6px;padding:1px 6px;margin-top:4px}
.pf-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center}
.pf-copy{border:1px solid var(--bd,#DDE5F0);background:var(--card,#fff);color:var(--tx,#0F1A2B);border-radius:8px;padding:6px 10px;font:inherit;font-size:12px;font-weight:650;cursor:pointer;box-shadow:none}
#pf-more{display:block;width:100%;margin:8px 0 0;padding:10px;border:1px solid var(--bd);border-radius:10px;background:var(--card);cursor:pointer;font:inherit}
`;
    document.head.appendChild(s);
  }

  function buildPriceIndex(){
    const idx=new Map();
    const raw=window.RAW;
    if(!raw||!raw.rows) return idx;
    const prices=raw.prices||{};
    const xrefs=raw.xrefs||{};
    const put=(key, sku)=>{
      if(!key||!sku) return;
      const n=N(key);
      if(!n) return;
      const prev=idx.get(n);
      const priced=prices[sku]&&prices[sku][0]!=null;
      if(!prev){ idx.set(n, sku); return; }
      const prevPriced=prices[prev]&&prices[prev][0]!=null;
      if(priced && !prevPriced) idx.set(n, sku);
    };
    (raw.rows||[]).forEach(r=>{
      const sku=r&&r[0];
      if(!sku) return;
      put(sku, sku);
      (xrefs[sku]||[]).forEach(x=>put(x, sku));
    });
    Object.keys(xrefs).forEach(sku=>{
      put(sku, sku);
      (xrefs[sku]||[]).forEach(x=>put(x, sku));
    });
    return idx;
  }

  function findPart(sku){
    if(typeof window.efpFindPart==='function') return window.efpFindPart(sku);
    return null;
  }

  function priceFor(rec){
    if(!PRICE_IDX) PRICE_IDX=buildPriceIndex();
    let best=null;
    (rec.oe||[]).forEach(oe=>{
      const sku=PRICE_IDX.get(N(oe));
      if(!sku) return;
      const r=findPart(sku);
      const p=r&&r._price?r._price:(window.RAW&&RAW.prices&&RAW.prices[sku]);
      const priced=p&&p[0]!=null;
      const stock=p&&p.length>4&&p[4]!=null&&p[4]!==''?p[4]:null;
      const cand={sku, r, p, priced, stock};
      if(!best) best=cand;
      else if(priced && !best.priced) best=cand;
      else if(priced && best.priced && stock!=null && !(best.stock>0) && +stock>0) best=cand;
    });
    return best;
  }

  function priceHtml(rec, hit){
    if(hit&&hit.priced){
      const p=hit.p;
      const pk=(p[2]&&p[2]!=='Per unit')?` <span class="pk">· ${esc(p[2])}</span>`:'';
      const disc=p[3]?' <span class="disc">Discontinued</span>':'';
      return `<div class="price"><span class="cur">AED</span> <b>${Number(p[0]).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</b> <small>incl. 5% VAT</small>${pk}${disc}</div>`;
    }
    return `<div class="price none">Request price</div>`;
  }
  function availHtml(hit){
    if(hit&&hit.r&&typeof window.efpAvailText==='function'){
      const t=window.efpAvailText(hit.r);
      const cls=t.startsWith('In stock')?'ok':(t==='Out of stock'?'out':'ask');
      return `<span class="stk ${cls}">${esc(t)}</span>`;
    }
    if(hit&&hit.p&&hit.p.length>4&&hit.p[4]!=null&&hit.p[4]!==''){
      const n=+hit.p[4];
      if(n>0) return `<span class="stk ok">In stock: ${n}</span>`;
      if(n===0) return `<span class="stk out">Out of stock</span>`;
    }
    return `<span class="stk ask">Ask for availability</span>`;
  }

  function cartSku(rec, hit){
    if(hit&&hit.sku) return hit.sku;
    return rec.oe&&rec.oe[0]?rec.oe[0]:rec.id;
  }

  function qTokens(q){
    return String(q||'').trim().split(/\s+/).map(t=>t.trim()).filter(Boolean);
  }

  function recordMatches(rec, q, cat, make){
    if(cat && rec.cat!==cat) return false;
    if(make && rec.make!==make) return false;
    const raw=String(q||'').trim();
    if(!raw) return true;
    const nq=N(raw);
    const toks=qTokens(raw);
    let oeHit=false;
    if(nq.length>=3){
      oeHit=(rec.oe||[]).some(oe=>N(oe).indexOf(nq)>=0);
    }
    if(oeHit) return true;
    const hay=N([rec.app,rec.make,rec.desc,rec.cat,rec.pos,rec.pins,(rec.oe||[]).join(' ')].join(' '));
    // all tokens must appear (as normalised substrings) for a text match
    if(toks.length && toks.every(t=>hay.indexOf(N(t))>=0 && N(t).length>=2)) return true;
    // single short token already handled if length>=2
    return false;
  }

  function matchedOes(rec, q){
    const nq=N(q);
    if(!nq) return new Set();
    const set=new Set();
    (rec.oe||[]).forEach(oe=>{ if(N(oe).indexOf(nq)>=0) set.add(oe); });
    return set;
  }

  function toast(msg){
    if(typeof window.efpToast==='function') window.efpToast(msg);
    else {
      try{ navigator.clipboard.writeText(''); }catch(e){}
    }
  }

  function copyOe(text){
    const t=String(text||'').trim();
    if(!t) return;
    const done=()=>{ if(typeof window.efpToast==='function') window.efpToast('Copied '+t); };
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(t).then(done).catch(()=>fallback());
    }else fallback();
    function fallback(){
      const ta=document.createElement('textarea');
      ta.value=t; document.body.appendChild(ta); ta.select();
      try{ document.execCommand('copy'); done(); }catch(e){}
      ta.remove();
    }
  }

  function filtered(){
    return RECS.filter(r=>recordMatches(r, Q, CAT, MAKE));
  }

  /* efp-v44: spare parts show a line diagram of the part type, never a photo */
  const PF_DIAG={"Shock absorbers":"rs-shock-rh","Brake pads":"br-pad","Brake shoes":"br-shoe","Suspension arms":"fs-lower-rh","Brake disc rotors":"br-disc","Ignition coils":"ig-coil","Water pumps":"cl-pump","Clutches":"ct-disc"};
  function pfDiag(cat, desc){
    let id=PF_DIAG[cat]||'';
    if(!id && cat==='Filters'){ const d=String(desc||'').toUpperCase(); id=/CABIN|A\/C|POLLEN/.test(d)?'sv-cabin':/AIR/.test(d)?'sv-air':/FUEL|DIESEL/.test(d)?'sv-fuel':/OIL/.test(d)?'sv-oil-f':''; }
    return id?{f:'images/part-diagrams/'+id+'.svg', alt:'Line diagram'}:{f:(window.EFP_NODIAG||''), alt:'No diagram yet', none:true};
  }
  window.efpPfDiag=pfDiag;
  function renderTiles(){
    const box=$('pf-tiles'); if(!box||!DATA) return;
    const hide=!!(String(Q||'').trim()||CAT);
    box.hidden=hide;
    box.style.display=hide?'none':'';
    box.innerHTML=(DATA.cats||[]).map(c=>`
      <button type="button" class="pf-tile${CAT===c.id?' on':''}" data-pf-cat="${esc(c.id)}">
        <img src="${esc(pfDiag(c.id,'').f)}" alt="" width="48" height="48" loading="lazy" style="object-fit:contain;background:#fff">
        <span><b>${esc(c.id)}</b><small>${c.n} items</small></span>
      </button>`).join('');
  }

  function renderChips(){
    const catBox=$('pf-cat-chips'), makeBox=$('pf-make-chips');
    if(catBox){
      const catCounts={};
      RECS.forEach(r=>{
        if(!recordMatches(r, Q, '', MAKE)) return;
        catCounts[r.cat]=(catCounts[r.cat]||0)+1;
      });
      const cats=['',...(DATA.cats||[]).map(c=>c.id).filter(id=>!Q||catCounts[id]||id===CAT)];
      catBox.innerHTML=cats.map(c=>{
        const lab=c?(catCounts[c]?`${c} (${catCounts[c]})`:c):'All categories';
        const on=(c===CAT)?' on':'';
        return `<button type="button" class="chip${on}" data-pf-cat="${esc(c)}">${esc(lab)}</button>`;
      }).join('');
    }
    if(makeBox){
      const counts={};
      RECS.forEach(r=>{
        if(!recordMatches(r, Q, CAT, '')) return;
        if(r.make) counts[r.make]=(counts[r.make]||0)+1;
      });
      const makes=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]||a.localeCompare(b));
      makeBox.innerHTML=[''].concat(makes).map(m=>{
        const lab=m?`${m} (${counts[m]})`:'All makes';
        const on=(m===MAKE)?' on':'';
        return `<button type="button" class="chip${on}" data-pf-make="${esc(m)}">${esc(lab)}</button>`;
      }).join('');
    }
  }

  function renderResults(){
    const grid=$('pf-results'), st=$('pf-status');
    if(!grid) return;
    const list=filtered();
    const q=Q;
    if(st){
      if(!q && !CAT && !MAKE) st.textContent='Choose a category or type an OE number or vehicle (for example 48510-AE031 or hiace 2TR).';
      else st.textContent=list.length?`${list.length} result${list.length===1?'':'s'}. Pictures are line diagrams of the part type, not photos.`:`No matching items. Try another OE number or vehicle word.`;
    }
    const slice=list.slice(0, shown);
    grid.innerHTML=slice.map(rec=>{
      const hits=matchedOes(rec,q);
      const priceHit=priceFor(rec);
      const sku=cartSku(rec, priceHit);
      const oes=(rec.oe||[]).map(oe=>{
        const hit=hits.has(oe);
        return `<button type="button" class="pf-oe${hit?' hit':''}" data-copy-oe="${esc(oe)}" title="Copy ${esc(oe)}">${esc(oe)}</button>`;
      }).join('');
      const bits=[];
      if(rec.make) bits.push(rec.make);
      if(rec.pos) bits.push(rec.pos);
      if(rec.origin) bits.push(rec.origin);
      if(rec.pins) bits.push(rec.pins);
      const copyTarget=hits.size?[...hits][0]:(rec.oe&&rec.oe[0])||'';
      const cartBtn=typeof window.efpCartBtnHtml==='function'?window.efpCartBtnHtml(sku):`<button type="button" class="cart-add" data-cart-add="${esc(sku)}">Add to cart</button>`;
      const view=priceHit&&priceHit.sku?`<a class="pf-copy" href="#part=${encodeURIComponent(priceHit.sku)}">View in catalogue</a>`:'';
      return `<article class="pf-card" data-sku="${esc(sku)}">
        ${(()=>{const g=pfDiag(rec.cat, rec.desc); return `<img src="${esc(g.f)}" alt="${esc(g.alt)}" width="72" height="72" loading="lazy" style="object-fit:contain;background:#fff">`;})()}
        <div class="body">
          <div class="cat">${esc(rec.cat)}</div>
          <div class="oes">${oes}</div>
          ${`<div class="app feat-desc">${esc(rec.app||rec.desc||rec.cat)}</div>`}
          ${rec.desc&&rec.app&&rec.desc.toLowerCase()!==rec.cat.toLowerCase()?`<div class="meta">${esc(rec.desc)}</div>`:''}
          ${rec.make?`<span class="feat-brand" hidden>${esc(rec.make)}</span>`:''}
          ${bits.length?`<div class="meta">${esc(bits.join(' · '))}</div>`:''}
          <div class="pf-actions">
            <button type="button" class="pf-copy" data-copy-oe="${esc(copyTarget)}">Copy OE</button>
            ${cartBtn}
            ${view}
          </div>
        </div>
      </article>`;
    }).join('');
    if(list.length>shown){
      const b=document.createElement('button');
      b.type='button'; b.id='pf-more'; b.textContent=`Show more (${list.length-shown} left)`;
      b.onclick=()=>{ shown+=40; renderResults(); };
      grid.appendChild(b);
    }
  }

  function renderAll(){
    if(!DATA) return;
    renderTiles();
    renderChips();
    renderResults();
  }

  function setQuery(q, resetShown){
    Q=String(q||'');
    if(resetShown!==false) shown=40;
    const inp=$('pf-q');
    if(inp && inp.value!==Q) inp.value=Q;
    renderAll();
    const st=$('pf-q');
    if(st && String(Q).trim()){
      try{ st.scrollIntoView({block:'start',behavior:'instant'}); }catch(e){ st.scrollIntoView(); }
    }
  }

  function bind(){
    const sec=$('finder-sec'); if(!sec||sec.dataset.bound) return;
    sec.dataset.bound='1';
    const inp=$('pf-q');
    let t=null;
    if(inp){
      inp.addEventListener('input',()=>{
        clearTimeout(t);
        t=setTimeout(()=>setQuery(inp.value), 180);
      });
      inp.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); clearTimeout(t); setQuery(inp.value); } });
    }
    sec.addEventListener('click',e=>{
      const cat=e.target.closest('[data-pf-cat]');
      if(cat){
        const v=cat.getAttribute('data-pf-cat')||'';
        CAT=(CAT===v)?'':v;
        MAKE='';
        shown=40;
        renderAll();
        return;
      }
      const mk=e.target.closest('[data-pf-make]');
      if(mk){
        const v=mk.getAttribute('data-pf-make')||'';
        MAKE=(MAKE===v)?'':v;
        shown=40;
        renderAll();
        return;
      }
      const cp=e.target.closest('[data-copy-oe]');
      if(cp){ e.preventDefault(); copyOe(cp.getAttribute('data-copy-oe')); }
    });
  }

  window.efpOpenFinder=function(q){
    injectCss();
    if(typeof window.efpShowApp==='function') window.efpShowApp('finder-sec');
    if(q) setQuery(q);
    else renderAll();
    const inp=$('pf-q'); if(inp) setTimeout(()=>inp.focus(), 50);
    try{ if(history.replaceState) history.replaceState(null,'', location.pathname+location.search+'#finder'); }catch(e){}
  };

  function boot(data){
    DATA=data;
    RECS=data.records||[];
    injectCss();
    bind();
    renderAll();
  }

  function load(){
    const url='finder-data.json';
    fetch(url, {cache:'force-cache'}).then(r=>{
      if(!r.ok) throw new Error('finder-data '+r.status);
      return r.json();
    }).then(boot).catch(()=>{
      fetch(url, {cache:'no-store'}).then(r=>r.json()).then(boot).catch(err=>{
        const st=$('pf-status');
        if(st) st.textContent='The Product Finder list could not be loaded.';
        console.warn('finder-data', err);
      });
    });
  }

  window.efpInitFinder=load;

  document.addEventListener('efp-data-ready', function(){
    PRICE_IDX=buildPriceIndex();
    if(DATA) renderAll();
  });
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', load);
  else load();
})();
