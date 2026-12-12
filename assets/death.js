// Death Mode uses the ordinary host-authoritative card and reveal pipeline.
const preferences = new WeakMap();
const panel = document.createElement("aside");
panel.id = "deathPanel";
document.querySelector(".game-header").after(panel);
const modal = document.createElement("dialog");
modal.className = "duel-dialog";
document.body.append(modal);
modal.addEventListener("cancel", e => e.preventDefault());
function initEntry(){
  if(playerName){ if(initialRoom) openJoinRoom(); return; }
  modal.classList.add("entry-dialog");
  modal.innerHTML='<form class="entry-form"><div class="entry-emblem" aria-hidden="true"><span>✦</span></div><p class="entry-kicker">HAND DUEL</p><h2>ENTER THE ARENA</h2><p class="entry-copy">Choose the name that will appear above your cards and on your Death Mode character.</p><label class="entry-name-label" for="playerNameInput">PLAYER NAME</label><div class="entry-input-wrap"><span aria-hidden="true">♜</span><input id="playerNameInput" autofocus required maxlength="32" autocomplete="off" placeholder="Enter your name" aria-label="Player name"></div><button class="entry-submit" type="submit"><span>BEGIN DUEL</span><b aria-hidden="true">›</b></button><small class="entry-note">Your name is kept until the browser closes.</small></form>';
  modal.showModal();
  modal.querySelector("form").onsubmit=e=>{
    e.preventDefault();
    const input=modal.querySelector("input");
    if(!input.value.trim()){input.value="";input.reportValidity();return;}
    playerName=input.value.trim();
    if(location.protocol==="file:")sessionStorage.setItem("duelName",playerName);
    else document.cookie="duelName="+encodeURIComponent(playerName)+"; Path=/; SameSite=Lax";
    modal.close();modal.classList.remove("entry-dialog");if(initialRoom)openJoinRoom();
  };
}
function dealDeathHands(){
  for(const owner of ["host","guest"]){
    game.hands[owner]=shuffled(["citizen","citizen","citizen","citizen",game.death.roles[owner]]);
    game[owner+"Used"]=Array(5).fill(false);
  }
}
function advanceDeathRound(){
  const death=game.death;
  if(Object.values(death.levels).includes(11)){
    game.phase="finished";pendingChoice=null;render();return;
  }
  const decided=game.reveal?.winner!=="draw";
  let swapped=false;
  if(decided){
    death.completed=(death.completed||0)+1;
    if(death.completed%7===0){
      [death.roles.host,death.roles.guest]=[death.roles.guest,death.roles.host];
      swapped=true;
    }
    dealDeathHands();
  }
  game.round+=1;
  game.hostChoice=null;game.guestChoice=null;
  game.reveal=null;game.revealAt=null;death.event=null;
  game.cardAnimations={host:false,guest:false};
  pendingChoice=null;
  game.phase=swapped?"swapped":"choose";
  render();
  if(swapped){
    advanceTimer=setTimeout(()=>{
      game.phase="choose";render();sendState();
      if(mode==="computer")scheduleComputerChoice();
    },2000);
  }else if(mode==="computer")scheduleComputerChoice();
}
function lockPreference(owner,role){
  if(!game.death || game.death.roles || !["king","slave"].includes(role))return;
  const picks=preferences.get(game)||{};
  picks[owner]??=role;preferences.set(game,picks);
  if(!picks.host || !picks.guest)return;
  const king=picks.host===picks.guest?(Math.random()<.5?"host":"guest"):picks.host==="king"?"host":"guest";
  game.death.roles={host:king==="host"?"king":"slave",guest:king==="guest"?"king":"slave"};
  dealDeathHands();game.phase="assigned";sendState();render();
  advanceTimer=setTimeout(()=>{game.phase="choose";render();sendState();if(mode==="computer")scheduleComputerChoice();},1800);
}
function handleDeathMessage(m){
  if(m.type==="setPreference" && side==="host"){lockPreference("guest",m.role);return true;}
  if(m.type==="penaltyDone" && side==="host" && game.death?.event?.id===m.id){
    game.guestDone=m.id;finishPenalty();return true;
  }
  return false;
}
let pendingAdvance;
function finishPenalty(timedOut = false) {
  if (pendingAdvance?.game !== game) return;
  if (!timedOut && mode === "online" && game.guestDone !== game.death.event.id) return;
  clearTimeout(advanceTimer);
  const { next } = pendingAdvance;
  pendingAdvance = null;
  next();
}
function afterReveal(next){
  const event=game.death?.event;
  if(!event){advanceTimer=setTimeout(next,1450);return;}
  advanceTimer = setTimeout(() => {
    pendingAdvance = { game, next };
    // A background tab may suspend the guest's animation and its acknowledgement.
    advanceTimer = setTimeout(() => finishPenalty(true), 3000);
    finishPenalty();
  }, Math.max(0, event.end - Date.now()) + 80);
}
function recordPenalty(winner){
  const d=game.death;d.event=null;
  if(winner==="draw")return;
  const loser=winner==="host"?"guest":"host",from=d.levels[loser];
  const heavy=d.roles[loser]==="king",to=Math.min(11,from+(heavy?4:1));
  const step=heavy?440:850,start=Date.now()+1350;
  d.levels[loser]=to;
  const landing=start+(to-from)*step+(to===11?400:0);
  const laughAt=landing+(to===11?2700:150);
  d.event={id:game.round,loser,from,to,heavy,step,start,landing,laughAt,end:laughAt+1450};
}
let viewGame,seenEvent,tankKey,frame;
const heights=[0,6,12,18,24,30,42,59,79,97,110,152];
function tank(owner){
 const role=game.death.roles[owner];
 const body='<path d="M50 62V99 M50 69L32 96 M50 69L68 96 M50 99L38 140 M50 99L62 140" fill="none" stroke="#192118" stroke-width="8" stroke-linecap="round"/><circle cx="50" cy="49" r="15" fill="#192118" stroke="#acb687"/><path d="M29 41Q31 17 50 19Q69 19 71 41Z" fill="#233448" stroke="#e6bc71"/><text y="36" x="50" fill="white" text-anchor="middle" class="cap"></text><path d="M43 47h2m10 0h2" stroke="white" stroke-width="3"/><path class="mouth" d="M44 54q6 7 12 0" fill="none" stroke="white" stroke-width="2"/>';
 const bones='<g stroke="#e6ffbd" stroke-width="3" fill="none"><circle cx="50" cy="49" r="13"/><path d="M50 62v39m-14-31 14-5 14 5m-28 0-5 27m33-27 5 27M40 98l10 6 10-6zM47 105l-6 17-3 18m15-35 6 17 3 18"/>'+[73,80,87].map(y=>'<path d="M40 '+y+'q10 8 20 0"/>').join("")+'</g>';
 return '<section data-owner="'+owner+'"><svg viewBox="0 0 100 300"><defs><clipPath id="dry'+owner+'"><rect width="100" height="170"/></clipPath><clipPath id="wet'+owner+'"><rect y="170" width="100" height="130"/></clipPath></defs><rect width="100" height="300" rx="12" fill="#29382c"/><rect y="170" width="100" height="130" fill="#448817"/><g clip-path="url(#dry'+owner+')"><g class="drop"><path d="M50 -200V25" stroke="#be9960" stroke-width="3"/>'+body+'</g></g><g clip-path="url(#wet'+owner+')"><g class="drop">'+bones+'</g></g><path d="M0 170h100" stroke="#d4ff61" stroke-width="3"/>'+Array.from({length:11},(_,i)=>'<path d="M3 '+(22+i*24)+'h6" stroke="#edd398"/>').join("")+'<g class="foam" fill="#d4ff70"><circle cx="27" cy="180" r="3"/><circle cx="73" cy="176" r="2"/><circle cx="63" cy="184" r="4"/></g></svg><b>'+role.toUpperCase()+'</b><small>'+(role==="king"?"LOW RISK / LOW REWARD":"HIGH RISK / HIGH REWARD")+'</small></section>';
}
function pose(owner,level){
 const el=panel.querySelector('[data-owner="'+owner+'"]');if(!el)return;
 const base=Math.floor(level),y=heights[base]+((heights[base+1]??heights[base])-heights[base])*(level-base);
 el.querySelectorAll(".drop").forEach(g=>g.setAttribute("transform","translate(0 "+y+")"));
 el.querySelector(".mouth").setAttribute("d",level<5?"M44 54q6 7 12 0":"M45 57q5 -9 10 0Z");
 el.classList.toggle("dead",level>=11);
}
const playing=new Map();
function stopDeathEffects(){
  if (modal.open && !modal.classList.contains("entry-dialog")) modal.close();
  cancelAnimationFrame(frame);
  playing.forEach(a=>a.pause());
  pendingAdvance=null;
}
function fx(key){
 const source=key==="laugh" ? "assets/death-rat-laugh-v2.wav" : "assets/death-"+key+".wav";
 const audio=new Audio(source);
 playing.get(key)?.pause();playing.set(key,audio);
 audio.volume=$("musicEnabled").checked?Number($("musicVolume").value)/100:0;
 audio.play().catch(()=>{});
}
document.addEventListener("input",()=>playing.forEach(a=>a.volume=$("musicEnabled").checked?Number($("musicVolume").value)/100:0));
function renderDeath(){
 const d=game.death;
 $("gameScreen").classList.toggle("death-mode",!!d);
 if(!d)return;
 if(viewGame!==game){viewGame=game;seenEvent=null;tankKey="";cancelAnimationFrame(frame);}
 if(!d.roles){
   game.phase="preferences";
   if(!modal.open){
     modal.classList.remove("entry-dialog");
     modal.innerHTML='<form><h2>Choose your set</h2><label class="set-option"><img src="assets/card_king.webp" alt="King"><span><input required type="radio" name="role" value="king"> KING SET<br>4 Citizens + King<br>Low risk / Low reward</span></label><label class="set-option"><img src="assets/card_slave.webp" alt="Slave"><span><input required type="radio" name="role" value="slave"> SLAVE SET<br>4 Citizens + Slave<br>High risk / High reward</span></label><button>LOCK CHOICE</button></form>';modal.showModal();
     modal.querySelector("form").onsubmit=e=>{e.preventDefault();const role=new FormData(e.target).get("role");modal.innerHTML="<h2>Choice locked…</h2>";if(mode==="computer")lockPreference("guest",Math.random()<.5?"king":"slave");if(side==="guest")connection.send({type:"setPreference",role});else lockPreference("host",role);};
   }
   return;
 }
 if(game.phase==="swapped"){modal.textContent="YOU ARE NOW "+(d.roles[mySide()]==="king"?"KING":"SLAVE");if(!modal.open)modal.showModal();}
 else if(game.phase==="assigned"){modal.textContent="Your set · "+d.roles[mySide()].toUpperCase()+"   /   Opponent · "+d.roles[opponentSide()].toUpperCase();if(!modal.open)modal.showModal();}
 else if(modal.open)modal.close();
 const key=JSON.stringify([d.roles,game.names]);
 if(key!==tankKey){tankKey=key;panel.innerHTML="<h3>☠ DEATH MODE</h3><div>"+tank("host")+tank("guest")+"</div>";panel.querySelectorAll(".cap").forEach((cap,i)=>{const name=game.names[i?"guest":"host"];cap.textContent=name;cap.setAttribute("font-size",Math.min(9,65/Math.max(1,name.length)));});}
 const ev=d.event;
 for(const owner of ["host","guest"])if(!ev||ev.loser!==owner||game.phase!=="reveal")pose(owner,d.levels[owner]);
 if(!ev||seenEvent===ev.id||game.phase!=="reveal")return;
 seenEvent=ev.id;playing.forEach(a=>a.pause());let previous=ev.from,screamed=false,alarm=false,laughed=false;
 const animate=()=>{
   if(viewGame!==game||game.death?.event?.id!==ev.id||game.phase!=="reveal"||$("gameScreen").classList.contains("hidden"))return;
   if(Date.now()>=ev.start-400 && !alarm){alarm=true;fx("alarm");}
   const elapsed=Math.max(0,Date.now()-ev.start),distance=ev.to-ev.from;
   let progress=elapsed/ev.step;
   if(ev.to===11 && progress>=distance-1)progress=Math.max(distance-1,progress-0.55);
   const level=Math.min(ev.to,ev.from+progress);pose(ev.loser,level);
   const el=panel.querySelector('[data-owner="'+ev.loser+'"]');
   if(level>ev.from && previous===ev.from)fx("chain");
   if(Math.floor(level)>Math.floor(previous)){fx(ev.heavy?"heavy":"light");el.animate([{transform:"translateX(0)"},{transform:"translateX("+(ev.heavy?5:2)+"px)"},{transform:"translateX(-2px)"},{transform:"none"}],190);}
   if(Date.now()>=ev.start && level>=5&&!screamed){screamed=true;fx("bubble");if(ev.to!==11)fx(ev.heavy?"strong":Math.random()<.5?"cry":"cry2");}
   if(ev.to===11 && previous<=10 && level>10){fx("final");fx("heavy");}
   el.classList.toggle("warning",ev.heavy&&level<ev.to);previous=level;
   if(Date.now()>=ev.laughAt&&!laughed){laughed=true;fx("laugh");}
   if(Date.now()<ev.end)frame=requestAnimationFrame(animate);
   else if(mode==="online"&&side==="guest")connection.send({type:"penaltyDone",id:ev.id});
 };animate();
}
