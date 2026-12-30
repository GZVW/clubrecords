let A=[],B=null,ikHoofd=null,W=[],P=[],actief=new Set(),hoe="w",keuze={w:null,p:null},stand=new Map(),wijz=new Map(),wId=null,pId=null,vraag=0;
// Drie losse vensters: admin.html?v=personen, ?v=wedstrijden en ?v=bedragen
const VENSTERS={personen:"Leden",wedstrijden:"Wedstrijden",bedragen:"Bedragen"};
const gevraagd=new URLSearchParams(location.search).get("v")||location.hash.slice(1),venster=VENSTERS[gevraagd]?gevraagd:"bedragen";
$("titel").textContent=VENSTERS[venster];document.title=VENSTERS[venster]+" GZVW";$("t-"+venster).hidden=false;
addEventListener("hashchange",()=>location.reload());
// Onthoudt de gekozen wedstrijd, zodat een nieuwe wedstrijd klaarstaat bij Bedragen
const onthoud=id=>{try{sessionStorage.setItem("wk-wedstrijd",id)}catch(e){}};
try{keuze.w=+sessionStorage.getItem("wk-wedstrijd")||null}catch(e){}

async function start(){
  const {data:{session}}=await sb.auth.getSession();
  let ok=false;
  if(session){ok=await isAdmin();if(!ok)$("loginMsg").textContent="Dit account is geen beheerder."}
  $("loginBox").hidden=ok;$("beheer").hidden=!ok;
  if(ok){controleer();await laadBasis();if(venster==="bedragen")await laadBedragen()}
}
$("loginBox").onsubmit=async e=>{
  e.preventDefault();$("loginMsg").textContent="";
  const {error}=await sb.auth.signInWithPassword({email:$("email").value.trim(),password:$("ww").value});
  if(error)return meld($("loginMsg"),fout(error));
  $("ww").value="";start();
};
addEventListener("hm-uitloggen",e=>{if(magWeg())wijz.clear();else e.preventDefault()});

// Waarschuwt als de Supabase-instellingen niet veilig of niet compleet zijn
async function controleer(){
  try{
    const s=await (await fetch(CONFIG.SUPABASE_URL+"/auth/v1/settings",{headers:{apikey:CONFIG.SUPABASE_ANON_KEY}})).json();
    const t=[];
    if(s.mailer_autoconfirm===true)t.push("Zet in Supabase ‘Confirm email’ aan. Nu kan iemand een account maken met het mailadres van een ander en diens kosten zien.");
    if(s.disable_signup===true)t.push("Zet in Supabase ‘Allow new users to sign up’ aan. Nu kunnen leden nog geen account aanmaken.");
    $("waarschuwing").hidden=!t.length;$("waarschuwing").textContent=t.join(" ");
  }catch(e){}
}
// Haalt alles op, ook boven de 1000 regels per keer
async function alles(tabel,kolommen,filter=q=>q){
  const uit=[];
  for(let i=0;;i+=1000){
    const {data,error}=await filter(sb.from(tabel).select(kolommen)).order("id").range(i,i+999);
    if(error)throw error;
    uit.push(...data);if(data.length<1000)return uit;
  }
}
// Pas beschikbaar als verbergen.sql is uitgevoerd
const kanVerbergen=()=>P.some(p=>"verborgen" in p);
async function laadBasis(){
  try{
    const [w,p,a]=await Promise.all([alles("wk_wedstrijden","*"),alles("wk_personen","*"),sb.rpc("wk_accounts")]);
    if(a.error)throw a.error;
    W=w.sort((a,b)=>b.datum.localeCompare(a.datum)||b.id-a.id);
    P=p.sort((a,b)=>a.naam.localeCompare(b.naam,"nl"));
    actief=new Set(a.data);
  }catch(e){$("invoer").innerHTML=`<div class="msg">${esc(fout(e))}</div>`;return}
  if(venster==="personen"){ // B blijft null zolang beheerders.sql niet is uitgevoerd
    const [b,h,s]=await Promise.all([sb.from("hm_beheerders").select("persoon_id"),sb.rpc("hm_is_hoofdbeheerder"),sb.auth.getSession()]);
    B=b.error?null:new Set(b.data.map(x=>x.persoon_id));
    ikHoofd=h.data===true?s.data.session?.user.email.toLowerCase():null;
    $("pBeheerVeld").hidden=!B||!!pId;
    $("pVerbergVeld").hidden=!kanVerbergen();
    const a=await sb.rpc("hm_aanvragen_lijst");A=a.error?[]:a.data;toonA();
  }
  if(!W.some(x=>x.id===keuze.w))keuze.w=W[0]?.id??null;
  const zichtbaar=P.filter(p=>!p.verborgen);
  if(!zichtbaar.some(x=>x.id===keuze.p))keuze.p=zichtbaar[0]?.id??null;
  toonKeuze();toonW();toonP();
}

/* ---- Bedragen ---- */
const magWeg=()=>!wijz.size||confirm("Je hebt bedragen die nog niet zijn opgeslagen. Toch doorgaan?");
addEventListener("beforeunload",e=>{if(wijz.size)e.preventDefault()});
$("hoe").onclick=e=>{
  const b=e.target.closest("button");if(!b||b.dataset.h===hoe||!magWeg())return;
  hoe=b.dataset.h;document.querySelectorAll("#hoe button").forEach(x=>x.classList.toggle("on",x===b));
  $("zoek").value="";toonKeuze();laadBedragen();
};
$("keuze").onchange=()=>{
  if(!magWeg()){$("keuze").value=keuze[hoe];return}
  keuze[hoe]=+$("keuze").value;if(hoe==="w")onthoud(keuze.w);laadBedragen();
};
function toonKeuze(){
  $("keuzeLbl").textContent=hoe==="w"?"Wedstrijd":"Persoon";
  $("keuze").innerHTML=(hoe==="w"?W.map(w=>[w.id,`${datumNL(w.datum)}: ${w.naam}`]):P.filter(p=>!p.verborgen).map(p=>[p.id,p.naam])).map(([i,t])=>`<option value="${i}">${esc(t)}</option>`).join("");
  $("keuze").value=keuze[hoe]??"";
}
async function laadBedragen(){
  wijz.clear();stand.clear();$("bedragMsg").textContent="";
  const v=++vraag,k=keuze[hoe],kolom=hoe==="w"?"wedstrijd_id":"persoon_id",ander=hoe==="w"?"persoon_id":"wedstrijd_id";
  $("balk").hidden=true;
  if(!W.length||!P.some(p=>!p.verborgen)){$("invoer").innerHTML=`<div class="msg">Voeg eerst ${[W.length?"":'<a href="?v=wedstrijden">een wedstrijd</a>',P.some(p=>!p.verborgen)?"":'<a href="?v=personen">een lid</a>'].filter(Boolean).join(" en ")} toe.</div>`;return}
  $("invoer").innerHTML='<div class="msg">Laden...</div>';
  try{
    const r=await alles("wk_kosten","*",q=>q.eq(kolom,k));
    if(v!==vraag)return;
    r.forEach(x=>stand.set(x[ander],{b:Number(x.bedrag).toFixed(2).replace(".",","),o:x.opmerking||""}));
  }catch(e){if(v===vraag)$("invoer").innerHTML=`<div class="msg">${esc(fout(e))}</div>`;return}
  $("invoer").innerHTML='<div class="list">'+(hoe==="w"?P.filter(p=>!p.verborgen||stand.has(p.id)).map(p=>[p.id,p.naam,""]):W.map(w=>[w.id,w.naam,datumNL(w.datum)+(w.plaats?", "+w.plaats:"")])).map(([id,n,s])=>{
    const x=stand.get(id)||{b:"",o:""};
    return `<div class="inv" data-id="${id}" data-z="${esc((n+" "+s).toLowerCase())}"><div class="naam"><div class="slag">${esc(n)}</div>${s?`<div class="wie">${esc(s)}</div>`:""}
      <button type="button" class="link" data-op ${x.o?"hidden":""}>+ opmerking</button></div>
      <div class="eur"><span>€</span><input data-b inputmode="decimal" enterkeyhint="next" placeholder="0,00" value="${esc(x.b)}" aria-label="Bedrag ${esc(n)}"></div>
      <input data-o class="opm" placeholder="bijv. startgeld en vervoer" value="${esc(x.o)}" aria-label="Opmerking ${esc(n)}" ${x.o?"":"hidden"}></div>`}).join("")+"</div>";
  $("balk").hidden=false;filter();tel();
}
const leesBedrag=t=>{t=t.replace(/[€\s]/g,"");if(!t)return null;return /^\d{1,5}([.,]\d{1,2})?$/.test(t)?Number(t.replace(",",".")):NaN};
function tel(){
  let s=0;document.querySelectorAll("#invoer [data-b]").forEach(i=>{const b=leesBedrag(i.value);i.classList.toggle("mis",Number.isNaN(b));if(b)s+=centen(b)});
  $("balkTot").textContent=euro(s);
  $("bewaar").disabled=!wijz.size;$("bewaar").textContent=wijz.size?`${wijz.size} ${wijz.size===1?"wijziging":"wijzigingen"} opslaan`:"Alles opgeslagen";
}
function filter(){const q=$("zoek").value.toLowerCase().trim();document.querySelectorAll("#invoer .inv").forEach(r=>r.hidden=!!q&&!r.dataset.z.includes(q))}
$("zoek").oninput=filter;
$("invoer").oninput=e=>{
  const r=e.target.closest(".inv"),id=+r.dataset.id,b=r.querySelector("[data-b]").value.trim(),o=r.querySelector("[data-o]").value.trim(),x=stand.get(id)||{b:"",o:""};
  b===x.b&&o===x.o?wijz.delete(id):wijz.set(id,{b,o});
  $("bedragMsg").textContent="";tel();
};
$("invoer").onclick=e=>{if(e.target.dataset.op===undefined)return;const o=e.target.closest(".inv").querySelector("[data-o]");e.target.hidden=true;o.hidden=false;o.focus()};
$("invoer").onkeydown=e=>{ // Enter springt naar het volgende bedrag
  if(e.key!=="Enter"||e.target.dataset.b===undefined)return;
  const l=[...document.querySelectorAll("#invoer .inv:not([hidden]) [data-b]")],n=l[l.indexOf(e.target)+1];e.preventDefault();n?(n.focus(),n.select()):e.target.blur();
};
$("bewaar").onclick=async()=>{
  const erin=[],eruit=[],msg=$("bedragMsg"),k=keuze[hoe],kolom=hoe==="w"?"wedstrijd_id":"persoon_id",ander=hoe==="w"?"persoon_id":"wedstrijd_id";
  for(const [id,{b,o}] of wijz){
    const n=leesBedrag(b);
    if(Number.isNaN(n))return meld(msg,`"${b}" is geen geldig bedrag. Schrijf het als 12,50.`);
    if(n===null&&o)return meld(msg,"Er staat een opmerking zonder bedrag. Vul ook een bedrag in, of maak de opmerking leeg.");
    n===null?eruit.push(id):erin.push({[kolom]:k,[ander]:id,bedrag:n,opmerking:o||null});
  }
  $("bewaar").disabled=true;$("invoer").inert=true;
  try{
    if(erin.length){const {error}=await sb.from("wk_kosten").upsert(erin,{onConflict:"persoon_id,wedstrijd_id"});if(error)throw error}
    if(eruit.length){const {error}=await sb.from("wk_kosten").delete().eq(kolom,k).in(ander,eruit);if(error)throw error}
    await laadBedragen();meld(msg,"Opgeslagen. De bedragen staan nu in het overzicht.",true);
  }catch(e){meld(msg,"Opslaan mislukt. "+fout(e));tel()}
  finally{$("invoer").inert=false}
};

/* ---- Wedstrijden en personen ---- */
const knoppen=(id,extra="")=>`<div class="small">${extra}<button class="sec" data-edit="${id}">Bewerken</button><button class="del" data-del="${id}">Verwijderen</button></div>`;
function toonW(){$("wLijst").innerHTML=W.map(w=>`<div class="rec"><div><div class="what">${esc(w.naam)}</div><div class="who">${datumNL(w.datum)}${w.plaats?", "+esc(w.plaats):""}</div>${knoppen(w.id)}</div></div>`).join("")||'<div class="msg">Nog geen wedstrijden.</div>'}
function rol(p){
  if(!B)return knoppen(p.id);
  if(ikHoofd&&p.email===ikHoofd)return ` <span class="status bh">Hoofdbeheerder</span>${knoppen(p.id)}`;
  if(B.has(p.id))return ` <span class="status bh">Beheerder</span>${knoppen(p.id,`<button class="sec" data-af="${p.id}">Beheer intrekken</button>`)}`;
  return knoppen(p.id,p.email?`<button class="sec" data-bh="${p.id}">Maak beheerder</button>`:"");
}
const magBeheer=(naam,email,id)=>{
  const samen=P.filter(x=>x.email===email&&x.id!==id).map(x=>x.naam);
  return confirm(`${naam} beheerder maken? Een beheerder kan alle leden, wedstrijden, bedragen en records zien en wijzigen, en ook andere beheerders aanwijzen.`+(samen.length?` Dit geldt voor iedereen die inlogt met ${email}, dus ook ${samen.join(" en ")}.`:""));
};
async function zetBeheer(id,aan){
  const t=sb.from("hm_beheerders"),{error}=await (aan?t.insert({persoon_id:id}):t.delete().eq("persoon_id",id));
  return error;
}
// Aanvragen: iemand maakte zelf een account en wacht op goedkeuring
const norm=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
function toonA(){
  const wacht=A.filter(a=>!a.afgewezen),af=A.filter(a=>a.afgewezen),vrij=P.filter(p=>!p.email);
  const kaart=a=>{
    const zelfde=vrij.find(p=>norm(p.naam)===norm(a.naam)),bezet=!zelfde&&P.find(p=>p.email&&norm(p.naam)===norm(a.naam));
    return `<div class="aanvraag" data-u="${a.user_id}"><div class="what">${esc(a.naam)}</div><div class="who">${esc(a.email)}, ${datumNL(new Date(a.gevraagd).toLocaleDateString("sv"))}</div>
      ${bezet?`<div class="let">Er is al een lid ${esc(bezet.naam)} met een ander mailadres (${esc(bezet.email)}). Controleer of dit klopt.</div>`:""}
      <label>Koppelen aan</label><select aria-label="Koppelen aan">${vrij.map(p=>`<option value="${p.id}" ${p===zelfde?"selected":""}>${esc(p.naam)}</option>`).join("")}<option value="" ${zelfde?"":"selected"}>Nieuw lid: ${esc(a.naam)}</option></select>
      <div class="small"><button data-ok>Goedkeuren</button>${a.afgewezen?"":'<button class="sec" data-nee>Afwijzen</button>'}</div></div>`};
  $("aanvragen").hidden=!A.length;
  $("aanvragen").innerHTML=`<strong>Aanvragen (${wacht.length})</strong>${wacht.map(kaart).join("")}${af.length?`<details><summary>Afgewezen (${af.length})</summary>${af.map(kaart).join("")}</details>`:""}<div id="aMsg" role="status"></div>`;
}
$("aanvragen").onclick=async e=>{
  const ok=e.target.dataset.ok!==undefined;if(!ok&&e.target.dataset.nee===undefined)return;
  const k=e.target.closest(".aanvraag"),a=A.find(x=>x.user_id===k.dataset.u),s=k.querySelector("select"),wie=s.value?s.selectedOptions[0].text:a.naam;
  if(ok&&s.value&&norm(wie)!==norm(a.naam)&&!confirm(`${a.naam} (${a.email}) koppelen aan ${wie}? Dit account ziet dan de kosten van ${wie}.`))return;
  if(!ok&&!confirm(`Aanvraag van ${a.naam} afwijzen? Je kunt dit later nog terugdraaien.`))return;
  e.target.disabled=true;
  const {error}=await (ok?sb.rpc("hm_keur_goed",{p_user:a.user_id,p_persoon:s.value?+s.value:null}):sb.rpc("hm_wijs_af",{p_user:a.user_id}));
  if(error){e.target.disabled=false;return meld($("aMsg"),fout(error))}
  await laadBasis();
};
function toonP(){$("pLijst").innerHTML=P.map(p=>`<div class="rec"><div style="min-width:0"><div class="what">${esc(p.naam)}</div><div class="who">${p.email?esc(p.email):"Geen mailadres"}</div>
  <span class="status ${actief.has(p.email)?"aan":""}">${actief.has(p.email)?"Account actief":p.email?"Nog geen account":"Niet gekoppeld"}</span>${p.verborgen?' <span class="status">Niet in keuzelijsten</span>':""}${rol(p)}</div></div>`).join("")||'<div class="msg">Nog geen leden.</div>'}

function resetW(){wId=null;$("wForm").reset();$("wTitel").textContent="Nieuwe wedstrijd";$("wAnnuleer").hidden=true}
function resetP(){pId=null;$("pForm").reset();$("pTitel").textContent="Nieuw lid";$("pAnnuleer").hidden=true;$("pBeheerVeld").hidden=!B}
$("wAnnuleer").onclick=resetW;$("pAnnuleer").onclick=resetP;

async function bewaarRij(tabel,id,rij,msg,klaar,daarna){
  const q=sb.from(tabel),{data,error}=await (id?q.update(rij).eq("id",id):q.insert(rij)).select().single();
  if(error)return meld(msg,"Opslaan mislukt. "+fout(error));
  if(!id&&tabel==="wk_wedstrijden")onthoud(data.id); // nieuwe wedstrijd staat meteen klaar bij Bedragen
  const f=daarna&&await daarna(data.id);
  klaar();await laadBasis();f?meld(msg,"Het lid is opgeslagen, maar beheerder maken is mislukt. "+fout(f)):meld(msg,"Opgeslagen.",true);
}
$("wForm").onsubmit=e=>{e.preventDefault();bewaarRij("wk_wedstrijden",wId,{naam:$("wNaam").value.trim(),datum:$("wDatum").value,plaats:$("wPlaats").value.trim()||null},$("wMsg"),resetW)};
$("pForm").onsubmit=e=>{
  e.preventDefault();
  const email=$("pEmail").value.trim().toLowerCase()||null,dubbel=email&&P.find(p=>p.email===email&&p.id!==pId);
  if(dubbel&&!confirm(`${email} is al gekoppeld aan ${dubbel.naam}. Wie met dit mailadres inlogt, ziet de kosten van allebei. Doorgaan?`))return;
  const naam=$("pNaam").value.trim(),beheer=!pId&&!!B&&$("pBeheer").checked;
  if(beheer&&!email)return meld($("pMsg"),"Vul een mailadres in. Een beheerder heeft een account nodig.");
  if(beheer&&!magBeheer(naam,email,null))return;
  bewaarRij("wk_personen",pId,{naam,email,...(kanVerbergen()?{verborgen:$("pVerberg").checked}:{})},$("pMsg"),resetP,beheer?id=>zetBeheer(id,true):null);
};
async function verwijder(tabel,kolom,id,naam,klaar){
  const {count,error:f}=await sb.from("wk_kosten").select("id",{count:"exact",head:true}).eq(kolom,id);
  if(f)return alert(fout(f));
  if(!confirm(`${naam} definitief verwijderen?`+(count?` Ook ${count} ${count===1?"ingevoerd bedrag verdwijnt":"ingevoerde bedragen verdwijnen"}.`:"")))return;
  const {error}=await sb.from(tabel).delete().eq("id",id);
  if(error)return alert(fout(error));
  klaar();laadBasis();
}
// Verwijdert het lid, de bedragen en het inlogaccount
async function verwijderLid(p){
  const {count,error:f}=await sb.from("wk_kosten").select("id",{count:"exact",head:true}).eq("persoon_id",p.id);
  if(f)return alert(fout(f));
  const {data:{session}}=await sb.auth.getSession();
  const samen=p.email?P.filter(x=>x.email===p.email&&x.id!==p.id).map(x=>x.naam):[],eigen=p.email&&p.email===session?.user.email.toLowerCase();
  const weg=[count?`${count} ${count===1?"ingevoerd bedrag":"ingevoerde bedragen"}`:"",p.email&&!samen.length&&!eigen?`het inlogaccount ${p.email}, als dat er is`:""].filter(Boolean);
  if(!confirm(`${p.naam} definitief verwijderen?`+(weg.length?` Dit verdwijnt ook: ${weg.join(" en ")}.`:"")
    +(samen.length?` Het inlogaccount blijft bestaan, want ${samen.join(" en ")} ${samen.length===1?"gebruikt":"gebruiken"} hetzelfde mailadres.`:eigen?" Je eigen inlogaccount blijft bestaan.":"")+" Dit kun je niet terugdraaien. Clubrecords blijven staan."))return;
  const {data,error}=await sb.rpc("hm_verwijder_lid",{p_id:p.id});
  if(error)return alert(error.code==="PGRST202"?"Voer eerst lid-verwijderen.sql uit in Supabase. Er is nu niets verwijderd.":fout(error));
  resetP();await laadBasis();
  meld($("pMsg"),`${p.naam} is verwijderd. `+{account:"Het inlogaccount ook.",gedeeld:"Het inlogaccount blijft, want een ander lid gebruikt het ook.",bewaard:"Het inlogaccount is een beheerdersaccount en blijft bestaan.",geen:"Er was geen inlogaccount."}[data],true);
  scrollTo({top:0,behavior:"smooth"});
}
$("wLijst").onclick=e=>{
  const w=W.find(x=>x.id===+(e.target.dataset.edit||e.target.dataset.del));if(!w)return;
  if(e.target.dataset.del)return verwijder("wk_wedstrijden","wedstrijd_id",w.id,w.naam,resetW);
  wId=w.id;$("wNaam").value=w.naam;$("wDatum").value=w.datum;$("wPlaats").value=w.plaats||"";
  $("wTitel").textContent="Wedstrijd bewerken";$("wAnnuleer").hidden=false;$("wMsg").textContent="";scrollTo({top:0,behavior:"smooth"});
};
$("pLijst").onclick=async e=>{
  const bh=P.find(x=>x.id===+(e.target.dataset.bh||e.target.dataset.af));
  if(bh){
    const aan=!!e.target.dataset.bh;
    if(aan?!magBeheer(bh.naam,bh.email,bh.id):!confirm(`Beheer intrekken voor ${bh.naam}? Het lid zelf en de ingevoerde bedragen blijven staan.`))return;
    e.target.disabled=true;
    const f=await zetBeheer(bh.id,aan);
    if(f){e.target.disabled=false;return alert(fout(f))}
    return laadBasis();
  }
  const p=P.find(x=>x.id===+(e.target.dataset.edit||e.target.dataset.del));if(!p)return;
  if(e.target.dataset.del)return verwijderLid(p);
  pId=p.id;$("pNaam").value=p.naam;$("pEmail").value=p.email||"";
  $("pTitel").textContent="Lid bewerken";$("pAnnuleer").hidden=false;$("pBeheerVeld").hidden=true;$("pBeheer").checked=false;$("pVerberg").checked=!!p.verborgen;$("pMsg").textContent="";scrollTo({top:0,behavior:"smooth"});
};
start();
