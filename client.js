const cv=document.getElementById("game"),c=cv.getContext("2d"),$=id=>document.getElementById(id);
let ws,myId=null,state={players:[],enemies:[],bullets:[],pickups:[]},moveX=0,moveY=0,fire=false,skill=false,aim=0,touchStick=false;
const weaponSel=$("weapon");
const weaponNames=["Rusty Pistol","Twin Pistols","Hunter Bow","Fire Wand","Frost Wand","Thunder Staff","Short Shotgun","Long Shotgun","SMG-9","Assault Rifle","Heavy Rifle","Sniper","Laser Carbine","Plasma Gun","Flame Caster","Ice Blaster","Poison Sprayer","Rocket Tube","Boomerang","Crossbow","Magic Orb","Void Scepter","Crystal Launcher","Dragon Breath","Golden Revolver","Pulse Cannon","Meteor Staff","Soul Reaper","Railgun","Starfall"];
weaponNames.forEach((n,i)=>{const o=document.createElement("option");o.value=i;o.textContent=(i+1)+". "+n;weaponSel.append(o);});
$("join").onclick=()=>{
 let h=$("host").value.trim()||location.host;if(!h.includes(":"))h+=":8080";
 ws=new WebSocket(`${location.protocol==="https:"?"wss":"ws"}://${h}`);
 ws.onopen=()=>$("net").textContent="متصل";
 ws.onerror=()=>$("err").textContent="فشل الاتصال. تحقق من عنوان الخادم وجدار الحماية.";
 ws.onclose=()=>$("net").textContent="انقطع الاتصال";
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.type==="full"){$("err").textContent="الغرفة ممتلئة (لاعبان فقط).";return;}
 if(m.type==="welcome"){myId=m.id;ws.send(JSON.stringify({type:"select",classId:$("hero").value,weaponId:Number(weaponSel.value)}));$("menu").style.display="none";}
 if(m.type==="state")state=m;};
};
function send(){if(!ws||ws.readyState!==1||!myId)return;let x=moveX,y=moveY;if(keys.w||keys.arrowup)y--;if(keys.s||keys.arrowdown)y++;if(keys.a||keys.arrowleft)x--;if(keys.d||keys.arrowright)x++;let d=Math.hypot(x,y);if(d>1){x/=d;y/=d;}ws.send(JSON.stringify({type:"input",x,y,aim,fire:fire||keys[" "],skill:skill||keys.e}));}
setInterval(send,33);
const keys={};onkeydown=e=>keys[e.key.toLowerCase()]=true;onkeyup=e=>keys[e.key.toLowerCase()]=false;
const stick=$("stick"),nub=$("nub");function stickAt(e){let r=stick.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,d=Math.hypot(dx,dy),m=24;if(d>m){dx=dx/d*m;dy=dy/d*m;}moveX=dx/m;moveY=dy/m;nub.style.transform=`translate(${dx}px,${dy}px)`;}
stick.onpointerdown=e=>{touchStick=true;stick.setPointerCapture(e.pointerId);stickAt(e)};stick.onpointermove=e=>{if(touchStick)stickAt(e)};function stop(){touchStick=false;moveX=moveY=0;nub.style.transform=""}stick.onpointerup=stop;stick.onpointercancel=stop;
$("fire").onpointerdown=e=>{fire=true;$("fire").setPointerCapture(e.pointerId)};$("fire").onpointerup=()=>fire=false;$("fire").onpointercancel=()=>fire=false;
$("skill").onpointerdown=()=>skill=true;$("skill").onpointerup=()=>skill=false;$("skill").onpointerleave=()=>skill=false;
cv.onpointermove=e=>{let p=state.players.find(x=>x.id===myId);if(!p)return;let r=cv.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*800,y=(e.clientY-r.top)/r.height*600;aim=Math.atan2(y-p.y,x-p.x);};
cv.onclick=()=>{if(!("ontouchstart"in window)){}};
function draw(){
 const w=state.world||{floor:"#263d32",wall:"#15251f",accent:"#7acb83",enemy:"#b65b55"};
 c.fillStyle=w.floor;c.fillRect(0,0,800,600);
 c.strokeStyle=w.accent+"25";for(let x=0;x<800;x+=40)for(let y=0;y<600;y+=40)c.strokeRect(x,y,40,40);
 c.fillStyle=w.wall;c.fillRect(0,0,800,18);c.fillRect(0,582,800,18);c.fillRect(0,0,18,600);c.fillRect(782,0,18,600);
 for(const [x,y] of [[270,130],[530,130],[270,470],[530,470]]){c.fillStyle="#10182088";c.fillRect(x-15,y-15,30,30);c.fillStyle=w.accent;c.fillRect(x-9,y-9,18,18);}
 for(const q of state.pickups||[]){c.fillStyle="#ffda67";c.fillRect(q.x-7,q.y-7,14,14);c.fillStyle="#fff";c.fillText("◈",q.x-5,q.y+4);}
 for(const e of state.enemies||[]){c.fillStyle=e.kind==="boss"?"#a82c54":w.enemy;c.beginPath();c.arc(e.x,e.y,e.kind==="boss"?31:16,0,Math.PI*2);c.fill();c.fillStyle="#fff0d6";c.fillRect(e.x-5,e.y-5,10,7);c.fillStyle="#281b25";c.fillRect(e.x-22,e.y-(e.kind==="boss"?43:25),44,5);c.fillStyle="#ed5d64";c.fillRect(e.x-22,e.y-(e.kind==="boss"?43:25),44*Math.max(0,e.hp/e.maxHp),5);if(e.kind==="boss"){c.fillStyle="#fff";c.font="bold 13px system-ui";c.textAlign="center";c.fillText(e.name||"BOSS",e.x,e.y-49);}}
 for(const b of state.bullets||[]){c.fillStyle="#ffe58a";c.beginPath();c.arc(b.x,b.y,5,0,Math.PI*2);c.fill();}
 for(const p of state.players||[]){c.fillStyle=p.color;c.beginPath();c.arc(p.x,p.y,16,0,Math.PI*2);c.fill();c.fillStyle="#18202a";c.beginPath();c.arc(p.x+5,p.y-4,4,0,Math.PI*2);c.fill();let a=p.id===myId?aim:0;c.strokeStyle="#fff0c8";c.lineWidth=5;c.beginPath();c.moveTo(p.x,p.y);c.lineTo(p.x+Math.cos(a)*26,p.y+Math.sin(a)*26);c.stroke();c.fillStyle="#111";c.fillRect(p.x-18,p.y-29,36,5);c.fillStyle="#63d58a";c.fillRect(p.x-18,p.y-29,36*Math.max(0,p.hp/p.maxHp),5);c.fillStyle="#fff";c.font="12px system-ui";c.textAlign="center";c.fillText("P"+p.id,p.x,p.y+34);}
 const me=state.players.find(p=>p.id===myId);$("party").textContent=`${state.players.length}/2`;$("wave").textContent="الموجة "+(state.wave||1);$("world").textContent=w.name||"الدنجن";if(me){$("hp").textContent="♥ ".repeat(Math.max(0,me.hp))+"♡ ".repeat(Math.max(0,me.maxHp-me.hp));$("coins").textContent=me.coins+" ◈";}
 requestAnimationFrame(draw);
}draw();