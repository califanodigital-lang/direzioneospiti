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
function removeCompanion(data,person){
 const guests=data.guests.filter(g=>g.id!==person);
 for(const g of guests)for(const p of g.days||[]){
   p.items=p.items.filter(n=>!n.people?.includes(person)||n.people.some(id=>id!==person));
   for(const n of p.items)if(n.people?.includes(person))n.people=n.people.filter(id=>id!==person);
 }
 for(const item of [...data.activities,...data.trips]){
   if(item.guests?.includes(person))item.guests=item.guests.filter(id=>id!==person);
   if(item.guestRoles)delete item.guestRoles[person];
 }
 return {...data,guests};
}
function pendingFee(g){return !g.plusOf&&g.status==='In trattativa'?(Number(g.fee)||Number(g.ask)||0):0}
function areaExtras(d){return d.areas.flatMap(area=>(area.costs||[]).map(cost=>({...cost,areaName:area.name})))}
function extraTotal(d){return areaExtras(d).reduce((n,c)=>n+Math.round(100*c.amount),0)/100}
function clearTripLinks(guests,removed){
 if(!removed.length)return;
 const ids=new Set(removed);
 for(const guest of guests)for(const day of guest.days||[])for(const item of day.items||[])if(ids.has(item.tripId))delete item.tripId;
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
function validDay(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s}
function shiftDay(s,n){const dt=new Date(s+'T00:00:00Z');dt.setUTCDate(dt.getUTCDate()+n);return dt.toISOString().slice(0,10)}
function fairWindow(d){if(!validDay(d.firstDay)||!validDay(d.lastDay)||d.lastDay<d.firstDay)return null;const weekday=s=>(new Date(s+'T00:00:00Z').getUTCDay()+6)%7;return [shiftDay(d.firstDay,-weekday(d.firstDay)),shiftDay(d.lastDay,13-weekday(d.lastDay))]}
export const sections=['Budget e aree','Ospiti','Accrediti','Scalette','Logistica','Documenti','Appunti'];
const pick=(x,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(x,k)).map(k=>[k,x[k]]));
export const blank=name=>({name,budget:0,areas:[],guests:[],stages:[],activities:[],trips:[],notes:[]});
export function project(d,g){
 if(g.kind==='admin')return d;
 const out={...blank(d.name),...pick(d,["firstDay","lastDay"])};
 if(g.kind==='guest'){const person=d.guests.find(x=>x.id===g.guest);if(!person)return out;
 out.fairProgram=d.activities.map(a=>pick(a,['name','start','end']));
 const parent=person.plusOf?d.guests.find(x=>x.id===person.plusOf):null;
 const byDay=new Map();
 for(const source of parent?[person,parent]:[person])for(const p of source.days||[]){
   const mine=p.items.filter(n=>Array.isArray(n.people)?n.people.includes(person.id):source.id===person.id);
   if(!mine.length&&source.id!==person.id)continue;
   byDay.set(p.day,[...(byDay.get(p.day)||[]),...mine.map(n=>pick(n,['kind','route','from','to','time','tripId','vehicle','rooms']))]);
 }
 out.guests=[{...pick(person,['id','name','owner','files','presence']),terms:(parent||person).terms,days:[...byDay].map(([day,items])=>({day,items}))}];
 out.activities=d.activities.filter(x=>x.guests.includes(person.id)).map(x=>({...pick(x,['id','name','stage','start','end','call','detail','bring','handoff']),guestRoles:x.guestRoles?.[person.id]?{[person.id]:x.guestRoles[person.id]}:{},guests:[person.id]}));
 out.stages=d.stages.filter(s=>out.activities.some(a=>a.stage===s.id)).map(s=>pick(s,['id','name']));
 out.trips=d.trips.filter(t=>t.guests.includes(person.id)).map(x=>({...pick(x,['id','name','kind','start','end','from','to','detail','room','board','booking','hotelPhone','carrier','serviceNo']),guests:[person.id]}));return out}
 const has=s=>!!g.sections[s],budget=has('Budget e aree'),people=has('Ospiti'),agenda=has('Scalette'),travel=has('Logistica'),docs=has('Documenti');
 if(people||docs)out.fairProgram=d.activities.map(a=>pick(a,['name','start','end']));
 if(budget)out.budget=d.budget;
 if(budget||people||docs||has('Accrediti'))out.areas=d.areas.map(x=>budget?x:pick(x,docs?['id','name','costs']:['id','name']));
 if(agenda||docs){out.stages=d.stages;out.activities=d.activities}else if(travel){out.activities=d.activities.map(x=>pick(x,['id','name','guests','call','start','end']))}
 if(travel||docs)out.trips=d.trips;else if(budget)out.trips=d.trips.map(x=>pick(x,['id','cost','guests']));
 if(people)out.guests=d.guests;
 else if(budget||agenda||travel||docs||has("Accrediti"))out.guests=d.guests.map(x=>{const keys=['id','name'];if(has('Accrediti')||docs)keys.push('passState','presence','plusOf','area');if(budget||docs)keys.push('area','status','fee','refund');if(budget)keys.push('ask','plusOf');if(docs)keys.push('owner','files','terms','days');else if(travel)keys.push('days','status');const rec=pick(x,keys);if(budget&&!docs&&!travel)rec.days=(x.days||[]).map(day=>({day:day.day,items:day.items.map(n=>pick(n,['amount','mode']))}));return rec});
 if(has('Appunti'))out.notes=d.notes;return out
}
const owner={firstDay:'Budget e aree',lastDay:'Budget e aree',budget:'Budget e aree',areas:'Budget e aree',guests:'Ospiti',stages:'Scalette',activities:'Scalette',trips:'Logistica',notes:'Appunti'};
export function mergeChanges(current,incoming,g){
 if(!incoming||typeof incoming!=='object')return null;
 const visible=project(current,g),next={...current};
 for(const [field,section] of Object.entries(owner)){if(JSON.stringify(visible[field])===JSON.stringify(incoming[field]))continue;
 if(g.kind!=='admin'&&g.sections[section]!=='write'){
 if(field==='guests'&&g.sections.Accrediti==='write'&&Array.isArray(incoming.guests)){
 const states=new Map(incoming.guests.map(x=>[x.id,x.passState]));
 const withStates=x=>{const state=states.get(x.id);return state===x.passState?x:{...x,passState:state}};
 if(incoming.guests.every(x=>x.passState===undefined||['Da richiedere','Richiesto','Confermato','Consegnato'].includes(x.passState))&&JSON.stringify(visible.guests.map(withStates))===JSON.stringify(incoming.guests)){next.guests=current.guests.map(withStates);continue}
 }
 if(field==='guests'&&g.sections['Logistica']==='write'){const copy=structuredClone(visible.guests);
 if(!Array.isArray(incoming.guests))return null;
 for(const x of copy){const y=incoming.guests.find(v=>v.id===x.id);for(const [i,p] of (x.days||[]).entries())for(const [j,n] of p.items.entries()){const candidate=y?.days?.[i]?.items?.[j];if(candidate?.tripId!==n.tripId&&n.kind==='Transfer'&&typeof candidate?.tripId==='string')n.tripId=candidate.tripId}}
 if(JSON.stringify(copy)!==JSON.stringify(incoming.guests))return null;
 next.guests=current.guests.map(x=>{const y=copy.find(v=>v.id===x.id);return y?{...x,days:y.days||[]}:x});continue}
 return null}
 if(field==='firstDay'||field==='lastDay'){if(!validDay(incoming[field]))return null}
 else if(field==='budget'){if(!Number.isFinite(incoming.budget)||incoming.budget<0)return null}
 else if(!Array.isArray(incoming[field])||incoming[field].some(x=>!x||typeof x.id!=='string')||new Set(incoming[field].map(x=>x.id)).size!==incoming[field].length)return null;
 if(field==='areas'&&incoming.areas.some(a=>a.costs!==undefined&&(!Array.isArray(a.costs)||a.costs.some(c=>!c||typeof c.id!=='string'||typeof c.name!=='string'||!c.name.trim()||!['Attività','Gestione'].includes(c.kind)||!Number.isFinite(c.amount)||c.amount<0))))return null;
 next[field]=incoming[field]
 }return next
}

import postgres from "npm:postgres@3.4.7";
import { createHash,createHmac,randomBytes,pbkdf2Sync,timingSafeEqual,createCipheriv,createDecipheriv } from "node:crypto";
import {Buffer} from "node:buffer";
const origin='https://direzioneospiti.c3agency.it';
const db=postgres(Deno.env.get('SUPABASE_DB_URL'),{max:1,prepare:false,idle_timeout:15});
const S='direzione_ospiti';
const hash=v=>createHash('sha256').update(v).digest('hex');
const random=()=>randomBytes(32).toString('base64url');
function err(status,message){throw Object.assign(Error(message),{status})}
const denied=()=>err(404,'Risorsa non disponibile');
let appKey;function secretKey(){const x=appKey;if(!x||x.length<32)err(503,'Configurazione Authenticator in corso');return Buffer.from(hash(x),'hex')}
function seal(s){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',secretKey(),iv);return Buffer.concat([iv,c.update(s,'utf8'),c.final(),c.getAuthTag()])}
function unseal(raw){const b=Buffer.from(raw),c=createDecipheriv('aes-256-gcm',secretKey(),b.subarray(0,12));c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString()}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function newSecret(){return Array.from(randomBytes(32),v=>alphabet[v&31]).join('')}
function otp(secret,step){let bits=0,v=0,key=[];for(const c of secret){v=(v<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){key.push((v>>>(bits-8))&255);bits-=8}}const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(step));const digest=createHmac('sha1',Buffer.from(key)).update(buf).digest(),i=digest[19]&15;return ((digest.readUInt32BE(i)&0x7fffffff)%1000000).toString().padStart(6,'0')}
function verify(secret,code,last=-1){if(!/^\d{6}$/.test(code))return -1;let now=Math.floor(Date.now()/30000);return [now,now-1,now+1].find(i=>i>Number(last)&&timingSafeEqual(Buffer.from(otp(secret,i)),Buffer.from(String(code))))??-1}
async function derive(pass,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveBits']);return salt+':'+Buffer.from(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:Buffer.from(salt,'hex'),iterations:600000},key,256)).toString('hex')}
const uuid=()=>crypto.randomUUID();
async function limit(key,max){const [r]=await db`insert into direzione_ospiti.attempts values(${key},1,now()+interval '15 minutes') on conflict(key) do update set count=case when attempts.until_at<=now() then 1 else attempts.count+1 end,until_at=case when attempts.until_at<=now() then excluded.until_at else attempts.until_at end returning count`;if(r.count>max)err(429,'Troppi tentativi. Riprova più tardi.')}
async function session(sql,email){const raw=random();await sql`insert into direzione_ospiti.sessions values(${hash(raw)},${email},now()+interval '8 hours')`;return {session:raw}}
async function bounded(req,max){const reader=req.body?.getReader();if(!reader)return new Uint8Array();let chunks=[],size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();err(413,'File troppo grande')}chunks.push(value)}return Buffer.concat(chunks,size)}
async function enroll(sql,email){
 const challenge=random(), secret=newSecret(), until=new Date(Date.now()+5*60*1000);
 const rows=await sql`update direzione_ospiti.activations set enrollment_digest=${hash(challenge)},enrollment_until=${until},totp_secret_ciphertext=case when length(totp_secret_ciphertext)=0 then ${seal(secret)} else totp_secret_ciphertext end where email=${email} returning totp_secret_ciphertext`;
 if(!rows.length)err(403,'Richiedi un nuovo invito');
 return {challenge,email,secret:unseal(rows[0].totp_secret_ciphertext),expires:until.toISOString()};
}
Deno.serve(async req=>{
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,content-type,apikey,x-c3-session','Access-Control-Allow-Methods':'GET,POST,DELETE,PUT,OPTIONS','Cache-Control':'no-store','Vary':'Origin'};
 const reply=(v,status=200)=>Response.json(v,{status,headers});
 try{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 const path=new URL(req.url).pathname.split('/api/')[1],m=req.method;
 if(path==='health')return reply({ok:true});
 if(req.headers.get('origin')!==origin)err(403,'Origine non autorizzata');
 const json=async()=>{const b=await bounded(req,8000000);try{return JSON.parse(new TextDecoder().decode(b))}catch{err(400,'JSON non valido')}};
 if(!appKey){const [k]=await db`select decrypted_secret from vault.decrypted_secrets where name='c3_direzione_ospiti_totp_v1'`;appKey=k?.decrypted_secret}
 if(path==='login'&&m==='POST'){
 const v=await json(),email=String(v.email||'').trim().toLowerCase(),pass=String(v.password||'');
 if(pass.length>512||email.length>254)err(400,'Credenziali non valide');
 await limit('login/'+hash(email),15);await limit('ip/'+hash((req.headers.get('x-forwarded-for')||'unknown').split(',')[0]),150);
 const [a]=await db`select * from direzione_ospiti.accounts where email=${email}`;
 const saved=a?.password_hash||('00'.repeat(16)+':'+'00'.repeat(32)),candidate=await derive(pass,saved.split(':')[0]);
 if(a?.password_hash&&!a.totp_secret_ciphertext&&timingSafeEqual(Buffer.from(saved),Buffer.from(candidate)))return reply(await enroll(db,email));
 const step=a?.totp_secret_ciphertext?verify(unseal(a.totp_secret_ciphertext),String(v.code),a.last_totp_step):-1;
 if(!timingSafeEqual(Buffer.from(saved),Buffer.from(candidate))||step<0)err(401,'Credenziali o codice non validi');
 return reply(await db.begin(async s=>{const rows=await s`update direzione_ospiti.accounts set last_totp_step=${step} where email=${email} and last_totp_step<${step} and password_hash=${saved} returning email`;if(!rows.length)err(401,'Codice già utilizzato');return session(s,email)}))}
 if(path==='activate'&&m==='POST'){
 const v=await json(),digest=hash(String(v.token)),[a]=await db`select email from direzione_ospiti.activations where digest=${digest} and expires>now()`;
 if(!a)err(400,'Invito scaduto. Accedi con email e password se hai già iniziato la configurazione.');
 if(v.inspect===true)return reply({email:a.email});
 await limit('activate/'+digest,25);const pass=String(v.password||'');
 if(pass.length<12||pass.length>512)err(400,'Scegli una password di almeno 12 caratteri');
 const encoded=await derive(pass,randomBytes(16).toString('hex'));
 return reply(await db.begin(async sql=>{const [changed]=await sql`update direzione_ospiti.accounts set password_hash=${encoded} where email=${a.email} and password_hash is null and exists(select 1 from direzione_ospiti.activations where digest=${digest} and expires>now()) returning email`;if(!changed)err(409,'Password già impostata. Accedi dalla pagina principale.');return enroll(sql,a.email)}))}
 if(path==='enroll'&&m==='POST'){const v=await json(),digest=hash(String(v.challenge));
 const [pending]=await db`select email from direzione_ospiti.activations where enrollment_digest=${digest} and enrollment_until>clock_timestamp()`;
 if(!pending)err(401,'Tempo scaduto. Accedi di nuovo.');
 await limit('enroll/'+hash(pending.email),15);
 return reply(await db.begin(async sql=>{const [a]=await sql`select * from direzione_ospiti.activations where enrollment_digest=${digest} and enrollment_until>clock_timestamp() for update`;if(!a)err(401,'Tempo scaduto. Accedi di nuovo.');
 const step=verify(unseal(a.totp_secret_ciphertext),String(v.code));if(step<0)err(400,'Codice Authenticator non valido');
 const [valid]=await sql`delete from direzione_ospiti.activations where enrollment_digest=${digest} and enrollment_until>clock_timestamp() returning email`;if(!valid)err(401,'Tempo scaduto. Accedi di nuovo.');
 await sql`update direzione_ospiti.accounts set totp_secret_ciphertext=${a.totp_secret_ciphertext},last_totp_step=${step} where email=${a.email}`;return session(sql,a.email)}))}
 const bearer=req.headers.get('x-c3-session')||req.headers.get('authorization')||'';if(!bearer.startsWith('Bearer '))err(401,'Accedi per continuare');const digest=hash(bearer.slice(7));
 const [u]=await db`select a.email,a.admin from direzione_ospiti.accounts a join direzione_ospiti.sessions s using(email) where s.digest=${digest} and expires>now()`;if(!u)err(401,'Sessione scaduta');

 if(path==='invitation-link'&&m==='POST'){
   if(!u.admin)denied();
   const v=await json(),email=String(v.email||'').trim().toLowerCase();
   return reply(await db.begin(async sql=>{
     const [a]=await sql`select admin,password_hash from direzione_ospiti.accounts where email=${email} for update`;
     if(!a)denied();
     if(a.admin){if(u.email!=='direzione@c3agency.it')denied()}
     else if(!(await sql`select 1 from direzione_ospiti.grants where fair=${v.fair} and email=${email}`).length)denied();
     if(a.password_hash)err(409,'Password già impostata. La persona può accedere dalla pagina principale.');
     const [current]=await sql`select invite_ciphertext from direzione_ospiti.activations where email=${email} and expires>now()`;
     if(current?.invite_ciphertext)return {link:origin+'/#attiva='+unseal(current.invite_ciphertext)};
     const raw=random();
     await sql`insert into direzione_ospiti.activations(digest,email,invite_ciphertext,totp_secret_ciphertext,expires) values(${hash(raw)},${email},${seal(raw)},${seal(newSecret())},now()+interval '24 hours') on conflict(email) do update set digest=excluded.digest,invite_ciphertext=excluded.invite_ciphertext,totp_secret_ciphertext=excluded.totp_secret_ciphertext,expires=excluded.expires,enrollment_digest=null,enrollment_until=null`;
     return {link:origin+'/#attiva='+raw};
   }));
 }
 if(path==='administrators'){
   if(!u.admin||u.email!=='direzione@c3agency.it')denied();
   if(m==='GET')return reply(await db`select email,(password_hash is not null) as started,(totp_secret_ciphertext is not null) as active from direzione_ospiti.accounts where admin order by email`);
   if(!['POST','DELETE'].includes(m))denied();
   const v=await json(),email=String(v.email||'').trim().toLowerCase();
   if(email===u.email||email.length>254||!/^\S+@\S+\.\S+$/.test(email))err(400,'Indirizzo non valido');
   return reply(await db.begin(async sql=>{
     if(m==='DELETE'){
       await sql`update direzione_ospiti.accounts set admin=false where email=${email} and admin`;
       await sql`delete from direzione_ospiti.sessions where email=${email}`;
       return {ok:true};
     }
     const [a]=await sql`insert into direzione_ospiti.accounts(email,admin) values(${email},true) on conflict(email) do update set admin=true returning password_hash`;
     await sql`delete from direzione_ospiti.sessions where email=${email}`;
     if(a.password_hash)return {link:null};
     const raw=random();
     await sql`insert into direzione_ospiti.activations(digest,email,invite_ciphertext,totp_secret_ciphertext,expires) values(${hash(raw)},${email},${seal(raw)},${seal(newSecret())},now()+interval '24 hours') on conflict(email) do update set digest=excluded.digest,invite_ciphertext=excluded.invite_ciphertext,totp_secret_ciphertext=excluded.totp_secret_ciphertext,expires=excluded.expires,enrollment_digest=null,enrollment_until=null`;
     return {link:origin+'/#attiva='+raw};
   }));
 }
 if(path==='me'&&m==='GET')return reply({...u,tutorials:(await db`select profile from direzione_ospiti.tutorials where email=${u.email}`).map(x=>x.profile)});
 if(path==='logout'&&m==='POST'){await db`delete from direzione_ospiti.sessions where digest=${digest}`;return reply({ok:true})}
 if(path==='tutorial'&&m==='POST'){const {profile}=await json();if(!['guest','admin','staff'].includes(profile))err(400,'Profilo non valido');await db`insert into direzione_ospiti.tutorials values(${u.email},${profile}) on conflict do nothing`;return reply({ok:true})}
 if(path==='fairs'&&m==='GET')return reply(u.admin?(await db`select id,name,data from direzione_ospiti.fairs order by name`).map(({id,name,data})=>({id,name,summary:financials(data)})):await db`select f.id,f.name,g.kind from direzione_ospiti.fairs f join direzione_ospiti.grants g on g.fair=f.id where email=${u.email} order by f.name`);
 if(path==='fairs'&&m==='POST'&&u.admin){const {name,budget,firstDay,lastDay}=await json();if(!fairWindow({firstDay,lastDay}))err(400,"Indica inizio e fine della fiera.");if(typeof name!=='string'||!name.trim()||!Number.isFinite(budget)||budget<0)err(400,'Dati fiera non validi');return reply((await db`insert into direzione_ospiti.fairs(name,data) values(${name},${db.json({...blank(name),budget,firstDay,lastDay})}) returning id`)[0])}
 const match=path?.match(/^fairs\/([a-f0-9-]{36})(?:\/(members|files|companions)(?:\/([a-f0-9-]{36}))?)?$/);if(!match)denied();
 const [,id,sub,file]=match;const g=u.admin?{kind:'admin',sections:Object.fromEntries(sections.map(x=>[x,'write']))}:(await db`select kind,sections,guest from direzione_ospiti.grants where fair=${id} and email=${u.email}`)[0];if(!g)denied();
 const [fair]=await db`select data,version from direzione_ospiti.fairs where id=${id}`;if(!fair)denied();const d=fair.data;
 if(sub==='companions'){
   if(!file||m!=='DELETE'||(!u.admin&&g.sections.Ospiti!=='write'))denied();
   const v=await json();
   return reply(await db.begin(async sql=>{
     if(!u.admin){const [right]=await sql`select sections from direzione_ospiti.grants where fair=${id} and email=${u.email} and kind='staff' for share`;if(right?.sections.Ospiti!=='write')denied()}
     const [current]=await sql`select data,version from direzione_ospiti.fairs where id=${id} for update`;
     if(!current||Number(current.version)!==v.version)err(409,'La fiera è stata aggiornata. Ricarica la scheda prima di rimuovere il +1.');
     const child=current.data.guests.find(x=>x.id===file);
     if(!child?.plusOf||child.plusOf!==v.parent)denied();
     const next=removeCompanion(current.data,file);
     await sql`delete from direzione_ospiti.grants where fair=${id} and kind='guest' and guest=${file}`;
     await sql`update direzione_ospiti.fairs set data=${sql.json(next)},version=version+1 where id=${id}`;
     return {ok:true};
   }));
 }
 if(sub==='members'){if(!u.admin)denied();if(m==='GET')return reply(await db`select email,kind,sections,guest,admin,(password_hash is not null) as active,(accounts.totp_secret_ciphertext is not null) as ready from direzione_ospiti.grants join direzione_ospiti.accounts using(email) where fair=${id}`);
 const v=await json(),email=String(v.email||'').trim().toLowerCase();if(email.length>254||!/^\S+@\S+\.\S+$/.test(email)||email===u.email)err(400,'Indirizzo non valido');
 if(m==='DELETE'){await db`delete from direzione_ospiti.grants where fair=${id} and email=${email}`;return reply({ok:true})}
 if(m==='POST'||m==='PUT'){const perms={};if(v.kind==='staff')for(const s of sections){if(['read','write'].includes(v.sections?.[s]))perms[s]=s==='Documenti'?'read':v.sections[s]}
 if(!['staff','guest'].includes(v.kind)||(v.kind==='staff'?!Object.keys(perms).length:!d.guests.some(x=>x.id===v.guest)))err(400,'Assegnazione non valida');
 if(m==='PUT'){
   return reply(await db.begin(async sql=>{
     const [a]=await sql`select admin from direzione_ospiti.accounts where email=${email} for update`;
     if(!a||a.admin)err(409,'Controlla il ruolo nella lista aggiornata.');
     const previous=v.previous;
     if(!previous)err(400,'Riapri la scheda di accesso.');
     const updated=await sql`update direzione_ospiti.grants set kind=${v.kind},sections=${sql.json(perms)},guest=${v.kind==='guest'?v.guest:null}
       where fair=${id} and email=${email} and kind=${previous.kind} and sections::jsonb=${sql.json(previous.sections||{})}::jsonb and guest is not distinct from ${previous.guest??null}
       returning email`;
     if(!updated.length)err(409,'Accesso modificato o revocato nel frattempo. Chiudi la finestra e riapri la sezione Accessi.');
     return {ok:true};
   }));
 }
 return reply(await db.begin(async s=>{await s`insert into direzione_ospiti.accounts(email) values(${email}) on conflict do nothing`;await s`insert into direzione_ospiti.grants values(${id},${email},${v.kind},${s.json(perms)},${v.kind==='guest'?v.guest:null}) on conflict(fair,email) do update set kind=excluded.kind,sections=excluded.sections,guest=excluded.guest`;const [a]=await s`select password_hash,admin from direzione_ospiti.accounts where email=${email} for update`;if(a.admin)err(400,'Usa la gestione amministratori');if(a.password_hash)return {link:null};const raw=random();await s`insert into direzione_ospiti.activations(digest,email,invite_ciphertext,totp_secret_ciphertext,expires) values(${hash(raw)},${email},${seal(raw)},${seal(newSecret())},now()+interval '24 hours') on conflict(email) do update set digest=excluded.digest,invite_ciphertext=excluded.invite_ciphertext,totp_secret_ciphertext=excluded.totp_secret_ciphertext,expires=excluded.expires`;return {link:origin+'/#attiva='+raw}}))}denied()}
 if(sub==='files'){if(m==='GET'&&file){if(!u.admin&&!project(d,g).guests.some(x=>x.files?.some(f=>f.id===file)))denied();const [f]=await db`select bytes from direzione_ospiti.files where fair=${id} and id=${file}`;if(!f)denied();return new Response(f.bytes,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment'}})}
 if(m==='POST'&&!file&&(u.admin||g.sections.Ospiti==='write')){const b=await bounded(req,15e6);if(Buffer.from(b.subarray(0,5)).toString()!=='%PDF-')err(400,'Serve un PDF');return reply((await db`insert into direzione_ospiti.files(fair,bytes) values(${id},${b}) returning id`)[0])}denied()}
 if(m==='GET')return reply({role:g.kind,sections:g.sections,data:project(d,g),version:Number(fair.version)});
 if(m==='PUT'&&g.kind!=='guest'){const v=await json();if(v.version!==Number(fair.version))err(409,'Riapri la fiera prima di salvare');const next=mergeChanges(d,v.data,g);if(!next)err(403,'Modifica non consentita');validateSchedule(d,next);const retained=new Set(next.trips.map(t=>t.id));const removedTrips=d.trips.filter(t=>!retained.has(t.id)).map(t=>t.id);clearTripLinks(next.guests,removedTrips);const r=await db`update direzione_ospiti.fairs set data=${db.json(next)},version=version+1 where id=${id} and version=${v.version} and (${u.admin} or exists(select 1 from direzione_ospiti.grants where fair=${id} and email=${u.email} and kind=${g.kind} and sections=${db.json(g.sections)})) returning version`;if(!r.length)err(409,'Riapri la fiera');return reply({version:Number(r[0].version),removedTrips})}denied()
 }catch(e){return reply({error:e.status?e.message:'Errore del servizio'},e.status||500)}
});

function validateSchedule(old,next){
 const previousActivities=new Map(old.activities.map(a=>[a.id,a]));
 for(const activity of next.activities){const message=checkActivityDates(activity,previousActivities.get(activity.id),next);if(message)err(400,message)}
 const range=fairWindow(next);
 if((next.firstDay||next.lastDay)&&!range)err(400,'Controlla le date della fiera.');
 function expenseDate(value,prior){if(!value||value===prior)return;const day=value.slice(0,10);if(!range||!validDay(day)||day<range[0]||day>range[1])err(400,range?'Le spese devono cadere tra '+range.join(' e '):'Imposta prima le date della fiera in Budget e aree.')}
 for(const trip of next.trips){const prev=old.trips.find(t=>t.id===trip.id);expenseDate(trip.start,prev?.start);expenseDate(trip.end,prev?.end)}
 for(const g of next.guests){const prev=old.guests.find(x=>x.id===g.id);
 if(!prev&&(!range||!g.presence?.length))err(400,'Seleziona i giorni di presenza nella fiera.');
 if(JSON.stringify(prev?.presence)!==JSON.stringify(g.presence)&&(!range||!Array.isArray(g.presence)||!g.presence.length||g.presence.some(day=>!validDay(day)||day<next.firstDay||day>next.lastDay)))err(400,'Presenze fuori dalle date della fiera.');
 if(g.plusOf&&(!next.guests.some(x=>x.id===g.plusOf&&!x.plusOf)||g.fee||g.ask))err(400,'Verifica ospite collegato e cachet del +1.');
 for(const p of g.days||[]){const prior=prev?.days?.find(x=>x.day===p.day);if(!prior||JSON.stringify(p.items)!==JSON.stringify(prior.items))expenseDate(p.day,null)}
 }
}
