function checkActivityDates(activity,previous,fair){
 const fields=['call','start','end'];
 if(previous&&fields.every(k=>(activity[k]||'')===(previous[k]||'')))return '';
 const times=fields.map(k=>activity[k]).filter(Boolean);
 if(!times.length)return '';
 if(!validDay(fair.firstDay)||!validDay(fair.lastDay))return 'Imposta prima le date della fiera in Budget e aree.';
 for(const time of times){
  if(typeof time!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?:\:[0-5]\d(?:\.\d+)?)?$/.test(time)||!validDay(time.slice(0,10))||time.slice(0,10)<fair.firstDay||time.slice(0,10)>fair.lastDay)return 'Convocazione, inizio e fine devono rientrare nei giorni della fiera: '+fair.firstDay.split('-').reverse().join('/')+' – '+fair.lastDay.split('-').reverse().join('/')+'.';
 }
 return '';
}
function pendingFee(g){return !g.plusOf&&g.status==='In trattativa'?(Number(g.fee)||Number(g.ask)||0):0}
function areaExtras(d){return d.areas.flatMap(area=>(area.costs||[]).map(cost=>({...cost,areaName:area.name})))}
function extraTotal(d){return areaExtras(d).reduce((n,c)=>n+Math.round(100*c.amount),0)/100}
function clearTripLinks(guests,removed){
 if(!removed.length)return;
 const ids=new Set(removed);
 for(const guest of guests)for(const day of guest.days||[])for(const item of day.items||[])if(ids.has(item.tripId))delete item.tripId;
}
function areaBudgets(fairData){
 const cents=n=>Math.round((Number(n)||0)*100);
 const buckets=new Map([...fairData.areas.map(a=>[a.id,{amount:cents(a.amount)}]),['',{amount:0}]]);
 for(const x of buckets.values())Object.assign(x,{confirmed:0,pending:0,refunds:0,travel:0});
 const guests=new Map(fairData.guests.map(g=>[g.id,g]));
 function areaOf(g){return buckets.get(g?.area)||buckets.get('')}
 for(const g of guests.values()){
  if(g.status==='Rinunciato')continue;
  const x=areaOf(g);
  if(!g.plusOf){if(g.status==='Confermato')x.confirmed+=cents(g.fee);else x.pending+=cents(pendingFee(g))}
  x.refunds+=cents(totalRefund(g));
 }
 for(const trip of fairData.trips){
  const cost=cents(trip.cost),ids=[...new Set(trip.guests||[])].sort();
  if(!ids.length){buckets.get('').travel+=cost;continue}
  const share=Math.floor(cost/ids.length),remainder=cost-share*ids.length;
  ids.forEach((id,i)=>areaOf(guests.get(id)).travel+=share+(i<remainder?1:0));
 }
 return buckets;
}
function areaCard(area,x){
 const afterFees=x.amount-x.confirmed-x.pending,costs=area.costs||[],activity=costs.filter(c=>c.kind==='Attività').reduce((n,c)=>n+Math.round(100*c.amount),0),management=costs.filter(c=>c.kind==='Gestione').reduce((n,c)=>n+Math.round(100*c.amount),0),remaining=afterFees-activity-management;
 const metrics=[
 ['Budget assegnato',x.amount,'#365476'],['Cachet confermati',x.confirmed,'#405da4'],
 ['Cachet in trattativa',x.pending,'#846327'],['Residuo dopo i soli cachet',afterFees,'#267869'],
 ['Rimborsi spesa previsti',x.refunds,'#a55a12','refund'],['Prenotazioni a carico della fiera',x.travel,'#76599e','external'],
 ['Costi attività',activity,'#35647a'],['Costi di gestione',management,'#735d41'],[remaining<0?'Sforamento previsto dell’area':'Disponibile previsto dell’area',remaining,'#1c7666','balance']
 ];
 const tiles=metrics.map(([label,value,color,style])=>{
 const fraction=x.amount>0?Math.abs(value)/x.amount:null;
 const note=['refund','external'].includes(style)?'Solo nel totale spese':fraction===null?'Budget non assegnato':new Intl.NumberFormat('it-IT',{style:'percent',maximumFractionDigits:1}).format(fraction)+(value<0?' oltre il budget':' del budget');
 return '<div class="area-metric '+(style||'')+(value<0?' deficit':'')+'"><span>'+label+'</span><strong>'+money(value/100)+'</strong><small>'+note+'</small></div>';
 }).join('');
 const base=[['Cachet confermati',x.confirmed/100,'#445bb0'],['In trattativa',x.pending/100,'#dfa440'],['Attività',activity/100,'#397e92'],['Gestione',management/100,'#8e6545']];
 const spending=[...base,['Prenotazioni a carico della fiera',x.travel/100,'#9372bc'],['Rimborsi previsti',x.refunds/100,'#c56833']];
 return '<section class="area-budget-card"><div class="bar"><h3>'+H(area.name)+'</h3>'+(edit()?button('Modifica area','edit','areas:'+area.id):'')+'</div><div class="area-charts"><section><h4>Budget dell’area</h4>'+donut(base,remaining/100)+'</section><section><h4>Spese totali previste</h4>'+donut(spending,null)+'</section></div><div class="area-metrics">'+tiles+'</div><p>Budget '+money(x.amount/100)+' − cachet confermati '+money(x.confirmed/100)+' − trattative '+money(x.pending/100)+' − attività '+money(activity/100)+' − gestione '+money(management/100)+' = <strong>'+money(remaining/100)+'</strong></p>'+block('Voci del preventivo',costs.map(c=>row(c.name,c.kind+' · '+money(c.amount),edit()?button('Modifica','area-cost',area.id+'|'+c.id)+button('Elimina','remove-cost',area.id+'|'+c.id):'')).join('')||no('Nessuna voce di attività o gestione.'),edit()?button('Aggiungi costo','area-cost',area.id):'')+'</section>';
}
function financials(d){
 const guests=d.guests.filter(g=>g.status!=='Rinunciato'),areas=new Map();
 let fees=0,refunds=0,pending=0;
 for(const g of guests){pending+=pendingFee(g);if(g.status==='Confermato'&&!g.plusOf)fees+=Number(g.fee)||0;
 const area=d.areas.find(x=>x.id===g.area)?.name||'Senza area';
 let subtotal=Number(g.refund)||0;for(const p of g.days||[])for(const n of p.items||[])if(n.mode==='Rimborso ospite')subtotal+=Number(n.amount)||0;
 areas.set(area,(areas.get(area)||0)+subtotal);refunds+=subtotal}
 const travel=d.trips.reduce((n,t)=>n+(Number(t.cost)||0),0),budget=Number(d.budget)||0;
 const extras=extraTotal(d);return {budget,fees,pending,refunds,travel,extras,left:budget-fees-pending-refunds-travel-extras,areas:[...areas]};
}
function donut(entries,left){
 const slices=(left===null?entries:[...entries,['Disponibile',Math.max(0,left),'#309079']]).filter(x=>x[1]>0);
 const total=slices.reduce((n,x)=>n+x[1],0);let stop=0;
 const colors=slices.map(([,value,color])=>{const start=stop;stop+=value/total*100;return color+' '+start+'% '+stop+'%'}).join(',');
 const legend=slices.map(([label,value,color])=>'<div class="budget-key"><i style="background:'+color+'"></i><span>'+H(label)+'</span><b>'+money(value)+'</b></div>').join('');
 return '<div class="budget-wheel"><div aria-hidden="true" class="budget-ring" style="background:'+(colors?'conic-gradient('+colors+')':'#e4e9ef')+'"><div>'+(left===null?'Totale previsto':left<0?'Sforamento':'Disponibile')+'<strong>'+money(left===null?total:Math.abs(left))+'</strong></div></div><div>'+legend+(left<0?'<p>Sforamento · <b>'+money(-left)+'</b></p>':'')+'</div></div>';
}
function budgetChart(v){return donut([['Cachet confermati',v.fees,'#445bb0'],['In trattativa',v.pending||0,'#dfa440'],['Rimborsi',v.refunds,'#c56833'],['Prenotazioni a carico della fiera',v.travel,'#9372bc'],['Attività e gestione',v.extras||0,'#397e92']],v.left)+'<strong>Rimborsi per area</strong>'+ (v.areas.length?v.areas.map(([area,n])=>'<div>'+H(area)+' · '+money(n)+'</div>').join(''):'<p>Nessun rimborso previsto.</p>')}
function validDay(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s}
function shiftDay(s,n){const dt=new Date(s+'T00:00:00Z');dt.setUTCDate(dt.getUTCDate()+n);return dt.toISOString().slice(0,10)}
function fairWindow(d){if(!validDay(d.firstDay)||!validDay(d.lastDay)||d.lastDay<d.firstDay)return null;const weekday=s=>(new Date(s+'T00:00:00Z').getUTCDay()+6)%7;return [shiftDay(d.firstDay,-weekday(d.firstDay)),shiftDay(d.lastDay,13-weekday(d.lastDay))]}
// Standalone PDF 1.4 writer. All document offsets below are byte offsets.
(() => {
  "use strict";
  const W = 842, H = 595, L = 55, R = 787;
  const blue = "0.145 0.305 0.60", gold = "0.96 0.66 0.035";
  const ink = "0.075 0.12 0.20", muted = "0.29 0.35 0.43";
  const pale = "0.92 0.95 0.99", rule = "0.82 0.86 0.91";
  const cp1252 = { "€":128, "‚":130, "ƒ":131, "„":132, "…":133, "†":134,
    "‡":135, "ˆ":136, "‰":137, "Š":138, "‹":139, "Œ":140, "Ž":142,
    "‘":145, "’":146, "“":147, "”":148, "•":149, "–":150, "—":151,
    "˜":152, "™":153, "š":154, "›":155, "œ":156, "ž":158, "Ÿ":159 };
  function hex(value) {
    let result = "";
    for (const char of String(value).normalize("NFC")) {
      const code = cp1252[char] ?? char.codePointAt(0);
      result += (code > 255 || code < 32 ? 63 : code).toString(16).padStart(2, "0");
    }
    return "<" + result + ">";
  }
  // Use browser font metrics when available. The fallback is intentionally conservative.
  let context;
  function width(text, size, bold) {
    if (context === undefined) context = globalThis.document?.createElement("canvas").getContext("2d") || null;
    if (context) {
      context.font = (bold ? "bold " : "") + size + "px Arial";
      return context.measureText(text).width * 1.03;
    }
    return Array.from(text).reduce((sum, c) => sum + (/[MW@%]/.test(c) ? .95 : /[il.,' ]/.test(c) ? .30 : .65), 0) * size;
  }
  function wrap(value, maxWidth, size, bold = false) {
    const lines = [];
    for (const paragraph of String(value ?? "").replaceAll("\r", "").split("\n")) {
      let line = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        const joined = line ? line + " " + word : word;
        if (width(joined, size, bold) <= maxWidth) { line = joined; continue; }
        if (line) lines.push(line);
        line = "";
        for (const ch of word) {
          if (line && width(line + ch, size, bold) > maxWidth) { lines.push(line); line = ""; }
          line += ch;
        }
      }
      lines.push(line);
    }
    return lines;
  }
  function abbreviated(value, maxWidth, size, bold) {
    let phrase = String(value).replace(/\s+/g, " ").trim();
    if (width(phrase, size, bold) <= maxWidth) return phrase;
    phrase = wrap(phrase, maxWidth - size * 2, size, bold)[0];
    return phrase + "…";
  }
  function text(page, value, x, y, size, bold = false, color = ink) {
    page.ops.push("BT " + color + " rg /" + (bold ? "F2 " : "F1 ") + size + " Tf 1 0 0 1 " + x + " " + (H-y) + " Tm " + hex(value) + " Tj ET");
  }
  function box(page, x, y, w, h, color) {
    page.ops.push(color + " rg " + x + " " + (H-y-h) + " " + w + " " + h + " re f");
  }
  function link(page, x, top, w, h, target) {
    page.links.push({rect:[x,H-top-h,x+w,H-top],target});
  }
  function pageFactory() { return {ops:[], links:[]}; }
  function runningHeader(page, title) {
    box(page,L,33,23,4,gold);
    text(page, "C3 AGENCY   /   " + abbreviated(title.toUpperCase(), 560, 9, true), L+34,39,9,true,blue);
    box(page,L,53,R-L,1,rule);
  }
  function footer(page, index, pages,personal=false) {
    box(page,L,541,R-L,1,rule);
    text(page,personal?"AGENDA":"INDICE",L,562,9,true,blue);
    link(page,L-4,546,60,24,pages[personal?0:1]);
    if (index>0) {
      text(page,"Precedente",L+83,562,9,false,muted);
      link(page,L+78,546,71,24,pages[index-1]);
    }
    if (index<pages.length-1) {
      text(page,"Successiva",L+164,562,9,false,muted);
      link(page,L+159,546,75,24,pages[index+1]);
    }
    text(page,"C3 AGENCY",R-140,562,9,true,blue);
    text(page,String(index+1).padStart(2,"0"),R-20,562,10,true,ink);
  }
  let logoCache;
  async function getLogo() {
    if (!logoCache) logoCache = (async () => {
      const response = await fetch("/brand.jpg");
      if (!response.ok) throw new Error("Logo C3 non disponibile per il PDF.");
      const bytes = new Uint8Array(await response.arrayBuffer());
      const view = new DataView(bytes.buffer);
      for (let i=2;i+9<bytes.length;) {
        if (bytes[i]!==255) break;
        const marker=bytes[i+1];
        if ([192,193,194].includes(marker)) return {bytes,h:view.getUint16(i+5),w:view.getUint16(i+7)};
        i+=2+view.getUint16(i+2);
      }
      throw new Error("Formato del logo C3 non valido.");
    })().catch(error => { logoCache = null; throw error; });
    return logoCache;
  }
  function sectionPages(section, number, docTitle) {
    const pages = [];
    let page, y;
    const start = () => {
      page=pageFactory(); pages.push(page); runningHeader(page,docTitle);
      text(page,"SEZIONE " + String(number).padStart(2,"0") + (pages.length>1 ? "  /  SEGUE" : ""),L,82,10,true,blue);
      text(page,abbreviated(section.title,R-L,29,true),L,124,29,true);
      box(page,L,142,R-L,2,blue);
      y=161;
    };
    start();
    for (const row of section.rows) {
      if(row.heading){if(y+83>525)start();box(page,L,y,R-L,28,pale);text(page,row.title,L+9,y+19,15,true,blue);y+=36;continue}
      const titles=wrap(row.title,222,14,true);
      const details=wrap(row.detail,464,13);
      let cursor=0;
      const count=Math.max(titles.length, details.length);
      if(y + Math.min(count,3)*18+27 > 525) start();
      while(cursor<count) {
        const space=Math.floor((525-y-20)/18);
        if(space<1) {start();continue;}
        const n=Math.min(space,count-cursor);
        for(let i=0;i<n;i++) {
          const current=cursor+i;
          if(titles[current]) text(page,titles[current],L,y+14+i*18,14,true,blue);
          if(details[current]) text(page,details[current],L+251,y+14+i*18,13);
        }
        y+=n*18+15;
        cursor+=n;
        if(cursor<count) start();
        else {box(page,L,y,R-L,.7,rule);y+=12;}
      }
    }
    if(!section.rows.length) text(page,"Nessuna voce inserita.",L,y+15,13,false,muted);
    return pages;
  }
  function buildFile(pages,logo,docTitle) {
    const enc=new TextEncoder(), objects=[null], pageIds=new Map();
    const reserve=()=>{objects.push(null);return objects.length-1;};
    const add=(...parts)=>{const id=reserve();objects[id]=parts;return id;};
    const root=reserve(), pagesTree=reserve();
    const fontA=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const fontB=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const logoId=add("<< /Type /XObject /Subtype /Image /Width "+logo.w+" /Height "+logo.h+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+logo.bytes.length+" >>\nstream\n", logo.bytes,"\nendstream");
    for(const page of pages) pageIds.set(page,reserve());
    for(const page of pages) {
      const stream=page.ops.join("\n");
      const contents=add("<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream");
      const annotations=page.links.map(a=>add("<< /Type /Annot /Subtype /Link /Rect ["+a.rect.join(" ")+"] /Border [0 0 0] /Dest ["+pageIds.get(a.target)+" 0 R /Fit] >>")+" 0 R");
      objects[pageIds.get(page)]=["<< /Type /Page /Parent "+pagesTree+" 0 R /MediaBox [0 0 "+W+" "+H+"] /Resources << /Font << /F1 "+fontA+" 0 R /F2 "+fontB+" 0 R >> /XObject << /Logo "+logoId+" 0 R >> >> /Contents "+contents+" 0 R /Annots ["+annotations.join(" ")+"] >>"];
    }
    objects[root]=["<< /Type /Catalog /Pages "+pagesTree+" 0 R >>"];
    objects[pagesTree]=["<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map(p=>pageIds.get(p)+" 0 R").join(" ")+"] >>"];
    const info=add("<< /Title "+hex(docTitle)+" /Author (C3 Agency) >>");
    const chunks=[], offsets=[0]; let length=0;
    const append=part=>{const bytes=typeof part==="string"?enc.encode(part):part;chunks.push(bytes);length+=bytes.length;};
    append("%PDF-1.4\n");
    for(let i=1;i<objects.length;i++){
      offsets.push(length);append(i+" 0 obj\n");objects[i].forEach(append);append("\nendobj\n");
    }
    const xref=length;
    append("xref\n0 "+objects.length+"\n0000000000 65535 f \n");
    offsets.slice(1).forEach(n=>append(String(n).padStart(10,"0")+" 00000 n \n"));
    append("trailer\n<< /Size "+objects.length+" /Root "+root+" 0 R /Info "+info+" 0 R >>\nstartxref\n"+xref+"\n%%EOF");
    return new Blob(chunks,{type:"application/pdf"});
  }
  globalThis.makePdf=async function makePdf(title,subtitle,sections,personal=false) {
    const docTitle=String(title||"Direzione ospiti");
    const data=sections.map(s=>({title:String(s.title||"Dettagli"),rows:Array.isArray(s.rows)?s.rows:[]}));
    const logo=await getLogo();
    if(personal){
      const pages=data.flatMap((section,i)=>sectionPages(section,i+1,docTitle+' · '+subtitle));
      pages.forEach((p,i)=>footer(p,i,pages,true));
      return buildFile(pages,logo,docTitle);
    }
    const cover=pageFactory(), logoW=175, logoH=logo.h/logo.w*logoW;
    cover.ops.push("q "+logoW+" 0 0 "+logoH+" "+(L-19)+" "+(H-25-logoH)+" cm /Logo Do Q");
    box(cover,L,148,38,5,gold);
    text(cover,"DIREZIONE OSPITI",L,184,13,true,blue);
    const titleLines=wrap(docTitle,R-L,47,true);
    titleLines.slice(0,3).forEach((line,i)=>text(cover,i===2&&titleLines.length>3?abbreviated(titleLines.slice(2).join(" "),R-L,47,true):line,L,248+i*54,47,true,blue));
    const subtitleTop=275+Math.min(3,titleLines.length)*54;
    wrap(subtitle,R-L,17).slice(0,4).forEach((line,i)=>text(cover,line,L,subtitleTop+i*23,17,false,muted));
    text(cover,"CREATE. COMMUNICATE. COLLABORATE.",L,501,10,true,blue);
    const groups=data.map((s,i)=>sectionPages(s,i+1,docTitle));
    const indexes=[];
    for(let start=0; start<Math.max(1,data.length); start+=7) {
      const p=pageFactory(); indexes.push(p);runningHeader(p,docTitle);
      text(p,"GUIDA ALLA NAVIGAZIONE",L,84,10,true,blue);
      text(p,"Indice",L,127,33,true);
      data.slice(start,start+7).forEach((section,j)=>{
        const y=151+j*51;
        box(p,L,y,R-L,42,pale);
        text(p,String(start+j+1).padStart(2,"0"),L+14,y+26,13,true,blue);
        text(p,abbreviated(section.title,R-L-100,16,true),L+61,y+27,16,true,ink);
        text(p,"›",R-28,y+27,17,true,blue);
        link(p,L,y,R-L,42,groups[start+j][0]);
      });
    }
    const pages=[cover,...indexes,...groups.flat()];
    pages.forEach((p,i)=>footer(p,i,pages));
    return buildFile(pages,logo,docTitle);
  };
})();

;
async function zip(files){
 const chunks=[],central=[];let offset=0;
 function header(n){const data=new Uint8Array(n),view=new DataView(data.buffer);return {data,u16:(o,v)=>view.setUint16(o,v,true),u32:(o,v)=>view.setUint32(o,v,true)}}
 for(const f of files){const name=new TextEncoder().encode(f.name),bytes=new Uint8Array(await f.blob.arrayBuffer());let crc=-1;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}crc=(crc^-1)>>>0;
 const h=header(30);h.u32(0,0x04034b50);h.u16(4,20);h.u16(6,2048);h.u32(14,crc);h.u32(18,bytes.length);h.u32(22,bytes.length);h.u16(26,name.length);
 const c=header(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,2048);c.u32(16,crc);c.u32(20,bytes.length);c.u32(24,bytes.length);c.u16(28,name.length);c.u32(42,offset);
 chunks.push(h.data,name,bytes);central.push(c.data,name);offset+=30+name.length+bytes.length}
 const end=header(22);end.u32(0,0x06054b50);end.u16(8,files.length);end.u16(10,files.length);end.u32(12,central.reduce((a,b)=>a+b.length,0));end.u32(16,offset);return new Blob([...chunks,...central,end.data],{type:'application/zip'})}

;
const shuttleWindow=45;
const placeKey=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
function shuttleInputs(){
 const rows=d.trips.filter(t=>t.kind==='Transfer').map(t=>({...t,key:'trip/'+t.id,original:t}));
 for(const guest of active())for(const plan of dailyPlans(guest))plan.items.forEach((n,index)=>{
 if(n.kind!=='Transfer')return;
 const [origin,destination]=String(n.route||'').split(' → ');
 const resolve=(label,exact)=>exact?.trim()||(label==='Fiera'?'Fiera':'');
 const from=resolve(origin,n.from),to=resolve(destination,n.to);
 const linked=d.trips.find(t=>t.id===n.tripId&&t.kind==='Transfer'&&t.guests.includes(guest.id)&&t.start?.slice(0,10)===plan.day&&placeKey(t.from)===placeKey(from)&&placeKey(t.to)===placeKey(to));
 if(linked)return;
 rows.push({key:'need/'+guest.id+'/'+plan.day+'/'+index,guest:guest.id,day:plan.day,index,from,to,start:n.time?plan.day+'T'+n.time:'',route:n.route,name:guest.name,guests:[guest.id],detail:n.note})});
 return rows
}
function shuttleMatches(rows){
 const ready=rows.filter(x=>x.start&&x.from&&x.to).sort((a,b)=>a.start.localeCompare(b.start)),groups=[];
 for(const [i,x] of ready.entries()){
 const same=ready.slice(i).filter(y=>x.start.slice(0,10)===y.start.slice(0,10)&&placeKey(x.from)===placeKey(y.from)&&placeKey(x.to)===placeKey(y.to)&&(new Date(y.start)-new Date(x.start))<=shuttleWindow*60000);
 if(same.length>1&&!groups.some(g=>same.every(y=>g.includes(y))))groups.push(same)
 }return groups
}
function shuttleBoard(){
 const rows=shuttleInputs(),groups=shuttleMatches(rows),unmatched=rows.filter(x=>!x.original&&!groups.some(g=>g.includes(x)));
 return block('Navette da coordinare','<p class="muted">Stesso giorno, stessa partenza e destinazione, entro '+shuttleWindow+' minuti. Controlla la proposta prima di unire le corse.</p>'+groups.map((g,i)=>row(g[0].from+' → '+g[0].to,date(g[0].start)+' – '+g.at(-1).start.slice(11)+' · '+names([...new Set(g.flatMap(x=>x.guests))]),button('Verifica e accorpa','shuttle',String(i),'primary'))).join('')+(groups.length?'':no('Nessuna coincidenza tra le tratte complete.'))+unmatched.map(x=>row(x.name+' · '+(x.route||'Transfer'),[date(x.start||x.day),x.from||'Partenza da precisare',x.to||'Destinazione da precisare',x.start?'':'Orario da precisare'].filter(Boolean).join(' · '),button('Apri giornata','day',x.guest+'|'+x.day))).join(''))
}
function shuttleClashes(selected,start,end,passengers){
 const taken=new Set(selected.map(x=>x.original?.id).filter(Boolean));
 const clashes=[];
 const check=(a,b,title,ids)=>{if(!a||!intersects(passengers,ids||[]))return;const overlaps=b?start<b&&a<end:start<=a&&a<end;if(overlaps)clashes.push(title+' · '+names((ids||[]).filter(id=>passengers.includes(id))))};
 for(const a of d.activities)check(a.call||a.start,a.end,a.name,a.guests);
 for(const t of d.trips)if(!taken.has(t.id)&&t.kind!=='Hotel')check(t.start,t.end,t.name,t.guests);
 return clashes
}
function shuttleEditor(index){
 const group=shuttleMatches(shuttleInputs())[index];if(!group)return;
 const first=group[0],prior=group.filter(x=>x.original);
 const input=(key,label,type,value,extra='')=>'<label>'+H(label)+'<input name="'+key+'" type="'+type+'" value="'+H(value)+'" '+extra+' required></label>';
 form.innerHTML='<h2>Unisci in una navetta</h2><strong>'+H(first.from)+' → '+H(first.to)+'</strong><div>'+group.map((x,i)=>'<label class="guest-check"><input name="ride" type="checkbox" checked value="'+i+'"><span>'+H(x.start.slice(11)+' · '+names(x.guests)+' · '+(x.original?x.name:'Richiesta giornaliera'))+'</span></label>').join('')+'</div>'+input('departure','Partenza concordata','datetime-local',prior[0]?.start||group.at(-1).start)+input('arrival','Arrivo previsto','datetime-local',prior[0]?.end||'')+input('seats','Posti passeggeri del mezzo','number',prior[0]?.capacity||'','min="1" step="1"')+input('price','Costo complessivo della corsa (€)','number',prior.length===1?prior[0].cost||0:prior.length?'':0,'min="0" step=".01"')+'<label>Indicazioni per i passeggeri<textarea name="instructions"></textarea></label><p class="muted">Le corse selezionate confluiranno in una sola prenotazione e in un unico costo. Controlla eventuali prenotazioni già effettuate con il vettore.</p><div id="ride-status" aria-live="polite"></div><div id="msg" role="alert"></div><div class="actions"><button type="submit" class="primary">Conferma navetta unica</button><button type="button" id="cancel">Annulla</button></div>';
 const el=form.elements;el.instructions.value=[...new Set(group.map(x=>x.detail).filter(Boolean))].join('\n');
 function review(){const selected=[...form.querySelectorAll('[name=ride]:checked')].map(e=>group[Number(e.value)]),passengers=[...new Set(selected.flatMap(x=>x.guests))],start=el.departure.value,end=el.arrival.value;
 const errors=[];
 if(selected.length<2)errors.push('Seleziona almeno due voci.');
 if(!passengers.length)errors.push('Assegna almeno un passeggero.');
 if(start?.slice(0,10)!==first.start.slice(0,10)||!end||end<=start)errors.push('Verifica giorno, partenza e arrivo.');
 if(selected.some(x=>Math.abs(new Date(x.start)-new Date(start))>shuttleWindow*60000))errors.push('La partenza supera la finestra di 45 minuti di almeno una richiesta.');
 if(!Number.isInteger(Number(el.seats.value))||Number(el.seats.value)<passengers.length)errors.push('Servono almeno '+passengers.length+' posti passeggeri.');
 if(start&&end)errors.push(...shuttleClashes(selected,start,end,passengers).map(s=>'Impegno sovrapposto · '+s));
 form.querySelector('#ride-status').textContent=passengers.length+' passeggeri · '+(errors.join(' / ')||'Orari e posti compatibili con gli impegni registrati.');
 return {selected,passengers,start,end,errors}}
 form.oninput=review;review();$('#cancel').onclick=()=>modal.close();
 form.onsubmit=async ev=>{ev.preventDefault();const {selected,passengers,start,end,errors}=review();if(errors.length)return;
 const btn=form.querySelector('[type=submit]');btn.disabled=true;
 try{const next=structuredClone(d),old=selected.filter(x=>x.original),ids=new Set(old.map(x=>x.id)),id=old[0]?.id||crypto.randomUUID();
 const t={...(old[0]?.original||{}),id,kind:'Transfer',name:'Navetta '+first.from+' → '+first.to,from:first.from,to:first.to,start,end,capacity:Number(el.seats.value),cost:Number(el.price.value),detail:el.instructions.value.trim(),guests:passengers};
 next.trips=next.trips.filter(v=>!ids.has(v.id));next.trips.push(t);
 for(const g of next.guests)for(const p of g.days||[])for(const n of p.items)if(ids.has(n.tripId))n.tripId=id;
 for(const x of selected.filter(x=>!x.original))next.guests.find(g=>g.id===x.guest).days.find(p=>p.day===x.day).items[x.index].tripId=id;
 await save(next);modal.close()}catch(e){$('#msg').textContent=e.message}finally{btn.disabled=false}}
 modal.addEventListener('close',()=>{form.oninput=null},{once:true});modal.showModal()
}

;
function guestPicker(field,selected){
 const rows=field.options.map(([id,name])=>'<label class="guest-check"><input type="checkbox" name="'+field.key+'" value="'+H(id)+'" '+(selected.includes(id)?'checked':'')+'><span>'+H(name)+'</span></label>').join('');
 return '<fieldset class="guest-picker"><legend>'+H(field.label)+'</legend>'+(rows?'<input type="search" class="guest-search" placeholder="Cerca per nome" aria-label="Cerca ospite"><div class="guest-list">'+rows+'</div><small class="selection-count" aria-live="polite"></small>':'<p>Aggiungi i nominativi nella sezione Ospiti.</p>')+'</fieldset>'
}
function activatePickers(){for(const box of form.querySelectorAll('.guest-picker')){const search=box.querySelector('.guest-search');if(!search)continue;
 const refresh=()=>{const term=search.value.toLocaleLowerCase('it').trim();for(const lab of box.querySelectorAll('.guest-check'))lab.hidden=!lab.textContent.toLocaleLowerCase('it').includes(term);const n=box.querySelectorAll('input:checked').length;box.querySelector('.selection-count').textContent=n===1?'1 ospite selezionato':n+' ospiti selezionati'};
 search.oninput=refresh;box.onchange=refresh;refresh()}}
function activityPerson(a,g){return [g.name,a.guestRoles?.[g.id]].filter(Boolean).join(' · ')}
function configureSharedGuests(k,record){
 const box=form.querySelector('.guest-picker');if(!box)return;
 const checks=[...box.querySelectorAll('input[name=guests]')];
 const key='c3.group.'+account.email+'.'+fair;
 let saved=[];try{saved=JSON.parse(sessionStorage.getItem(key))||[]}catch{}
 const group=checks.filter(c=>saved.includes(c.value));
 if(group.length>1){
  const reuse=document.createElement('button');reuse.type='button';
  reuse.textContent='Seleziona di nuovo: '+group.map(c=>c.parentElement.textContent.trim()).join(', ');
  reuse.onclick=()=>{for(const c of checks)c.checked=group.includes(c);box.querySelector('.guest-search').value='';box.dispatchEvent(new Event('change'))};
  box.querySelector('.guest-search').before(reuse);
 }
 if(k!=='activities')return;
 const roles=document.createElement('fieldset');const legend=document.createElement('legend');legend.textContent='Ruolo per attività (facoltativo)';roles.append(legend);box.after(roles);
 const rows=checks.map(c=>{
  const label=document.createElement('label'),input=document.createElement('input');input.type='text';input.maxLength=120;input.placeholder='Es. moderatore, relatore, performer';input.dataset.roleFor=c.value;input.value=record.guestRoles?.[c.value]||'';label.append(c.parentElement.textContent.trim(),input);roles.append(label);return {c,label};
 });
 function refresh(){roles.hidden=!checks.some(c=>c.checked);for(const {c,label} of rows)label.style.display=c.checked?'':'none'}
 box.addEventListener('change',refresh);refresh();
}
function agendaDays(records){
 const groups=new Map();
 for(const a of [...records].sort((a,b)=>(a.start||'9999').localeCompare(b.start||'9999'))){const key=a.start?.slice(0,10)||'';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(a)}
 const html=[...groups].map(([day,acts])=>'<section class="agenda-day"><h3>'+H(day?new Intl.DateTimeFormat('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(day+'T12:00:00')):'Da programmare')+'</h3>'+acts.map(a=>'<div class="agenda-slot"><div class="slot-time">'+H(a.start?a.start.slice(11):'—')+'<small>'+H(a.end?a.end.slice(11):'')+'</small></div><div><span class="pill">'+H(stageName(a.stage))+'</span><h3>'+H(a.name)+'</h3><div class="guest-tags">'+((a.guests||[]).map(id=>d.guests.find(g=>g.id===id)).filter(Boolean).map(g=>'<span>'+H(activityPerson(a,g))+'</span>').join('')||'<small>Ospiti da assegnare</small>')+'</div>'+(a.call?'<small>Convocazione '+H(date(a.call))+'</small>':'')+'</div>'+(edit()?'<div class="actions">'+button('Modifica','edit','activities:'+a.id)+button('Elimina','delete-activity',a.id)+'</div>':'')+'</div>').join('')+'</section>').join('');
 return html;
}

function scheduleGroups(){const groups=d.stages.map(stage=>({...stage,records:d.activities.filter(a=>a.stage===stage.id)}));const loose=d.activities.filter(a=>!d.stages.some(s=>s.id===a.stage));if(loose.length)groups.push({id:'',name:'Gruppo da assegnare',records:loose});return groups}
function agendaView(){
 const groups=scheduleGroups();
 const top='<div class="bar"><h2>Scalette per gruppo</h2><div class="actions">'+(edit()?button('+ Gruppo','edit','stages:','primary')+button('+ Attività','edit','activities:'):'')+'</div></div>';
 return top+(groups.length?groups.map(g=>block(g.name,agendaDays(g.records)||no('Nessuna attività assegnata a questo gruppo.'),edit()?(g.id?button('Modifica gruppo','edit','stages:'+g.id):'')+button('+ Attività','ingroup',g.id):'')).join(''):'<article>'+no('Crea un gruppo e scegli il nome, ad esempio Palco principale o Attività itineranti.')+'</article>')
}
function programSections(){const groups=scheduleGroups();return groups.length?groups.map(g=>({title:'Programma · '+g.name,rows:[...g.records].sort((a,b)=>(a.start||'9999').localeCompare(b.start||'9999')).map(a=>({title:date(a.start)+' · '+a.name,detail:[a.end?'Fine '+date(a.end):'',(a.guests||[]).map(id=>d.guests.find(g=>g.id===id)).filter(Boolean).map(g=>activityPerson(a,g)).join(', ')].filter(Boolean).join(' · ')}))})):[{title:'Programma',rows:[]}]}

;
const needKinds=['Colazione','Pranzo','Cena','Pernottamento','Trasporto','Transfer'];
const transferRoutes=['Albergo → Fiera','Fiera → Albergo','Stazione → Fiera','Fiera → Stazione','Aeroporto → Fiera','Fiera → Aeroporto','Stazione → Albergo','Albergo → Stazione','Aeroporto → Albergo','Albergo → Aeroporto','Altra tratta'];
const paymentModes=['Rimborso ospite','A carico diretto della fiera','Incluso'];
const dailyPlans=g=>[...(g.days||[])].sort((a,b)=>a.day.localeCompare(b.day));
const dailyAmount=p=>Math.round(p.items.reduce((sum,n)=>sum+(n.mode===paymentModes[0]?Math.round(100*n.amount):0),0))/100;
const totalRefund=g=>Math.round(100*((Number(g.refund)||0)+dailyPlans(g).reduce((s,p)=>s+dailyAmount(p),0)))/100;
function nextNight(day){const t=new Date(day+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+1);return t.toISOString().slice(0,10)}
function describeNeed(day,n){const booked=n.tripId&&d.trips.find(t=>t.id===n.tripId&&t.kind==='Transfer'&&t.start?.slice(0,10)===day);return [n.kind,n.rooms==='Camere singole'?(n.people?.length||1)+' camere singole':n.rooms,n.vehicle,n.people?.length?(n.kind==='Trasporto'?n.people.length+' posti · ':'')+n.people.map(id=>d.guests.find(x=>x.id===id)?.name).filter(Boolean).join(', '):'',n.kind==='Pernottamento'?'notte '+date(day).trim()+' / '+date(nextNight(day)).trim():'',n.route,n.from,n.to,booked?'Navetta assegnata · '+date(booked.start):n.time,n.note,n.mode,n.mode===paymentModes[0]?money(n.amount):''].filter(Boolean).join(' · ')}
function needSections(g,onlyRefund=false){if(role==='guest')return dailyPlans(g).map(p=>({title:date(p.day).trim(),rows:p.items.map(n=>({title:n.kind,detail:describeNeed(p.day,n)}))}));return dailyPlans(g).map(p=>({title:date(p.day).trim(),rows:[...p.items.filter(n=>!onlyRefund||n.mode===paymentModes[0]).map(n=>({title:n.kind,detail:describeNeed(p.day,n)})),{title:'Totale rimborsi della giornata',detail:money(dailyAmount(p))}]}))}
function refundDocument(gs){const rows=[];for(const g of gs){for(const p of dailyPlans(g)){const details=p.items.filter(n=>n.mode===paymentModes[0]).map(n=>describeNeed(p.day,n));if(details.length)rows.push({title:g.name+' · '+date(p.day).trim(),detail:details.join(' / ')+' | Totale giorno '+money(dailyAmount(p))})}
if(g.refund)rows.push({title:g.name+' · Importo precedente da ripartire',detail:money(g.refund)});if(totalRefund(g))rows.push({title:'Totale '+g.name,detail:money(totalRefund(g))})}
rows.push({title:'Totale preventivo rimborsi',detail:money(gs.reduce((s,g)=>s+totalRefund(g),0))});return [{title:'Rimborsi per ospite e giornata',rows}]}
function optionsHTML(values,selected){return values.map(value=>'<option '+(value===selected?'selected':'')+'>'+H(value)+'</option>').join('')}
function headcount(guests){
 const companions=guests.filter(g=>g.plusOf).length;
 return guests.length+' persone in elenco · '+(guests.length-companions)+' ospiti e '+companions+' accompagnatori (+1)';
}
function family(g){return [g,...d.guests.filter(x=>x.plusOf===g.id)]}
function dayOverview(person){
 const g=d.guests.find(x=>x.id===(person.plusOf||person.id))||person;
 const group=family(g);
 tab='giorni';rememberPage({fair,guest:g.id,tab:'Ospiti'});root.innerHTML='<div class="eyebrow">Ospiti / Scheda ospite</div><h1>'+H(g.name)+'</h1>'+button('Torna agli ospiti','tab','Ospiti')+
 block('Ospite e accompagnatori',group.map(x=>row(x.name,(x.plusOf?'Accompagnatore':'Ospite')+' · Accredito: '+(x.passState||'Da verificare'),button('Modifica dati','edit','guests:'+x.id)+(x.plusOf?button('Rimuovi +1','remove-plus',x.id):''))).join(''),button('Aggiungi +1','plus',g.id))+
 row('Condizioni di rimborso del gruppo',g.terms||'Da definire',button('Modifica condizioni','edit','guests:'+g.id))+
 row('Rimborsi previsti per il gruppo',money(group.reduce((sum,x)=>sum+totalRefund(x),0)))+
 block('Giorni di presenza',dailyPlans(g).map(p=>row(date(p.day).trim()+' · '+money(dailyAmount(p)),p.items.map(n=>describeNeed(p.day,n)).join('\n')||'Presenza senza esigenze.',button('Modifica giornata','day',g.id+'|'+p.day))).join('')||no('Inserisci la prima giornata di presenza.'),button('+ Giornata','day',g.id+'|','primary'))+block('Rimborsi preventivati',row('Totale ospite',money(totalRefund(g)))+(g.refund?row('Importo precedente da ripartire',money(g.refund)+' · Aggiorna il residuo quando assegni le spese alle giornate.',button('Modifica residuo','legacy',g.id)):'')) ;
 for(const x of group.slice(1)){if(totalRefund(x)||(x.days||[]).some(p=>p.items.length))root.insertAdjacentHTML('beforeend',block('Voci personali già inserite · '+x.name,needSections(x).map(p=>row(p.title,p.rows.map(r=>r.detail).join(' · '))).join('')+dailyPlans(x).filter(p=>p.items.length).map(p=>button('Modifica '+date(p.day),'day',x.id+'|'+p.day)).join('')))}
}
function dayEditor(g,existing){const old=dailyPlans(g).find(p=>p.day===existing);
form.innerHTML='<h2>'+H(g.name)+' · Giornata</h2><label>Data di presenza<input name="day" type="date" required></label><div class="actions" id="kinds"></div><div id="needlist"></div>'+(g.refund?'<label>Importo precedente ancora da ripartire (€)<input name="residual" type="number" step=".01" min="0" required value="'+H(g.refund)+'"></label>':'')+'<strong id="subtotal"></strong><p id="msg" role="alert"></p><div class="actions"><button type="submit" class="primary">Salva giornata</button><button type="button" id="cancel">Annulla</button></div>';
const day=form.elements.day,last=dailyPlans(g).at(-1);day.value=old?.day||(last?nextNight(last.day):'');
if(fairWindow(d)&&!old){[day.min,day.max]=fairWindow(d);if(!day.value||day.value<day.min||day.value>day.max)day.value=d.firstDay}const container=$('#needlist');
function total(){let cents=0;for(const el of container.children){const cash=el.querySelector('[name=mode]').value===paymentModes[0],amount=el.querySelector('[name=amount]');const recognized=el.querySelector('[name=recognized]');recognized.disabled=!cash;recognized.parentElement.hidden=!cash;amount.disabled=!cash;amount.parentElement.hidden=!cash;if(cash)cents+=Math.round(100*Number(amount.value))}$('#subtotal').textContent='Rimborso giornata · '+money(cents/100)}
const group=family(g);
const isMeal=kind=>['Colazione','Pranzo','Cena'].includes(kind);
function add(n,isNew=false){const el=document.createElement('fieldset');el.previousNeed=n;el.dataset.kind=n.kind;el.style.cssText='border:1px solid #cad5e4;border-radius:8px;margin:12px 0;padding:14px;display:grid;gap:8px';
const inp=(name,label,value='',type='text')=>'<label>'+H(label)+'<input name="'+name+'" type="'+type+'" '+(type==='number'?'min="0" step=".01" required':'')+' value="'+H(value)+'"></label>';
const grouped=group.length>1;
const selected=n.people||((isNew||isMeal(n.kind))?group.map(x=>x.id):[g.id]);
const choices=grouped&&(n.kind==='Trasporto'||n.kind==='Pernottamento')?'<div>'+group.map(x=>'<label><input type="checkbox" name="traveller" value="'+H(x.id)+'" '+(selected.includes(x.id)?'checked':'')+'>'+H(x.name)+'</label>').join('')+'</div>':'';
const rooms=['Da definire','Camere singole','Camera doppia','Camera matrimoniale','Camera tripla','Camera quadrupla'];
const config=grouped&&n.kind==='Pernottamento'?'<label>Sistemazione<select name="rooms">'+optionsHTML(rooms,n.rooms||rooms[0])+'</select></label><small>Per le singole è prevista una camera per ciascuna persona selezionata.</small>':grouped&&n.kind==='Trasporto'?'<label>Mezzo<select name="vehicle">'+optionsHTML(['Da definire','Treno','Aereo','Auto','Bus'],n.vehicle||'Da definire')+'</select></label><small>Un posto per ogni persona selezionata. Per partenze diverse aggiungi una seconda voce Trasporto.</small>':'';
el.innerHTML='<legend><b>'+H(n.kind)+'</b></legend>'+choices+config+(grouped&&isMeal(n.kind)?'<strong>Pasto insieme · un unico importo per il gruppo presente</strong>':'')+(n.kind==='Pernottamento'?'<small>Una notte a partire dalla data selezionata.</small>':'')+(n.kind==='Transfer'?'<label>Tratta<select name="route">'+optionsHTML(transferRoutes,n.route)+'</select></label>':'')+(['Trasporto','Transfer'].includes(n.kind)?inp('from','Punto di partenza',n.from)+inp('to','Punto di arrivo',n.to):'')+inp('time','Orario, se noto',n.time,'time')+inp('note',n.kind==='Trasporto'?'Mezzo, tratta o esigenze':n.kind==='Pernottamento'?'Hotel e necessità camera':'Esigenze o indicazioni',n.note)+'<label>Copertura<select name="mode">'+optionsHTML(paymentModes,n.mode)+'</select></label>'+inp('amount',grouped?'Rimborso totale della voce (€)':'Rimborso previsto (€)',n.amount||0,'number')+inp('recognized','Rimborso riconosciuto per questa voce (€)',n.recognized||0,'number')+'<button type="button">Rimuovi voce</button>';
el.querySelector('button').onclick=()=>{el.remove();total()};container.append(el);total()}
for(const kind of needKinds){const b=document.createElement('button');b.type='button';b.textContent='+ '+kind;b.onclick=()=>{if(g.plusOf&&isMeal(kind))return alert('Inserisci il pasto nella giornata dell’ospite principale.');add({kind},true)};$('#kinds').append(b)}
for(const n of old?.items||[])add(n);container.oninput=total;total();$('#cancel').onclick=()=>modal.close();
form.onsubmit=async ev=>{ev.preventDefault();const submit=form.querySelector('[type=submit]');submit.disabled=true;
try{const selected=day.value;if(selected!==existing&&dailyPlans(g).some(p=>p.day===selected))throw Error('Questa giornata esiste già. Aprila per aggiungere altre esigenze.');
const items=[...container.children].map(el=>{const val=k=>el.querySelector('[name='+k+']')?.value.trim()||'';const prev=el.previousNeed;const kind=el.dataset.kind;const extra={};if(group.length>1&&isMeal(kind)){extra.people=group.filter(x=>!x.presence?.length||x.presence.includes(selected)).map(x=>x.id);if(!extra.people.length)throw Error('Nessuna presenza prevista per il pasto in questa data.')}else if(el.querySelector('[name=traveller]')){extra.people=Array.from(el.querySelectorAll('[name=traveller]:checked'),x=>x.value);if(!extra.people.length)throw Error('Seleziona almeno una persona per '+kind);if(kind==='Trasporto')extra.vehicle=val('vehicle');else{extra.rooms=val('rooms');const capacity={'Camera doppia':2,'Camera matrimoniale':2,'Camera tripla':3,'Camera quadrupla':4}[extra.rooms];if(capacity&&extra.people.length>capacity)throw Error('La camera scelta ha meno posti delle persone selezionate.')}}const retain=prev?.tripId&&existing===selected&&['from','to','time','route'].every(k=>(prev[k]||'')===val(k));return {...extra,...(retain?{tripId:prev.tripId}:{}),kind:el.dataset.kind,mode:val('mode'),amount:val('mode')===paymentModes[0]?Number(val('amount')):0,recognized:val('mode')===paymentModes[0]?Number(val('recognized')):0,route:val('route'),from:val('from'),to:val('to'),time:val('time'),note:val('note')}});
const next=structuredClone(d),guest=next.guests.find(x=>x.id===g.id);guest.days=[...dailyPlans(guest).filter(p=>p.day!==existing),{day:selected,items}];if(form.elements.residual)guest.refund=Number(form.elements.residual.value);await save(next);modal.close();dayOverview(guest)
}catch(e){$('#msg').textContent=e.message}finally{submit.disabled=false}};modal.showModal()}

;
let account, permissions = {};
function rememberPage(page){sessionStorage.setItem('c3.page',JSON.stringify({account:account.email,...page}))}
async function restorePage(){
 let page;try{page=JSON.parse(sessionStorage.getItem('c3.page'))}catch{}
 if(page?.account===account.email){
  try{
   if(page.admins&&account.admin&&account.email==='direzione@c3agency.it')return await action('admin-list');
   if(page.fair){
    await loadFair(page.fair);
    if(page.guest&&(role==='admin'||permissions.Ospiti==='write')){const g=d.guests.find(x=>x.id===page.guest);if(g)return dayOverview(g)}
    if(tabs.includes(page.tab)&&(role==='admin'||permissions[page.tab]))await action('tab',page.tab);
    return;
   }
  }catch{}
 }
 return fairs();
}
async function startAccess() {
  const activation = new URLSearchParams(location.hash.slice(1)).get('attiva');
  if (activation) history.replaceState(null, '', location.pathname);
  async function signedIn() {
    account = await api('/api/me');
    document.querySelector('#switcher').hidden = false;
    document.querySelector('#logout').hidden = false;
    await restorePage();
  }
  async function showLogin() {
    document.querySelector('#switcher').hidden = true;
    document.querySelector('#logout').hidden = true;
    let invitation;
    if (activation) invitation = await api('/api/activate', 'POST', {token:activation, inspect:true});
    root.innerHTML='<section class="panel"><h1>'+ (invitation?'Attiva il tuo accesso':'Accedi a Direzione ospiti')+'</h1><form id="login">'+(invitation?'<p>'+H(invitation.email)+'</p>':'<label>Email <input type="email" name="email" required autocomplete="username"></label>')+'<label>'+ (invitation?'Scegli una password di almeno 12 caratteri':'Password')+'<input type="password" name="password" required '+(invitation?'minlength="12" autocomplete="new-password"':'autocomplete="current-password"')+'></label>'+(invitation?'<p>Dopo aver scelto la password avrai 5 minuti per collegare Authenticator. Tieni pronta l’app.</p>':'<label>Codice Authenticator <input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code"></label><small>Al primo accesso puoi lasciare vuoto il codice per configurare l’app.</small>')+'<button class="primary">Continua</button><p role="alert"></p></form></section>';
    root.querySelector('form').onsubmit=async ev=>{ev.preventDefault();const form=ev.currentTarget,btn=form.querySelector('button');btn.disabled=true;try{const values=Object.fromEntries(new FormData(form));const r=await api(invitation?'/api/activate':'/api/login','POST',invitation?{...values,token:activation}:values);if(r.challenge)setupFactor(r);else await signedIn()}catch(e){form.querySelector('[role=alert]').textContent=e.message}finally{btn.disabled=false}};
  }
  function setupFactor(r){
    root.innerHTML='<section class="panel"><h1>Collega Authenticator</h1><p>Apri Authenticator sul telefono, premi + e inquadra il QR. Poi inserisci qui il codice di 6 cifre.</p><div id="factor-qr"></div><details><summary>Inserisci la chiave manualmente</summary><p>Account · '+H(r.email)+'<br>Tipo · Basato sul tempo</p><code>'+H(r.secret)+'</code></details><p id="remaining"></p><form><label>Codice a 6 cifre<input name="code" required inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code"></label><button class="primary">Attiva e accedi</button><p role="alert"></p></form></section>';
    const issuer='C3 Direzione Ospiti',label=encodeURIComponent(issuer)+':'+encodeURIComponent(r.email);
    const uri='otpauth://totp/'+label+'?secret='+encodeURIComponent(r.secret)+'&issuer='+encodeURIComponent(issuer)+'&algorithm=SHA1&digits=6&period=30';
    if(typeof qrcode==='function'){const qr=qrcode(0,'M');qr.addData(uri,'Byte');qr.make();root.querySelector('#factor-qr').innerHTML=qr.createSvgTag({cellSize:5,alt:'QR per collegare Authenticator'});}
    else root.querySelector('details').open=true;
    const form=root.querySelector('form');let interval;
    const tick=()=>{const left=Math.max(0,Math.ceil((Date.parse(r.expires)-Date.now())/1000));if(!left){clearInterval(interval);root.innerHTML='<section class="panel"><h1>Tempo scaduto</h1><p>Accedi con la password appena impostata per riprendere la configurazione.</p><a href="/">Torna al login</a></section>';return}root.querySelector('#remaining').textContent='Tempo disponibile: '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')};
    interval=setInterval(tick,500);tick();
    form.onsubmit=async ev=>{ev.preventDefault();const btn=form.querySelector('button');btn.disabled=true;try{await api('/api/enroll','POST',{challenge:r.challenge,code:form.elements.code.value});clearInterval(interval);await signedIn()}catch(e){form.querySelector('[role=alert]').textContent=e.message}finally{btn.disabled=false}};
  }
  document.querySelector('#logout').onclick = async () => {await api('/api/logout','POST');sessionStorage.removeItem('c3.page');location.reload()};
  if (activation) return showLogin();
  try { await signedIn(); } catch { await showLogin(); }
}
function inviteMember(member){
  const sections=tabs.slice(1,-1);
  const select=(key,label,options)=>f(key,label,'select',{options});
  const initial={kind:member?.kind||'staff',email:member?.email||'',guest:member?.guest||''};
  sections.forEach((section,i)=>initial['perm'+i]=member?.sections?.[section]||'');
  openForm((member?'Modifica accesso · ':'Assegna un accesso · ')+d.name,[
    f('email','Email della persona','email',{required:true}),
    select('kind','Chi deve accedere?',[['staff','Operatore · sezioni della fiera'],['guest','Ospite · solo itinerario personale']]),
    select('guest','Scheda ospite da collegare',options(d.guests)),
    ...sections.map((s,i)=>select('perm'+i,s,[['','Nascosta'],['read','Può consultare'],...(s==='Documenti'?[]:[['write','Può consultare e modificare']])]))
  ],initial,async v=>{
    const perms=Object.fromEntries(sections.map((s,i)=>[s,v['perm'+i]]).filter(([,p])=>p));
    if(v.kind==='staff'&&!Object.keys(perms).length)throw Error('Scegli almeno una sezione per questo operatore.');
    if(v.kind==='guest'&&!v.guest)throw Error('Scegli la scheda personale. Se manca, creala prima nella sezione Ospiti.');
    const result=await api(apiPath()+'/members',member?'PUT':'POST',{previous:member?{kind:member.kind,sections:member.sections,guest:member.guest}:undefined,email:member?.email||v.email,kind:v.kind,guest:v.kind==='guest'?v.guest:null,sections:v.kind==='staff'?perms:{}});
    await action('tab','Accessi');
    if(result.link)window.prompt('Copia il link personale. Puoi riaprirlo dalla lista degli accessi.',result.link);
  });
  const el=form.elements;
  if(member){el.email.readOnly=true;form.querySelector('[type=submit]').textContent='Salva modifiche'}
  el.kind.querySelector('option[value=""]')?.remove();
  for(let i=0;i<sections.length;i++)el['perm'+i].querySelector('option[value=""]')?.remove();
  const summary=document.createElement('p');summary.setAttribute('aria-live','polite');form.querySelector('.actions').before(summary);
  function refresh(){
    const guest=el.kind.value==='guest';
    el.guest.closest('label').style.display=guest?'':'none';
    sections.forEach((s,i)=>el['perm'+i].closest('label').style.display=guest?'none':'');
    const chosen=sections.flatMap((s,i)=>el['perm'+i].value?[s+' ('+(el['perm'+i].value==='read'?'lettura':'modifica')+')']:[]);
    summary.textContent=guest?'Per '+d.name+' vedrà solo il programma e l’itinerario di '+(d.guests.find(g=>g.id===el.guest.value)?.name||'un ospite da selezionare')+'.':'Per '+d.name+' potrà accedere a: '+(chosen.join(', ')||'nessuna sezione selezionata')+'.';
  }
  for(const field of form.querySelectorAll('select'))field.addEventListener('change',refresh);refresh();
}

;
const guide = document.querySelector('#guide');
const guideButton = document.querySelector('#tutorial-button');
let guideProfile, guideIndex = 0, guideSteps = [];
const guideNames = {guest:'Guida ospite', staff:'Guida operatore', admin:'Guida amministratore'};
function stepsFor(profile){
  if(profile==='guest')return [
    ['Apri la tua fiera','Da Le mie fiere scegli Apri fiera. Trovi gli eventi a cui sei stato invitato.'],
    ['Leggi la convocazione','Nel tuo itinerario controlla prima la convocazione, poi l’orario di inizio e il palco. Le indicazioni sotto ogni incontro spiegano dove presentarti.'],
    ['Organizza gli spostamenti','Cerca il transfer nel tuo itinerario. Verifica partenza, punto di ritrovo e destinazione.'],
    ['Porta con te il programma','Seleziona Scarica kit personale per conservare l’itinerario. Quando sono presenti biglietti o voucher, il kit li raccoglie in un file ZIP.']
  ];
  if(profile==='admin')return [
    ['Apri o crea una fiera','Scegli una fiera esistente oppure Nuova fiera per impostare nome e budget.'],
    ['Prepara il programma','Crea le schede in Ospiti, poi associa gli ospiti alle attività in Scalette e ai viaggi in Logistica.'],
    ['Assegna gli accessi','Dentro la fiera apri Accessi. Per lo staff scegli i permessi di ogni sezione. Per un ospite seleziona la sua scheda personale.']
  ];
  const steps=[['Apri la fiera assegnata','Da Le mie fiere scegli Apri fiera. Il menu nella fiera mostra le sezioni che l’amministratore ti ha assegnato.']];
  if(fair){
    const tasks={'Budget e aree':'Controlla il budget assegnato e la ripartizione tra le aree.','Ospiti':'Consulta le schede degli ospiti, il referente e lo stato delle trattative.','Scalette':'Seleziona il gruppo di scaletta e verifica palco, convocazione e durata delle attività.','Logistica':'In Hotel trovi struttura, camera e check-in. In Spostamenti trovi mezzi, punti di ritrovo e orari. I pasti hanno un elenco dedicato.','Documenti':'Scegli il documento desiderato e scarica il PDF o il kit personale.','Appunti':'Consulta le indicazioni interne del team.'};
    for(const [section,task] of Object.entries(tasks))if(permissions[section])steps.push([section,task+(permissions[section]==='write'?' Puoi usare Modifica e salvare le variazioni.':' Il tuo accesso a questa sezione è in lettura.')]);
  }else steps.push(['Lavora nelle sezioni abilitate','Nelle sezioni in modifica puoi aggiornare le voci e salvare. Nelle sezioni in lettura puoi consultare i dati. Riapri Tutorial dentro la fiera per le indicazioni sui tuoi permessi.']);
  return steps;
}
function drawGuide(){
  const [title,detail]=guideSteps[guideIndex];
  guide.innerHTML='<div class="guide-head"><div><small>Tutorial</small><h2 id="guide-title">'+H(guideNames[guideProfile])+'</h2></div><button data-guide="close">Chiudi</button></div><div class="guide-body"><small>Passaggio '+(guideIndex+1)+' di '+guideSteps.length+'</small><progress aria-label="Avanzamento" value="'+(guideIndex+1)+'" max="'+guideSteps.length+'"></progress><h3 tabindex="-1">'+H(title)+'</h3><p>'+H(detail)+'</p><div class="actions"><button data-guide="back" '+(guideIndex===0?'disabled':'')+'>Indietro</button><button class="primary" data-guide="next">'+(guideIndex===guideSteps.length-1?'Concludi':'Avanti')+'</button></div></div>';
}
function openGuide(){
  guideSteps=stepsFor(guideProfile);guideIndex=0;drawGuide();guide.showModal();
}
function offerGuide(profile){
  guideProfile=profile;guideButton.hidden=!profile;
  if(profile&&!account.tutorials.includes(profile)&&!guide.open)openGuide();
}
function closeGuide(){
  const profile=guideProfile;guide.close();
  if(!account.tutorials.includes(profile)){
    account.tutorials.push(profile);
    api('/api/tutorial','POST',{profile}).catch(()=>{account.tutorials=account.tutorials.filter(x=>x!==profile)});
  }
}
guide.oncancel=e=>{e.preventDefault();closeGuide()};
guide.onclick=e=>{
  const action=e.target.closest('[data-guide]')?.dataset.guide;
  if(!action)return;
  if(action==='close'||action==='next'&&guideIndex===guideSteps.length-1)return closeGuide();
  guideIndex+=action==='back'?-1:1;drawGuide();guide.querySelector('h3').focus();
};
guideButton.onclick=()=>{
  if(!account||!guideProfile)return;
  guideSteps=stepsFor(guideProfile);
  root.innerHTML='<div class="hero"><div class="eyebrow">'+H(guideNames[guideProfile])+'</div><h1>Tutorial</h1></div>'+block('Guida operativa',guideSteps.map(([title,detail],i)=>row(title,detail,'<button data-lesson="'+i+'">Apri passaggio</button>')).join(''),'<button id="restart-guide" class="primary">Inizia la guida</button>')+'<button id="return-guide">Torna '+(fair?'alla fiera':'alle mie fiere')+'</button>';
  root.querySelector('#restart-guide').onclick=openGuide;
  root.querySelector('#return-guide').onclick=()=>fair?render():fairs();
  for(const item of root.querySelectorAll('[data-lesson]'))item.onclick=()=>{guideIndex=Number(item.dataset.lesson);drawGuide();guide.showModal()};
};


;
function logisticsFields(kind){
  const people=f('guests','Ospiti della stessa prenotazione (selezione multipla)','multi',{options:options(d.guests)});
  const title=label=>f('name',label,'text',{required:true});
  const time=(key,label)=>f(key,label,'datetime-local');
  const shared=[f('cost','Costo della prenotazione a carico della fiera (€)','number'),f('detail','Indicazioni per gli ospiti','textarea')];
  if(kind==='Hotel')return [
    title('Nome hotel'),people,f('to','Indirizzo della struttura'),
    time('start','Check-in'),time('end','Check-out'),f('room','Tipologia o numero camera'),
    f('board','Trattamento (es. pernottamento e colazione)'),f('hotelPhone','Telefono reception'),
    f('booking','Riferimento prenotazione per gli ospiti'),...shared
  ];
  if(kind==='Pasto')return [title('Ristorante o servizio'),people,f('to','Luogo'),time('start','Orario'),time('end','Fine prevista'),...shared];
  return [
    f('kind','Mezzo','select',{options:options(['Transfer','Treno','Auto propria','Aereo','Bus','Taxi','Altro'])}),
    title('Nome dello spostamento'),people,f('from','Partenza o punto di ritrovo'),f('to','Destinazione'),
    time('start','Orario di partenza'),time('end','Orario di arrivo'),
    f('carrier','Vettore o servizio transfer'),f('serviceNo','Numero treno, volo o corsa'),
    f('capacity','Posti disponibili','number'),...shared
  ];
}
function logisticsDetails(t){
  const labeled=(label,value)=>value?label+' '+value:'';
  if(t.kind==='Hotel')return [t.to||t.from,labeled('Check-in',t.start&&date(t.start)),labeled('Check-out',t.end&&date(t.end)),labeled('Camera',t.room),t.board,labeled('Reception',t.hotelPhone),labeled('Prenotazione',t.booking),t.detail];
  return [t.kind,t.from,t.to,labeled('Arrivo',t.end&&date(t.end)),t.carrier,t.serviceNo,t.detail];
}
function logisticsView(){
  const groups=[['Hotel','Hotel','Aggiungi hotel'],['Transfer','Spostamenti','Aggiungi spostamento'],['Pasto','Pasti','Aggiungi pasto']];
  return groups.map(([kind,title,add])=>{
    const rows=d.trips.filter(t=>kind==='Transfer'?!['Hotel','Pasto'].includes(t.kind):t.kind===kind)
      .sort((a,b)=>(a.start||'9999').localeCompare(b.start||'9999'));
    return block(title,rows.map(t=>row(t.name,[kind!=='Hotel'&&t.start?date(t.start):'',...logisticsDetails(t),names(t.guests),money(t.cost)].filter(Boolean).join(' · '),edit()?button('Modifica','edit','trips:'+t.id)+button('Elimina','delete-trip',t.id):'')).join('')||no('Nessuna prenotazione inserita.'),edit()?button(add,'new-trip',kind,'primary'):'')+(kind==='Transfer'?shuttleBoard():'');
  }).join('');
}

;
'use strict';
const $=q=>document.querySelector(q), root=$('#root'), modal=$('#modal'), form=$('#form');
const H=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(Number(n)||0);
const date=v=>v?v.split('T')[0].split('-').reverse().join('/')+' '+(v.split('T')[1]||''):'Da programmare';
let fair='',d,version,role,tab='Quadro operativo',members=[];
const edit=()=>role==='admin'||role==='staff'&&permissions[tab]==='write', apiPath=()=>'/api/fairs/'+fair;
async function portalFetch(path,options={}){const headers=new Headers(options.headers);const token=sessionStorage.getItem('c3.session');headers.set('Authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5tZ3FkcW93dGJsZnJkam1teml1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg1MDQ3NjgsImV4cCI6MjEwNDA4MDc2OH0.Z3YyBiUNE16S39AdmONvqD87r1O2L31xNBvQEdaou08');if(token)headers.set('x-c3-session','Bearer '+token);return fetch('https://nmgqdqowtblfrdjmmziu.supabase.co/functions/v1/direzione-ospiti'+path,{...options,headers});}
async function api(path,method='GET',body){const res=await portalFetch(path,{method,headers:body&&!(body instanceof File)?{'Content-Type':'application/json'}:{},body:body instanceof File?body:body?JSON.stringify(body):undefined});let j;try{j=await res.json()}catch{throw Error('Servizio temporaneamente non disponibile')}if(!res.ok)throw Error(j.error||'Errore durante il salvataggio');if(j.session){sessionStorage.setItem('c3.session',j.session);delete j.session}if(path==='/api/logout')sessionStorage.removeItem('c3.session');return j}
async function loadFair(id){fair=id;({data:d,version,role,sections:permissions}=await api(apiPath()));tab='Quadro operativo';render();offerGuide(role)}
function reconcile(base,mine,live){
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(same(base,mine)||same(live,mine))return live;
 if(same(base,live))return mine;
 if([base,mine,live].every(Array.isArray)){
  const key=['id','day'].find(k=>[base,mine,live].every(a=>a.every(x=>x&&typeof x[k]==='string')&&new Set(a.map(x=>x[k])).size===a.length));
  if(key){const maps=[base,mine,live].map(a=>new Map(a.map(x=>[x[key],x])));return [...new Set([...maps[2].keys(),...maps[1].keys()])].map(id=>reconcile(...maps.map(m=>m.get(id)))).filter(Boolean)}
 }
 if([base,mine,live].every(x=>x&&typeof x==='object'&&!Array.isArray(x))){const out={};for(const k of new Set([...Object.keys(live),...Object.keys(mine),...Object.keys(base)])){const v=reconcile(base[k],mine[k],live[k]);if(v!==undefined)out[k]=v}return out}
 throw Error('Un altro operatore ha modificato lo stesso campo. Copia la tua modifica e riapri la fiera per confrontarla.');
}
async function save(next){let current=version,change=next;for(let i=0;i<5;i++){try{const r=await api(apiPath(),'PUT',{data:change,version:current});clearTripLinks(change.guests,r.removedTrips||[]);version=r.version;d=change;render();return}catch(e){if(!/Riapri la fiera/i.test(e.message))throw e;const fresh=await api(apiPath());if(fresh.role!==role||JSON.stringify(fresh.sections)!==JSON.stringify(permissions))throw Error('Permessi aggiornati. Riapri la fiera.');change=reconcile(d,next,fresh.data);current=fresh.version}}throw Error('Salvataggi simultanei in corso. Premi di nuovo Salva.')}

const options=(a)=>a.map(x=>typeof x==='string'?[x,x]:[x.id,x.name]);
const f=(key,label,type='text',opts={})=>({key,label,type,...opts});
function fields(k){const areas=options(d.areas),stages=options(d.stages),guests=options(d.guests);
return ({
areas:[f('name','Nome area','text',{required:true}),f('amount','Budget assegnato (€)','number')],
stages:[f('name','Nome del gruppo di scaletta','text',{required:true}),f('shared','Attività contemporanee nel gruppo','select',{options:options(['Segnala le sovrapposizioni','Consenti attività parallele'])})],
guests:[f('name','Nome ospite','text',{required:true}),f('area','Area','select',{options:areas}),f('status','Trattativa','select',{options:options(['Da contattare','Contattato','In trattativa','Confermato','Rinunciato'])}),f('owner','Referente C3'),f('contact','Contatto ospite o manager'),f('next','Ricontattare il','date'),f('ask','Cachet richiesto (€)','number'),f('fee','Offerta / cachet concordato (€)','number'),f('refundState','Stato rimborso','select',{options:options(['Previsto','Da liquidare','Liquidato'])}),f('terms','Condizioni rimborso per l’ospite','textarea'),f('notes','Appunti interni','textarea'),f('upload','Aggiungi biglietto o voucher personale (PDF)','file')],
activities:[f('name','Attività concordata','text',{required:true}),f('guests','Ospiti coinvolti','multi',{options:guests}),f('stage','Gruppo di scaletta','select',{options:stages}),f('call','Convocazione','datetime-local'),f('start','Inizio','datetime-local'),f('end','Fine','datetime-local'),f('bring','Cosa deve portare l’ospite'),f('handoff','A chi consegnarlo (nome o punto di consegna)'),f('detail','Indicazioni per gli ospiti','textarea')],
notes:[f('name','Titolo','text',{required:true}),f('detail','Appunto interno','textarea',{required:true})]
})[k]}
const areaName=id=>d.areas.find(x=>x.id===id)?.name||'Area da assegnare',stageName=id=>d.stages.find(x=>x.id===id)?.name||'Gruppo da assegnare',names=ids=>(ids||[]).map(id=>d.guests.find(x=>x.id===id)?.name).filter(Boolean).join(', ');
function button(label,act,key='',style=''){return '<button class="'+style+'" data-act="'+act+'" data-key="'+H(key)+'">'+H(label)+'</button>'}
function openForm(title,fs,record,submit){form.innerHTML='<h2>'+H(title)+'</h2>'+fs.map(x=>{let v=record[x.key]??'',attrs=' name="'+x.key+'" '+(x.required?'required':'');let el;
if(x.type==='multi')return guestPicker(x,v||[]);
if(x.type==='select'){let multi=x.type==='multi';el='<select'+attrs+(multi?' multiple':'')+'>'+(!multi&&!x.options.some(o=>o[0]===o[1])?'<option value="">Da assegnare</option>':'')+x.options.map(([id,n])=>'<option value="'+H(id)+'" '+((multi?(v||[]).includes(id):v===id)?'selected':'')+'>'+H(n)+'</option>').join('')+'</select>'}
else if(x.type==='textarea')el='<textarea'+attrs+'>'+H(v)+'</textarea>';
else el='<input'+attrs+' type="'+x.type+'" '+(x.type==='number'?'min="0" step="0.01"':x.type==='file'?'accept="application/pdf"':'')+' value="'+H(v)+'">';
return '<label>'+H(x.label)+el+'</label>'}).join('')+'<div id="msg" role="alert"></div><div class="actions"><button type="submit" class="primary">Salva</button><button type="button" id="cancel">Annulla</button></div>';
activatePickers();$('#cancel').onclick=()=>modal.close();form.onsubmit=async ev=>{ev.preventDefault();const btn=form.querySelector('[type=submit]');btn.disabled=true;const values={};for(const x of fs){const el=form.elements[x.key];values[x.key]=x.type==='multi'?new FormData(form).getAll(x.key):x.type==='file'?el.files[0]:x.type==='number'?Number(el.value):el.value.trim()}try{await submit(values);modal.close()}catch(e){$('#msg').textContent=e.message}finally{btn.disabled=false}};modal.showModal()}
function editRow(k,id,defaults={}){const old=d[k].find(r=>r.id===id)||defaults;if(k==='guests'&&!id&&!fairWindow(d))throw Error('Prima di inserire un ospite, imposta le date in Budget e aree → Modifica.');openForm(k==='trips'?(old.kind==='Hotel'?'Prenotazione hotel':old.kind==='Pasto'?'Pasto':'Spostamento'):labels[k],k==='trips'?logisticsFields(old.kind):k==='guests'?[...fields(k).filter(x=>!old.plusOf||!['fee','ask','terms'].includes(x.key)),...(old.actual?[f('actual','Rimborso riconosciuto precedente (€)','number')]:[]),f('passState','Accredito','select',{options:options(['Da richiedere','Richiesto','Confermato','Consegnato'])})]:fields(k),old,async v=>{if(v.start&&v.end&&v.end<=v.start)throw Error('La fine deve seguire l’inizio.');if(k==='activities'){const message=checkActivityDates(v,old,d);if(message)throw Error(message)}if(k==='activities'&&(!!v.start!==!!v.end||v.call&&v.start&&v.call>v.start))throw Error('Verifica inizio, fine e convocazione.');
if(k==='trips'&&v.capacity&&v.capacity<v.guests.length&&v.kind==='Transfer')throw Error('I passeggeri superano i posti del mezzo.');
if(k==='activities'){v.guestRoles=Object.fromEntries([...form.querySelectorAll('[data-role-for]')].filter(el=>v.guests.includes(el.dataset.roleFor)&&el.value.trim()).map(el=>[el.dataset.roleFor,el.value.trim()]))}
const next=structuredClone(d),rec={...old,...v,id:old.id||crypto.randomUUID()};delete rec.upload;
if(k==='guests'&&fairWindow(d)){
 const presence=Array.from(form.querySelectorAll('[name=attendance]:checked'),x=>x.value);
 if(!presence.length&&(!id||old.presence?.length))throw Error('Seleziona almeno un giorno di presenza.');
 if(presence.length&&(!id||old.presence||JSON.stringify(presence)!==JSON.stringify(dailyPlans(old).map(p=>p.day).filter(x=>x>=d.firstDay&&x<=d.lastDay))))rec.presence=presence;
 if(!id&&!old.plusOf){const day=form.elements.expenseDay.value;const items=needKinds.flatMap((kind,i)=>{const amount=Number(form.elements['estimate'+i].value);return amount>0?[{kind,amount,mode:paymentModes[0]}]:[]});
 if(items.length&&!day)throw Error('Indica la data dei rimborsi preventivati.');
 rec.days=[...new Set([...presence,...(items.length?[day]:[])])].sort().map(x=>({day:x,items:x===day?items:[]}));
 }}
if(v.upload){const file=await api(apiPath()+'/files','POST',v.upload);rec.files=[...(old.files||[]),{id:file.id,name:v.upload.name}]}
if(old.id)next[k][next[k].findIndex(x=>x.id===id)]=rec;else next[k].push(rec);await save(next);if(['activities','trips'].includes(k)&&rec.guests?.length>1)sessionStorage.setItem('c3.group.'+account.email+'.'+fair,JSON.stringify(rec.guests));if(k==='guests'&&rec.plusOf)dayOverview(rec)});
if(k==='activities'&&validDay(d.firstDay)&&validDay(d.lastDay)){
 const hint=document.createElement('small');hint.textContent='Giorni di fiera · '+date(d.firstDay).trim()+' – '+date(d.lastDay).trim();
 form.elements.call.closest('label').before(hint);
 for(const key of ['call','start','end']){
 const input=form.elements[key],day=old[key]?.slice(0,10);
 if(!day||(day>=d.firstDay&&day<=d.lastDay)){input.min=d.firstDay+'T00:00';input.max=d.lastDay+'T23:59:59.999'}
 }
}
if(k==='activities'||k==='trips')configureSharedGuests(k,old);
if(k==='guests'&&fairWindow(d)){
 const range=fairWindow(d),dates=[];for(let day=d.firstDay;day<=d.lastDay;day=shiftDay(day,1))dates.push(day);
 const selected=old.presence||dailyPlans(old).map(p=>p.day);
 form.querySelector('.actions').insertAdjacentHTML('beforebegin','<fieldset><legend>Giorni di presenza in fiera</legend>'+dates.map(day=>'<label><input type="checkbox" name="attendance" value="'+day+'" '+(selected.includes(day)?'checked':'')+'>'+H(date(day))+'</label>').join('')+'</fieldset>'+(!id&&!old.plusOf?'<fieldset><legend>Primo preventivo rimborsi</legend><p>Inserisci gli importi già noti per una giornata. Puoi aggiungere altre date e spese da Presenze e rimborsi.</p><label>Data delle spese<input name="expenseDay" type="date" min="'+range[0]+'" max="'+range[1]+'"></label>'+needKinds.map((kind,i)=>'<label>'+H(kind)+' (€)<input type="number" step=".01" min="0" name="estimate'+i+'"></label>').join('')+'</fieldset>':''));
 }
 if(k==='trips'&&fairWindow(d)){const [lo,hi]=fairWindow(d);for(const field of ['start','end']){const el=form.elements[field];if(el&&!old[field]){el.min=lo+'T00:00';el.max=hi+'T23:59'}}}
}
const labels={areas:'Area',stages:'Gruppo di scaletta',guests:'Ospite e trattativa',activities:'Attività',trips:'Servizio logistico',notes:'Appunto'};
const active=()=>d.guests.filter(g=>g.status!=='Rinunciato'),sum=(a,k)=>a.reduce((n,x)=>n+(Number(x[k])||0),0);
const intersects=(a,b)=>a.some(x=>b.includes(x));
function conflictType(item){return d.activities.includes(item)?'activities':'trips'}
function canFix(item){return role==='admin'||permissions[conflictType(item)==='activities'?'Scalette':'Logistica']==='write'}
function shiftOption(item,other,category){
 if(conflictType(item)!=='activities'||!canFix(item)||!item.start||!item.end||!other.end)return null;
 const ms=v=>Date.parse(v+'Z'), anchor=category==='stage'?item.start:(item.call||item.start);
 // Start after the other engagement. Allow one minute after a transfer arrival.
 const delay=ms(other.end)-ms(anchor)+(conflictType(other)==='trips'?60000:0);
 if(!Number.isFinite(delay)||delay<=0)return null;
 const update={...item};
 for(const k of ['call','start','end'])if(item[k]){
  if(!Number.isFinite(ms(item[k])))return null;
  update[k]=new Date(ms(item[k])+delay).toISOString().slice(0,16);
  if(update[k].slice(0,10)!==item[k].slice(0,10))return null;
 }
 const arrival=update.call||update.start;
 for(const a of d.activities){if(a.id===item.id)continue;
  if(intersects(a.guests,update.guests)&&arrival<a.end&&(a.call||a.start)<update.end)return null;
  if(update.stage&&update.stage===a.stage&&d.stages.find(s=>s.id===a.stage)?.shared!=='Consenti attività parallele'&&update.start<a.end&&a.start<update.end)return null;
 }
 if(d.trips.some(t=>t.kind!=='Hotel'&&intersects(t.guests,update.guests)&&t.start<update.end&&(t.end||t.start)>=arrival))return null;
 return update;
}
function conflictAlert(issue){
 const {message,records}=issue;
 let actions=records.filter(canFix).map(x=>button('Modifica '+x.name,'edit',conflictType(x)+':'+x.id)).join('');
 if(records.length===2){for(const [item,other] of [[records[1],records[0]],[records[0],records[1]]]){
  const option=shiftOption(item,other,issue.category);if(!option)continue;
  actions=button('Sposta '+item.name+' · '+option.start.slice(11)+'–'+option.end.slice(11)+(issue.category==='guest'&&option.call?' (arrivo '+option.call.slice(11)+')':''),'fix-overlap',[item.id,conflictType(other),other.id,option.start,issue.category].join('|'),'primary')+actions;break;
 }}
 return '<div class="alert">'+H(message)+(actions?'<div class="actions">'+actions+'</div>':'')+'</div>';
}
function issues(){const list=[],a=d.activities,t=d.trips;const add=(message,...records)=>list.push({category:'other',message,records});
function conflict(category,x,y){
 const place=r=>a.includes(r)?stageName(r.stage):[r.from,r.to].filter(Boolean).join(' → ')||r.kind;
 const describe=r=>r.name+' · '+place(r)+' · '+date(category==='guest'?(r.call||r.start):r.start)+(r.end?' – '+(r.end.slice(0,10)===r.start.slice(0,10)?r.end.slice(11,16):date(r.end)):'');
 const who=category==='guest'?names(x.guests.filter(id=>y.guests.includes(id)))+' · ':'';
 list.push({category,message:who+describe(x)+' / '+describe(y),records:[x,y]});
}
for(const [i,x] of a.entries()){if(!x.start||!x.stage)add('Da programmare · '+x.name);for(const y of a.slice(i+1)){if(!x.start||!y.start)continue;if(x.stage&&x.stage===y.stage&&d.stages.find(s=>s.id===x.stage)?.shared!=='Consenti attività parallele'&&x.start<y.end&&y.start<x.end)conflict('stage',x,y);if(intersects(x.guests,y.guests)&&(x.call||x.start)<y.end&&(y.call||y.start)<x.end)conflict('guest',x,y)}
for(const y of t.filter(r=>r.kind!=='Hotel'&&r.start&&x.start&&intersects(x.guests,r.guests)))if(y.start<x.end&&(y.end||y.start)>=(x.call||x.start))conflict('guest',x,y)}
const norm=s=>(s||'').trim().toLocaleLowerCase('it');const coincidences=edit()?shuttleMatches(shuttleInputs()):[];
for(const group of coincidences)add('Navetta da coordinare · '+group[0].from+' → '+group[0].to+' · '+date(group[0].start)+' · Apri Logistica');
const trains=t.filter(x=>x.kind==='Treno');
for(const [i,x] of trains.entries())for(const y of trains.slice(i+1)){
 if(intersects(x.guests,y.guests))continue;
 for(const [place,time,desc] of [['to','end','raccolta in stazione'],['from','start','accompagnamento in stazione']]){
 if(x[place]&&norm(x[place])===norm(y[place])&&x[time]&&y[time]&&Math.abs(new Date(x[time])-new Date(y[time]))<=45*60000)add('Valuta '+desc+' per '+names([...x.guests,...y.guests])+' · '+x[place]+' · '+date(x[time])+' / '+date(y[time]));
 }}
const journeys=t.filter(x=>x.kind!=='Hotel'&&x.start&&x.end);
for(const [i,x] of journeys.entries())for(const y of journeys.slice(i+1))if(intersects(x.guests,y.guests)&&x.start<y.end&&y.start<x.end)conflict('guest',x,y);
const today=new Date().toLocaleDateString('sv-SE');for(const g of active())if(g.next&&g.next<=today&&g.status!=='Confermato')add('Da ricontattare · '+g.name+' · '+date(g.next));return list}
const tabs=['Quadro operativo','Budget e aree','Ospiti','Accrediti','Scalette','Logistica','Documenti','Appunti','Accessi'];
function row(title,detail,buttons=''){return '<div class="row"><div><strong>'+H(title)+'</strong><p>'+H(detail)+'</p></div><div class="actions">'+buttons+'</div></div>'}
function block(title,content,actions=''){return '<div class="bar"><h2>'+H(title)+'</h2><div class="actions">'+actions+'</div></div><article>'+content+'</article>'}
const no=s=>'<div class="empty">'+H(s)+'</div>';
function section(k,title,detail,records=d[k]){return block(title,records.map(x=>row(x.name,detail(x),(edit()?button('Modifica','edit',k+':'+x.id):'')+(k==='guests'&&edit()?(!x.plusOf?button('Aggiungi +1','plus',x.id):'')+button('Scheda ospite e accompagnatori','days',x.id)+button('Kit ospite','kit',x.id):''))).join('')||no('Nessuna voce inserita.'),edit()?button('+ '+labels[k],'edit',k+':','primary'):'')}
function render(){if(role==='guest'){rememberPage({fair});root.innerHTML='<div class="hero"><div class="eyebrow">Il mio itinerario</div><h1>'+H(d.name)+'</h1></div>'+d.guests.map(g=>block(g.name,docs('kit',g).map(s=>block(s.title,s.rows.map(reportRow).join(''))).join(''),button('Scarica kit personale','kit',g.id,'primary'))).join('');return}const allowed=role==='admin'?tabs:tabs.filter(t=>Object.hasOwn(permissions,t));if(!allowed.includes(tab))tab=allowed[0];rememberPage({fair,tab});let body='';
if(tab==='Quadro operativo'){const msgs=issues();body='<div class="cards">'+[[d.guests.length,'Persone in elenco · '+(d.guests.length-d.guests.filter(g=>g.plusOf).length)+' ospiti + '+d.guests.filter(g=>g.plusOf).length+' accompagnatori'],[d.activities.length,'Attività concordate'],[d.stages.length,'Gruppi di scaletta'],[msgs.length,'Segnalazioni']].map(([n,s])=>'<div class="card"><strong>'+n+'</strong><span>'+s+'</span></div>').join('')+'</div>'+[['stage','Sovrapposizioni di palco o gruppo (inizio–fine attività)'],['guest','Impegni contemporanei dello stesso ospite'],['other','Altre segnalazioni']].map(([category,title])=>{const group=msgs.filter(x=>x.category===category);return block(title+' · '+group.length,group.map(conflictAlert).join('')||no('Nessuna segnalazione.'),category==='other'&&edit()?button('Aggiungi ospite','edit','guests:','primary'):'')}).join('')}
if(tab==='Quadro operativo'&&role==='admin')body+=block('Situazione del budget',budgetChart(financials(d)));
if(tab==='Accrediti'){
 const states=['Da richiedere','Richiesto','Confermato','Consegnato'];
 body=states.map(state=>{const persons=d.guests.filter(g=>(g.passState||states[0])===state);return block(state+' · '+persons.length,persons.map(g=>row(g.name,[g.plusOf?'Accompagnatore di '+(d.guests.find(x=>x.id===g.plusOf)?.name||'ospite'):'Ospite',areaName(g.area),...(g.presence||[]).map(date)].join(' · '),edit()?button('Aggiorna accredito','pass-state',g.id):'')).join('')||no('Nessun nominativo.'))}).join('');
}
if(tab==='Budget e aree'){const balances=areaBudgets(d);body=block('Budget della fiera',row('Budget assegnato',money(d.budget),edit()?button('Modifica','budget'):'')+row('Da ripartire tra le aree',money(d.budget-sum(d.areas,'amount')))+row('Cachet confermati',money(sum(active().filter(g=>g.status==='Confermato'),'fee')))+row('Logistica prenotata da C3 · a carico della fiera',money(sum(d.trips,'cost')))+row('Preventivo rimborsi separato',money(active().reduce((s,g)=>s+totalRefund(g),0))))+block('Ripartizione per area',d.areas.map(a=>areaCard(a,balances.get(a.id))).join('')||no('Nessuna area inserita.'),edit()?button('+ Area','edit','areas:','primary'):'');const other=balances.get('');if(other.confirmed||other.pending||other.refunds||other.travel)body+=block('Costi senza area',row('Da attribuire','Cachet confermati '+money(other.confirmed/100)+' · Trattative '+money(other.pending/100)+' · Rimborsi '+money(other.refunds/100)+' · Logistica '+money(other.travel/100)));body+=row('Come viene calcolato il residuo','Dal budget assegnato sottraiamo cachet confermati, cachet in trattativa e costi di attività e gestione. Il secondo grafico aggiunge prenotazioni e rimborsi alle spese complessive. Le prenotazioni comprendono gli importi inseriti in Logistica per hotel, spostamenti e pasti. Per una trattativa usiamo l’offerta inserita. Se manca un’offerta positiva, usiamo il cachet richiesto. I rimborsi sono rendicontati separatamente dal budget di area. Le spese logistiche condivise sono ripartite in parti uguali tra gli ospiti associati.');}
if(tab==='Ospiti'){
 const options=[['','Tutte le aree'],...d.areas.map(a=>[a.id,a.name]),['unassigned','Senza area']];
 const saved=sessionStorage.getItem('c3.area.'+account.email+'.'+fair);
 const area=options.some(([id])=>id===saved)?saved:'';
 const matches=g=>!area||(area==='unassigned'?!d.areas.some(a=>a.id===g.area):g.area===area);
 const visible=d.guests.filter(x=>!x.plusOf||!d.guests.some(p=>p.id===x.plusOf)).filter(g=>family(g).some(matches));
 const toolbar='<div class="bar"><label>Filtra per area<select id="guest-area-filter">'+options.map(([id,label])=>'<option value="'+H(id)+'" '+(area===id?'selected':'')+'>'+H(label)+'</option>').join('')+'</select></label><span>'+visible.length+' schede ospite</span></div>';
 body=row('Totale fiera',headcount(d.guests))+(area?row('Area selezionata',headcount(d.guests.filter(matches))):'')+toolbar+section('guests','Ospiti e trattative',g=>[areaName(g.area),g.status,g.plusOf?'+1 di '+(d.guests.find(x=>x.id===g.plusOf)?.name||'ospite'):money(g.fee),g.passState,(g.presence||[]).map(x=>date(x)).join(', '),g.owner,date(g.next).replace('Da programmare',''),...family(g).slice(1).map(x=>'+1 '+x.name)].filter(Boolean).join(' · '),visible);
 if(!visible.length&&area)body=body.replace(no('Nessuna voce inserita.'),no('Nessun ospite per questa area.'));
}
if(tab==='Scalette')body=agendaView();
if(tab==='Logistica')body=logisticsView();
if(tab==='Documenti')body=block('Documenti per la fiera',row('Proposta e preventivo','Programma, aree, ospiti, cachet e logistica.',button('Scarica PDF','quote','','primary'))+row('Preventivo rimborsi spese','Importi per ospite, data e singola esigenza.',button('Scarica PDF','refund')))+block('Documenti personali',d.guests.map(g=>row(g.name,'Itinerario e allegati personali · '+(g.files||[]).length+' biglietti o voucher',button('Scarica kit','kit',g.id))).join('')||no('Inserisci un ospite per generare il suo itinerario.'));
if(tab==='Appunti')body=section('notes','Appunti interni',n=>n.detail);
if(tab==='Accessi'){
 const owner=account.email==='direzione@c3agency.it';
 body=block('Quale accesso vuoi assegnare?',row('Ospite','Vede solo il programma e l’itinerario della scheda ospite che colleghi.')+row('Operatore','Per questa fiera scegli le sezioni che può consultare o modificare.')+row('Amministratore','Gestisce tutte le fiere, i dati e gli accessi di ospiti e operatori.',owner?button('Gestisci amministratori','admin-list'):''))+
 block('Accessi assegnati · '+d.name,members.map(m=>{
 const scope=m.admin?'Amministratore · tutte le fiere':m.kind==='guest'?'Ospite · '+(d.guests.find(g=>g.id===m.guest)?.name||'Scheda ospite'): 'Operatore · '+Object.entries(m.sections||{}).map(([s,p])=>s+' ('+(p==='write'?'modifica':'lettura')+')').join(', ');
 return row(m.email,scope+' · '+(m.ready?'Attivo':m.active?'Authenticator da completare':'Da attivare'),(!m.active&&(!m.admin||owner)?button('Mostra link di attivazione','invite-link',m.email):'')+(!m.admin?button('Modifica accesso','edit-member',m.email):'')+button('Revoca accesso alla fiera','revoke',m.email))
 }).join('')||no('Nessun accesso assegnato a questa fiera.'),button('Aggiungi ospite o operatore','invite','','primary'));
}
root.innerHTML='<div class="hero"><div class="eyebrow">Direzione ospiti / Fiera</div><h1>'+H(d.name)+'</h1></div><nav>'+allowed.map(t=>button(t,'tab',t,t===tab?'on':'')).join('')+'</nav>'+body}
async function fairs(){const list=await api('/api/fairs');fair='';rememberPage({});guideProfile=account.admin?'admin':list[0]?.kind;guideButton.hidden=!guideProfile;root.innerHTML='<div class="hero"><div class="eyebrow">C3 Agency / Direzione ospiti</div><h1>Le mie fiere</h1></div>'+block('Fiere in gestione',list.map(x=>row(x.name,x.summary?'Budget assegnato '+money(x.summary.budget):'Spazio operativo',button('Apri fiera','open',x.id))+(x.summary?budgetChart(x.summary):'')).join('')||no(account.admin?'Crea la prima fiera per iniziare.':'Nessuna fiera assegnata.'),account.admin?button('+ Nuova fiera','new','','primary'):'');if(account.admin&&account.email==='direzione@c3agency.it')root.insertAdjacentHTML('beforeend',button('Gestisci amministratori','admin-list'));offerGuide(guideProfile)}
const dateFields=()=>[f('firstDay','Primo giorno di fiera','date',{required:true}),f('lastDay','Ultimo giorno di fiera','date',{required:true})];
function setupFair(){openForm('Nuova fiera',[f('name','Nome della fiera','text',{required:true}),...dateFields(),f('budget','Budget assegnato (€)','number')],{},async v=>{const r=await api('/api/fairs','POST',v);await loadFair(r.id)})}
function guestReport(g){
 const days=new Map();
 function dayOf(stamp){const key=stamp?.slice(0,10)||'';if(!days.has(key))days.set(key,{agenda:[],activities:[],logistics:[]});return days.get(key)}
 const clock=stamp=>stamp?.slice(11,16)||'Da confermare';
 const full=(stamp,day)=>!stamp?'Da confermare':stamp.slice(0,10)===day?clock(stamp):date(stamp);
 function add(bucket,when,title,detail){bucket.push({when:when||'9999',title,detail})}
 function milestone(when,title,detail){add(dayOf(when).agenda,when?.slice(11)?when:null,clock(when)+' · '+title,detail)}
 for(const day of g.presence||[])dayOf(day);
 for(const a of d.activities.filter(x=>x.guests.includes(g.id))){
  const stamp=a.call||a.start||a.end,day=stamp?.slice(0,10),place=d.stages.find(s=>s.id===a.stage)?.name||'Luogo da confermare';
  const lines=['Arrivo richiesto · '+full(a.call,day)+' · '+place,'Attività · '+full(a.start,day)+' – '+full(a.end,day),a.guestRoles?.[g.id]&&'Il tuo ruolo · '+a.guestRoles[g.id],a.bring&&'Da portare · '+a.bring,a.handoff&&'Consegnare a · '+a.handoff,a.detail];
  add(dayOf(stamp).agenda,stamp,a.name,lines.filter(Boolean).join('\n'));
 }
 for(const t of d.trips.filter(x=>x.guests.includes(g.id))){
  const hotel=t.kind==='Hotel',meal=t.kind==='Pasto',label=hotel?'Check-in':meal?'Pasto':'Partenza';
  const stamp=t.start||t.end,day=stamp?.slice(0,10);
  const details=[label+' · '+full(t.start,day), (hotel?'Check-out':meal?'Fine':'Arrivo')+' · '+full(t.end,day),hotel?(t.to||t.from):[t.from,t.to].filter(Boolean).join(' → '),t.room,t.board,t.carrier,t.serviceNo,t.hotelPhone&&'Reception · '+t.hotelPhone,t.booking&&'Prenotazione · '+t.booking,t.detail].filter(Boolean).join('\n');
  add(dayOf(stamp).agenda,stamp,t.name,details);
  if(t.end&&t.end.slice(0,10)!==t.start?.slice(0,10)&&t.start){add(dayOf(t.end).agenda,t.end,t.name,(hotel?'Check-out':'Fine servizio')+' · '+clock(t.end)+(t.to?'\n'+t.to:''))}
 }
 const parent=g.plusOf&&d.guests.find(x=>x.id===g.plusOf);
 const shared=parent?dailyPlans(parent).map(p=>({...p,items:p.items.filter(n=>n.people?.includes(g.id))})).filter(p=>p.items.length):[];
 for(const p of [...dailyPlans(g),...shared]){const day=dayOf(p.day);for(const n of p.items){
  if(n.people&&!n.people.includes(g.id))continue;
  if(n.tripId&&d.trips.some(t=>t.id===n.tripId&&t.guests.includes(g.id)))continue;
  const stamp=p.day+'T'+(n.time||'');const detail=[n.rooms,n.vehicle,n.route,[n.from,n.to].filter(Boolean).join(' → '),n.time?'Orario · '+n.time:'Orario da confermare'].filter(Boolean).join('\n');
  add(day.agenda,n.time?stamp:null,n.kind,detail);
 }}
 const sections=[];
 for(const [key,day] of [...days].sort(([a],[b])=>(a||'9999').localeCompare(b||'9999'))){
  const title=key?new Intl.DateTimeFormat('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(key+'T12:00:00Z')):'Data da confermare';
  const rows=day.agenda.length?day.agenda.sort((a,b)=>a.when.localeCompare(b.when)):[{title:'Programma',detail:'Nessun impegno programmato.'}];
  sections.push({title,rows});
 }
 const info=[{title:'Referente C3',detail:g.owner||'Da assegnare'},...(totalRefund(g)?[{title:'Rimborso a fine evento',detail:money(totalRefund(g))}]:[]),...(g.terms?[{title:'Condizioni di rimborso',detail:g.terms}]:[]),...(g.files||[]).map(x=>({title:'Allegato',detail:x.name}))];
 if(!sections.length)sections.push({title:'Programma personale',rows:[{title:'Agenda',detail:'Nessun impegno programmato.'}]});
 return [...sections,{title:'Informazioni utili',rows:info}];
}
function fairOverview(){
 const items=[...(d.fairProgram||d.activities)].sort((a,b)=>(a.start||'9999').localeCompare(b.start||'9999'));
 const rows=[];let previous;
 for(const a of items){
 const day=(a.start||a.end||'').slice(0,10);
 if(day!==previous){rows.push({heading:true,title:day?date(day).trim():'Data da confermare',detail:''});previous=day}
 const start=a.start?.slice(11,16)||'Da confermare',end=a.end?(a.end.slice(0,10)===day?a.end.slice(11,16):date(a.end)):'Da confermare';
 rows.push({title:start+' – '+end,detail:a.name});
 }
 return {title:'Programma generale della fiera',rows};
}
function reportRow(x){return x.heading?'<h3 style="border-bottom:2px solid #9ab5d7;padding-bottom:.4rem">'+H(x.title)+'</h3>':'<div class="row"><div><strong>'+H(x.title)+'</strong><p style="white-space:pre-line">'+H(x.detail)+'</p></div></div>'}
function docs(type,g){const mk=(title,rows)=>({title,rows}),r=(title,detail)=>({title,detail}),gs=active(),a=d.activities,t=d.trips;
if(type==='refund')return refundDocument(gs);
if(type==='kit')return guestReport(g);
return [...programSections(),mk('Aree tematiche',d.areas.map(x=>r(x.name,gs.filter(g=>g.area===x.id).map(g=>g.name).join(', ')))),mk('Accrediti',gs.map(g=>r(g.name,[g.plusOf?'+1 di '+(gs.find(x=>x.id===g.plusOf)?.name||'ospite'):'Ospite',g.passState||'Da verificare',...(g.presence||[]).map(date)].join(' · ')))),mk('Ospiti',gs.map(g=>r(g.name,[areaName(g.area),...a.filter(x=>x.guests.includes(g.id)).map(x=>x.name)].join(' · ')))),mk('Preventivo economico',[...gs.filter(g=>!g.plusOf&&['Confermato','In trattativa'].includes(g.status)).map(g=>r(g.name+' · '+areaName(g.area)+' · '+g.status,money(g.status==='Confermato'?g.fee:pendingFee(g)))),r('Totale cachet',money(gs.reduce((n,g)=>n+(g.status==='Confermato'&&!g.plusOf?Number(g.fee)||0:pendingFee(g)),0))),...t.filter(x=>x.cost).map(x=>r(x.kind+' · '+x.name,money(x.cost))),r('Totale logistica',money(sum(t,'cost'))),...areaExtras(d).map(c=>r(c.areaName+' · '+c.name,c.kind+' · '+money(c.amount))),r('Totale proposta',money(gs.reduce((n,g)=>n+(g.status==='Confermato'&&!g.plusOf?Number(g.fee)||0:pendingFee(g)),0)+sum(t,'cost')+extraTotal(d)))]),mk('Condizioni',[r('Logistica','Prenotazioni a cura di C3 Agency. Costi a carico della fiera.'),r('Rimborsi spese','Oggetto di preventivo separato.')])]}
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name.replace(/[\\/:*?"<>|]/g,'-');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
async function action(act,key){
 if(act==='fix-overlap'){
 const [id,type,otherId,start,category]=key.split('|'),item=d.activities.find(a=>a.id===id),other=d[type]?.find(a=>a.id===otherId);
 const option=item&&other&&shiftOption(item,other,category);
 if(!option||option.start!==start)throw Error('Gli orari sono cambiati. Riapri il quadro operativo.');
 const next=structuredClone(d);next.activities[next.activities.findIndex(a=>a.id===id)]=option;
 // A simultaneous change to another booking requires rechecking availability.
 const r=await api(apiPath(),'PUT',{data:next,version});d=next;version=r.version;return render();
 }

if(act==='admin-list'){
 const admins=await api('/api/administrators');rememberPage({admins:true});
 root.innerHTML='<div class="hero"><h1>Amministratori</h1></div>'+block('Accesso a tutte le fiere',admins.map(a=>row(a.email,a.active?'Attivo':'Da attivare',(!a.started&&!a.active?button('Mostra link di attivazione','invite-link',a.email):'')+(a.email===account.email?'':button('Revoca ruolo','admin-remove',a.email)))).join(''),button('Nomina amministratore','admin-add','','primary'))+button('Le mie fiere','admin-back');return;
}
if(act==='admin-back')return fairs();
if(act==='admin-add')return openForm('Nomina amministratore globale',[f('email','Email del nuovo amministratore','email',{required:true})],{},async v=>{
 if(!confirm('Confermi che '+v.email+' potrà gestire tutte le fiere, i dati degli ospiti e gli accessi di staff e ospiti?'))return;
 const result=await api('/api/administrators','POST',v);await action('admin-list');
 if(result.link)window.prompt('Copia e consegna privatamente questo invito personale. Scade tra 24 ore.',result.link);
});
if(act==='admin-remove'&&confirm('Revocare il ruolo globale a '+key+' e chiudere le sue sessioni? Gli accessi assegnati per singola fiera resteranno disponibili.')){await api('/api/administrators','DELETE',{email:key});return action('admin-list')}

if(act==='remove-plus'){
 const child=d.guests.find(x=>x.id===key);if(!child?.plusOf||!(role==='admin'||permissions.Ospiti==='write'))return;
 const parent=child.plusOf;
 if(!confirm('Rimuovere '+child.name+' dagli accompagnatori? Saranno rimossi la scheda, l’accredito, le sue spese personali e il suo eventuale accesso ospite a questa fiera. Le prenotazioni e gli importi condivisi resteranno da verificare.'))return;
 await api(apiPath()+'/companions/'+child.id,'DELETE',{parent,version});
 await loadFair(fair);const host=d.guests.find(x=>x.id===parent);if(host)dayOverview(host);return;
}
if(act==='plus'){const parent=d.guests.find(x=>x.id===key);return editRow('guests','',{plusOf:key,name:'+1 di '+parent.name,passState:'Da richiedere',area:parent.area,status:parent.status,presence:parent.presence||[]})}
if(act==='pass-state'&&tab==='Accrediti'&&edit()){
 const g=d.guests.find(x=>x.id===key);return openForm('Accredito · '+g.name,[f('passState','Stato accredito','select',{required:true,options:options(['Da richiedere','Richiesto','Confermato','Consegnato'])})],{passState:g.passState||'Da richiedere'},v=>{const next=structuredClone(d);next.guests.find(x=>x.id===key).passState=v.passState;return save(next)});
}
if(['area-cost','remove-cost'].includes(act)&&tab==='Budget e aree'&&edit()){
 const [areaId,costId]=key.split('|'),area=d.areas.find(x=>x.id===areaId),cost=area.costs?.find(c=>c.id===costId);
 const update=v=>{const next=structuredClone(d),a=next.areas.find(x=>x.id===areaId);const costs=a.costs||[];a.costs=v?(cost?costs.map(c=>c.id===costId?{...c,...v}:c):[...costs,{...v,id:crypto.randomUUID()}]):costs.filter(c=>c.id!==costId);return save(next)};
 if(act==='remove-cost'){if(cost&&confirm('Eliminare '+cost.name+' dal preventivo di '+area.name+'?'))return update(null);return}
 return openForm('Costo area · '+area.name,[f('name','Descrizione della spesa','text',{required:true}),f('kind','Tipo di costo','select',{required:true,options:options(['Attività','Gestione'])}),f('amount','Importo preventivato (€)','number',{required:true})],cost||{kind:'Gestione'},update);
}
if(act==='delete-activity'){
 if(tab!=='Scalette'||!edit())return;
 const item=d.activities.find(a=>a.id===key);if(!item)return;
 const attendees=names(item.guests);
 if(!confirm('Eliminare '+item.name+' dalla scaletta?'+(item.start?'\n'+date(item.start):'')+(attendees?'\nOspiti: '+attendees:'')+'\nL’attività sarà rimossa dai programmi degli ospiti.'))return;
 const next=structuredClone(d);next.activities=next.activities.filter(a=>a.id!==key);return save(next);
}
if(act==='delete-trip'){
 if(tab!=='Logistica'||!edit())return;
 const trip=d.trips.find(t=>t.id===key);if(!trip)return;
 const people=names(trip.guests);
 if(!confirm('Eliminare dal portale '+trip.name+'?'+(people?'\nOspiti associati: '+people:'')+'\nIl servizio sarà rimosso dagli itinerari e il budget sarà aggiornato. Eventuali richieste di transfer collegate torneranno da organizzare.'))return;
 const next=structuredClone(d);next.trips=next.trips.filter(t=>t.id!==key);return save(next);
}
if(act==='new-trip')return editRow('trips','',{kind:key});
if(act==='shuttle')return shuttleEditor(Number(key));
if(act==='ingroup')return editRow('activities','',{stage:key});
if(act==='days')return dayOverview(d.guests.find(x=>x.id===key));
if(act==='day'){const [id,day]=key.split('|');return dayEditor(d.guests.find(x=>x.id===id),day)}
if(act==='legacy'){const g=d.guests.find(x=>x.id===key);return openForm('Importo precedente da ripartire',[f('refund','Residuo (€)','number')],g,async v=>{const next=structuredClone(d),guest=next.guests.find(x=>x.id===key);guest.refund=v.refund;await save(next);dayOverview(guest)})}
if(act==='new')return setupFair();if(act==='open')return loadFair(key);if(act==='tab'){if(key==='Accessi')members=await api(apiPath()+'/members');tab=key;return render()}if(act==='edit')return editRow(...key.split(':'));
if(act==='budget')return openForm('Budget e calendario fiera',[...dateFields(),f('budget','Budget assegnato (€)','number')],d,v=>save({...d,...v}));
if(act==='invite-link'){const r=await api('/api/invitation-link','POST',{email:key,fair:fair||null});window.prompt('Link personale di attivazione · copia e condividi con il destinatario.',r.link);return}
if(act==='edit-member'){const member=members.find(m=>m.email===key);if(member&&!member.admin)return inviteMember(member);return}
if(act==='invite')return inviteMember();
if(act==='revoke'&&confirm('Revocare questo accesso?')){await api(apiPath()+'/members','DELETE',{email:key});return action('tab','Accessi')}
if(['quote','refund','kit'].includes(act)){const g=d.guests.find(x=>x.id===key),title=act==='kit'?g.name:d.name,subtitle=act==='kit'?'Itinerario personale · '+d.name:act==='refund'?'Preventivo rimborsi spese':'Ospiti, attività e preventivo';
const blob=await makePdf(title,subtitle,act==='kit'?[...guestReport(g),fairOverview()]:docs(act,g),act==='kit');if(act==='kit'&&g.files?.length){let files=[{name:'Itinerario.pdf',blob}];for(const [i,x] of g.files.entries()){const res=await portalFetch(apiPath()+'/files/'+x.id);if(!res.ok)throw Error('Allegato non disponibile: '+x.name);files.push({name:(i+1)+'-'+x.name.replace(/[\\/]/g,'-'),blob:await res.blob()})}return download(await zip(files),title+' - kit.zip')}return download(blob,title+' - '+subtitle+'.pdf')}}
root.addEventListener('change',e=>{if(e.target.id==='guest-area-filter'){sessionStorage.setItem('c3.area.'+account.email+'.'+fair,e.target.value);render();document.getElementById('guest-area-filter')?.focus()}});
root.onclick=async e=>{const b=e.target.closest('[data-act]');if(!b)return;b.disabled=true;try{await action(b.dataset.act,b.dataset.key)}catch(err){alert(err.message)}finally{b.disabled=false}};
$('#switcher').onclick=()=>fairs().catch(e=>alert(e.message));startAccess().catch(e=>root.textContent=e.message);

