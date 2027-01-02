const SLAGEN=["Vrije slag","Rugslag","Schoolslag","Vlinderslag","Wisselslag","Vrije slag estafette","Wisselslag estafette"];
const sb=supabase.createClient(CONFIG.SUPABASE_URL,CONFIG.SUPABASE_ANON_KEY);
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let data=[],leden=[],bewerkId=null,alleenDubbel=false;

// Mag dit account records beheren? Zolang functies.sql niet is uitgevoerd, geldt de oude controle.
async function isAdmin(){
  const {data:r,error:e}=await sb.rpc("hm_mijn_rechten");if(!e)return r.hoofd||r.rechten.includes("records");
  const {data:ok,error}=await sb.rpc("is_admin");return !error&&ok===true;
}
async function toonBeheer(aan){
  if(aan&&!(await isAdmin())){
    $("loginBox").style.display="block";$("beheer").style.display="none";
    $("loginMsg").textContent="Dit account heeft geen toegang tot dit scherm.";
    return false;
  }
  $("loginBox").style.display=aan?"none":"block";$("beheer").style.display=aan?"block":"none";
  return true;
}

$("loginKnop").onclick=async()=>{
  $("loginMsg").textContent="";
  const {error}=await sb.auth.signInWithPassword({email:$("email").value.trim(),password:$("ww").value});
  if(error){$("loginMsg").textContent="Inloggen mislukt: "+error.message;return}
  if(await toonBeheer(true))laad();
};

// Naam: kiezen uit de ledenlijst van het portaal, of zelf typen
const plat=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const estafette=()=>$("slag").value.includes("estafette");
async function laadLeden(){
  let {data:d,error}=await sb.rpc("hm_ledenlijst");
  if(error?.code==="PGRST202")({data:d,error}=await sb.from("wk_personen").select("*").order("naam"));
  leden=error?[]:[...new Set(d.filter(p=>!p.verborgen).map(p=>p.naam.trim()))].sort((a,b)=>a.localeCompare(b,"nl"));
}
function toonLeden(){
  // Bij een estafette zoekt hij op de naam na de laatste komma
  const delen=estafette()?$("naam").value.split(","):[$("naam").value],zoek=plat(delen.pop().trim()),al=delen.map(x=>plat(x.trim()));
  const l=leden.filter(n=>plat(n).includes(zoek)&&!al.includes(plat(n)));
  $("naamHulp").hidden=!estafette();
  $("ledenLijst").innerHTML=l.map(n=>`<button type="button" data-n="${esc(n)}">${esc(n)}</button>`).join("");
  $("ledenLijst").hidden=!l.length||(l.length===1&&plat(l[0])===zoek);
}
$("naam").addEventListener("focus",toonLeden);
$("naam").addEventListener("input",toonLeden);
$("slag").addEventListener("change",()=>{$("naamHulp").hidden=!estafette()});
$("ledenLijst").addEventListener("mousedown",e=>e.preventDefault()); // invoerveld houdt de focus
$("ledenLijst").addEventListener("click",e=>{
  const n=e.target.dataset.n;if(!n)return;
  if(estafette()){
    const delen=$("naam").value.split(",").slice(0,-1).map(x=>x.trim()).filter(Boolean).concat(n);
    $("naam").value=delen.join(", ")+(delen.length<4?", ":"");
    $("naam").focus();delen.length<4?toonLeden():$("ledenLijst").hidden=true;
  }else{$("naam").value=n;$("ledenLijst").hidden=true}
});
$("naamVak").addEventListener("focusout",e=>{if(!$("naamVak").contains(e.relatedTarget))$("ledenLijst").hidden=true});

// Haalt alle records op, ook boven de 1000
async function haalRecords(){
  const uit=[];
  for(let i=0;;i+=1000){
    const {data:d,error}=await sb.from("records").select("*").order("id").range(i,i+999);
    if(error)return {data:null,error};
    uit.push(...d);if(d.length<1000)return {data:uit,error:null};
  }
}
async function laad(){
  if(!leden.length)laadLeden();
  const {data:d,error}=await haalRecords();
  if(error){$("lijst").innerHTML='<div class="msg">Fout bij laden: '+esc(error.message)+'</div>';return}
  data=d;
  $("catLijst").innerHTML=[...new Set(d.map(r=>r.categorie))].map(c=>`<option value="${esc(c)}">`).join("");
  const sl=$("fSlag"),was=sl.value;sl.length=1;SLAGEN.filter(s=>d.some(r=>r.slag===s)).forEach(s=>sl.add(new Option(s,s)));sl.value=was;if(sl.selectedIndex<0)sl.value="";
  chips();render();
}

// Zelfde record: zelfde categorie, baan, slag en afstand. Hoofdletters en extra spaties tellen niet mee.
const gelijk=s=>plat(String(s)).replace(/\s+/g," ").trim();
const sleutel=r=>[gelijk(r.categorie),r.baan,r.slag,+r.afstand].join("|");
const honderdsten=t=>{const m=/^(\d+):(\d{2})\.(\d{2})$/.exec(String(t).trim());return m?m[1]*6000+m[2]*100+ +m[3]:NaN};
// Twee zwemmers met precies dezelfde tijd delen het record; dat is geen dubbele
function zoekDubbel(){
  const g=new Map();data.forEach(r=>{const k=sleutel(r);g.has(k)?g.get(k).push(r):g.set(k,[r])});
  const uit=new Set();
  g.forEach(l=>{if(l.length>1&&(new Set(l.map(r=>r.tijd)).size>1||new Set(l.map(r=>gelijk(r.naam))).size<l.length))l.forEach(r=>uit.add(r.id))});
  return uit;
}
function render(){
  const dub=zoekDubbel();if(!dub.size)alleenDubbel=false;
  $("dubbel").hidden=!dub.size;
  $("dubbel").innerHTML=dub.size?`Van sommige records staan er meer in de lijst (${dub.size} regels). Bekijk ze en verwijder de oude.<button type="button" class="sec">${alleenDubbel?"Toon alle records":"Toon alleen de dubbele"}</button>`:"";
  const q=$("zoek").value.toLowerCase().trim().split(/\s+/).filter(Boolean),sl=$("fSlag").value,filter=!!(F.cat||F.baan||F.sex||sl||q.length);
  $("reset").style.display=filter?"block":"none";
  const rows=data.filter(r=>!alleenDubbel||dub.has(r.id))
    .filter(r=>(!F.sex||sexOf(r.categorie)===F.sex)&&(!F.cat||r.categorie===F.cat)&&(!F.baan||r.baan===F.baan)&&(!sl||r.slag===sl))
    .filter(r=>{const z=`${r.categorie} ${r.naam} ${r.slag} ${r.afstand}m ${r.baan}`.toLowerCase();return q.every(w=>z.includes(w))})
    .sort((a,b)=>a.categorie.localeCompare(b.categorie,"nl",{numeric:true})||a.baan.localeCompare(b.baan)||SLAGEN.indexOf(a.slag)-SLAGEN.indexOf(b.slag)||a.afstand-b.afstand);
  $("aantal").textContent=rows.length?`${rows.length} ${rows.length===1?"record":"records"}. Tik op een record om het te wijzigen of te verwijderen.`:"";
  const g=new Map();rows.forEach(r=>{const k=r.categorie+"|"+r.baan;g.has(k)?g.get(k).push(r):g.set(k,[r])});
  $("lijst").innerHTML=[...g.values()].map(l=>`<div class="blok"><h2>${esc(l[0].categorie)}<span class="baan">${esc(l[0].baan)}</span></h2><div class="list">${l.map(r=>`<button type="button" class="row rij" data-edit="${r.id}"><span class="dist">${esc(r.afstand)}<small>m</small></span>
    <span class="mid"><span class="slag">${esc(r.slag)}</span><span class="wie"><span>${esc(r.naam)}</span>${r.datum?`<span>${esc(r.datum.split("-").reverse().join("-"))}</span>`:""}${r.plaats?`<span>${esc(r.plaats)}</span>`:""}</span>${dub.has(r.id)?'<span class="dub">Dubbel</span>':""}</span>
    <span class="tijd">${esc(r.tijd)}</span></button>`).join("")}</div></div>`).join("")||`<div class="msg">${data.length?"Geen records gevonden. Pas de filters aan.":"Nog geen records."}</div>`;
}
/* ---- Filters, net als op de kijkpagina ---- */
const F={cat:"",baan:"",sex:""};
function sexOf(c){c=c.toLowerCase();return /\b(dames|vrouwen|meisjes|girls|women)\b/.test(c)?"v":/\b(heren|mannen|jongens|boys|men)\b/.test(c)?"m":""}
function chips(){
  const cats=[...new Set(data.map(r=>r.categorie))].filter(c=>!F.sex||sexOf(c)===F.sex).sort((a,b)=>a.localeCompare(b,"nl",{numeric:true}));
  if(F.cat&&!cats.includes(F.cat))F.cat="";
  const x=$("chipCat").scrollLeft;
  $("chipCat").innerHTML=["",...cats].map(c=>`<button type="button" data-cat="${esc(c)}" class="${F.cat===c?"on":""}">${c?esc(c):"Alle categorieën"}</button>`).join("");$("chipCat").scrollLeft=x;
}
const zetAan=(vak,sleutel)=>$(vak).querySelectorAll("button").forEach(b=>b.classList.toggle("on",b.dataset[sleutel]===F[sleutel]));
$("zoek").addEventListener("input",render);$("fSlag").addEventListener("input",render);
$("segBaan").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;F.baan=b.dataset.baan;zetAan("segBaan","baan");render()});
$("segSex").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;F.sex=b.dataset.sex;zetAan("segSex","sex");chips();render()});
$("chipCat").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;F.cat=b.dataset.cat;chips();render()});
$("reset").onclick=()=>{F.cat=F.baan=F.sex="";$("zoek").value=$("fSlag").value="";zetAan("segBaan","baan");zetAan("segSex","sex");chips();render()};
$("dubbel").addEventListener("click",e=>{if(e.target.tagName==="BUTTON"){alleenDubbel=!alleenDubbel;render()}});

/* ---- Venster om een record toe te voegen, te wijzigen of te verwijderen ---- */
function openRecord(r){
  resetForm();$("formMsg").textContent="";$("klaarMsg").textContent="";
  if(r){
    bewerkId=r.id;
    $("categorie").value=r.categorie;$("baan").value=r.baan;$("afstand").value=r.afstand;
    $("slag").value=r.slag;$("naam").value=r.naam;$("tijd").value=r.tijd;
    $("datum").value=r.datum||"";$("plaats").value=r.plaats||"";
    $("formTitel").textContent="Record wijzigen";$("verwijder").hidden=false;
  }else{ // neemt over waar je op filtert
    if(F.cat)$("categorie").value=F.cat;if(F.baan)$("baan").value=F.baan;if($("fSlag").value)$("slag").value=$("fSlag").value;
  }
  $("naamHulp").hidden=!estafette();
  $("recVak").showModal();$("recVak").scrollTop=0;
  (r?$("formTitel"):$("categorie").value?$("afstand"):$("categorie")).focus();
}
function toonOpgeslagen(id,tekst){
  $("klaarMsg").textContent=tekst;setTimeout(()=>{$("klaarMsg").textContent=""},4000);
  const r=id&&$("lijst").querySelector(`[data-edit="${id}"]`);if(!r)return;
  r.classList.add("net");r.scrollIntoView({block:"nearest"});r.focus({preventScroll:true});setTimeout(()=>r.classList.remove("net"),2500);
}
$("nieuw").onclick=()=>openRecord(null);
$("lijst").addEventListener("click",e=>{const k=e.target.closest("[data-edit]"),r=k&&data.find(x=>String(x.id)===k.dataset.edit);if(r)openRecord(r)});
$("verwijder").onclick=async()=>{
  const r=data.find(x=>x.id===bewerkId);if(!r||!confirm(`Het record van ${r.naam} (${r.afstand}m ${r.slag.toLowerCase()}, ${r.tijd}) definitief verwijderen?`))return;
  $("verwijder").disabled=true;
  const {data:weg,error}=await sb.from("records").delete().eq("id",r.id).select("id");
  $("verwijder").disabled=false;
  if(error){$("formMsg").className="err";$("formMsg").textContent="Verwijderen mislukt: "+error.message;return}
  $("recVak").close();await laad();toonOpgeslagen(null,weg?.length?"Het record is verwijderd.":"Dit record was al verwijderd.");
};

function resetForm(){
  bewerkId=null;
  ["categorie","afstand","naam","tijd","datum","plaats"].forEach(i=>$(i).value="");
  $("formTitel").textContent="Nieuw record";$("verwijder").hidden=true;$("ledenLijst").hidden=true;
}
$("annuleer").onclick=()=>$("recVak").close();
$("recVak").addEventListener("close",resetForm);

// Vraagt wat er moet gebeuren als het record al bestaat: "vervang", "apart" of null
function vraagVervangen(rec,oud){
  const d=$("vraag"),n=honderdsten(rec.tijd),snelst=Math.min(...oud.map(r=>honderdsten(r.tijd)).filter(x=>!Number.isNaN(x))),gedeeld=n===snelst&&!oud.some(r=>gelijk(r.naam)===gelijk(rec.naam));
  const kaart=(r,kop,k="")=>`<div class="verg ${k}"><div><small>${kop}</small>${esc(r.naam)}<small>${[r.datum&&r.datum.split("-").reverse().join("-"),r.plaats].filter(Boolean).map(esc).join(", ")}</small></div><b>${esc(r.tijd)}</b></div>`;
  d.innerHTML=`<h2 id="vraagTitel">Dit clubrecord bestaat al</h2><p class="wat">${esc(rec.categorie)}, ${esc(rec.baan)}, ${esc(rec.afstand)}m ${esc(rec.slag.toLowerCase())}</p>
    ${oud.map(r=>kaart(r,"Staat er nu")).join("")}${kaart(rec,"Nieuw","nw")}
    ${n>snelst?'<p class="let"><b>Let op:</b> de nieuwe tijd is langzamer dan het record dat er nu staat.</p>':""}
    ${oud.length>1?`<p class="let">Bij vervangen verdwijnen alle ${oud.length} oude regels.</p>`:""}
    <div class="knop"><button type="button" data-k="vervang">Vervangen</button>${gedeeld?'<button type="button" class="sec" data-k="apart">Allebei bewaren (gedeeld record)</button>':""}<button type="button" class="sec" data-k="">Annuleren</button></div>`;
  return new Promise(klaar=>{
    d.onclick=e=>{const k=e.target.dataset.k;if(k!==undefined)d.close(k)};
    d.oncancel=()=>{d.returnValue=""};
    d.onclose=()=>klaar(d.returnValue||null);
    d.returnValue="";d.showModal();
  });
}

$("opslaan").onclick=async()=>{
  const rec={
    categorie:$("categorie").value.trim(),baan:$("baan").value,slag:$("slag").value,
    afstand:parseInt($("afstand").value,10),naam:$("naam").value.trim().replace(/[\s,]+$/,""),
    tijd:$("tijd").value.trim(),datum:$("datum").value||null,plaats:$("plaats").value.trim()||null
  };
  const msg=$("formMsg");msg.className="err";
  if(!rec.categorie||!rec.naam||!rec.afstand){msg.textContent="Vul categorie, afstand en naam in.";return}
  if(!/^\d{1,2}:\d{2}\.\d{2}$/.test(rec.tijd)){msg.textContent="Tijd moet er zo uitzien: 1:02.35";return}
  msg.textContent="";$("opslaan").disabled=true;let nieuwId=null;
  try{
    // Schrijf de categorie zoals die al in de lijst staat
    const bekend=data.find(r=>r.id!==bewerkId&&gelijk(r.categorie)===gelijk(rec.categorie));if(bekend)rec.categorie=bekend.categorie;
    // Vers uit de database, want een andere beheerder kan net iets hebben toegevoegd
    const {data:zelfde,error:f}=await sb.from("records").select("*").eq("baan",rec.baan).eq("slag",rec.slag).eq("afstand",rec.afstand);
    if(f){msg.textContent="Opslaan mislukt: "+f.message;return}
    const oud=zelfde.filter(r=>r.id!==bewerkId&&sleutel(r)===sleutel(rec));
    let id=bewerkId,weg=[];
    if(oud.length){
      const keuze=await vraagVervangen(rec,oud);
      if(!keuze){msg.textContent="Niet opgeslagen. Het bestaande record is niet veranderd.";return}
      if(keuze==="vervang"){id=id||oud[0].id;weg=oud.map(r=>r.id).filter(x=>x!==id)}
    }
    const {data:r,error}=await (id?sb.from("records").update(rec).eq("id",id):sb.from("records").insert(rec)).select("id");
    if(error||!r.length){msg.textContent="Opslaan mislukt: "+(error?error.message:"het record bestaat niet meer. Laad de pagina opnieuw.");return}
    nieuwId=r[0].id;
    if(weg.length){const {error:e2}=await sb.from("records").delete().in("id",weg);if(e2){msg.textContent="Het nieuwe record is opgeslagen, maar het oude kon niet worden verwijderd: "+e2.message;laad();return}}
  }finally{$("opslaan").disabled=false}
  // Valt het record buiten de filters, dan die filters loslaten zodat je ziet dat het er staat
  if((F.cat&&F.cat!==rec.categorie)||(F.baan&&F.baan!==rec.baan)||(F.sex&&sexOf(rec.categorie)!==F.sex)||($("fSlag").value&&$("fSlag").value!==rec.slag))$("reset").onclick();
  $("recVak").close();await laad();toonOpgeslagen(nieuwId,"Opgeslagen.");
};

sb.auth.getSession().then(async({data})=>{if(data.session){if(await toonBeheer(true))laad()}});
