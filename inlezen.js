// Maakt clubrecords van ranglijsten die je zelf bij SwimRankings hebt gedownload.
// SwimRankings telt leeftijd per kalenderjaar. De club telt per seizoen: de leeftijd die je wordt tussen 1 augustus en 31 juli.
// Daarom rekent dit bestand de leeftijd zelf uit. Geboortedatums blijven op dit apparaat.
const IN_SLAG={vs:"Vrije slag",ru:"Rugslag",ss:"Schoolslag",vl:"Vlinderslag",ws:"Wisselslag"},IN_BAAN={SCM:"25m",LCM:"50m"},SEIZOEN=8;
let IN=null; // {tijden, lijsten, groepen, plan}
const inMeld=(t,goed)=>{$("inMsg").className=goed?"ok":"fout";$("inMsg").textContent=t};
const inDatum=v=>{
  if(/^\d{4,6}(\.\d+)?$/.test(v))return new Date(Date.UTC(1899,11,30)+Math.floor(+v)*864e5).toISOString().slice(0,10);
  const m=/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})/.exec(v);return m?`${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`:null;
};
const inTijd=v=>{const m=/^(?:(\d{1,2}):)?(\d{1,2})\.(\d{2})$/.exec(v);return m&&+m[2]<60?`${+(m[1]||0)}:${m[2].padStart(2,"0")}.${m[3]}`:null};
const inNaam=n=>{const [a,v]=n.split(",").map(x=>x.trim());return v?`${v} ${a.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu,(x,s,l)=>s+l.toUpperCase()).replace(/\b(Van|Der|Den|De|Ter|Ten|Te|Het|'T)\b(?=\s)/g,x=>x.toLowerCase())}`:n};
function seizoensleeftijd(geboren,datum){
  const [gj,gm]=geboren.split("-").map(Number),[j,m]=datum.split("-").map(Number),start=m>=SEIZOEN?j:j-1;
  return (gm>=SEIZOEN?start:start+1)-gj;
}
async function inXlsx(buf){
  const d=new DataView(buf),dec=new TextDecoder(),z=new Map();let e=buf.byteLength-22;
  while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw Error("geen xlsx");
  let p=d.getUint32(e+16,true);
  for(let i=d.getUint16(e+10,true);i>0;i--){
    const methode=d.getUint16(p+10,true),lang=d.getUint32(p+20,true),n=d.getUint16(p+28,true),x=d.getUint16(p+30,true),c=d.getUint16(p+32,true),kop=d.getUint32(p+42,true);
    const s=kop+30+d.getUint16(kop+26,true)+d.getUint16(kop+28,true);
    z.set(dec.decode(new Uint8Array(buf,p+46,n)),()=>{const b=new Blob([new Uint8Array(buf,s,lang)]);return methode?new Response(b.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text():b.text()});
    p+=46+n+x+c;
  }
  const xml=async n=>new DOMParser().parseFromString(await z.get(n)(),"application/xml"),el=(x,n)=>[...x.getElementsByTagNameNS("*",n)];
  const ss=el(await xml("xl/sharedStrings.xml"),"si").map(x=>el(x,"t").map(t=>t.textContent).join(""));
  const doel=new Map(el(await xml("xl/_rels/workbook.xml.rels"),"Relationship").map(r=>[r.getAttribute("Id"),r.getAttribute("Target").replace(/^\/?(xl\/)?/,"xl/")]));
  const uit=[];
  for(const s of el(await xml("xl/workbook.xml"),"sheet")){
    const rijen=el(await xml(doel.get(s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id"))),"row").map(r=>{
      const rij=[];el(r,"c").forEach(c=>{const k=[...c.getAttribute("r").match(/^[A-Z]+/)[0]].reduce((s,l)=>s*26+l.charCodeAt(0)-64,0)-1,v=el(c,"v")[0]?.textContent??"";rij[k]=(c.getAttribute("t")==="s"?ss[+v]??"":v).trim()});
      return Array.from(rij,x=>x??"")});
    uit.push({naam:s.getAttribute("name"),rijen});
  }
  return uit;
}
function inLees(bladen,tijden,lijsten){
  const nodig=["COURSE","GENDER","DISTANCE","STROKE","FULLNAME","BIRTHDATE","SWIMTIME","MEETDATE","MEETCITY"];let raak=0;
  for(const {naam:blad,rijen} of bladen){
    // Geen tussentijden ("Lap"), estafettes ("4 x") of "Top Results"
    const b=/^(\d+)m (vs|ru|ss|vl|ws)$/.exec(blad),h=rijen.findIndex(r=>r.includes("FULLNAME")&&r.includes("SWIMTIME"));if(!b||h<0)continue;
    const k=Object.fromEntries(nodig.map(n=>[n,rijen[h].indexOf(n)]));if(nodig.some(n=>k[n]<0))continue;
    const titel=rijen[0][0]||"",jaar=/(?:^|,)\s*(\d{1,2}) jaar\s*$/.exec(titel);
    for(const r of rijen.slice(h+1)){
      const w=n=>r[k[n]]||"",tijd=inTijd(w("SWIMTIME")),datum=inDatum(w("MEETDATE")),geboren=inDatum(w("BIRTHDATE")),baan=IN_BAAN[w("COURSE")],sexe={M:"m",F:"v"}[w("GENDER")];
      if(!w("FULLNAME")||!tijd||!datum||!geboren||!baan||!sexe||w("DISTANCE")!==b[1]||w("STROKE")!==b[2])continue;
      if(jaar)lijsten.add(sexe+baan+jaar[1]);
      const t={sexe,baan,slag:IN_SLAG[b[2]],afstand:+b[1],naam:inNaam(w("FULLNAME")),tijd,h:honderdsten(tijd),datum,plaats:w("MEETCITY"),leeftijd:seizoensleeftijd(geboren,datum)};
      tijden.set([sexe,baan,t.slag,t.afstand,w("FULLNAME"),geboren,tijd,datum].join("|"),t);raak++;
    }
  }
  return raak;
}
const inSexe=c=>/\b(dames|vrouwen|meisjes|girls|women)\b/i.test(c)?"v":/\b(heren|mannen|jongens|boys|men)\b/i.test(c)?"m":"";
// Zoekt een bestaande categorie bij geslacht en leeftijd, anders een voorstel
function inCategorie(sexe,l){
  const pas=[...new Set(data.map(r=>r.categorie))].filter(c=>inSexe(c)===sexe).map(c=>{
    const n=(c.match(/\d+/g)||[]).map(Number);
    if(n.length===1&&/\+|ouder/i.test(c))return l>=n[0]?{c,w:100+l-n[0]}:null;
    if(n.length===1&&/jonger|onder|t\/m/i.test(c))return l<=n[0]?{c,w:100+n[0]-l}:null;
    if(n.length===2)return l>=n[0]&&l<=n[1]?{c,w:10}:null;
    return n.length===1&&n[0]===l?{c,w:0}:null}).filter(Boolean).sort((a,b)=>a.w-b.w);
  return pas[0]?.c||`${sexe==="m"?(l<19?"Jongens":"Heren"):(l<19?"Meisjes":"Dames")} ${l} jaar`;
}
$("inKnop").onclick=()=>$("inBestand").click();
$("inBestand").onchange=async()=>{
  const l=[...$("inBestand").files],tijden=new Map(),lijsten=new Set(),fout=[];$("inBestand").value="";if(!l.length)return;
  $("inUit").innerHTML="";IN=null;$("inMsg").className="";$("inMsg").textContent="Bezig met lezen...";
  for(const f of l){try{if(f.size>20e6||!inLees(await inXlsx(await f.arrayBuffer()),tijden,lijsten))throw 0}catch(e){fout.push(f.name)}}
  if(!tijden.size)return inMeld("Hierin staan geen tijden die ik herken. Kies de Excel-lijst van de club, met SwimRankings op Nederlands.");
  await laad();
  $("inMsg").textContent="";if(fout.length)inMeld(`Niet gelezen: ${fout.join(", ")}. De andere lijsten wel.`);
  const g=new Map();
  for(const t of tijden.values()){const k=t.sexe+t.leeftijd;if(!g.has(k))g.set(k,{sexe:t.sexe,l:t.leeftijd,tijden:[]});g.get(k).tijden.push(t)}
  IN={lijsten,groepen:[...g.values()].sort((a,b)=>a.l-b.l||(a.sexe==="m"?-1:1))};
  inGroepen();
};
// Een seizoen loopt over twee kalenderjaren, dus voor 12 jaar zijn de lijsten van 11, 12 en 13 jaar nodig
function inMist(g){
  const uit=["25m","50m"].map(b=>{const m=[g.l-1,g.l,g.l+1].filter(x=>!IN.lijsten.has(g.sexe+b+x));return m.length?`${b}: ${m.join(", ")} jaar`:""}).filter(Boolean);
  return uit.length?"Lijst ontbreekt voor "+uit.join("; "):"";
}
function inGroepen(){
  const midden=g=>["25m","50m"].some(b=>IN.lijsten.has(g.sexe+b+g.l));
  $("inUit").innerHTML=`<h3>1. Welke leeftijden?</h3><p class="uitleg">De leeftijd is die van het seizoen. Controleer de naam van de categorie. Geef je twee leeftijden dezelfde naam, dan telt de snelste van allebei.</p>
    <div class="inl">${IN.groepen.map((g,i)=>{const m=inMist(g);return `<div class="ir" data-g="${i}"><input type="checkbox" id="ig${i}" ${g.l<19&&midden(g)?"checked":""}><label for="ig${i}">${g.sexe==="m"?"Jongens/heren":"Meisjes/dames"}, ${g.l} jaar<small>${g.tijden.length} ${g.tijden.length===1?"tijd":"tijden"}</small>${m?`<small class="mist">${m}</small>`:""}</label><span></span>
      <input type="text" list="catLijst" maxlength="80" value="${esc(inCategorie(g.sexe,g.l))}" aria-label="Categorie"></div>`}).join("")}</div>
    <div class="actions"><button type="button" id="inBekijk">Bekijk wat er verandert</button><button type="button" class="sec" data-stop>Annuleren</button></div><div id="inPlan"></div>`;
}
function inBereken(){
  const best=new Map(),cats=new Map(data.map(r=>[gelijk(r.categorie),r.categorie]));
  $("inUit").querySelectorAll("[data-g]").forEach(r=>{
    if(!r.querySelector("[type=checkbox]").checked)return;
    const naam=r.querySelector("[type=text]").value.trim();if(!naam)return;
    if(!cats.has(gelijk(naam)))cats.set(gelijk(naam),naam);
    for(const t of IN.groepen[+r.dataset.g].tijden){
      const x={categorie:cats.get(gelijk(naam)),baan:t.baan,slag:t.slag,afstand:t.afstand,naam:t.naam,tijd:t.tijd,datum:t.datum,plaats:t.plaats,h:t.h},k=sleutel(x),o=best.get(k);
      if(!o||x.h<o.h||(x.h===o.h&&x.datum<o.datum))best.set(k,x);
    }
  });
  const nu=new Map();data.forEach(r=>{const h=honderdsten(r.tijd),k=sleutel(r),o=nu.get(k);if(!o||h<o.h)nu.set(k,{...r,h})});
  const plan={nieuw:[],beter:[],aanvul:[],gelijk:0,blijft:0,vreemd:0};
  for(const [k,x] of best){
    const o=nu.get(k);
    if(!o)plan.nieuw.push(x);
    else if(Number.isNaN(o.h))plan.vreemd++;
    else if(x.h<o.h)plan.beter.push({...x,oud:o});
    else if(x.h>o.h)plan.blijft++;
    else if(gelijk(x.naam)===gelijk(o.naam)&&((!o.datum&&x.datum)||(!o.plaats&&x.plaats)))plan.aanvul.push({...x,naam:o.naam,datum:o.datum||x.datum,plaats:o.plaats||x.plaats,oud:o});
    else plan.gelijk++;
  }
  const op=(a,b)=>a.categorie.localeCompare(b.categorie,"nl",{numeric:true})||a.baan.localeCompare(b.baan)||SLAGEN.indexOf(a.slag)-SLAGEN.indexOf(b.slag)||a.afstand-b.afstand;
  [plan.nieuw,plan.beter,plan.aanvul].forEach(l=>l.sort(op));return plan;
}
function inToonPlan(){
  const p=IN.plan=inBereken(),alle=IN.alle=[...p.beter,...p.nieuw,...p.aanvul];let i=0;
  const d=x=>x?x.split("-").reverse().join("-"):"";
  const blok=(t,l)=>l.length?`<h3>${t} (${l.length})</h3><div class="inl">${l.map(x=>{const n=i++;return `<div class="ir"><input type="checkbox" id="ip${n}" data-x="${n}" checked><label for="ip${n}">${esc(x.afstand)}m ${esc(x.slag.toLowerCase())}, ${esc(x.baan)}<small>${esc(x.categorie)}</small><small>${esc(x.naam)}, ${[d(x.datum),x.plaats].filter(Boolean).map(esc).join(", ")}</small>${x.oud&&x.oud.tijd!==x.tijd?`<small>Nu: ${esc(x.oud.naam)}${x.oud.datum?", "+d(x.oud.datum):""}</small>`:""}</label><b>${esc(x.tijd)}${x.oud&&x.oud.tijd!==x.tijd?`<s>${esc(x.oud.tijd)}</s>`:""}</b></div>`}).join("")}</div>`:"";
  const rest=[p.gelijk?`${p.gelijk} zijn gelijk`:"",p.blijft?`${p.blijft} keer is het record in het portaal al sneller; dat blijft staan`:"",p.vreemd?`${p.vreemd} keer kan ik de huidige tijd niet lezen; die sla ik over`:""].filter(Boolean);
  $("inPlan").innerHTML=(alle.length?`<h3 style="margin-top:26px">2. Dit verandert er</h3>`:"")+blok("Sneller dan het huidige record",p.beter)+blok("Nieuw",p.nieuw)+blok("Datum of plaats aangevuld",p.aanvul)
    +(rest.length?`<p class="uitleg" style="margin-top:14px">${rest.join(". ")}.</p>`:"")+(alle.length?`<div class="actions"><button type="button" id="inKlaar"></button></div>`:'<p class="uitleg">Er is niets om te wijzigen.</p>');
  inTel();$("inPlan").scrollIntoView({behavior:"smooth",block:"start"});
}
const inGekozen=()=>[...$("inPlan").querySelectorAll("[data-x]:checked")].map(x=>IN.alle[+x.dataset.x]);
function inTel(){const b=$("inKlaar");if(!b)return;const n=inGekozen().length;b.textContent=`${n} ${n===1?"record":"records"} opslaan`;b.disabled=!n}
$("inUit").onchange=e=>{if(!IN)return;if(e.target.closest("[data-g]")){$("inPlan").innerHTML="";IN.alle=null}else inTel()};
$("inUit").onclick=async e=>{
  if(e.target.dataset.stop!==undefined){IN=null;$("inUit").innerHTML="";$("inMsg").textContent="";return}
  if(e.target.id==="inBekijk")return inToonPlan();
  if(e.target.id!=="inKlaar")return;
  const l=inGekozen(),beter=l.filter(x=>x.oud&&x.oud.tijd!==x.tijd).length;
  if(!confirm(`${l.length} ${l.length===1?"record":"records"} opslaan?`+(beter?` Daarvan ${beter===1?"vervangt er 1":`vervangen er ${beter}`} een bestaand record.`:"")+" Maak eerst een back-up via Profiel, dan kun je altijd terug."))return;
  e.target.disabled=true;$("inMsg").textContent="";
  const {data:n,error}=await sb.rpc("hm_import_records",{p_data:l.map(({h,oud,...x})=>({...x,id:oud?oud.id:null,oude_tijd:oud?oud.tijd:null}))});
  if(error){e.target.disabled=false;inMeld(error.code==="PGRST202"?"Voer eerst records-inlezen.sql uit in Supabase.":"Er is niets veranderd. "+error.message);$("inVak").scrollIntoView({behavior:"smooth"});return}
  IN=null;$("inUit").innerHTML="";await laad();
  inMeld(`${n} ${n===1?"record is":"records zijn"} opgeslagen.`,true);$("inVak").scrollIntoView({behavior:"smooth"});
};
