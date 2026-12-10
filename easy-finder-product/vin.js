/* Easy Finder Product — exact chassis / VIN search (efp-v28).
   Offline decode + strict application matching. Never invents OE, price or stock. */
(function(root){
  'use strict';
  const $ = id => (typeof document!=='undefined') ? document.getElementById(id) : null;
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const U = s => String(s||'').toUpperCase();
  const compact = s => U(s).replace(/[^A-Z0-9]/g,'');

  const VIN_WMI={
    JTD:'Toyota',JTE:'Toyota',JTH:'Lexus',JT2:'Toyota',JT3:'Toyota',JT4:'Toyota',JT8:'Lexus',
    JTN:'Toyota',JTK:'Toyota',JTL:'Toyota',JTM:'Toyota',JT1:'Toyota',JT7:'Toyota',JTF:'Toyota',
    JTG:'Toyota',JTJ:'Lexus','4T1':'Toyota','4T3':'Toyota','4TA':'Toyota','5TD':'Toyota','5TE':'Toyota',
    '5TF':'Toyota','2T1':'Toyota','7MU':'Toyota','6T1':'Toyota',NMT:'Toyota',MR0:'Toyota',MHF:'Toyota',
    AHT:'Toyota',AHH:'Toyota','JN1':'Nissan',JN6:'Nissan',JN8:'Nissan','1N4':'Nissan',
    '3N1':'Nissan','5N1':'Nissan',SJK:'Nissan',SJN:'Nissan',JNK:'Infiniti',JNR:'Infiniti',
    JHM:'Honda',JHL:'Honda','1HG':'Honda','2HG':'Honda','19X':'Honda',SHH:'Honda',
    KMH:'Hyundai',KMF:'Hyundai','5NM':'Hyundai','KM8':'Hyundai',KNA:'Kia',KND:'Kia',KNC:'Kia',
    '5XY':'Kia',JMB:'Mitsubishi',JMY:'Mitsubishi',JA3:'Mitsubishi',JA4:'Mitsubishi',
    JM1:'Mazda',JM3:'Mazda',JM7:'Mazda',JAA:'Isuzu',JAB:'Isuzu',JAL:'Isuzu',
    WBA:'BMW',WBS:'BMW',WBY:'BMW',WDD:'Mercedes-Benz',WDF:'Mercedes-Benz',WDB:'Mercedes-Benz',
    '4JG':'Mercedes-Benz',W1K:'Mercedes-Benz',W1N:'Mercedes-Benz',WVW:'Volkswagen',WV1:'Volkswagen',
    WV2:'Volkswagen',WVG:'Volkswagen','3VW':'Volkswagen',WAU:'Audi',WA1:'Audi',
    '1FA':'Ford','1FM':'Ford','1FT':'Ford',SAL:'Land Rover',SAJ:'Jaguar','1C4':'Jeep',
    JF1:'Subaru',JF2:'Subaru',VSK:'Nissan'
  };

  /* US / NA year letter. Only used when the VIN layout actually encodes a year. */
  const YEAR_2010={A:2010,B:2011,C:2012,D:2013,E:2014,F:2015,G:2016,H:2017,J:2018,K:2019,
    L:2020,M:2021,N:2022,P:2023,R:2024,S:2025,T:2026,V:2027,W:2028,X:2029,Y:2030,
    1:2031,2:2032,3:2033,4:2034,5:2035,6:2036,7:2037,8:2038,9:2039};
  const YEAR_1980={A:1980,B:1981,C:1982,D:1983,E:1984,F:1985,G:1986,H:1987,J:1988,K:1989,
    L:1990,M:1991,N:1992,P:1993,R:1994,S:1995,T:1996,V:1997,W:1998,X:1999,Y:2000,
    1:2001,2:2002,3:2003,4:2004,5:2005,6:2006,7:2007,8:2008,9:2009};

  const ENG_FROM_PREFIX={
    GR:'1GR-FE',UZ:'2UZ-FE',UR:'1UR-FE',VD:'1VD-FTV',KD:'1KD-FTV',TR:'2TR-FE',TG:'2TR-FE',
    GD:'1GD-FTV',AC:'2AZ-FE',AS:'2AR-FE',GS:'2GR-FE',AH:'2AZ-FXE',KU:'1KD-FTV',GG:'1GR-FE',
    KZ:'1KZ-TE',RZ:'3RZ-FE',VZ:'5VZ-FE',ZZ:'1ZZ-FE',NZ:'1NZ-FE',AZ:'1AZ-FE',FZ:'1FZ-FE',
    '2TR':'2TR-FE','1GR':'1GR-FE','1VD':'1VD-FTV','1KD':'1KD-FTV','2KD':'2KD-FTV',
    '2AZ':'2AZ-FE','2AR':'2AR-FE','2GR':'2GR-FE','1UR':'1UR-FE','3UR':'3UR-FE','2UZ':'2UZ-FE'
  };

  /* Japanese / GCC frame prefixes printed on the Mulkiya. Longest prefix first. */
  const FRAME_RULES=[
    {re:/^(GRJ|UZJ|URJ|VDJ|UDJ|KDJ)20[02]/, make:'Toyota', model:'Land Cruiser 200', family:'LAND CRUISER', series:'200',
      chassisFamily:'J200', years:[2007,2021], body:'SUV', drive:'4WD',
      exclude:['PRADO','FJ CRUISER','LAND CRUISER 70','LAND CRUISER 80','LAND CRUISER 100','LAND CRUISER 90']},
    {re:/^(GRJ|KZJ|RZJ|KDJ|TRJ|GDJ|VZJ|GRZ)1[25]0/, make:'Toyota', model:'Land Cruiser Prado', family:'LAND CRUISER PRADO', series:'PRADO',
      chassisFamily:'J150', years:[2002,2024], body:'SUV', drive:'4WD', exclude:['LAND CRUISER 200','FJ CRUISER']},
    {re:/^(KDH|TRH|GDH|RZH|KZH)2\d{2}/, make:'Toyota', model:'Hiace', family:'HIACE', series:'H200',
      chassisFamily:'H200', years:[2004,2019], body:'Van', exclude:['HILUX','LAND CRUISER','CAMRY','INNOVA']},
    {re:/^(LH|RZH|KZH|TRH|KDH)1\d{2}/, make:'Toyota', model:'Hiace', family:'HIACE', series:'H100',
      chassisFamily:'H100', years:[1989,2004], body:'Van'},
    {re:/^TGN(1[26]|26|36|126|136)/, make:'Toyota', model:'Hilux', family:'HILUX', series:'N20',
      chassisFamily:'N20', years:[2004,2015], exclude:['HIACE','INNOVA','FORTUNER']},
    {re:/^TGN4[01]/, make:'Toyota', model:'Innova', family:'INNOVA', series:'AN40', years:[2004,2016]},
    {re:/^(KUN|GGN|LAN|TGN|GUN)\d{2,3}/, make:'Toyota', model:'Hilux', family:'HILUX',
      chassisFamily:'HILUX', years:[2004,2024], exclude:['HIACE','LAND CRUISER']},
    {re:/^ACV4[01]/, make:'Toyota', model:'Camry', family:'CAMRY', series:'XV40', chassisFamily:'XV40',
      years:[2006,2011], body:'Saloon', exclude:['AVALON','ES350']},
    {re:/^ACV3[01]/, make:'Toyota', model:'Camry', family:'CAMRY', series:'XV30', chassisFamily:'XV30', years:[2001,2006], body:'Saloon'},
    {re:/^ASV5[01]/, make:'Toyota', model:'Camry', family:'CAMRY', series:'XV50', chassisFamily:'XV50', years:[2011,2017], body:'Saloon'},
    {re:/^GSV4[01]/, make:'Toyota', model:'Camry', family:'CAMRY', series:'XV40', chassisFamily:'XV40', years:[2006,2011], body:'Saloon'},
    {re:/^GSV5[01]/, make:'Toyota', model:'Camry', family:'CAMRY', series:'XV50', chassisFamily:'XV50', years:[2011,2017], body:'Saloon'},
    {re:/^ASV7[01]|^AXVH7/, make:'Toyota', model:'Camry', family:'CAMRY', series:'XV70', chassisFamily:'XV70', years:[2017,2024], body:'Saloon'},
    {re:/^AHV4[01]/, make:'Toyota', model:'Camry', family:'CAMRY', series:'XV40', years:[2006,2011], body:'Saloon'},
    {re:/^(URJ|VDJ)20[12]/, make:'Lexus', model:'LX 570', family:'LX', series:'J200', years:[2007,2021], body:'SUV', drive:'4WD'},
    {re:/^Y62/, make:'Nissan', model:'Patrol', family:'PATROL', series:'Y62', chassisFamily:'Y62',
      years:[2010,2024], body:'SUV', drive:'4WD', engines:['VK56'], exclude:['Y60','Y61','SAFARI']},
    {re:/^Y61/, make:'Nissan', model:'Patrol', family:'PATROL', series:'Y61', chassisFamily:'Y61',
      years:[1997,2024], body:'SUV', exclude:['Y60','Y62']},
    {re:/^Y60/, make:'Nissan', model:'Patrol', family:'PATROL', series:'Y60', chassisFamily:'Y60', years:[1987,1998], body:'SUV'}
  ];

  /* WMI + positions 4–8 (VDS). GCC / export Toyota often uses these, not a US year digit. */
  const VDS_RULES=[
    {wmi:'JTM', vds:'HV05J', make:'Toyota', model:'Land Cruiser 200', family:'LAND CRUISER', series:'200', chassisFamily:'J200', chassis:['VDJ200'], engines:['1VD-FTV'], years:[2010,2015], body:'SUV', drive:'4WD', yearFromVin:false},
    {wmi:'JTM', vds:'HV09J', make:'Toyota', model:'Land Cruiser 200', family:'LAND CRUISER', series:'200', chassisFamily:'J200', chassis:['VDJ200'], engines:['1VD-FTV'], years:[2007,2010], body:'SUV', drive:'4WD', yearFromVin:false},
    {wmi:'JTM', vds:'HT05J', make:'Toyota', model:'Land Cruiser 200', family:'LAND CRUISER', series:'200', chassisFamily:'J200', chassis:['UZJ200'], engines:['2UZ-FE'], years:[2007,2011], body:'SUV', drive:'4WD', yearFromVin:false},
    {wmi:'JTM', vds:'CX05J', make:'Toyota', model:'Land Cruiser 200', family:'LAND CRUISER', series:'200', chassisFamily:'J200', chassis:['URJ200'], engines:['1UR-FE'], years:[2012,2021], body:'SUV', drive:'4WD', yearFromVin:false},
    {wmi:'JTM', vds:'CV02J', make:'Toyota', model:'Land Cruiser 200', family:'LAND CRUISER', series:'200', chassisFamily:'J200', chassis:['VDJ200'], engines:['1VD-FTV'], years:[2015,2021], body:'SUV', drive:'4WD', yearFromVin:false},
    {wmi:'JTM', vds:'CV05J', make:'Toyota', model:'Land Cruiser 200', family:'LAND CRUISER', series:'200', chassisFamily:'J200', chassis:['VDJ200'], engines:['1VD-FTV'], years:[2015,2021], body:'SUV', drive:'4WD', yearFromVin:false},
    {wmi:'JTM', vds:'HY05J', make:'Toyota', model:'Land Cruiser 200', family:'LAND CRUISER', series:'200', chassisFamily:'J200', chassis:['GRJ200'], engines:['1GR-FE'], years:[2007,2021], body:'SUV', drive:'4WD', yearFromVin:false},
    {wmi:'JN8', vds:'AY2NY', make:'Nissan', model:'Patrol', family:'PATROL', series:'Y62', chassisFamily:'Y62', chassis:['Y62'], engines:['VK56'], years:[2010,2024], body:'SUV', drive:'4WD', yearFromVin:true},
    {wmi:'JN8', vds:'AY1NY', make:'Nissan', model:'Patrol', family:'PATROL', series:'Y62', chassisFamily:'Y62', chassis:['Y62'], engines:['VK56'], years:[2010,2024], body:'SUV', drive:'4WD', yearFromVin:true},
    {wmi:'JN1', vds:'AY2NY', make:'Nissan', model:'Patrol', family:'PATROL', series:'Y62', chassisFamily:'Y62', chassis:['Y62'], engines:['VK56'], years:[2010,2024], body:'SUV', drive:'4WD', yearFromVin:true}
  ];

  const MODEL_CHIPS={
    Toyota:['Land Cruiser 200','Land Cruiser Prado','Hiace','Hilux','Camry','Fortuner','Innova','Corolla','Yaris','RAV4','Coaster'],
    Lexus:['LX 570','GX','ES','IS','RX'],
    Nissan:['Patrol','Patrol Safari','Sunny','Altima','Urvan','Navara','Pathfinder','X-Trail','Tiida','Maxima']
  };
  const ENGINE_CHIPS={
    'Land Cruiser 200':['1VD-FTV','1GR-FE','2UZ-FE','1UR-FE','3UR-FE'],
    'Land Cruiser Prado':['1GR-FE','1KD-FTV','2TR-FE','1GD-FTV','5VZ-FE'],
    Hiace:['1KD-FTV','2KD-FTV','2TR-FE','1TR-FE','1GD-FTV','1RZ'],
    Hilux:['2TR-FE','1KD-FTV','2KD-FTV','1GR-FE','1GD-FTV'],
    Camry:['2AZ-FE','2AR-FE','2GR-FE','1AZ-FE'],
    Patrol:['VK56','VK56VD','VK56DE','TB48DE','TD42']
  };

  function typoNorm(s){
    return U(s)
      .replace(/LAND\s*CRUSIER/g,'LAND CRUISER')
      .replace(/LANDCRUISER/g,'LAND CRUISER')
      .replace(/HI-?LUX/g,'HILUX')
      .replace(/\bPARTOL\b/g,'PATROL')
      .replace(/\bTIOY\b/g,'TOY')
      .replace(/\bLEXES\b/g,'LEXUS')
      .replace(/\bINFITITY\b/g,'INFINITI')
      .replace(/\bHIACE\b/g,'HIACE');
  }

  function cleanVin(s){ return compact(s).replace(/[IOQ]/g,''); }
  function cleanInput(s){ return U(s).replace(/[^A-Z0-9\-]/g,'').trim(); }

  function engineFromFramePrefix(prefix){
    const p=compact(prefix);
    const two=p.slice(0,2);
    return ENG_FROM_PREFIX[two]||'';
  }

  function parseFrame(raw){
    const t=cleanInput(raw);
    if(!t) return null;
    let prefix=t, serial='';
    const m=t.match(/^([A-Z]{2,4}\d{2,3}[A-Z]?)[-\s]?(\d{4,8})$/);
    if(m){ prefix=m[1]; serial=m[2]; }
    else {
      const m2=t.match(/^([A-Z]{2,4}\d{2,3}[A-Z]?)$/);
      if(m2) prefix=m2[1];
      else if(/^(Y6[0-2])$/.test(t)) prefix=t;
      else return null;
    }
    for(const rule of FRAME_RULES){
      if(rule.re.test(prefix)){
        const eng=rule.engines ? rule.engines.slice() : [];
        const fromPref=engineFromFramePrefix(prefix);
        if(fromPref && !eng.includes(fromPref)) eng.unshift(fromPref);
        if(prefix.startsWith('KUN') && !eng.includes('2KD-FTV')) eng.push('2KD-FTV');
        return {
          ok:true, kind:'frame', input:t, frame:prefix, serial,
          make:rule.make, model:rule.model, family:rule.family, series:rule.series||'',
          chassis:[prefix], chassisFamily:rule.chassisFamily||'',
          engines:eng, years:rule.years?rule.years.slice():null,
          yearUncertain:true, yearFromVin:false,
          body:rule.body||'', drive:rule.drive||'',
          exclude:rule.exclude||[],
          confidence:'high',
          notes:['Decoded from the chassis / frame number as printed on the Mulkiya. Year is the usual range for this frame, not a build date.']
        };
      }
    }
    return {
      ok:true, kind:'frame', input:t, frame:prefix, serial,
      make:'', model:'', family:'', series:'', chassis:[prefix], chassisFamily:'',
      engines: engineFromFramePrefix(prefix)?[engineFromFramePrefix(prefix)]:[],
      years:null, yearUncertain:true, body:'', drive:'', exclude:[],
      confidence:'low',
      notes:['This looks like a frame number, but that prefix is not in the offline table. Pick the model below.']
    };
  }

  function yearFromPos10(ch, preferRange){
    if(!ch || ch==='0') return null; // export Toyota often uses filler 0
    const a=YEAR_2010[ch], b=YEAR_1980[ch];
    if(a==null && b==null) return null;
    if(preferRange && preferRange.length===2){
      const [lo,hi]=preferRange;
      if(a!=null && a>=lo-1 && a<=hi+1) return a;
      if(b!=null && b>=lo-1 && b<=hi+1) return b;
      return null; // do not invent a year that falls outside the variant
    }
    // Ambiguous A–Y / 1–9 without a variant window: do not guess the cycle.
    if(a!=null && b!=null) return null;
    return a||b||null;
  }

  function findVds(wmi, vds){
    return VDS_RULES.find(r=>r.wmi===wmi && r.vds===vds)
      || VDS_RULES.find(r=>r.wmi===wmi && vds.startsWith(r.vds.slice(0,4)));
  }

  function nissanY62(v){
    const vds=v.slice(3,8);
    if(/AY2N[YABCDE]|AY1NY/.test(vds) && /^(JN8|JN1)/.test(v.slice(0,3))) return true;
    if(/Y62/.test(v.slice(6,9))) return true; // some export layouts spell Y62 at 7–9
    return false;
  }
  function nissanY61(v){
    return /Y61/.test(v.slice(6,9));
  }

  function decodeVin17(raw){
    const v=cleanVin(raw);
    if(v.length!==17) return null;
    const wmi=v.slice(0,3);
    const vds=v.slice(3,8);
    const makeName=VIN_WMI[wmi]||'';
    const rule=findVds(wmi, vds);
    const notes=[];
    if(rule){
      const y = rule.yearFromVin ? yearFromPos10(v.charAt(9), rule.years) : null;
      if(!rule.yearFromVin) notes.push('This export-style VIN does not reliably encode a single model year (position 10 is often a filler). The years shown are the usual range for this variant — correct them if you know the year.');
      else if(y) notes.push('Model year read from VIN position 10.');
      else notes.push('Year not read from this VIN; the range is the usual production window for this variant.');
      return {
        ok:true, kind:'vin', input:v, vin:v, wmi, vds,
        make:rule.make, model:rule.model, family:rule.family, series:rule.series||'',
        chassis:(rule.chassis||[]).slice(), chassisFamily:rule.chassisFamily|| (rule.series==='200'?'J200':rule.series) ||'',
        engines:(rule.engines||[]).slice(),
        years:rule.years?rule.years.slice():null,
        year:y, yearUncertain:!y, yearFromVin:!!(rule.yearFromVin && y),
        body:rule.body||'', drive:rule.drive||'',
        exclude: rule.family==='LAND CRUISER' ? ['PRADO','FJ CRUISER','LAND CRUISER 70','LAND CRUISER 80','LAND CRUISER 100','LAND CRUISER 90']
               : rule.series==='Y62' ? ['Y60','Y61','SAFARI'] : [],
        confidence:'high', notes
      };
    }
    if(nissanY62(v)){
      const y=yearFromPos10(v.charAt(9), [2010,2026]);
      return {
        ok:true, kind:'vin', input:v, vin:v, wmi, vds,
        make:'Nissan', model:'Patrol', family:'PATROL', series:'Y62',
        chassis:['Y62'], chassisFamily:'Y62', engines:['VK56'],
        years:[2010,2024], year:y, yearUncertain:!y, yearFromVin:!!y,
        body:'SUV', drive:'4WD', exclude:['Y60','Y61','SAFARI'],
        confidence:'high',
        notes:['Decoded as Nissan Patrol Y62 from the VIN descriptor. Engine is the VK56 family (DE or VD) — pick the exact code if you know it.']
      };
    }
    if(nissanY61(v)){
      return {
        ok:true, kind:'vin', input:v, vin:v, wmi, vds,
        make:'Nissan', model:'Patrol', family:'PATROL', series:'Y61',
        chassis:['Y61'], chassisFamily:'Y61', engines:[],
        years:[1997,2024], year:null, yearUncertain:true, yearFromVin:false,
        body:'SUV', drive:'4WD', exclude:['Y60','Y62'],
        confidence:'medium',
        notes:['Decoded as Nissan Patrol Y61. On this layout position 10 is often a destination code, not a year.']
      };
    }
    // WMI only — do not search the whole brand.
    const yGuess=yearFromPos10(v.charAt(9), null);
    notes.push('Make comes from the first three characters (WMI). Model and engine were not in the offline table. GCC vehicles often decode poorly on public US databases — pick the model below. A Mulkiya card or plate number cannot be looked up.');
    if(yGuess==null) notes.push('A single model year was not read from position 10 (it may be a filler, or the year cycle is ambiguous).');
    return {
      ok:true, kind:'vin', input:v, vin:v, wmi, vds,
      make:makeName, model:'', family:'', series:'',
      chassis:[], chassisFamily:'', engines:[],
      years:null, year:yGuess, yearUncertain:true, yearFromVin:!!yGuess,
      body:'', drive:'', exclude:[],
      confidence: makeName? 'low':'none',
      notes
    };
  }

  function decodeInput(raw){
    const text=String(raw||'').trim();
    if(!text) return {ok:false, msg:'Enter the chassis / VIN number from the Mulkiya.'};
    const compactIn=compact(text);
    // 17-char VIN wins if it looks like one
    if(compactIn.length===17 && !/[IOQ]/.test(compactIn)){
      const d=decodeVin17(text);
      if(d) return d;
    }
    if(compactIn.length===17 && /[IOQ]/.test(compactIn)){
      return {ok:false, msg:'A 17-character VIN does not use the letters I, O or Q. Check the number on the Mulkiya.'};
    }
    if(compactIn.length>14 && compactIn.length!==17){
      return {ok:false, msg:'A VIN has 17 characters. A Japanese frame number looks like GRJ200-1234567 or KDH223-1234567. A Mulkiya card number or number plate cannot be looked up — there is no public data for those.'};
    }
    const f=parseFrame(text);
    if(f) return f;
    return {ok:false, msg:'Enter a 17-character VIN or a chassis / frame number from the Mulkiya (for example GRJ200-1234567 or KDH223-1234567). A Mulkiya card number or number plate cannot be looked up.'};
  }

  function applyNhtsa(local, api){
    if(!api || !local || !local.ok) return local;
    const get=k=>{
      const v=api[k];
      if(v==null) return '';
      const s=String(v).trim();
      if(!s || s==='Not Applicable' || /^error/i.test(s)) return '';
      return s;
    };
    const make=get('Make'), model=get('Model'), year=get('ModelYear');
    const engine=get('EngineModel')||get('DisplacementL');
    const body=get('BodyClass'), drive=get('DriveType');
    const err=get('ErrorCode');
    // NHTSA 0 = success, 1 = VIN decoded with errors, 6/7/10 often incomplete
    const useful=make||model;
    if(!useful){
      local.notes=(local.notes||[]).concat(['The online US decoder (NHTSA vPIC) did not add a model for this VIN — common for GCC vehicles.']);
      return local;
    }
    if(local.confidence==='high'){
      // fill gaps only
      if(!local.body && body) local.body=body;
      if(!local.drive && drive) local.drive=drive;
      if((!local.engines||!local.engines.length) && engine) local.engines=[engine];
      local.notes=(local.notes||[]).concat(['Online US decoder consulted; the offline model reading was kept because it is more reliable for this market.']);
      return local;
    }
    if(make && !local.make) local.make=make.replace(/\bTOYOTA\b/i,'Toyota').replace(/\bNISSAN\b/i,'Nissan');
    if(model && !local.model){
      local.model=model;
      local.family=U(model);
    }
    if(year && /^\d{4}$/.test(year) && !local.year){
      const y=+year;
      if(y>=1980 && y<=2035){ local.year=y; local.yearFromVin=true; local.yearUncertain=false; }
    }
    if(engine && (!local.engines||!local.engines.length)) local.engines=[engine];
    if(body && !local.body) local.body=body;
    if(drive && !local.drive) local.drive=drive;
    local.confidence = local.model ? 'medium' : local.confidence;
    local.notes=(local.notes||[]).concat(['Some fields were filled from the free NHTSA vPIC decoder. Confirm the model, engine and year — GCC vehicles often decode poorly there.']);
    return local;
  }

  /* ---------- application matching ---------- */
  function extractYears(text){
    const s=typoNorm(text);
    const out=[];
    const add=(a,b)=>{ if(a>=1980&&a<=2035) out.push([a, b&&b>=a&&b<=2035?b: (b?null:null)]); };
    // YYYYMM-YYYYMM or YYYYMM-
    s.replace(/\b((?:19|20)\d{2})(0[1-9]|1[0-2])(?:\s*[-–]\s*((?:19|20)\d{2})(0[1-9]|1[0-2]))?/g,(_,y1,_m1,y2)=>{
      const a=+y1, b=y2?+y2:null;
      out.push([a, b]);
      return '';
    });
    const t=s.replace(/\b(?:19|20)\d{2}(?:0[1-9]|1[0-2])\b/g,' ');
    t.replace(/\b((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})\b/g,(_,a,b)=>{
      out.push([+a, +b]);
      return '';
    });
    // Open-ended "2007-" or "2007–" only when not followed by other digits (not "1983-900")
    t.replace(/\b((?:19|20)\d{2})\s*[-–](?!\s*(?:19|20)\d{2})(?!\d)/g,(_,a)=>{
      out.push([+a, null]);
      return '';
    });
    t.replace(/\b((?:19|20)\d{2})\b/g,(_,a)=>{
      const y=+a;
      if(!out.some(([x,z])=>x===y || (z? x<=y&&y<=z : x===y))) out.push([y,y]);
      return '';
    });
    return out;
  }

  function yearsOverlap(ranges, vehFrom, vehTo, winFrom, winTo){
    if(vehFrom==null && vehTo==null) return null; // unknown vehicle year
    if(!ranges || !ranges.length) return null; // record does not state a year
    const lo=vehFrom!=null?vehFrom:(vehTo||0);
    const hi=vehTo!=null?vehTo:(vehFrom||9999);
    const w1=winFrom!=null?winFrom:lo;
    const w2=winTo!=null?winTo:hi;
    return ranges.some(([a,b])=>{
      let r2=b==null||b===0?9999:b;
      // Catalogue lines often say "Y62 2010" or "HIACE 2005" meaning from that year.
      // Treat a lone year as open-ended only when it already falls in this variant's window.
      if(b===a && a>=w1-1 && a<=w2) r2=9999;
      return a<=hi && r2>=lo;
    });
  }

  function extractChassis(text){
    const s=typoNorm(text);
    const codes=new Set();
    // GRJ/UDJ/UZJ200
    s.replace(/\b([A-Z]{2,3})(?:\/([A-Z]{2,3}))+(?:(\d{2,3}[A-Z]?))?\b/g,(m)=>{
      const parts=m.split('/');
      const last=parts[parts.length-1];
      const num=(last.match(/(\d{2,3}[A-Z]?)$/)||[])[1]||'';
      parts.forEach((p,i)=>{
        const base=p.replace(/\d{2,3}[A-Z]?$/,'');
        const n=p.match(/(\d{2,3}[A-Z]?)$/);
        const suff=n?n[1]:num;
        if(base && suff) codes.add(base+suff);
      });
      return m;
    });
    s.replace(/\b([A-Z]{2,4}\d{2,3}[A-Z]?)\b/g,(_,c)=>codes.add(c));
    s.replace(/\bY6[0-2]\b/g,m=>codes.add(m));
    return [...codes];
  }

  function extractEngines(text){
    const s=typoNorm(text).replace(/(\d)([A-Z]{2,3})-(FE|FTE|FDE|FTV|FZE|FXE|DE|VD)\b/g,'$1$2$3');
    const out=new Set();
    s.replace(/\b(\d[A-Z]{1,3}(?:-?[A-Z]{2,3})?)\b/g,(m,g)=>{
      const c=compact(g);
      if(/^\d[A-Z]{2,6}$/.test(c) && c.length>=3 && c.length<=7) out.add(c);
      return m;
    });
    s.replace(/\b(VK56(?:VD|DE)?|TB48(?:DE)?|TD42|TB42)\b/g,(m)=>out.add(compact(m)));
    return [...out];
  }

  function engKey(e){ return compact(e).replace(/(FE|FTE|FDE|FTV|FZE|FXE|DE|VD)$/,''); }
  function enginesMatch(recEngines, vehEngines){
    if(!vehEngines || !vehEngines.length) return null;
    if(!recEngines || !recEngines.length) return null;
    const vkeys=vehEngines.map(engKey);
    return recEngines.some(r=>{
      const k=engKey(r);
      return vkeys.some(v=> k===v || k.startsWith(v) || v.startsWith(k));
    });
  }

  function modelHit(text, veh){
    const s=' '+typoNorm(text)+' ';
    const exclude=veh.exclude||[];
    const family=U(veh.family||veh.model||'');
    const model=U(veh.model||'');
    const series=U(veh.series||'');
    const chassis=(veh.chassis||[]).map(U);
    const recChassis=extractChassis(s);

    // hard excludes: Prado when looking for LC200, Y61 when looking for Y62, etc.
    if(series==='200' || model==='LAND CRUISER 200'){
      if(/\bPRADO\b/.test(s) && !/\b(?:LAND CRUISER|LC)\s*200\b/.test(s) && !recChassis.some(c=>/200$/.test(c) && !/1[25]0$/.test(c))){
        // "LAND CRUISER PRADO ..." without a 200-series chassis
        if(!/\b(?:GRJ|UZJ|URJ|VDJ|UDJ|KDJ)20[02]\b/.test(s) && !/\bJ200\b/.test(s)) return {hit:false, reason:'prado'};
      }
    }
    for(const ex of exclude){
      const exU=U(ex);
      if(exU==='PRADO' && series==='200'){
        if(/\bPRADO\b/.test(s) && !chassisSome200(recChassis) && !/\b(?:LAND CRUISER|LC)\s*200\b/.test(s)) return {hit:false, reason:'exclude:'+ex};
        continue;
      }
      if(exU==='SAFARI' && series==='Y62'){
        if(/\bSAFARI\b/.test(s) && !/\bY62\b/.test(s) && !/\bARMADA\b/.test(s)) return {hit:false, reason:'exclude:'+ex};
        continue;
      }
      if(/^Y6[0-2]$/.test(exU)){
        if(new RegExp('\\b'+exU+'\\b').test(s) && !(series && new RegExp('\\b'+series+'\\b').test(s))) return {hit:false, reason:'exclude:'+ex};
        continue;
      }
      if(exU==='FJ CRUISER' && /\bFJ\s*CRUISER\b/.test(s) && !/\b(?:LAND CRUISER|LC)\s*200\b/.test(s) && !chassisSome200(recChassis)) return {hit:false, reason:'exclude:'+ex};
    }

    // chassis match (strong)
    if(chassis.length){
      const wantFam = chassisFamilyOf(chassis[0], veh.chassisFamily);
      if(recChassis.some(c=> chassis.includes(c) || sameChassisFamily(c, chassis, wantFam))){
        return {hit:true, strong:true, via:'chassis'};
      }
      // wrong family of similar codes (GRJ150 vs GRJ200)
      if(recChassis.some(c=> conflictsChassis(c, chassis, wantFam, series))){
        return {hit:false, reason:'wrong-chassis'};
      }
    }
    if(series==='Y62' && /\bY62\b/.test(s)) return {hit:true, strong:true, via:'series'};
    if(series==='Y61' && /\bY61\b/.test(s)) return {hit:true, strong:true, via:'series'};
    if((series==='200'||/LAND CRUISER 200/.test(model)) && /\b(?:LAND CRUISER|LC)\s*200\b|\bLC200\b|\bJ200\b/.test(s)) return {hit:true, strong:true, via:'series'};

    // model / family name
    const nameRe=familyNameRe(model, family);
    if(nameRe && nameRe.test(s)){
      // if series is specific and text names a different generation, reject
      if(series==='200' && /\b(?:LAND CRUISER|LC)\s*(?:70|80|90|100)\b/.test(s) && !/\b(?:LAND CRUISER|LC)\s*200\b/.test(s)) return {hit:false, reason:'other-series'};
      if(series==='XV40' && /\b(?:CAMRY)\s*(?:201[2-9]|202\d)/.test(s) && !/\bACV40\b|\b200[6-9]\b|\b201[01]\b/.test(s)){
        /* still maybe year-checked later */
      }
      return {hit:true, strong:false, via:'name'};
    }
    return {hit:false, reason:'no-model'};
  }
  function chassisSome200(codes){ return codes.some(c=>/(?:GRJ|UZJ|URJ|VDJ|UDJ|KDJ)20[02]$/.test(c) || c==='J200'); }
  function chassisFamilyOf(code, stated){
    if(stated) return stated;
    if(/(?:GRJ|UZJ|URJ|VDJ|UDJ|KDJ)20[02]$/.test(code)) return 'J200';
    if(/1[25]0$/.test(code) && /J/.test(code)) return 'PRADO';
    if(/^(KDH|TRH|GDH)/.test(code)) return 'H200';
    if(/^ACV4|^GSV4|^AHV4/.test(code)) return 'XV40';
    if(/^Y62$/.test(code)) return 'Y62';
    return '';
  }
  function sameChassisFamily(c, want, fam){
    if(want.includes(c)) return true;
    if(fam==='J200') return /(?:GRJ|UZJ|URJ|VDJ|UDJ|KDJ)20[02]$/.test(c);
    if(fam==='H200') return /^(KDH|TRH|GDH)2\d{2}$/.test(c);
    if(fam==='XV40') return /^(ACV4[01]|GSV4[01]|AHV4[01])$/.test(c);
    if(fam==='Y62') return c==='Y62';
    // same prefix family + same trailing digits
    return false;
  }
  function conflictsChassis(c, want, fam, series){
    if(fam==='J200' && /(?:GRJ|KZJ|RZJ|KDJ|TRJ|GDJ|VZJ)1[25]0$/.test(c)) return true;
    if(fam==='Y62' && /^Y6[01]$/.test(c)) return true;
    if(series==='XV40' && /^(ACV3|ASV5|GSV5|ASV7|AXVH7)/.test(c)) return true;
    if(fam==='H200' && /^(KDH|TRH|LH|RZH)1\d{2}$/.test(c)) return true;
    return false;
  }
  function familyNameRe(model, family){
    const f=U(family||model||'');
    if(!f) return null;
    if(f==='LAND CRUISER' || f==='LAND CRUISER 200') return /\bLAND\s+CRUISER\b|\bLC\s*200\b/;
    if(f==='LAND CRUISER PRADO') return /\bPRADO\b/;
    if(f==='HIACE') return /\bHIACE\b/;
    if(f==='HILUX') return /\bHILUX\b/;
    if(f==='CAMRY') return /\bCAMRY\b/;
    if(f==='PATROL') return /\bPATROL\b/;
    if(f==='INNOVA') return /\bINNOVA\b/;
    if(f==='FORTUNER') return /\bFORTUNER\b/;
    const bits=f.replace(/[^\w\s]/g,' ').trim().split(/\s+/).filter(Boolean);
    if(!bits.length) return null;
    return new RegExp('\\b'+bits.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s+')+'\\b');
  }


  function isMultiGen(veh){
    const f=U(veh.family||veh.model||'');
    return f==='LAND CRUISER' || f==='PATROL' || f==='CAMRY' || f==='HIACE' || f==='HILUX' || f==='LAND CRUISER 200';
  }
  function needsSeries(veh){
    const f=U(veh.family||veh.model||'');
    // These share a name across generations that were on sale at the same time.
    return f==='LAND CRUISER' || f==='LAND CRUISER 200' || f==='PATROL';
  }
  function hasSeriesEvidence(text, veh, recEngines){
    const s=U(text);
    const series=U(veh.series||'');
    if(series==='200' || /LAND CRUISER 200/.test(U(veh.model||''))){
      if(/\b(?:LAND CRUISER|LC)\s*200\b|\bLC200\b|\bJ200\b/.test(s)) return true;
      if(extractChassis(s).some(c=>/(?:GRJ|UZJ|URJ|VDJ|UDJ|KDJ)20[02]$/.test(c))) return true;
      if(enginesMatch(recEngines, ['1VD-FTV','1VD'])) return true;
    }
    if(series==='Y62'){
      if(/\bY62\b/.test(s) || /\bVK56/.test(s)) return true;
    }
    if(series==='XV40'){
      if(/\b(?:ACV40|ACV41|GSV40|AHV40|XV40)\b/.test(s)) return true;
    }
    if(series==='H200'){
      if(/\b(?:KDH|TRH|GDH)2\d{2}\b/.test(s)) return true;
    }
    return false;
  }

  function classifyRecord(veh, recText, recYears, recEngines, recMake, recModelField){
    if(!veh || !veh.ok) return 'drop';
    const text=[recText, recModelField, recMake].filter(Boolean).join(' \n ');
    const tNorm=typoNorm(text);
    if(veh.make){
      const mk=U(veh.make);
      const recMk=U(recMake||'');
      // If the record has a different explicit make, drop (unless blank / shared line).
      if(recMk && recMk!==mk && recMk!=='KIA / HYUNDAI' && !tNorm.includes(U(veh.make))){
        // some finder rows have blank make but name the vehicle in app
        if(!(!recMk && familyNameRe(veh.model, veh.family) && familyNameRe(veh.model, veh.family).test(tNorm))){
          // allow Lexus LX vs Toyota LC only when chassis matches
          if(!(mk==='TOYOTA' && recMk==='LEXUS') && !(mk==='LEXUS' && recMk==='TOYOTA')){
            if(!extractChassis(tNorm).some(c=>(veh.chassis||[]).includes(c))) return 'drop';
          }
        }
      }
    }
    const mh=modelHit(tNorm, veh);
    if(!mh.hit) return 'drop';
    const years= (recYears&&recYears.length)? recYears : extractYears(tNorm);
    const engs= (recEngines&&recEngines.length)? recEngines.map(compact) : extractEngines(tNorm);
    const vehFrom = veh.year!=null? veh.year : (veh.years? veh.years[0]:null);
    const vehTo   = veh.year!=null? veh.year : (veh.years? veh.years[1]:null);
    const winFrom = veh.years? veh.years[0] : vehFrom;
    const winTo   = veh.years? veh.years[1] : vehTo;
    const yHit=yearsOverlap(years, vehFrom, vehTo, winFrom, winTo);
    const eHit=enginesMatch(engs, veh.engines);
    if(yHit===false) return 'drop';
    if(eHit===false) return 'drop';
    const statedYear=yHit===true;
    const statedEng=eHit===true;
    const noYear=!years.length;
    const noEng=!engs.length;
    const seriesEvidence = mh.strong || hasSeriesEvidence(tNorm, veh, engs);
    if(!seriesEvidence && isMultiGen(veh) && (statedYear || statedEng || (noYear && noEng))){
      // Name of a multi-generation model (e.g. "Land Cruiser") without a series, chassis or unique engine.
      return (statedYear || statedEng) && !needsSeries(veh) ? 'exact' : 'maybe';
    }
    if(mh.strong || statedYear || statedEng) return 'exact';
    if(noYear && noEng && !mh.strong) return 'maybe';
    return 'maybe';
  }

  const TYPE_ORDER=['Shock absorbers','Brake pads','Brake disc rotors','Brake shoes','Ignition coils','Water pumps','Clutches','Filters','Belts','Suspension arms','Bulbs','Lubricants & Fluids','Other'];
  function mapType(cat, desc){
    const c=U(cat||''), d=U(desc||'');
    if(/SHOCK/.test(c)||/SHOCK/.test(d)) return 'Shock absorbers';
    if(/BRAKE\s*PAD|PADS/.test(c)||/BRAKE PAD/.test(d)) return 'Brake pads';
    if(/DISC|ROTOR/.test(c)||/BRAKE (DISC|ROTOR)/.test(d)) return 'Brake disc rotors';
    if(/SHOE/.test(c)||/BRAKE SHOE/.test(d)) return 'Brake shoes';
    if(/IGNITION|COIL/.test(c)||/IGNITION COIL/.test(d)) return 'Ignition coils';
    if(/WATER\s*PUMP/.test(c)||/WATER PUMP/.test(d)) return 'Water pumps';
    if(/CLUTCH/.test(c)) return 'Clutches';
    if(/FILTER/.test(c)||/FILTER/.test(d)) return 'Filters';
    if(/BELT/.test(c)||/\bBELT\b/.test(d)) return 'Belts';
    if(/ARM|SUSP/.test(c)) return 'Suspension arms';
    if(/BULB|LAMP/.test(c)) return 'Bulbs';
    if(/LUBRICANT|FLUID|ENGINE OIL|GEAR OIL|ATF|COOLANT|BRAKE FLUID/.test(c)||/ENGINE OIL|MOTOR OIL|GEAR OIL|ATF|COOLANT/.test(d)) return 'Lubricants & Fluids';
    return c? (TYPE_ORDER.includes(cat)?cat:'Other') : 'Other';
  }

  function vehWindow(veh){
    if(veh.year!=null) return [veh.year, veh.year];
    if(veh.years&&veh.years.length) return [veh.years[0], veh.years[1]];
    return [null,null];
  }

  const api={decodeInput, applyNhtsa, classifyRecord, extractYears, extractChassis, extractEngines, typoNorm, mapType, MODEL_CHIPS, ENGINE_CHIPS, vehWindow};
  root.efpVin=api;

  if(typeof document==='undefined') return;

  /* ---------------- UI ---------------- */
  function injectCss(){
    if($('efp-vin-css')) return;
    const s=document.createElement('style');
    s.id='efp-vin-css';
    s.textContent=`
body.efp-vin .top,body.efp-vin .tbl,body.efp-vin #cat-status,body.efp-vin>footer{display:none}
body.efp-vin #home-front{display:block!important}
body.efp-vin #vin-sec{border-bottom:0;padding-bottom:28px}
.vin-hint{margin:0 0 10px;font-size:12px;color:var(--mu);line-height:1.4}
#vin_q{text-transform:uppercase;letter-spacing:.04em}
.vin-card{border:1px solid var(--bd,#e4e4e4);border-radius:14px;padding:12px 14px;background:var(--card,#fff);box-shadow:var(--shadow-sm,0 1px 2px rgba(0,0,0,.06));margin:10px 0}
.vin-card h3{margin:0 0 4px;font-size:18px;line-height:1.2}
.vin-card .meta{font-size:13px;color:var(--tx,#0F1A2B);margin:0 0 6px;line-height:1.4}
.vin-card .notes{font-size:11px;color:var(--mu);margin:6px 0 0;line-height:1.4}
.vin-card .conf{display:inline-block;font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;border-radius:6px;padding:1px 6px;margin-left:6px;background:#f3f3f3;color:#555}
.vin-card .conf.high{background:#e8f5e9;color:#145c2a}
.vin-card .conf.medium{background:#fff6e5;color:#8a6a00}
.vin-card .conf.low,.vin-card .conf.none{background:#fdecea;color:#8a1f11}
.vin-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}
.vin-chips .lab{flex:0 0 100%;font-size:10px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.04em;margin:4px 0 0}
.vin-chip{border:1px solid var(--bd);background:#fff;color:var(--tx,#0F1A2B);border-radius:999px;padding:5px 10px;font:650 12px system-ui,sans-serif;cursor:pointer;box-shadow:none}
.vin-chip.on{background:var(--cu,#0A5BD3);border-color:var(--cu,#0A5BD3);color:#fff}
.vin-year-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0 0}
.vin-year-row input{width:88px;padding:6px 8px;border:1px solid var(--bd);border-radius:8px;font:inherit}
.vin-sum{margin:12px 0 8px;font-size:14px}
.vin-sum b{font-weight:800}
.vin-chart{margin:8px 0 14px;display:flex;flex-direction:column;gap:4px}
.vin-bar{display:grid;grid-template-columns:118px 1fr 28px;gap:8px;align-items:center;font-size:11px}
.vin-bar span.name{color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vin-bar .track{height:10px;background:#f0f0f0;border-radius:6px;overflow:hidden}
.vin-bar .fill{height:100%;background:var(--cu,#0A5BD3);border-radius:6px}
.vin-bar span.n{text-align:right;color:var(--mu);font-variant-numeric:tabular-nums}
.vin-group{margin:0 0 14px}
.vin-group h4{margin:0 0 6px;font-size:13px;color:var(--cu,#0A5BD3);text-transform:uppercase;letter-spacing:.03em}
.vin-oe-row{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}
.vin-oe{border:1px solid var(--bd);background:#f7f7f7;color:var(--tx,#0F1A2B);border-radius:8px;padding:6px 8px;font:700 12px ui-monospace,Menlo,Consolas,monospace;cursor:pointer;box-shadow:none}
.vin-oe:hover{border-color:var(--cu,#0A5BD3)}
.vin-maybe{opacity:.95;border:1px dashed var(--bd);border-radius:12px;padding:10px;background:#fafafa;margin:12px 0}
.vin-maybe h4{margin:0 0 4px;color:#8a6a00}
.vin-epc{display:flex;flex-direction:column;gap:6px;margin:10px 0 0}
.vin-epc a{font-size:13px;font-weight:700;color:var(--cu,#0A5BD3)}
.vin-epc small{display:block;font-weight:500;color:var(--mu);font-size:11px}
.vin-alt{margin:8px 0}
.vin-alt-head{display:flex;align-items:center;gap:8px;margin:0 0 8px}
.vin-alt-head button{border:1px solid var(--bd);background:#fff;color:var(--tx);border-radius:8px;padding:6px 10px;font:650 12px system-ui,sans-serif;cursor:pointer;box-shadow:none}
.vin-enter{display:flex;gap:8px;margin:0 0 12px}
.vin-enter input{flex:1;min-width:0;padding:8px 10px;border:1px solid var(--bd);border-radius:8px;font:inherit;text-transform:uppercase}
.vin-enter button{border:0;background:var(--cu,#0A5BD3);color:#fff;border-radius:8px;padding:8px 12px;font:700 13px system-ui,sans-serif;cursor:pointer}
.vin-alt-card{border:1px solid var(--bd);border-radius:12px;padding:10px;margin:0 0 8px;background:var(--card,#fff)}
.vin-alt-card .oe{font:700 14px ui-monospace,Menlo,Consolas,monospace}
.vin-alt-card .app{font-size:12px;margin:4px 0;white-space:pre-wrap}
.vin-alt-card .meta{font-size:11px;color:var(--mu)}
#vin-results[hidden],#vin-alt[hidden]{display:none}
#vin-diag{margin:10px 0 16px}
.vin-diag-h,.vin-list-h{margin:12px 0 6px;font-size:15px;color:var(--cu,#0A5BD3);font-weight:800}
.vin-diag-note{margin:0 0 8px;font-size:12px;color:var(--mu);line-height:1.4}
.vin-diag-note a{font-weight:700;color:var(--cu,#0A5BD3)}
#vin-sec.has-results > .home-lead,
#vin-sec.has-results > .vin-hint{display:none}
#vin-sec.has-results h2{margin-bottom:6px}
#vin-sec.has-results .home-row{margin:0 0 6px}
#vin-sec.has-results .home-msg{margin:0 0 6px;min-height:0}
.vin-card{margin:6px 0}
.vin-adjust{margin:8px 0 0}
.vin-adjust > summary{cursor:pointer;font:700 12px system-ui,sans-serif;color:var(--cu,#0A5BD3);list-style:none}
.vin-adjust > summary::-webkit-details-marker{display:none}
.vin-epc a{font-size:12px}
`;
    document.head.appendChild(s);
  }

  let STATE={ veh:null, exact:[], maybe:[], altOe:'' };

  function currentVeh(){ return STATE.veh; }

  function epcLinks(veh){
    const vin=veh&&veh.vin||'';
    const frame=veh&&(veh.frame|| (veh.chassis&&veh.chassis[0]) )||'';
    const mk=U(veh&&veh.make||'');
    const links=[];
    if(mk==='NISSAN' || mk==='INFINITI'){
      const href='https://catalogs.ssg.asia/nissan/?lang=en'+(vin?('&vin='+encodeURIComponent(vin)):'');
      links.push({href, title:'Nissan genuine catalogue (SSG)', blurb:'Exact OEM catalogue to confirm the OE. The VIN is added to the link — paste it if the box is empty. Opens in a new tab. We do not copy their data.'});
    } else if(mk==='LEXUS'){
      const q=vin?('&vin='+encodeURIComponent(vin)):(frame?('&frame='+encodeURIComponent(frame)):'');
      links.push({href:'https://catalogs.ssg.asia/lexus/?lang=en'+q, title:'Lexus genuine catalogue (SSG)', blurb:'Exact OEM catalogue to confirm the OE. Paste the number if the box is empty.'});
    } else {
      const q=vin?('&vin='+encodeURIComponent(vin)):(frame?('&frame='+encodeURIComponent(frame)):'');
      links.push({href:'https://catalogs.ssg.asia/toyota/?lang=en'+q, title:'Toyota genuine catalogue (SSG)', blurb:'Exact OEM catalogue to confirm the OE. Paste the number if the box is empty. We do not copy their data.'});
      if(mk && mk!=='TOYOTA'){
        // still offer Toyota only when make is Toyota; for unknown make offer Toyota + Nissan
        links.length=0;
        const q2=vin?('&vin='+encodeURIComponent(vin)):'';
        links.push({href:'https://catalogs.ssg.asia/toyota/?lang=en'+q2, title:'Toyota genuine catalogue (SSG)', blurb:'Opens the OEM catalogue. Paste the number if the box is empty. We do not copy their data.'});
        links.push({href:'https://catalogs.ssg.asia/nissan/?lang=en'+q2, title:'Nissan genuine catalogue (SSG)', blurb:'Opens the OEM catalogue. Paste the number if the box is empty. We do not copy their data.'});
      }
    }
    return links;
  }

  function finderRecs(){
    const d=root.EFP_FINDER_DATA || (root.efpFinderData) || null;
    if(d&&d.records) return d.records;
    // finder.js keeps DATA private; load from cache if needed
    if(root.__efpFinderRecs) return root.__efpFinderRecs;
    return null;
  }

  function catalogRows(){
    return (typeof ROWS!=='undefined' && ROWS && ROWS.length && ROWS[0]&&ROWS[0]._sku)? ROWS : (root.ROWS||[]);
  }

  function matchAll(veh){
    const exact=[], maybe=[];
    const recs=finderRecs()||[];
    recs.forEach(r=>{
      const text=[r.app,r.desc,r.pos,(r.oe||[]).join(' ')].join('\n');
      const bucket=classifyRecord(veh, text, extractYears(text), extractEngines(text), r.make, '');
      if(bucket==='drop') return;
      const item={src:'finder', rec:r, type:mapType(r.cat,r.desc), oes:r.oe||[], bucket};
      (bucket==='exact'?exact:maybe).push(item);
    });
    catalogRows().forEach(r=>{
      const apps=(r._apps||[]).map(a=>((a.make||'')+' '+(a.model||''))).join(' | ');
      const text=[r._desc, apps, r._cat].join('\n');
      const recYears=r._years||[];
      const recEng=r._eng||[];
      const recMake=(r._apps&&r._apps[0])?r._apps[0].make:'';
      const recModel=(r._apps||[]).map(a=>a.model).filter(Boolean).join(' ');
      const bucket=classifyRecord(veh, text, recYears.length?recYears:extractYears(text), recEng.length?recEng:extractEngines(text), recMake, recModel);
      if(bucket==='drop') return;
      const item={src:'catalog', rec:r, type:mapType(r._cat,r._desc), oes:[r._sku].concat((root.RAW&&RAW.xrefs&&RAW.xrefs[r._sku])||[]), bucket};
      (bucket==='exact'?exact:maybe).push(item);
    });
    return {exact, maybe};
  }

  function renderChart(items){
    const cc={};
    items.forEach(it=>{ cc[it.type]=(cc[it.type]||0)+1; });
    const keys=TYPE_ORDER.filter(k=>cc[k]);
    Object.keys(cc).forEach(k=>{ if(!keys.includes(k)) keys.push(k); });
    const max=Math.max(1,...keys.map(k=>cc[k]));
    return keys.map(k=>{
      const n=cc[k], w=Math.round(n/max*100);
      return `<div class="vin-bar"><span class="name">${esc(k)}</span><div class="track"><div class="fill" style="width:${w}%"></div></div><span class="n">${n}</span></div>`;
    }).join('');
  }

  function groupByType(items){
    const g={};
    items.forEach(it=>{ (g[it.type]=g[it.type]||[]).push(it); });
    const keys=TYPE_ORDER.filter(k=>g[k]).concat(Object.keys(g).filter(k=>!TYPE_ORDER.includes(k)));
    return keys.map(k=>({type:k, items:g[k]}));
  }

  function oeButtons(items){
    const seen=new Set();
    let html='<div class="vin-oe-row">';
    items.forEach(it=>{
      (it.oes||[]).forEach(oe=>{
        const k=compact(oe);
        if(!k||seen.has(k)) return;
        seen.add(k);
        html+=`<button type="button" class="vin-oe" data-oe="${esc(oe)}">${esc(oe)}</button>`;
      });
    });
    html+='</div>';
    return html;
  }

  function renderGroups(items, title){
    const groups=groupByType(items);
    let html='';
    groups.forEach(g=>{
      html+=`<div class="vin-group"><h4>${esc(g.type)} · ${g.items.length}</h4>${oeButtons(g.items)}`;
      // short application lines under OEs? keep compact — one line per unique app
      html+='</div>';
    });
    return html;
  }

  function confLabel(c){ return c==='high'?'Decoded': c==='medium'?'Check this':'Pick the model'; }

  function yearLabel(veh){
    if(veh.year!=null) return String(veh.year);
    if(veh.years&&veh.years.length) return veh.years[0]+(veh.years[1]?'–'+veh.years[1]:'–');
    return 'Year not known';
  }

  function renderCard(veh){
    const title=[veh.make, veh.model].filter(Boolean).join(' ')||'Vehicle not identified';
    const bits=[];
    if(veh.engines&&veh.engines.length) bits.push('Engine '+veh.engines.join(' / '));
    bits.push(yearLabel(veh)+(veh.yearUncertain?' (range — confirm)':''));
    if(veh.body) bits.push(veh.body);
    if(veh.drive) bits.push(veh.drive);
    if(veh.frame) bits.push('Frame '+veh.frame);
    else if(veh.chassis&&veh.chassis.length) bits.push('Chassis '+veh.chassis.join(', '));
    if(veh.vin) bits.push('VIN '+veh.vin);
    const models=(MODEL_CHIPS[veh.make]||[]).slice();
    if(veh.model && !models.includes(veh.model)) models.unshift(veh.model);
    const engs=(((ENGINE_CHIPS[veh.model]||[]).slice()));
    (veh.engines||[]).forEach(e=>{ if(!engs.includes(e)) engs.unshift(e); });
    const [yf,yt]=vehWindow(veh);
    let chips='';
    if(models.length){
      chips+=`<div class="vin-chips"><span class="lab">Model — correct this if the decode is wrong</span>`+
        models.map(m=>`<button type="button" class="vin-chip ${veh.model===m?'on':''}" data-vin-model="${esc(m)}">${esc(m)}</button>`).join('')+
        `</div>`;
    }
    if(engs.length){
      chips+=`<div class="vin-chips"><span class="lab">Engine</span>`+
        engs.map(e=>`<button type="button" class="vin-chip ${(veh.engines||[]).includes(e) && (veh.engines||[]).length===1?'on':((veh.engines||[]).includes(e)?'on':'')}" data-vin-eng="${esc(e)}">${esc(e)}</button>`).join('')+
        `<button type="button" class="vin-chip ${!(veh.engines||[]).length?'on':''}" data-vin-eng="">Any / not sure</button>`+
        `</div>`;
    }
    chips+=`<div class="vin-year-row"><span class="lab" style="flex:0 0 auto;font-size:10px;font-weight:700;color:var(--mu);text-transform:uppercase">Year</span>
      <input id="vin-year-from" type="number" min="1980" max="2035" inputmode="numeric" placeholder="From" value="${yf||''}" aria-label="Year from">
      <span>–</span>
      <input id="vin-year-to" type="number" min="1980" max="2035" inputmode="numeric" placeholder="To" value="${yt||''}" aria-label="Year to">
      <button type="button" class="vin-chip" id="vin-year-apply">Apply year</button>
    </div>`;
    const notes=esc((veh.notes&&veh.notes[0])||'');
    const epc=epcLinks(veh).map(l=>`<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.title)}</a><small>${esc(l.blurb)}</small>`).join('');
    const open = (STATE.keepAdjust || veh.confidence!=='high' || !veh.model) ? ' open' : '';
    return `<div class="vin-card" id="vin-card">
      <h3>${esc(title)} <span class="conf ${esc(veh.confidence||'low')}">${esc(confLabel(veh.confidence))}</span></h3>
      <p class="meta">${esc(bits.join(' · '))}</p>
      <details class="vin-adjust"${open}><summary>Correct model, engine or year</summary>${chips}</details>
      <p class="notes">${notes}</p>
      <div class="vin-epc">${epc}</div>
    </div>`;
  }


  const FINDER_TYP={
    'Shock absorbers':['shock absorber'],
    'Brake pads':['brake pad'],
    'Brake shoes':['brake shoe'],
    'Brake disc rotors':['brake disc'],
    'Suspension arms':['control arm','upper arm','lower arm'],
    'Ignition coils':['ignition coil'],
    'Water pumps':['water pump'],
    'Clutches':['clutch kit / disc','clutch (other)','clutch release bearing','flywheel'],
    'Filters':['oil filter (spin-on)','oil filter (cartridge)','air filter (panel)','cabin filter','fuel filter'],
    'Lubricants & Fluids':['engine oil','chemical / additive']
  };
  function itemText(it){
    if(it.src==='finder'){
      const r=it.rec||{};
      return [r.pos,r.desc,r.app,r.cat,r.make,(r.oe||[]).join(' ')].join(' \n ');
    }
    const r=it.rec||{};
    const apps=(r._apps||[]).map(a=>((a.make||'')+' '+(a.model||''))).join(' ');
    return [r._desc,r._cat,r._sub,apps,r._sku].join(' \n ');
  }
  function itemTyps(it){
    const text=itemText(it);
    const t=U(text);
    let typs;
    if(it.src==='catalog' && it.rec && it.rec._sub) typs=[it.rec._sub];
    else typs=(FINDER_TYP[it.rec && (it.rec.cat||it.rec._cat)] || FINDER_TYP[it.type] || []).slice();
    if(/STRUT/.test(t) && !typs.includes('strut')) typs=typs.concat(['strut']);
    if(/\bUPPER ARM\b|\bUPPER CONTROL\b/.test(t)) typs=typs.concat(['upper arm']);
    if(/\bLOWER ARM\b|\bLOWER CONTROL\b/.test(t)) typs=typs.concat(['lower arm']);
    if(/\bCABIN|POLLEN|HABITACLE/.test(t)) typs=typs.concat(['cabin filter']);
    else if(/\bAIR FILTER\b|\bAIR CLEANER\b/.test(t)) typs=typs.concat(['air filter (panel)']);
    else if(/\bFUEL FILTER\b/.test(t)) typs=typs.concat(['fuel filter']);
    else if(/\bOIL FILTER\b/.test(t)) typs=typs.concat(['oil filter (spin-on)','oil filter (cartridge)']);
    if(/\bCLUTCH COVER\b|\bPRESSURE PLATE\b/.test(t)) typs=typs.concat(['clutch kit / disc','clutch (other)']);
    if(/\bRELEASE BEARING\b|\bTHROW[ -]?OUT\b/.test(t)) typs=typs.concat(['clutch release bearing']);
    if(/\bFLYWHEEL\b/.test(t)) typs=typs.concat(['flywheel']);
    if(/\bSPARK PLUG\b/.test(t)) typs=typs.concat(['spark plug']);
    if(/\bGLOW PLUG\b/.test(t)) typs=typs.concat(['glow plug']);
    if(/\bBRAKE FLUID\b/.test(t)) typs=typs.concat(['chemical / additive','brake (other)']);
    if(/\bCOOLANT\b|\bANTIFREEZE\b/.test(t)) typs=typs.concat(['chemical / additive']);
    if(/\bENGINE OIL\b|\bMOTOR OIL\b/.test(t)) typs=typs.concat(['engine oil']);
    return [...new Set(typs)];
  }
  function itemAxle(it){
    if(it.src==='catalog' && it.rec && it.rec._armAxle && it.rec._armAxle!=='both') return it.rec._armAxle;
    const t=U(itemText(it));
    const front=/\bFRONT\b|\bFRT\b|\bFR\b/.test(t);
    const rear=/\bREAR\b|\bRR\b/.test(t);
    if(front && !rear) return 'front';
    if(rear && !front) return 'rear';
    const oes=itemOes(it).map(compact);
    if(oes.length && itemTyps(it).includes('shock absorber')){
      const f=oes.some(n=>/^(48510|48511|48515|48516)/.test(n));
      const r=oes.some(n=>/^(48520|48521|48525|48530|48531|48532)/.test(n));
      if(f && !r) return 'front';
      if(r && !f) return 'rear';
    }
    return '';
  }
  function itemSide(it){
    const t=U(itemText(it));
    const lh=/\b(LH|L\.?H\.?|LEFT|L\/H)\b/.test(t);
    const rh=/\b(RH|R\.?H\.?|RIGHT|R\/H)\b/.test(t);
    if(lh && !rh) return 'LH';
    if(rh && !lh) return 'RH';
    return '';
  }
  function itemFitsSpot(it, spot){
    const text=itemText(it);
    const typs=itemTyps(it);
    const typOk=spot.typ && spot.typ.length && typs.some(t=>spot.typ.includes(t));
    const kwOk=spot.kw && spot.kw.test(text);
    if(spot.kw){
      if(!kwOk) return false;
      if(spot.typ && spot.typ.length && !typOk) return false;
    } else if(spot.typ && spot.typ.length){
      if(!typOk) return false;
    } else {
      return false;
    }
    if(spot.must && !spot.must.test(text)) return false;
    if(spot.mustNot && spot.mustNot.test(text)) return false;
    const axle=itemAxle(it);
    if(spot.axle==='front' && axle==='rear') return false;
    if(spot.axle==='rear' && axle==='front') return false;
    const side=itemSide(it);
    if(spot.side==='LH' && side==='RH') return false;
    if(spot.side==='RH' && side==='LH') return false;
    return true;
  }
  function buildSpotMap(exact, maybe){
    const diags=(window.EFP_DIAGRAMS||[]).slice();
    const map={};
    diags.forEach(d=>d.spots.forEach(s=>{ map[s.id]={diag:d.id, title:d.title, spot:s, exact:[], maybe:[]}; }));
    exact.forEach(it=>{
      diags.forEach(d=>d.spots.forEach(s=>{ if(itemFitsSpot(it,s)) map[s.id].exact.push(it); }));
    });
    maybe.forEach(it=>{
      diags.forEach(d=>d.spots.forEach(s=>{ if(itemFitsSpot(it,s)) map[s.id].maybe.push(it); }));
    });
    return map;
  }
  function relevantDiagrams(spotMap){
    const order=['front-suspension','rear-suspension','brakes','cooling','ignition','clutch','service'];
    const titles={};
    (window.EFP_DIAGRAMS||[]).forEach(d=>titles[d.id]=d);
    const ids=order.filter(id=>{
      const d=titles[id]; if(!d) return false;
      return d.spots.some(s=>{
        const m=spotMap[s.id];
        return m && (m.exact.length||m.maybe.length);
      });
    });
    return ids.map(id=>titles[id]).filter(Boolean);
  }
  function itemOes(it){
    if(it.oes && it.oes.length) return it.oes.filter(Boolean);
    if(it.src==='finder') return (it.rec&&it.rec.oe)||[];
    if(it.src==='catalog' && it.rec) return [it.rec._sku].concat((root.RAW&&RAW.xrefs&&RAW.xrefs[it.rec._sku])||[]);
    return [];
  }
  function itemImg(it){
    /* efp-v44: spare parts -> line diagram; other products -> exact photo; else neutral placeholder */
    if(it.src==='finder' && it.rec){
      const g=(typeof root.efpPfDiag==='function')?root.efpPfDiag(it.rec.cat, it.rec.desc):null;
      return g?{f:g.f, k:g.none?'none':'diagram', alt:g.alt}:null;
    }
    const r=it.rec||{};
    const im=(r._dispImgs||r._imgs||[])[0];
    if(im&&im.f&&!/\/approx\//.test(im.f)) return {f:im.f, k:im.k||'', src:im.src||'', typ:im.typ||'', alt: (im.k==='diagram'?'Line diagram':(im.src||'Product photo'))};
    const ph=(typeof root.efpPlaceholderFor==='function')?root.efpPlaceholderFor(r):null;
    return ph?{f:ph[0], k:'none', alt:ph[1]}:null;
  }
  function itemBrand(it){
    if(it.src==='finder') return it.rec.origin || it.rec.make || '';
    return (it.rec && it.rec._brand) || it.brand || '';
  }

  function mountVinDiagram(spotMap){
    const root=$('vin-diag');
    if(!root || typeof window.efpRenderDiagram!=='function') return;
    const diags=relevantDiagrams(spotMap);
    if(!diags.length){
      root.innerHTML='<p class="vin-hint">No diagram positions matched the parts on file for this vehicle. The list below still shows every exact OE.</p>';
      return;
    }
    const veh=STATE.veh||{};
    const epc=epcLinks(veh)[0];
    const epcHtml=epc?`<a href="${esc(epc.href)}" target="_blank" rel="noopener">${esc(epc.title)}</a>`:'';
    root.innerHTML=`<h3 class="vin-diag-h">Parts diagram</h3>
      <p class="vin-diag-note">Generic diagram – confirm OE in the OEM catalogue. ${epcHtml} Pinch to zoom, drag to pan. Tap a code. Callouts in grey have no part on file for this vehicle.</p>
      <div class="diag-tabs"></div>
      <div class="diag-main">
        <div class="diag-canvas"></div>
        <div class="diag-list"></div>
      </div>`;
    const opts={
      root,
      diagrams: diags,
      keepLeg: true,
      spotState: id=>{
        const m=spotMap[id];
        return (m && m.exact.length)?'mapped':'grey';
      },
      renderHot: (d, hotId, spot)=> renderVinSheet(d, spot, spotMap)
    };
    STATE.spotMap=spotMap;
    STATE.vinDiags=diags;
    window.efpRenderDiagram(diags[0].id, null, opts);
  }

  function renderVinSheet(d, spot, spotMap){
    let sheet=$('vin-diag-sheet');
    if(!sheet){
      sheet=document.createElement('div');
      sheet.id='vin-diag-sheet';
      sheet.className='vin-diag-sheet';
      document.body.appendChild(sheet);
    }
    const m=(spotMap||STATE.spotMap||{})[spot.id]||{exact:[],maybe:[]};
    const veh=STATE.veh||{};
    const epc=epcLinks(veh)[0];
    const uniqueOes=[];
    const seenOe=new Set();
    m.exact.forEach(it=>{
      itemOes(it).forEach(oe=>{
        const k=compact(oe);
        if(!k||seenOe.has(k)) return;
        seenOe.add(k);
        uniqueOes.push(oe);
      });
    });
    const altSeen=new Set();
    const alts=[];
    uniqueOes.forEach(oe=>{
      alternativesFor(oe).forEach(row=>{
        const key=(row.src==='catalog'?'c:':'f:')+(row.src==='catalog'?row.rec._sku:row.rec.id);
        if(altSeen.has(key)) return;
        altSeen.add(key);
        alts.push(row);
      });
    });
    // Also include exact items themselves if they did not appear via OE cross-ref
    m.exact.forEach(it=>{
      const key=(it.src==='catalog'?'c:':'f:')+(it.src==='catalog'?(it.rec&&it.rec._sku): (it.rec&&it.rec.id));
      if(!key||altSeen.has(key)) return;
      altSeen.add(key);
      alts.push({src:it.src, rec:it.rec, oes:itemOes(it), brand:itemBrand(it), title:it.type|| (it.rec&&(it.rec.cat||it.rec._cat))||'', app: it.src==='finder'?(it.rec.app||''):(it.rec._desc||''), make:it.rec&&it.rec.make||''});
    });

    function altCard(row, fromMaybe){
      const r=row.rec||{};
      const img=itemImg(row);
      const imgTag=img?`<img src="${esc(img.f)}" alt="${esc(img.alt||'')}" width="72" height="72" style="object-fit:contain;background:#fff">`:`<span class="feat-ph" style="width:72px;height:72px;display:inline-block;background:#f7f7f7;border-radius:8px;border:1px solid #eee"></span>`;
      const approx='';
      const sku=row.src==='catalog'?r._sku:null;
      const priced = sku || null;
      const oeList=(row.oes||itemOes(row)).filter(Boolean);
      const oes=oeList.slice(0,3).join('  ·  ')+(oeList.length>3?('  ·  +'+ (oeList.length-3) +' more'):'');
      const brand=row.brand||itemBrand(row);
      const title=row.title||r.cat||r._cat||'';
      const app=row.app||r.app||r._desc||'';
      return `<div class="alt-item">
        ${imgTag}
        <div>
          <div class="oe" style="font:700 13px ui-monospace,Menlo,Consolas,monospace">${esc(oes)}</div>
          <div class="meta">${esc([title, brand, row.make].filter(Boolean).join(' · '))}</div>
          <div class="app" style="font-size:12px;margin:2px 0;white-space:pre-wrap">${esc(app)}</div>
          ${approx}
          ${priceBlock(priced||sku, row.src==='catalog'?r:null)}
        </div>
      </div>`;
    }

    let body='';
    body+=`<p class="vin-hint">Generic diagram – confirm OE in the OEM catalogue.${epc?` <a href="${esc(epc.href)}" target="_blank" rel="noopener">${esc(epc.title)}</a>`:''}</p>`;
    if(uniqueOes.length){
      body+=`<h4>OEM numbers for this vehicle · ${uniqueOes.length}</h4><div class="oe-row" style="max-height:56px;overflow:auto">${uniqueOes.map(oe=>`<button type="button" class="vin-oe" data-oe="${esc(oe)}">${esc(oe)}</button>`).join('')}</div>`;
    } else {
      body+=`<p class="vin-hint"><b>No part on file</b> for this position on this vehicle. No OE number is invented.</p>`;
    }
    if(alts.length){
      body+=`<h4>Alternatives</h4>`+alts.map(a=>altCard(a)).join('');
    }
    if(m.maybe.length){
      body+=`<h4 class="maybe">May fit, confirm</h4><p class="vin-hint">These mention the model but do not confirm engine or year for this position.</p>`+
        m.maybe.map(it=>altCard({src:it.src, rec:it.rec, oes:itemOes(it), brand:itemBrand(it), title:it.type, app:it.src==='finder'?(it.rec.app||''):(it.rec._desc||''), make:it.rec&&it.rec.make||''}, true)).join('');
    }
    sheet.hidden=false;
    sheet.innerHTML=`<div class="diag-sheet-bar">
      <span class="diag-qty">Qty ${esc(spot.qty==null?1:spot.qty)}</span>
      <span class="diag-code">${esc(spot.code)}</span>
      <span class="diag-name">${esc(spot.title)}${uniqueOes.length?'':' · No part on file'}</span>
      <button type="button" class="diag-x" aria-label="Close">×</button>
    </div>${body}`;
    const x=sheet.querySelector('.diag-x');
    if(x) x.onclick=()=>{ sheet.hidden=true; if(typeof window.efpClearDiagHot==='function') window.efpClearDiagHot(); };
    sheet.querySelectorAll('[data-oe]').forEach(b=>{
      b.addEventListener('click',()=>renderAlt(b.getAttribute('data-oe')));
    });
  }

  function renderResults(){
    const box=$('vin-results'); if(!box) return;
    const veh=STATE.veh;
    const sec=$('vin-sec');
    if(!veh||!veh.ok){ box.hidden=true; box.innerHTML=''; if(sec) sec.classList.remove('has-results'); return; }
    if(sec) sec.classList.add('has-results');
    if(!veh.model){
      box.hidden=false;
      box.innerHTML=renderCard(veh)+`<p class="vin-hint">The number was read, but the exact model is not known. Choose the model on the card — the app will not show every variant of the brand.</p>`;
      $('vin-alt').hidden=true;
      return;
    }
    const {exact, maybe}=STATE;
    const types=new Set(exact.map(i=>i.type));
    const sum=`<p class="vin-sum"><b>${exact.length}</b> part${exact.length===1?'':'s'} in <b>${types.size}</b> type${types.size===1?'':'s'} that match this vehicle.`+
      (maybe.length?` <span style="color:var(--mu)">${maybe.length} more in “May fit, confirm”.</span>`:'')+`</p>`;
    let listHtml='';
    if(exact.length) listHtml+=`<div class="vin-chart" aria-label="Parts by type">${renderChart(exact)}</div>`+renderGroups(exact);
    else listHtml+=`<p class="vin-hint">No Product Finder or catalogue lines match this exact vehicle. Try correcting the model, engine or year, or enter an OE number from the OEM catalogue.</p>`;
    if(maybe.length){
      listHtml+=`<div class="vin-maybe"><h4>May fit, confirm</h4><p class="vin-hint" style="margin:0 0 8px">These mention the model but do not state an engine or year (or only a broad name). They are not mixed into the exact list.</p>${renderGroups(maybe)}</div>`;
    }
    const html=renderCard(veh)+`<div id="vin-diag"></div><div class="vin-list-sec"><h3 class="vin-list-h">Parts list</h3>`+sum+listHtml+`</div>`;
    box.hidden=false;
    box.innerHTML=html;
    $('vin-alt').hidden=true;
    const sheet=$('vin-diag-sheet'); if(sheet) sheet.hidden=true;
    const spotMap=buildSpotMap(exact, maybe);
    STATE.spotMap=spotMap;
    mountVinDiagram(spotMap);
  }

  function priceBlock(sku, rec){
    const r = rec || (typeof window.efpFindPart==='function' ? window.efpFindPart(sku) : null);
    const p = r&&r._price ? r._price : (root.RAW&&RAW.prices&&RAW.prices[sku]);
    let priceHtml, availHtml;
    if(p&&p[0]!=null){
      const pk=(p[2]&&p[2]!=='Per unit')?` <span class="pk">· ${esc(p[2])}</span>`:'';
      const disc=p[3]?' <span class="disc">Discontinued</span>':'';
      priceHtml=`<div class="price"><span class="cur">AED</span> <b>${Number(p[0]).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</b> <small>incl. 5% VAT</small>${pk}${disc}</div>`;
    } else {
      priceHtml=`<div class="price none">Request price</div>`;
    }
    if(r&&typeof window.efpAvailText==='function'){
      const t=window.efpAvailText(r);
      const cls=t.startsWith('In stock')?'ok':(t==='Out of stock'?'out':'ask');
      availHtml=`<span class="stk ${cls}">${esc(t)}</span>`;
    } else if(p&&p.length>4&&p[4]!=null&&p[4]!==''){
      const n=+p[4];
      availHtml = n>0?`<span class="stk ok">In stock: ${n}</span>`: n===0?`<span class="stk out">Out of stock</span>`:`<span class="stk ask">Ask for availability</span>`;
    } else {
      availHtml=`<span class="stk ask">Ask for availability</span>`;
    }
    const cart = (typeof window.efpCartBtnHtml==='function' && sku) ? window.efpCartBtnHtml(sku) : '';
    return cart;
  }

  function alternativesFor(oeRaw){
    const want=compact(oeRaw);
    if(!want) return [];
    const out=[];
    const seen=new Set();
    (finderRecs()||[]).forEach(r=>{
      const oes=r.oe||[];
      if(!oes.some(o=>compact(o)===want)) return;
      const key='f:'+r.id;
      if(seen.has(key)) return; seen.add(key);
      out.push({src:'finder', rec:r, oes, brand:r.origin||r.make||'', title:r.cat, app:r.app, make:r.make});
    });
    const xrefs=(root.RAW&&RAW.xrefs)||{};
    catalogRows().forEach(r=>{
      const list=[r._sku].concat(xrefs[r._sku]||[]);
      if(!list.some(o=>compact(o)===want)) return;
      const key='c:'+r._sku;
      if(seen.has(key)) return; seen.add(key);
      out.push({src:'catalog', rec:r, oes:list, brand:r._brand, title:r._cat, app:(r._apps||[]).map(a=>[a.make,a.model].filter(Boolean).join(' ')).join(' · '), make:''});
    });
    return out;
  }

  function renderAlt(oe){
    const box=$('vin-alt'); if(!box) return;
    const rows=alternativesFor(oe);
    STATE.altOe=oe;
    $('vin-results').hidden=true;
    const sh=$('vin-diag-sheet'); if(sh) sh.hidden=true;
    box.hidden=false;
    let html=`<div class="vin-alt-head"><button type="button" id="vin-alt-back">Back to parts</button><h3 style="margin:0;font-size:16px">Alternatives for <span class="oe">${esc(oe)}</span></h3></div>
      <p class="vin-hint">Every Product Finder record and catalogue item that shares this OE (normalised, dashes ignored).</p>
      <form class="vin-enter" id="vin-enter-form"><input id="vin-enter-oe" maxlength="32" autocomplete="off" spellcheck="false" placeholder="Enter OE number" aria-label="Enter OE number" value="${esc(oe)}"><button type="submit">Find alternatives</button></form>`;
    if(!rows.length){
      html+=`<p class="vin-hint">No other lines in this app share that OE. You can still search the OEM catalogue to confirm it.</p>`;
    }
    rows.forEach(row=>{
      const r=row.rec;
      const sku = row.src==='catalog' ? r._sku : ((r.oe||[])[0]||'');
      const pricedSku = row.src==='catalog' ? r._sku : null;
      html+=`<div class="vin-alt-card">
        <div class="oe">${esc((row.oes||[]).join('  ·  '))}</div>
        <div class="meta">${esc([row.src==='finder'?'Product Finder':'Catalogue', row.title, row.brand, row.make].filter(Boolean).join(' · '))}</div>
        <div class="app">${esc(row.app||r._desc||'')}</div>
        ${priceBlock(pricedSku||sku, row.src==='catalog'?r:null)}
      </div>`;
    });
    const veh=STATE.veh;
    if(veh) html+=`<div class="vin-epc">${epcLinks(veh).map(l=>`<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.title)}</a>`).join('')}</div>`;
    box.innerHTML=html;
    box.scrollIntoView({block:'start'});
  }

  function applyVehicle(veh, opts){
    if(!(opts&&opts.silentHist) && !(opts&&opts.keepAdjust)) STATE.keepAdjust=false;
    STATE.veh=veh;
    if(veh&&veh.ok&&veh.model){
      const m=matchAll(veh);
      STATE.exact=m.exact; STATE.maybe=m.maybe;
    } else {
      STATE.exact=[]; STATE.maybe=[];
    }
    if($('vin_msg') && veh&&veh.ok){
      if(!veh.model) $('vin_msg').textContent='Make was read, but not the exact model. Choose it on the card — the list will not include other models of the brand.';
      else $('vin_msg').textContent='Showing parts for this vehicle only. Confirm fitment before sale.';
    }
    renderResults();
    if(!(opts&&opts.silentHist) && veh&&veh.ok && typeof window.efpHistAdd==='function'){
      window.efpHistAdd({q: veh.vin||veh.input||veh.frame, kind:'vin'});
    }
  }

  function reFilterFromChips(){
    const veh=STATE.veh; if(!veh) return;
    applyVehicle(veh, {silentHist:true});
  }

  async function runDecode(raw){
    const d=decodeInput(raw);
    const msg=$('vin_msg');
    if(!d.ok){ if(msg) msg.textContent=d.msg; STATE.veh=null; if($('vin-results')) $('vin-results').hidden=true; if($('vin-alt')) $('vin-alt').hidden=true; return d; }
    if($('vin_q')) $('vin_q').value = (d.vin||d.input||raw||'').toString().toUpperCase();
    applyVehicle(d);
    if(d.kind==='vin' && d.vin && navigator.onLine){
      try{
        const url='https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/'+encodeURIComponent(d.vin)+'?format=json';
        const res=await fetch(url, {mode:'cors'});
        if(res.ok){
          const js=await res.json();
          const row=js&&js.Results&&js.Results[0];
          const merged=applyNhtsa(d, row);
          if(merged!==d || (merged.notes&&merged.notes.length!==(d.notes||[]).length)) applyVehicle(merged, {silentHist:true});
        }
      }catch(e){ /* offline or blocked — local decode is enough */ }
    }
    return d;
  }

  function bind(){
    injectCss();
    const go=$('vin_go'), q=$('vin_q');
    if(go) go.onclick=function(){ runDecode(q&&q.value); };
    if(q){
      q.maxLength=32;
      q.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); runDecode(q.value); } });
    }
    const results=$('vin-results'), alt=$('vin-alt');
    if(results){
      results.addEventListener('click',e=>{
        const oe=e.target.closest('[data-oe]');
        if(oe){ e.preventDefault(); renderAlt(oe.getAttribute('data-oe')); return; }
        const md=e.target.closest('[data-vin-model]');
        if(md && STATE.veh){
          const name=md.getAttribute('data-vin-model');
          STATE.veh.model=name;
          STATE.veh.family = /PRADO/i.test(name)?'LAND CRUISER PRADO'
            : /LAND CRUISER 200/i.test(name)?'LAND CRUISER'
            : U(name);
          STATE.veh.series = /200/.test(name)?'200': /PRADO/i.test(name)?'PRADO': /Y62/.test(name)?'Y62': /Hiace/i.test(name)?'H200': /Camry/i.test(name)?'': STATE.veh.series;
          STATE.veh.confidence='medium';
          STATE.keepAdjust=true;
          STATE.veh.notes=(STATE.veh.notes||[]).concat(['Model set by you.'].filter(()=>true));
          reFilterFromChips();
          return;
        }
        const en=e.target.closest('[data-vin-eng]');
        if(en && STATE.veh){
          const v=en.getAttribute('data-vin-eng');
          STATE.veh.engines = v? [v] : [];
          STATE.keepAdjust=true;
          reFilterFromChips();
          return;
        }
        if(e.target.id==='vin-year-apply' && STATE.veh){
          const a=parseInt(($('vin-year-from')||{}).value,10);
          const b=parseInt(($('vin-year-to')||{}).value,10);
          const y1=isFinite(a)?a:null, y2=isFinite(b)?b:null;
          if(y1&&y2 && y1===y2){ STATE.veh.year=y1; STATE.veh.years=[y1,y2]; STATE.veh.yearUncertain=false; }
          else if(y1||y2){ STATE.veh.year=null; STATE.veh.years=[y1||y2, y2||y1]; STATE.veh.yearUncertain=true; }
          else { STATE.veh.year=null; STATE.veh.years=null; STATE.veh.yearUncertain=true; }
          STATE.keepAdjust=true;
          reFilterFromChips();
        }
      });
    }
    if(alt){
      alt.addEventListener('click',e=>{
        if(e.target.id==='vin-alt-back'){ e.preventDefault(); alt.hidden=true; $('vin-results').hidden=false; $('vin-results').scrollIntoView({block:'start'}); }
      });
      alt.addEventListener('submit',e=>{
        if(e.target.id!=='vin-enter-form') return;
        e.preventDefault();
        const v=(($('vin-enter-oe')||{}).value||'').trim();
        if(v) renderAlt(v);
      });
    }
  }

  function loadFinderThen(cb){
    if(finderRecs()){ cb(); return; }
    fetch('finder-data.json').then(r=>r.json()).then(d=>{
      root.__efpFinderRecs=d.records||[];
      root.EFP_FINDER_DATA=d;
      cb();
    }).catch(()=>cb());
  }

  root.efpRunVin=function(raw){
    root.efpCloseSheets && root.efpCloseSheets();
    if($('vin_q')) $('vin_q').value=String(raw||'').trim().toUpperCase();
    root.efpShowApp && root.efpShowApp('vin-sec');
    loadFinderThen(()=>runDecode(raw));
  };

  bind();
  loadFinderThen(()=>{});
  (function watchCatalog(){
    let last=0;
    setInterval(function(){
      const n=catalogRows().length;
      if(n && n!==last && STATE.veh && STATE.veh.model){
        last=n;
        const m=matchAll(STATE.veh);
        STATE.exact=m.exact; STATE.maybe=m.maybe;
        if($('vin-results') && !$('vin-results').hidden) renderResults();
      } else if(n) last=n;
    }, 400);
  })();
})(typeof window!=='undefined'?window:globalThis);
