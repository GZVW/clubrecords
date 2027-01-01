const SLAGEN=["Vrije slag","Rugslag","Schoolslag","Vlinderslag","Wisselslag","Vrije slag estafette","Wisselslag estafette"];
document.getElementById("titel").textContent=CONFIG.CLUBNAAM+" – records";
const sb=supabase.createClient(CONFIG.SUPABASE_URL,CONFIG.SUPABASE_ANON_KEY);
let data=[],geladen=false;
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

async function zetBeheerLink(ingelogd){
  let admin=false;
  if(ingelogd){
    const {data:r,error:e}=await sb.rpc("hm_mijn_rechten");
    if(!e)admin=r.hoofd||r.rechten.includes("records");
    else{const {data:ok,error}=await sb.rpc("is_admin");admin=!error&&ok===true}
  }
  $("beheerLink").style.display=admin?"inline-block":"none";
}
function toon(ingelogd){
  zetBeheerLink(ingelogd);
  $("loginBox").style.display=ingelogd?"none":"block";
  $("inhoud").style.display=ingelogd?"block":"none";
}
const F={cat:"",baan:"",sex:""};
function sexOf(c){c=c.toLowerCase();
  if(/\b(dames|vrouwen|meisjes|girls|women)\b/.test(c))return "v";
  if(/\b(heren|mannen|jongens|boys|men)\b/.test(c))return "m";
  return "";}
function datum(d){if(!d)return "";const [y,m,da]=d.split("-");return `${da}-${m}-${y}`}
function chips(){
  const cats=[...new Set(data.map(r=>r.categorie))].filter(c=>!F.sex||sexOf(c)===F.sex).sort((a,b)=>a.localeCompare(b,"nl",{numeric:true}));
  $("chipCat").innerHTML=["",...cats].map(c=>`<button data-cat="${esc(c)}" class="${F.cat===c?"on":""}">${c?esc(c):"Alle categorieën"}</button>`).join("");
}
function render(){
  const q=$("zoek").value.toLowerCase().trim(), sl=$("fSlag").value;
  $("reset").style.display=(F.cat||F.baan||F.sex||sl||q)?"block":"none";
  const rows=data.filter(r=>(!F.sex||sexOf(r.categorie)===F.sex)&&(!F.cat||r.categorie===F.cat)&&(!F.baan||r.baan===F.baan)&&(!sl||r.slag===sl)&&(!q||r.naam.toLowerCase().includes(q)))
    .sort((a,b)=>a.categorie.localeCompare(b.categorie,"nl",{numeric:true})||a.baan.localeCompare(b.baan)||SLAGEN.indexOf(a.slag)-SLAGEN.indexOf(b.slag)||a.afstand-b.afstand);
  if(!rows.length){$("lijst").innerHTML='<div class="msg">Geen records gevonden. Pas de filters aan.</div>';return}
  let html="",kop="";
  rows.forEach(r=>{
    const k=r.categorie+"|"+r.baan;
    if(k!==kop){html+=(kop?"</div></div>":"")+`<div class="blok"><h2>${esc(r.categorie)}<span class="baan">${esc(r.baan)}</span></h2><div class="list">`;kop=k}
    html+=`<div class="row"><div class="dist">${esc(r.afstand)}<small>m</small></div>
      <div><div class="slag">${esc(r.slag)}</div><div class="wie"><span>${esc(r.naam)}</span>${r.datum?`<span>${datum(r.datum)}</span>`:""}${r.plaats?`<span>${esc(r.plaats)}</span>`:""}</div></div>
      <div class="tijd">${esc(r.tijd)}</div></div>`;
  });
  $("lijst").innerHTML=html+"</div></div>";
}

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
  const {data:d,error}=await haalRecords();
  if(error){$("lijst").innerHTML='<div class="msg">Kon records niet laden: '+esc(error.message)+'</div>';return}
  data=d;
  const sl=$("fSlag");sl.length=1;
  [...new Set(d.map(r=>r.slag))].sort((a,b)=>SLAGEN.indexOf(a)-SLAGEN.indexOf(b)).forEach(v=>{const o=document.createElement("option");o.value=o.textContent=v;sl.appendChild(o)});
  chips();render();
}

$("loginKnop").onclick=async()=>{
  $("loginMsg").textContent="";
  const {error}=await sb.auth.signInWithPassword({email:$("email").value.trim(),password:$("ww").value});
  if(error){$("loginMsg").textContent="Inloggen mislukt: "+error.message;return}
  $("ww").value="";toon(true);laad();
};
["zoek","fSlag"].forEach(id=>$(id).addEventListener("input",render));
$("segBaan").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;F.baan=b.dataset.baan;
  document.querySelectorAll("#segBaan button").forEach(x=>x.classList.toggle("on",x===b));render()});
$("segSex").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;F.sex=b.dataset.sex;
  if(F.sex&&F.cat&&sexOf(F.cat)!==F.sex)F.cat="";
  document.querySelectorAll("#segSex button").forEach(x=>x.classList.toggle("on",x===b));chips();render()});
$("reset").onclick=()=>{
  F.cat="";F.baan="";F.sex="";$("zoek").value="";$("fSlag").value="";
  document.querySelectorAll("#segBaan button").forEach(x=>x.classList.toggle("on",x.dataset.baan===""));
  document.querySelectorAll("#segSex button").forEach(x=>x.classList.toggle("on",x.dataset.sex===""));
  chips();render();
};
$("chipCat").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;F.cat=b.dataset.cat;chips();render()});

sb.auth.getSession().then(({data:{session}})=>{
  if(session){toon(true);laad()}else toon(false);
});
if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js");
