/* efp-v19-cart */
(function(){
  'use strict';
  const LS_CART='efp_cart';
  const LS_META='efp_cart_meta';
  const LS_QSEQ='efp_qseq';
  const $ = id => document.getElementById(id);
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function loadItems(){
    try{
      const d=JSON.parse(localStorage.getItem(LS_CART)||'[]');
      return Array.isArray(d)?d.filter(x=>x&&x.sku):[];
    }catch(e){ return []; }
  }
  function saveItems(items){
    try{ localStorage.setItem(LS_CART, JSON.stringify(items)); }catch(e){}
    paintBadges();
    refreshAddLabels();
    if($('cart-sec') && !$('cart-sec').hidden) renderCart();
  }
  function loadMeta(){
    try{ return Object.assign({name:'',vehicle:'',notes:''}, JSON.parse(localStorage.getItem(LS_META)||'{}')||{}); }
    catch(e){ return {name:'',vehicle:'',notes:''}; }
  }
  function saveMeta(meta){
    try{ localStorage.setItem(LS_META, JSON.stringify({name:meta.name||'',vehicle:meta.vehicle||'',notes:meta.notes||''})); }catch(e){}
  }

  function findPart(sku){
    if(typeof window.efpFindPart==='function') return window.efpFindPart(sku);
    return null;
  }
  function numOrNull(v){
    if(v==null||v==='') return null;
    const n=Number(v);
    return Number.isFinite(n)?n:null;
  }
  function snapshot(sku){
    const rec={sku:String(sku), qty:1, name:'', brand:'', pack:'', priceIncl:null, priceEx:null, thumb:''};
    const r=findPart(sku);
    if(r){
      rec.name=r._desc||'';
      rec.brand=r._brand||'';
      rec.pack=(r._price&&r._price[2])||r._uom||'';
      rec.priceIncl=(r._price&&r._price[0]!=null)?numOrNull(r._price[0]):null;
      rec.priceEx=(r._price&&r._price[1]!=null)?numOrNull(r._price[1]):null;
      rec.thumb=thumbFor(r);
      return rec;
    }
    const card=document.querySelector('[data-sku="'+cssEsc(sku)+'"], [data-oil-sku="'+cssEsc(sku)+'"], [data-aisin-sku="'+cssEsc(sku)+'"]');
    if(card){
      rec.name=(card.querySelector('.feat-desc, .oil-desc')||{}).textContent||'';
      rec.brand=((card.querySelector('.feat-brand')||{}).textContent||'').split('·')[0].trim();
      const img=card.querySelector('img');
      rec.thumb=img?img.getAttribute('src')||'':'';
      const none=card.querySelector('.price.none');
      const pb=card.querySelector('.price b');
      if(!none && pb) rec.priceIncl=numOrNull(String(pb.textContent).replace(/,/g,''));
      const pk=card.querySelector('.pk');
      rec.pack=pk?String(pk.textContent).replace(/^[·\s]+/,'').trim():'';
    }
    return rec;
  }
  /* efp-v44: spare parts -> line diagram, other products -> exact photo, else neutral placeholder. Never approximate photos. */
  function thumbFor(r){
    const im=(r&&r._imgs&&r._imgs[0])||null;
    if(im&&im.f&&!/\/approx\//.test(im.f)) return im.f;
    const ph=(typeof window.efpPlaceholderFor==='function')?window.efpPlaceholderFor(r):null;
    return ph?ph[0]:(window.EFP_NOPHOTO||'');
  }
  function liveThumb(it){ const r=findPart(it.sku); return r?thumbFor(r):cleanThumb(it.thumb); }
  function cleanThumb(t){ return (t && !/\/approx\//.test(t))?t:(window.EFP_NOPHOTO||''); }
  function cssEsc(s){
    if(window.CSS&&CSS.escape) return CSS.escape(s);
    return String(s).replace(/[^a-zA-Z0-9_\-]/g,'\\$&');
  }
  function refreshFromCatalogue(item){
    const r=findPart(item.sku);
    if(!r) return item;
    const next=Object.assign({}, item);
    next.name=r._desc||item.name||'';
    next.brand=r._brand||item.brand||'';
    next.pack=(r._price&&r._price[2])||r._uom||item.pack||'';
    next.priceIncl=(r._price&&r._price[0]!=null)?numOrNull(r._price[0]):null;
    next.priceEx=(r._price&&r._price[1]!=null)?numOrNull(r._price[1]):null;
    next.thumb=thumbFor(r);
    return next;
  }
  function qtyOf(sku){
    const it=loadItems().find(x=>x.sku===sku);
    return it?it.qty:0;
  }
  function addToCart(sku, inc){
    sku=String(sku||'').trim();
    if(!sku) return;
    const items=loadItems();
    const i=items.findIndex(x=>x.sku===sku);
    if(i>=0){
      items[i].qty=Math.min(999, Math.max(1, (items[i].qty||1)+(inc||1)));
      items[i]=refreshFromCatalogue(items[i]);
    }else{
      const rec=refreshFromCatalogue(snapshot(sku));
      rec.qty=Math.min(999, Math.max(1, inc||1));
      items.push(rec);
    }
    saveItems(items);
    toast('Added to cart');
  }
  function setQty(sku, qty){
    qty=Math.round(Number(qty));
    const items=loadItems();
    const i=items.findIndex(x=>x.sku===sku);
    if(i<0) return;
    if(!Number.isFinite(qty)||qty<1){ items.splice(i,1); }
    else items[i].qty=Math.min(999, qty);
    saveItems(items);
  }
  function removeItem(sku){
    saveItems(loadItems().filter(x=>x.sku!==sku));
  }
  function clearCart(){
    if(!loadItems().length) return;
    if(!window.confirm('Clear the cart?')) return;
    saveItems([]);
    toast('Cart cleared');
  }

  function cents(v){ return Math.round(Number(v)*100); }
  function money(c){ return (c/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
  function fmtAED(v){ return 'AED '+Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
  function lineMoney(item){
    if(item.priceIncl==null) return null;
    const unitIncl=cents(item.priceIncl);
    const lineIncl=unitIncl*(item.qty||1);
    const unitEx=item.priceEx!=null?cents(item.priceEx):Math.round(unitIncl/1.05);
    const lineEx=unitEx*(item.qty||1);
    return {unitIncl,lineIncl,unitEx,lineEx,vat:lineIncl-lineEx};
  }
  function totals(items){
    const priced=items.filter(x=>x.priceIncl!=null);
    const wait=items.filter(x=>x.priceIncl==null);
    let incl=0, ex=0;
    priced.forEach(it=>{
      const m=lineMoney(it); if(!m) return;
      incl+=m.lineIncl; ex+=m.lineEx;
    });
    return {priced, wait, incl, ex, vat:incl-ex, nWait:wait.length, nPriced:priced.length, n:items.length, q:items.reduce((s,it)=>s+(+it.qty||0),0)};
  }

  function todayISO(){
    const d=new Date();
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  function niceDate(iso){
    const d=new Date((iso||todayISO())+'T00:00');
    if(isNaN(d)) return iso;
    return d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
  }
  function nextQNo(kind, peek){
    const k=todayISO().replace(/-/g,'');
    let seq={}; try{ seq=JSON.parse(localStorage.getItem(LS_QSEQ)||'{}')||{}; }catch(e){}
    const n=(seq[k]||0)+1;
    if(!peek){
      try{ localStorage.setItem(LS_QSEQ, JSON.stringify({[k]:n})); }catch(e){}
    }
    return (kind==='request'?'PR':'QT')+'-'+k+'-'+n;
  }

  function toast(msg){
    if(typeof window.efpToast==='function'){ window.efpToast(msg); return; }
    const t=$('toast'); if(!t) return;
    t.textContent=msg; t.classList.add('show');
    clearTimeout(toast._h); toast._h=setTimeout(()=>t.classList.remove('show'), 1800);
  }

  function count(){
    return loadItems().reduce((s,it)=>s+(+it.qty||0),0);
  }
  function paintBadges(){
    const n=count();
    document.querySelectorAll('.cart-badge').forEach(el=>{
      el.textContent=n?String(n):'';
      el.hidden=!n;
    });
    document.querySelectorAll('[data-cart-open]').forEach(el=>{
      el.setAttribute('aria-label', n?('Cart, '+n+' items'):'Cart');
    });
  }
  function btnLabel(sku){
    const q=qtyOf(sku);
    return q?('In cart ('+q+')'):'Add to cart';
  }
  function btnHtml(sku){
    const q=qtyOf(sku);
    return '<button type="button" class="cart-add'+(q?' in':'')+'" data-cart-add="'+esc(sku)+'">'+esc(btnLabel(sku))+'</button>';
  }
  function refreshAddLabels(){
    document.querySelectorAll('[data-cart-add]').forEach(b=>{
      const sku=b.getAttribute('data-cart-add');
      b.textContent=btnLabel(sku);
      b.classList.toggle('in', qtyOf(sku)>0);
    });
  }
  function injectCardButtons(){
    document.querySelectorAll('.feat-card[data-sku], .oil-card[data-oil-sku], .oil-card[data-aisin-sku], .aisin-part[data-aisin-sku], .diag-item[data-sku]').forEach(card=>{
      if(card.querySelector('[data-cart-add]')) return;
      const sku=card.getAttribute('data-sku')||card.getAttribute('data-oil-sku')||card.getAttribute('data-aisin-sku');
      if(!sku) return;
      const host=card.querySelector('.feat-body, .diag-item > div, .oil-card > div')||card;
      const wrap=document.createElement('div');
      wrap.className='cart-add-wrap';
      wrap.innerHTML=btnHtml(sku);
      host.appendChild(wrap);
    });
  }

  function ensureDom(){
    const hdr=document.querySelector('header');
    if(hdr && !$('cart-icon-btn')){
      const b=document.createElement('button');
      b.type='button';
      b.id='cart-icon-btn';
      b.className='cart-icon-btn';
      b.setAttribute('data-cart-open','1');
      b.setAttribute('aria-label','Cart');
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h15l-1.5 9h-12z"/><path d="M6 7L5 4H2"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg><span class="cart-badge" hidden></span>';
      const th=$('th');
      if(th) hdr.insertBefore(b, th); else hdr.appendChild(b);
    }
    const dock=$('efp-dock');
    if(dock && !$('dock-cart')){
      const b=document.createElement('button');
      b.type='button';
      b.id='dock-cart';
      b.className='dock-cart';
      b.setAttribute('data-cart-open','1');
      b.setAttribute('aria-label','Cart');
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h15l-1.5 9h-12z"/><path d="M6 7L5 4H2"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg><span class="cart-badge" hidden></span>';
      const menu=$('menu-btn');
      if(menu) dock.insertBefore(b, menu); else dock.appendChild(b);
    }
    const sheet=document.querySelector('#menu-sheet .sheet-list');
    if(sheet && !$('menu-cart')){
      const b=document.createElement('button');
      b.type='button';
      b.id='menu-cart';
      b.className='sheet-item';
      b.setAttribute('data-go','cart');
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h15l-1.5 9h-12z"/><path d="M6 7L5 4H2"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg> Cart <span class="cart-badge menu-cart-badge" hidden></span>';
      const home=sheet.querySelector('[data-go="home"]');
      if(home&&home.nextSibling) sheet.insertBefore(b, home.nextSibling);
      else sheet.insertBefore(b, sheet.firstChild);
    }
    const front=$('home-front');
    if(front && !$('cart-sec')){
      const sec=document.createElement('section');
      sec.className='home-sec';
      sec.id='cart-sec';
      sec.hidden=true;
      sec.innerHTML='<h2>Cart</h2><p class="home-lead">Build a quotation, then download or share a PDF. Prices are in AED including 5% VAT. Availability is to be confirmed.</p><div id="cart-body"></div>';
      front.appendChild(sec);
    }
    paintBadges();
  }

  function openCart(){
    if(window.efpCloseSheets) window.efpCloseSheets();
    ensureDom();
    var det=document.getElementById('det'); if(det) det.classList.remove('open');
    if(window.efpShowApp) window.efpShowApp('cart-sec');
    try{ if(history.replaceState) history.replaceState(null,'', location.pathname+location.search+'#cart'); }catch(e){}
    renderCart();
    const el=$('cart-sec');
    if(el) setTimeout(function(){ el.scrollIntoView({block:'start',behavior:'smooth'}); }, 40);
  }

  function renderCart(){
    const body=$('cart-body'); if(!body) return;
    const items=loadItems().map(refreshFromCatalogue);
    const meta=loadMeta();
    const T=totals(items);
    if(!items.length){
      body.innerHTML='<p class="home-lead">The cart is empty. Add a part from a card or the part page.</p>';
      return;
    }
    const lines=items.map(it=>{
      const m=lineMoney(it);
      const priced=!!m;
      const unit=priced?fmtAED(m.unitIncl/100):'Request price';
      const tot=priced?fmtAED(m.lineIncl/100):'Request price';
      const tsrc=liveThumb(it);
      const thumb=tsrc?'<img src="'+esc(tsrc)+'" alt="" width="64" height="64" style="object-fit:contain;background:#fff">':'<span class="cart-ph"></span>';
      const pack=it.pack?' · '+esc(it.pack):'';
      return '<article class="cart-line'+(priced?'':' rq')+'" data-cart-sku="'+esc(it.sku)+'">'+
        thumb+
        '<div class="cart-info"><b>'+esc(it.sku)+'</b>'+
        '<div class="cart-name">'+esc(it.name||'')+'</div>'+
        '<div class="cart-meta">'+esc(it.brand||'')+pack+'</div>'+
        '<div class="cart-row">'+
          '<div class="cart-step" role="group" aria-label="Quantity">'+
            '<button type="button" data-cart-dec="'+esc(it.sku)+'" aria-label="Less">−</button>'+
            '<input type="number" min="1" max="999" inputmode="numeric" value="'+esc(it.qty)+'" data-cart-qty="'+esc(it.sku)+'" aria-label="Quantity">'+
            '<button type="button" data-cart-inc="'+esc(it.sku)+'" aria-label="More">+</button>'+
          '</div>'+
          '<div class="cart-unit">'+esc(unit)+'</div>'+
          '<div class="cart-ltot">'+esc(tot)+'</div>'+
        '</div>'+
        '<button type="button" class="cart-remove ghost" data-cart-del="'+esc(it.sku)+'">Remove</button>'+
        '</div></article>';
    }).join('');
    const waitNote=T.nWait?('<p class="cart-note">'+T.nWait+' item'+(T.nWait===1?'':'s')+' awaiting price. Request-price lines are not included in the totals.</p>'):'';
    const sum=T.nPriced?(
      '<div class="cart-sum">'+
        '<div><span>Subtotal (excl. VAT)</span><b>AED '+money(T.ex)+'</b></div>'+
        '<div><span>VAT 5%</span><b>AED '+money(T.vat)+'</b></div>'+
        '<div class="grand"><span>Grand total (incl. VAT)</span><b>AED '+money(T.incl)+'</b></div>'+
      '</div>'
    ):('<div class="cart-sum"><p class="cart-note">No priced items yet. Use Request price to send the list.</p></div>');
    const rqBtns=T.nWait?(
      '<button type="button" id="cart-rq">Request price</button>'+
      '<button type="button" class="ghost" id="cart-rq-pdf">Price Request PDF</button>'
    ):'';
    body.innerHTML=lines+waitNote+sum+
      '<div class="cart-fields">'+
        '<label>Garage / name<input id="cart-name" type="text" autocomplete="organization" value="'+esc(meta.name)+'"></label>'+
        '<label>Vehicle / VIN<input id="cart-vehicle" type="text" autocomplete="off" value="'+esc(meta.vehicle)+'"></label>'+
        '<label>Notes<textarea id="cart-notes" rows="3">'+esc(meta.notes)+'</textarea></label>'+
      '</div>'+
      '<div class="cart-actions">'+
        '<button type="button" id="cart-pdf"'+(T.nPriced||T.nWait?'':' disabled')+'>Download PDF</button>'+
        '<button type="button" class="ghost" id="cart-share">Share</button>'+
        rqBtns+
        '<button type="button" class="ghost" id="cart-clear">Clear cart</button>'+
      '</div>';
  }

  function readFields(){
    const meta={
      name:($('cart-name')&&$('cart-name').value||'').trim(),
      vehicle:($('cart-vehicle')&&$('cart-vehicle').value||'').trim(),
      notes:($('cart-notes')&&$('cart-notes').value||'').trim()
    };
    saveMeta(meta);
    return meta;
  }

  function requestPriceText(){
    const items=loadItems().map(refreshFromCatalogue).filter(it=>it.priceIncl==null);
    const meta=readFields();
    let m='Price request\n'+niceDate(todayISO())+'\n\n';
    items.forEach((it,i)=>{
      m+=(i+1)+') '+it.sku+(it.name?' — '+it.name:'')+'\n    Qty: '+it.qty+'\n';
    });
    m+='\nPlease advise prices and availability.';
    if(meta.name) m+='\n\nGarage / name: '+meta.name;
    if(meta.vehicle) m+='\nVehicle / VIN: '+meta.vehicle;
    if(meta.notes) m+='\nNotes: '+meta.notes;
    return m;
  }
  async function shareRequestText(){
    const text=requestPriceText();
    if(navigator.share){
      try{ await navigator.share({title:'Price request', text:text}); return 'share'; }
      catch(e){ if(e&&e.name==='AbortError') return 'abort'; }
    }
    const url='https://wa.me/?text='+encodeURIComponent(text);
    window.open(url,'_blank','noopener');
    return 'whatsapp';
  }

  const pdfSafe=s=>String(s==null?'':s).replace(/[\u2010-\u2015]/g,'-').replace(/\u00a0/g,' ').replace(/[^\x20-\x7e\u00a1-\u00ff\n]/g,'?');
  const rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];

  function loadImg(src){
    return new Promise((resolve,reject)=>{
      if(!src){ reject(new Error('no src')); return; }
      const im=new Image();
      im.crossOrigin='anonymous';
      im.onload=()=>resolve(im);
      im.onerror=()=>reject(new Error('img'));
      im.src=src;
    });
  }
  async function toJpeg(src, size){
    try{
      const im=await loadImg(src);
      const s=size||96;
      const c=document.createElement('canvas');
      const scale=Math.min(s/Math.max(1,im.naturalWidth||im.width), s/Math.max(1,im.naturalHeight||im.height), 1);
      const w=Math.max(1,Math.round((im.naturalWidth||im.width)*scale));
      const h=Math.max(1,Math.round((im.naturalHeight||im.height)*scale));
      c.width=s; c.height=s;
      const ctx=c.getContext('2d');
      ctx.fillStyle='#ffffff';
      ctx.fillRect(0,0,s,s);
      ctx.drawImage(im, Math.round((s-w)/2), Math.round((s-h)/2), w, h);
      return c.toDataURL('image/jpeg', 0.72);
    }catch(e){ return null; }
  }

  /* Header emblem: the SB SERCH FINDER emblem, used as is, clipped to a circle like the home page.
     The area outside the circle is filled with the header navy so the JPEG has no visible corners. */
  async function toRoundJpeg(src, size, bg){
    try{
      const im=await loadImg(src);
      const s=size||320;
      const c=document.createElement('canvas');
      c.width=s; c.height=s;
      const ctx=c.getContext('2d');
      ctx.fillStyle=bg||'#1f2a44';
      ctx.fillRect(0,0,s,s);
      ctx.save();
      ctx.beginPath();
      ctx.arc(s/2, s/2, s/2, 0, Math.PI*2);
      ctx.closePath();
      ctx.clip();
      const iw=im.naturalWidth||im.width, ih=im.naturalHeight||im.height;
      const scale=Math.max(s/Math.max(1,iw), s/Math.max(1,ih));
      const w=iw*scale, h=ih*scale;
      ctx.drawImage(im, (s-w)/2, (s-h)/2, w, h);
      ctx.restore();
      return c.toDataURL('image/jpeg', 0.92);
    }catch(e){ return null; }
  }

  async function makePdf(kind){
    if(!(window.jspdf&&window.jspdf.jsPDF)){ toast('PDF library is not available'); return null; }
    const items=loadItems().map(refreshFromCatalogue);
    const use=kind==='request'?items.filter(it=>it.priceIncl==null):items;
    if(!use.length){ toast(kind==='request'?'No items awaiting price':'The cart is empty'); return null; }
    const meta=readFields();
    const {jsPDF}=window.jspdf;
    const doc=new jsPDF({unit:'mm', format:'a4', compress:true});
    const PW=210, PH=297, M=14, CW=PW-2*M, BOT=PH-18;
    const NAVY='#1f2a44', RED='#0A5BD3', GRID='#c3c8d0', LBL='#f1f3f6', INK='#1b1f24', MUT='#6b7380', ORANGE='#c25400';
    const fill=h=>doc.setFillColor(...rgb(h)), tc=h=>doc.setTextColor(...rgb(h)), dc=h=>doc.setDrawColor(...rgb(h)), lw=w=>doc.setLineWidth(w);
    const font=(s,b)=>{doc.setFont('helvetica', b?'bold':'normal'); doc.setFontSize(s);};
    const T=(s,x,y,opt)=>doc.text(pdfSafe(s),x,y,opt||{});
    const wrap=(s,w)=>doc.splitTextToSize(pdfSafe(s),w);
    const no=nextQNo(kind==='request'?'request':'quote', false);
    const when=niceDate(todayISO());
    const TITLE=kind==='request'?'Price Request':'Quotation';
    doc.setProperties({title:TITLE+' '+no, subject:TITLE+' '+no, creator:'Easy Finder Product'});
    const logo=(await toRoundJpeg('images/brand-emblem.jpg', 320, NAVY)) || await toJpeg('logo.png', 160);
    const thumbs=[];
    for(const it of use){ thumbs.push(await toJpeg(liveThumb(it), 96)); }

    function header(first){
      fill(NAVY); doc.rect(0,0,PW, first?28:16,'F');
      fill(RED); doc.rect(0, first?28:16, PW, 1.2,'F');
      if(!first){
        tc('#ffffff'); font(11,1); T(TITLE, M, 10);
        font(9,0); T((no)+'  (continued)', PW-M, 10, {align:'right'});
        return 24;
      }
      if(logo){
        try{ doc.addImage(logo,'JPEG', M, 5, 16, 16); }catch(e){}
      }
      tc('#ffffff'); font(18,1); T(TITLE, M+(logo?20:0), 13);
      font(9,0); tc('#d5dbe6'); T('Easy Finder Product', M+(logo?20:0), 20);
      const bx=PW-M-72, by=34, rh=7, lw1=28;
      const rows=[['No.', no],['Date', when]];
      lw(0.25); dc(GRID);
      rows.forEach((r,i)=>{
        const yy=by+i*rh;
        fill(LBL); doc.rect(bx,yy,lw1,rh,'FD'); doc.rect(bx+lw1,yy,72-lw1,rh,'S');
        tc(MUT); font(7.6,1); T(r[0], bx+2, yy+4.8);
        tc(INK); font(9,1); T(r[1], bx+72-2, yy+4.9, {align:'right'});
      });
      tc(INK); font(9,0);
      T(kind==='request'?'The items below are requested for pricing. Prices will be confirmed.':'Unit prices and amounts are in AED including 5% VAT.', M, 40);
      let y=52;
      const fields=[];
      if(meta.name) fields.push(['Garage / name', meta.name]);
      if(meta.vehicle) fields.push(['Vehicle / VIN', meta.vehicle]);
      if(meta.notes) fields.push(['Notes', meta.notes]);
      fields.forEach(f=>{
        const lab=wrap(f[0], 28), val=wrap(f[1], CW-36);
        const h=Math.max(7, val.length*4.3+2.6);
        lw(0.25); dc(GRID); fill(LBL); doc.rect(M,y,32,h,'FD'); doc.rect(M+32,y,CW-32,h,'S');
        tc(MUT); font(7.6,1); lab.forEach((s,i)=>T(s,M+2,y+4.6+i*3.3));
        tc(INK); font(9,0); val.forEach((s,i)=>T(s,M+34,y+4.7+i*4.3));
        y+=h;
      });
      if(fields.length) y+=3;
      return y;
    }

    let y=header(true);
    const cols=[
      {k:'Photo',w:16,a:'center'},
      {k:'Part no.',w:32},
      {k:'Description',w:70},
      {k:'Qty',w:14,a:'right'},
      {k:'Unit price',w:26,a:'right'},
      {k:'Total',w:24,a:'right'}
    ];
    const xs=[]; {let x=M; cols.forEach(cl=>{xs.push(x); x+=cl.w});}
    const cx=(i,a)=>a==='right'?xs[i]+cols[i].w-1.8:a==='center'?xs[i]+cols[i].w/2:xs[i]+1.8;
    const vlines=(y0,hh)=>{xs.slice(1).forEach(x=>doc.line(x,y0,x,y0+hh));};
    const thead=()=>{
      const hh=8; lw(0.25); dc(GRID); fill('#e4e7ec'); doc.rect(M,y,CW,hh,'FD'); vlines(y,hh);
      tc(INK); font(7.4,1);
      cols.forEach((cl,i)=>T(cl.k, cx(i,cl.a), y+5.2, {align:cl.a||'left'}));
      y+=hh;
    };
    thead();
    use.forEach((it,ix)=>{
      const desc=[it.name||'', [it.brand, it.pack].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
      font(8,0); const dl=wrap(desc, cols[2].w-3.6);
      font(8,1); const nl=wrap(it.sku, cols[1].w-3.6);
      const hh=Math.max(14, Math.max(dl.length,nl.length)*3.7+4);
      if(y+hh>BOT){ doc.addPage(); y=header(false); thead(); }
      if(ix%2){ fill('#f8f9fb'); doc.rect(M,y,CW,hh,'F'); }
      lw(0.2); dc(GRID); doc.rect(M,y,CW,hh,'S'); vlines(y,hh);
      if(thumbs[ix]){
        try{ doc.addImage(thumbs[ix],'JPEG', xs[0]+1.6, y+1.6, 12, 12); }catch(e){}
      }
      const by=y+5;
      tc(INK); font(8,1); nl.forEach((s,i)=>T(s, cx(1), by+i*3.7));
      font(8,0); dl.forEach((s,i)=>T(s, cx(2), by+i*3.7));
      font(8.3,1); T(String(it.qty), cx(3,'right'), by, {align:'right'});
      const m=lineMoney(it);
      if(!m){
        tc(ORANGE); font(7.6,1);
        T('Request price', cx(4,'right'), by, {align:'right'});
        T('Request price', cx(5,'right'), by, {align:'right'});
      }else{
        tc(INK); font(8,0); T(money(m.unitIncl), cx(4,'right'), by, {align:'right'});
        font(8.3,1); T(money(m.lineIncl), cx(5,'right'), by, {align:'right'});
      }
      y+=hh;
    });

    const TOT=totals(use);
    if(y+36>BOT){ doc.addPage(); y=header(false); }
    y+=6;
    const gw=88, gx=PW-M-gw, rh=7.5, lw2=52;
    if(kind==='request' || !TOT.nPriced){
      lw(0.25); dc(GRID); fill('#fff1e6'); doc.rect(gx,y,gw,3*rh+1,'FD');
      tc(ORANGE); font(10,1); T('PRICE REQUEST', gx+gw/2, y+8, {align:'center'});
      tc('#3d4450'); font(8.2,0);
      T('Prices will be confirmed.', gx+gw/2, y+14, {align:'center'});
      T(TOT.nWait+' item'+(TOT.nWait===1?'':'s')+'  |  '+use.reduce((s,it)=>s+(+it.qty||0),0)+' total qty', gx+gw/2, y+19.5, {align:'center'});
    }else{
      const trow=(lab,val,i,strong)=>{
        const yy=y+i*rh; lw(0.25); dc(GRID);
        if(strong){
          fill(NAVY); doc.rect(gx,yy,gw,rh+1,'FD'); tc('#ffffff'); font(9,1); T(lab, gx+3, yy+5.4);
          font(11,1); T('AED '+money(val), gx+gw-3, yy+5.6, {align:'right'});
        }else{
          fill(LBL); doc.rect(gx,yy,lw2,rh,'FD'); doc.rect(gx+lw2,yy,gw-lw2,rh,'S');
          tc('#3d4450'); font(8.4,1); T(lab, gx+3, yy+5);
          tc(INK); font(9,0); T('AED '+money(val), gx+gw-3, yy+5, {align:'right'});
        }
      };
      trow('Subtotal (excl. VAT)', TOT.ex, 0);
      trow('VAT 5%', TOT.vat, 1);
      trow('Grand total (incl. VAT)', TOT.incl, 2, 1);
      if(TOT.nWait){
        tc(ORANGE); font(8,1);
        T(TOT.nWait+' item'+(TOT.nWait===1?'':'s')+' awaiting price', gx+gw, y+3*rh+6, {align:'right'});
      }
    }
    const N=doc.getNumberOfPages();
    for(let p=1;p<=N;p++){
      doc.setPage(p);
      dc('#d5d9df'); lw(0.3); doc.line(M, PH-12, PW-M, PH-12);
      tc(MUT); font(7.6,0);
      T('Prices incl. 5% VAT. Availability to be confirmed.', M, PH-7);
      T('Page '+p+' of '+N, PW-M, PH-7, {align:'right'});
    }
    return {doc, no, name:(kind==='request'?'price-request-':'quotation-')+no+'.pdf'};
  }

  function dl(blob, name){
    const u=URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=u; a.download=name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(u), 30000);
    toast('PDF downloaded: '+name);
  }
  function sharePdf(doc, name){
    const blob=doc.output('blob');
    if(window.__pdfHook){ window.__pdfHook(blob, name); return 'hook'; }
    let file=null; try{ file=new File([blob], name, {type:'application/pdf'}); }catch(e){}
    if(file && navigator.canShare && navigator.share){
      try{
        if(navigator.canShare({files:[file]})){
          navigator.share({files:[file], title:name.replace(/\.pdf$/,'')}).catch(e=>{ if(e&&e.name!=='AbortError') dl(blob,name); });
          return 'share';
        }
      }catch(e){}
    }
    dl(blob,name); return 'download';
  }
  async function downloadQuote(){
    const out=await makePdf('quote'); if(!out) return;
    const blob=out.doc.output('blob');
    if(window.__pdfHook){ window.__pdfHook(blob, out.name); return; }
    dl(blob, out.name);
  }
  async function shareQuote(){
    const out=await makePdf('quote'); if(!out) return;
    sharePdf(out.doc, out.name);
  }
  async function downloadRequestPdf(){
    const out=await makePdf('request'); if(!out) return;
    const blob=out.doc.output('blob');
    if(window.__pdfHook){ window.__pdfHook(blob, out.name); return; }
    dl(blob, out.name);
  }

  function onReady(){
    ensureDom();
    injectCardButtons();
    paintBadges();
    document.addEventListener('click', function(e){
      const add=e.target.closest && e.target.closest('[data-cart-add]');
      if(add){
        e.preventDefault(); e.stopPropagation();
        addToCart(add.getAttribute('data-cart-add'));
        return;
      }
      const open=e.target.closest && e.target.closest('[data-cart-open], #menu-cart');
      if(open && !(open.getAttribute&&open.getAttribute('data-go') && open.getAttribute('data-go')!=='cart' && open.id!=='menu-cart')){
        if(open.id==='menu-cart' || open.hasAttribute('data-cart-open') || open.getAttribute('data-go')==='cart'){
          e.preventDefault(); e.stopPropagation();
          openCart();
          return;
        }
      }
      const inc=e.target.closest && e.target.closest('[data-cart-inc]');
      if(inc){ e.preventDefault(); setQty(inc.getAttribute('data-cart-inc'), qtyOf(inc.getAttribute('data-cart-inc'))+1); return; }
      const dec=e.target.closest && e.target.closest('[data-cart-dec]');
      if(dec){ e.preventDefault(); setQty(dec.getAttribute('data-cart-dec'), qtyOf(dec.getAttribute('data-cart-dec'))-1); return; }
      const del=e.target.closest && e.target.closest('[data-cart-del]');
      if(del){ e.preventDefault(); removeItem(del.getAttribute('data-cart-del')); return; }
      if(e.target&&e.target.id==='cart-clear'){ e.preventDefault(); clearCart(); return; }
      if(e.target&&e.target.id==='cart-pdf'){ e.preventDefault(); downloadQuote(); return; }
      if(e.target&&e.target.id==='cart-share'){ e.preventDefault(); shareQuote(); return; }
      if(e.target&&e.target.id==='cart-rq'){ e.preventDefault(); shareRequestText(); return; }
      if(e.target&&e.target.id==='cart-rq-pdf'){ e.preventDefault(); downloadRequestPdf(); return; }
    }, true);
    document.addEventListener('change', function(e){
      const q=e.target&&e.target.getAttribute&&e.target.getAttribute('data-cart-qty');
      if(q) setQty(q, e.target.value);
    });
    document.addEventListener('input', function(e){
      if(e.target && (e.target.id==='cart-name'||e.target.id==='cart-vehicle'||e.target.id==='cart-notes')) readFields();
    });
    if((location.hash||'')==='#cart') openCart();
  }

  window.efpCartAdd=addToCart;
  window.efpCartBtnHtml=btnHtml;
  window.efpOpenCart=openCart;
  window.efpCartInject=injectCardButtons;
  window.efpCartRefresh=function(){ ensureDom(); injectCardButtons(); paintBadges(); refreshAddLabels(); if($('cart-sec')&&!$('cart-sec').hidden) renderCart(); };

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', onReady);
  else onReady();
  document.addEventListener('efp-data-ready', function(){ injectCardButtons(); refreshAddLabels(); if($('cart-sec')&&!$('cart-sec').hidden) renderCart(); });
})();
