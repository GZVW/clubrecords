const SLAGEN=["Vrije slag","Rugslag","Schoolslag","Vlinderslag","Wisselslag","Vrije slag estafette","Wisselslag estafette"];
const sb=supabase.createClient(CONFIG.SUPABASE_URL,CONFIG.SUPABASE_ANON_KEY);
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let data=[],leden=[],bewerkId=null;

async function isAdmin(){const {data:ok,error}=await sb.rpc("is_admin");return !error&&ok===true}
async function toonBeheer(aan){
  if(aan&&!(await isAdmin())){
    $("loginBox").style.display="block";$("beheer").style.display="none";
    $("loginMsg").textContent="Dit account is geen beheerder. Log in met het beheerdersaccount.";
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
  const {data:d,error}=await sb.from("wk_personen").select("*").order("naam");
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

async function laad(){
  if(!leden.length)laadLeden();
  const {data:d,error}=await sb.from("records").select("*");
  if(error){$("lijst").innerHTML='<div class="msg">Fout bij laden: '+esc(error.message)+'</div>';return}
  data=d;
  $("catLijst").innerHTML=[...new Set(d.map(r=>r.categorie))].map(c=>`<option value="${esc(c)}">`).join("");
  render();
}

function render(){
  const q=$("zoek").value.toLowerCase().trim();
  const rows=data.filter(r=>!q||(r.categorie+" "+r.naam+" "+r.slag+" "+r.afstand+" "+r.baan).toLowerCase().includes(q))
    .sort((a,b)=>a.categorie.localeCompare(b.categorie)||a.baan.localeCompare(b.baan)||SLAGEN.indexOf(a.slag)-SLAGEN.indexOf(b.slag)||a.afstand-b.afstand);
  $("lijst").innerHTML=rows.map(r=>`<div class="rec"><div style="flex:1">
    <div class="what">${esc(r.categorie)} · ${esc(r.baan)} · ${esc(r.afstand)}m ${esc(r.slag)}</div>
    <div class="who">${esc(r.naam)} · ${esc(r.tijd)}${r.datum?" · "+esc(r.datum):""}${r.plaats?" · "+esc(r.plaats):""}</div>
    <div class="small"><button class="sec" data-edit="${r.id}">Bewerken</button><button class="del" data-del="${r.id}">Verwijderen</button></div>
    </div></div>`).join("")||'<div class="msg">Geen records.</div>';
}
$("zoek").addEventListener("input",render);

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

$("opslaan").onclick=async()=>{
  const rec={
    categorie:$("categorie").value.trim(),baan:$("baan").value,slag:$("slag").value,
    afstand:parseInt($("afstand").value,10),naam:$("naam").value.trim().replace(/[\s,]+$/,""),
    tijd:$("tijd").value.trim(),datum:$("datum").value||null,plaats:$("plaats").value.trim()||null
  };
  const msg=$("formMsg");msg.className="err";
  if(!rec.categorie||!rec.naam||!rec.afstand){msg.textContent="Vul categorie, afstand en naam in.";return}
  if(!/^\d{1,2}:\d{2}\.\d{2}$/.test(rec.tijd)){msg.textContent="Tijd moet er zo uitzien: 1:02.35";return}
  const q=bewerkId?sb.from("records").update(rec).eq("id",bewerkId):sb.from("records").insert(rec);
  const {error}=await q;
  if(error){msg.textContent="Opslaan mislukt: "+error.message;return}
  msg.className="ok";msg.textContent="Opgeslagen!";
  resetForm();laad();
  setTimeout(()=>msg.textContent="",2500);
};

sb.auth.getSession().then(async({data})=>{if(data.session){if(await toonBeheer(true))laad()}});
