let kosten=[],personen=[],persoon=null,jaar=null,modus="in",herstel=/type=recovery/.test(location.hash),geladenVoor=null;
const PAGINA=location.origin+location.pathname.replace(/index\.html$/,"");
const DAG=["zo","ma","di","wo","do","vr","za"];

function zetModus(m){
  modus=m;
  document.querySelectorAll("#segLogin button").forEach(b=>b.classList.toggle("on",b.dataset.m===m));
  $("uitleg").hidden=m!=="nieuw";$("wwVeld").hidden=m==="vergeten";$("ww").required=m!=="vergeten";
  $("ww").autocomplete=m==="nieuw"?"new-password":"current-password";
  $("wwVeld").querySelector("label").textContent=m==="nieuw"?"Kies een wachtwoord (minstens 8 tekens)":"Wachtwoord";
  $("loginKnop").textContent={in:"Inloggen",nieuw:"Account aanmaken",vergeten:"Stuur herstelmail"}[m];
  $("vergeten").hidden=m!=="in";$("loginMsg").textContent="";
}
$("segLogin").onclick=e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.m==="nieuw")location.href="/?nieuw";else zetModus(b.dataset.m)}; // aanvragen gaat via het hoofdmenu
$("vergeten").onclick=()=>zetModus("vergeten");

$("loginBox").onsubmit=async e=>{
  e.preventDefault();
  const msg=$("loginMsg"),email=$("email").value.trim().toLowerCase(),password=$("ww").value;
  msg.textContent="";
  if(modus==="nieuw"&&password.length<8)return meld(msg,"Kies een wachtwoord van minstens 8 tekens.");
  $("loginKnop").disabled=true;
  try{
    if(modus==="in"){
      const {error}=await sb.auth.signInWithPassword({email,password});
      if(error)return meld(msg,fout(error));
      $("ww").value="";
    }else if(modus==="nieuw"){
      const {data,error}=await sb.auth.signUp({email,password,options:{emailRedirectTo:PAGINA}});
      if(error)return meld(msg,fout(error));
      if(data.user&&data.user.identities&&!data.user.identities.length)return meld(msg,"Er bestaat al een account met dit mailadres. Log in, of kies Wachtwoord vergeten.");
      $("ww").value="";
      if(!data.session)meld(msg,"Bijna klaar. Klik op de link in de mail die je zo krijgt om je account te bevestigen.",true);
    }else{
      const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:PAGINA});
      if(error)return meld(msg,fout(error));
      meld(msg,"Als dit mailadres een account heeft, krijg je zo een mail met een herstellink.",true);
    }
  }finally{$("loginKnop").disabled=false}
};
$("wwBox").onsubmit=async e=>{
  e.preventDefault();
  const {error}=await sb.auth.updateUser({password:$("ww2").value});
  if(error)return meld($("wwMsg"),fout(error));
  $("ww2").value="";herstel=false;
  const {data}=await sb.auth.getSession();toon(data.session);
};

function toon(sessie){
  $("loginBox").hidden=!!sessie;$("wwBox").hidden=!(sessie&&herstel);$("inhoud").hidden=!sessie||herstel;
  if(!sessie){geladenVoor=null;kosten=[];personen=[];persoon=jaar=null;$("lijst").innerHTML="";$("jaarTotaal").textContent=$("jaarTekst").textContent=$("wie").textContent="";$("beheerLink").hidden=true;return}
  if(!herstel&&geladenVoor!==sessie.user.id){geladenVoor=sessie.user.id;laad(sessie.user.id)}
}

async function laad(uid){
  $("lijst").innerHTML='<div class="msg">Laden...</div>';
  isAdmin().then(a=>{if(geladenVoor===uid)$("beheerLink").hidden=!a});
  const mislukt=e=>{geladenVoor=null;$("lijst").innerHTML=`<div class="msg">${esc(fout(e))}</div>`};
  // Ook een beheerder ziet hier alleen zijn eigen kosten
  const {data:ids,error}=await sb.rpc("wk_mijn_personen");
  if(geladenVoor!==uid)return;
  if(error)return mislukt(error);
  if(!ids.length){$("lijst").innerHTML='<div class="msg">Je mailadres is nog niet aan een persoon gekoppeld. Vraag een beheerder om dit te doen.</div>';return}
  const [p,k]=await Promise.all([
    sb.from("wk_personen").select("id,naam").in("id",ids).order("naam"),
    sb.from("wk_kosten").select("bedrag,opmerking,persoon_id,w:wk_wedstrijden(id,naam,datum,plaats)").in("persoon_id",ids)
  ]);
  if(geladenVoor!==uid)return;
  if(p.error||k.error)return mislukt(p.error||k.error);
  personen=p.data;kosten=k.data;persoon=personen[0].id;kiesJaar();render();
}
const vanPersoon=()=>kosten.filter(k=>k.persoon_id===persoon);
const jarenLijst=()=>[...new Set(vanPersoon().map(k=>k.w.datum.slice(0,4)))].sort().reverse();
function kiesJaar(){const j=jarenLijst();if(!j.includes(jaar))jaar=j[0]||null}
const som=r=>r.reduce((s,k)=>s+centen(k.bedrag),0);

function render(){
  const js=jarenLijst();
  $("personen").hidden=personen.length<2;$("wie").hidden=personen.length>1;
  $("wie").textContent=personen.find(p=>p.id===persoon).naam;
  $("personen").innerHTML=personen.map(p=>`<button data-p="${p.id}" class="${p.id===persoon?"on":""}">${esc(p.naam)}</button>`).join("");
  $("jaren").hidden=js.length<2;
  $("jaren").innerHTML=js.map(j=>`<button data-j="${j}" class="${j===jaar?"on":""}">${j}</button>`).join("");
  const rijen=vanPersoon().filter(k=>k.w.datum.startsWith(jaar)).sort((a,b)=>b.w.datum.localeCompare(a.w.datum)||b.w.id-a.w.id);
  $("jaarTotaal").textContent=euro(som(rijen));
  $("jaarTekst").textContent=jaar?`Totaal ${jaar}, ${rijen.length} ${rijen.length===1?"wedstrijd":"wedstrijden"}`:"";
  if(!rijen.length){$("lijst").innerHTML='<div class="msg">Er zijn nog geen kosten voor je ingevoerd.</div>';return}
  const maanden=new Map();
  rijen.forEach(k=>{const m=k.w.datum.slice(0,7);if(!maanden.has(m))maanden.set(m,[]);maanden.get(m).push(k)});
  $("lijst").innerHTML=[...maanden].map(([m,r])=>`<section class="blok"><h2>${MND[m.slice(5)-1].replace(/^./,c=>c.toUpperCase())} ${m.slice(0,4)}<span class="mtot">${euro(som(r))}</span></h2><div class="list">${r.map(k=>`
    <div class="row"><div class="dag"><b>${+k.w.datum.slice(8)}</b><small>${DAG[new Date(k.w.datum+"T12:00").getDay()]}</small></div>
      <div><div class="slag">${esc(k.w.naam)}</div><div class="wie">${k.w.plaats?`<span>${esc(k.w.plaats)}</span>`:""}${k.opmerking?`<span>${esc(k.opmerking)}</span>`:""}</div></div>
      <div class="bedrag">${euro(centen(k.bedrag))}</div></div>`).join("")}</div></section>`).join("");
}
$("personen").onclick=e=>{const b=e.target.closest("button");if(!b)return;persoon=+b.dataset.p;kiesJaar();render()};
$("jaren").onclick=e=>{const b=e.target.closest("button");if(!b)return;jaar=b.dataset.j;render()};

if(/error_code=otp_expired|error=access_denied/.test(location.hash))meld($("loginMsg"),"Deze link is verlopen of al gebruikt. Probeer in te loggen of vraag een nieuwe aan.");
// setTimeout: geen Supabase-aanroepen binnen de melding zelf doen
sb.auth.onAuthStateChange((ev,sessie)=>{if(ev==="PASSWORD_RECOVERY")herstel=true;setTimeout(()=>toon(sessie),0)});
if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js");
