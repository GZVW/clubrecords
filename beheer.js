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
  render();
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
  const q=$("zoek").value.toLowerCase().trim();
  const rows=data.filter(r=>!alleenDubbel||dub.has(r.id)).filter(r=>!q||(r.categorie+" "+r.naam+" "+r.slag+" "+r.afstand+" "+r.baan).toLowerCase().includes(q))
    .sort((a,b)=>a.categorie.localeCompare(b.categorie)||a.baan.localeCompare(b.baan)||SLAGEN.indexOf(a.slag)-SLAGEN.indexOf(b.slag)||a.afstand-b.afstand);
  $("lijst").innerHTML=rows.map(r=>`<div class="rec"><div style="flex:1">
    <div class="what">${esc(r.categorie)} · ${esc(r.baan)} · ${esc(r.afstand)}m ${esc(r.slag)}</div>
    <div class="who">${esc(r.naam)} · ${esc(r.tijd)}${r.datum?" · "+esc(r.datum):""}${r.plaats?" · "+esc(r.plaats):""}</div>${dub.has(r.id)?'<span class="dub">Dubbel</span>':""}
    <div class="small"><button class="sec" data-edit="${r.id}">Bewerken</button><button class="del" data-del="${r.id}">Verwijderen</button></div>
    </div></div>`).join("")||'<div class="msg">Geen records.</div>';
}
$("zoek").addEventListener("input",render);
$("dubbel").addEventListener("click",e=>{if(e.target.tagName==="BUTTON"){alleenDubbel=!alleenDubbel;render()}});

$("lijst").addEventListener("click",async e=>{
  const ed=e.target.dataset.edit,dl=e.target.dataset.del;
  if(ed){
    const r=data.find(x=>String(x.id)===ed);
    bewerkId=r.id;
    $("categorie").value=r.categorie;$("baan").value=r.baan;$("afstand").value=r.afstand;
    $("slag").value=r.slag;$("naam").value=r.naam;$("tijd").value=r.tijd;
    $("datum").value=r.datum||"";$("plaats").value=r.plaats||"";
    $("formTitel").textContent="Record bewerken";$("annuleer").style.display="block";
    window.scrollTo({top:0,behavior:"smooth"});
  }
  if(dl){
    if(!confirm("Dit record definitief verwijderen?"))return;
    const {error}=await sb.from("records").delete().eq("id",dl);
    if(error)alert("Verwijderen mislukt: "+error.message);else laad();
  }
});

function resetForm(){
  bewerkId=null;
  ["categorie","afstand","naam","tijd","datum","plaats"].forEach(i=>$(i).value="");
  $("formTitel").textContent="Nieuw record";$("annuleer").style.display="none";
}
$("annuleer").onclick=resetForm;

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
  msg.textContent="";$("opslaan").disabled=true;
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
    if(weg.length){const {error:e2}=await sb.from("records").delete().in("id",weg);if(e2){msg.textContent="Het nieuwe record is opgeslagen, maar het oude kon niet worden verwijderd: "+e2.message;laad();return}}
  }finally{$("opslaan").disabled=false}
  msg.className="ok";msg.textContent="Opgeslagen!";
  resetForm();laad();
  setTimeout(()=>msg.textContent="",2500);
};

sb.auth.getSession().then(async({data})=>{if(data.session){if(await toonBeheer(true))laad()}});
