const http = require("http"), fs = require("fs"), path = require("path"), os = require("os");
const WebSocket = require("ws");
const PORT = Number(process.env.PORT || 8080);
const ROOT = __dirname;
const server = http.createServer((req,res)=>{
  const p = decodeURIComponent((req.url||"/").split("?")[0]);
  const file = path.join(ROOT, p === "/" ? "index.html" : p);
  if(!file.startsWith(ROOT)){res.writeHead(403);return res.end();}
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(404);return res.end("Not found");}
    const ext=path.extname(file);res.writeHead(200,{"Content-Type":({".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",".json":"application/json"})[ext]||"application/octet-stream"});res.end(d);});
});
const wss = new WebSocket.Server({server});
const classes = {
  knight:{hp:7,speed:2.9,damage:1,skill:"درع مؤقت",color:"#63c9f4"},
  rogue:{hp:5,speed:3.8,damage:1,skill:"اندفاع سريع",color:"#d39bff"},
  mage:{hp:5,speed:3.0,damage:1.35,skill:"ضرر سحري",color:"#82e6c1"},
  engineer:{hp:6,speed:2.8,damage:1.1,skill:"برج مساعد",color:"#ffc66d"},
  alchemist:{hp:5,speed:3.1,damage:1.2,skill:"قنابل سامة",color:"#a9dc75"},
  paladin:{hp:8,speed:2.6,damage:1,skill:"شفاء جماعي",color:"#f5e29b"}
};
const weapons = [
 ["Rusty Pistol",1,1,300],["Twin Pistols",1,2,380],["Hunter Bow",2,1,520],["Fire Wand",2,1,460],["Frost Wand",1,1,420],
 ["Thunder Staff",3,1,650],["Short Shotgun",1,5,700],["Long Shotgun",2,7,850],["SMG-9",1,1,100],["Assault Rifle",2,1,150],
 ["Heavy Rifle",3,1,300],["Sniper",5,1,900],["Laser Carbine",2,1,210],["Plasma Gun",3,1,330],["Flame Caster",2,3,420],
 ["Ice Blaster",2,3,440],["Poison Sprayer",1,3,350],["Rocket Tube",5,1,1000],["Boomerang",2,1,550],["Crossbow",3,1,620],
 ["Magic Orb",2,1,390],["Void Scepter",4,1,720],["Crystal Launcher",3,3,580],["Dragon Breath",4,4,700],["Golden Revolver",4,1,480],
 ["Pulse Cannon",3,1,260],["Meteor Staff",5,1,1100],["Soul Reaper",3,1,500],["Railgun",6,1,1250],["Starfall",5,3,900]
].map((w,i)=>({id:i,name:w[0],damage:w[1],pellets:w[2],cooldown:w[3]}));
const worlds = [
 {name:"الغابة المنسية",floor:"#263d32",wall:"#15251f",accent:"#7acb83",enemy:"#b65b55"},
 {name:"سراديب الجليد",floor:"#29404c",wall:"#142832",accent:"#8be3ef",enemy:"#78a9dc"},
 {name:"الصحراء المحترقة",floor:"#59432e",wall:"#302218",accent:"#f0bc65",enemy:"#d77d45"},
 {name:"مصنع الظلال",floor:"#353342",wall:"#191923",accent:"#c28cff",enemy:"#9c70c9"},
 {name:"قلعة التنين",floor:"#49303a",wall:"#261820",accent:"#ff8d78",enemy:"#d64e5e"}
];
let players=new Map(), enemies=[], bullets=[], pickups=[], wave=1, coins=0, tick=0, nextId=1, nextEnemy=1, nextBullet=1, nextPickup=1, worldIndex=0;
function rand(a,b){return a+Math.random()*(b-a)}
function spawnWave(){
  const count=3+wave*2;
  for(let i=0;i<count;i++) enemies.push({id:nextEnemy++,x:rand(90,710),y:rand(70,530),hp:2+Math.floor(wave*.65),maxHp:2+Math.floor(wave*.65),speed:rand(.45,.8)+wave*.015,kind:"grunt"});
  if(wave%5===0) enemies.push({id:nextEnemy++,x:400,y:95,hp:35+wave*9,maxHp:35+wave*9,speed:.58+wave*.006,kind:"boss",name:["حارس الجذور","ملك الصقيع","دودة الرمال","المدمر الآلي","التنين الأخير"][worldIndex]});
}
spawnWave();
wss.on("connection",ws=>{
  if(players.size>=2){ws.send(JSON.stringify({type:"full"}));return ws.close();}
  const id=String(nextId++), cls="knight";
  const p={id,x:110+players.size*65,y:300,hp:classes[cls].hp,maxHp:classes[cls].hp,classId:cls,weaponId:0,coins:0,skillReady:0,color:classes[cls].color,input:{x:0,y:0,aim:0,fire:false,skill:false},lastShot:0,ws};
  players.set(id,p);ws.playerId=id;ws.send(JSON.stringify({type:"welcome",id,classes,weapons,worlds}));
  ws.on("message",raw=>{try{
    const m=JSON.parse(raw.toString()), q=players.get(id);if(!q)return;
    if(m.type==="select"){
      if(classes[m.classId]){const c=classes[m.classId];q.classId=m.classId;q.maxHp=c.hp;q.hp=Math.min(q.hp,c.hp);q.color=c.color;}
      if(Number.isInteger(m.weaponId)&&weapons[m.weaponId])q.weaponId=m.weaponId;
    }
    if(m.type==="input"){
      q.input.x=Math.max(-1,Math.min(1,Number(m.x)||0));q.input.y=Math.max(-1,Math.min(1,Number(m.y)||0));
      q.input.aim=Number(m.aim)||0;q.input.fire=!!m.fire;q.input.skill=!!m.skill;
    }
    if(m.type==="buy" && q.coins>=5){q.coins-=5;q.hp=Math.min(q.maxHp,q.hp+2);}
  }catch{}});
  ws.on("close",()=>players.delete(id));
});
function clamp(n,a,b){return Math.max(a,Math.min(b,n))}
setInterval(()=>{
 tick++;
 for(const p of players.values()){
  const c=classes[p.classId];p.x=clamp(p.x+p.input.x*c.speed,28,772);p.y=clamp(p.y+p.input.y*c.speed,28,572);
  if(p.input.skill&&tick>p.skillReady){
    p.skillReady=tick+240;
    if(p.classId==="paladin") for(const q of players.values())q.hp=Math.min(q.maxHp,q.hp+2);
    if(p.classId==="rogue"){p.x=clamp(p.x+Math.cos(p.input.aim)*100,28,772);p.y=clamp(p.y+Math.sin(p.input.aim)*100,28,572);}
    if(p.classId==="knight")p.hp=Math.min(p.maxHp,p.hp+1);
    if(p.classId==="mage")for(const e of enemies)if(Math.hypot(e.x-p.x,e.y-p.y)<130)e.hp-=4;
    if(p.classId==="engineer")enemies.forEach(e=>{if(Math.hypot(e.x-p.x,e.y-p.y)<100)e.hp-=3});
    if(p.classId==="alchemist")enemies.forEach(e=>{if(Math.hypot(e.x-p.x,e.y-p.y)<150)e.hp-=2});
  }
  const w=weapons[p.weaponId];
  if(p.input.fire&&tick-p.lastShot>w.cooldown/33){
    p.lastShot=tick;
    for(let k=0;k<w.pellets;k++){
      const spread=(k-(w.pellets-1)/2)*.12, a=p.input.aim+spread;
      bullets.push({id:nextBullet++,owner:p.id,x:p.x,y:p.y,vx:Math.cos(a)*8,vy:Math.sin(a)*8,damage:w.damage*c.damage,life:80});
    }
  }
 }
 for(const e of enemies){
  const alive=[...players.values()].filter(p=>p.hp>0);if(!alive.length)continue;
  const t=alive.reduce((a,b)=>Math.hypot(a.x-e.x,a.y-e.y)<Math.hypot(b.x-e.x,b.y-e.y)?a:b);
  const dx=t.x-e.x,dy=t.y-e.y,d=Math.hypot(dx,dy)||1;e.x+=dx/d*e.speed;e.y+=dy/d*e.speed;
  if(d<26&&tick%32===0)t.hp=Math.max(0,t.hp-(e.kind==="boss"?2:1));
 }
 for(const b of bullets){b.x+=b.vx;b.y+=b.vy;b.life--;for(const e of enemies){if(e.hp>0&&Math.hypot(e.x-b.x,e.y-b.y)<(e.kind==="boss"?34:20)){e.hp-=b.damage;b.life=0;if(e.hp<=0){const value=e.kind==="boss"?15:1;pickups.push({id:nextPickup,x:e.x,y:e.y,value});nextPickup++;}break;}}}
 bullets=bullets.filter(b=>b.life>0&&b.x>0&&b.x<800&&b.y>0&&b.y<600);
 enemies=enemies.filter(e=>e.hp>0);
 for(const p of players.values())for(const item of pickups){if(Math.hypot(p.x-item.x,p.y-item.y)<24){p.coins+=item.value;item.value=0;}}
 pickups=pickups.filter(x=>x.value>0);
 if(enemies.length===0){wave++;if(wave%5===1)worldIndex=(worldIndex+1)%worlds.length;spawnWave();for(const p of players.values())p.hp=Math.min(p.maxHp,p.hp+1);}
 const state=JSON.stringify({type:"state",players:[...players.values()].map(({id,x,y,hp,maxHp,color,classId,weaponId,coins,skillReady})=>({id,x,y,hp,maxHp,color,classId,weaponId,coins,skillReady})),enemies,bullets,pickups,wave,worldIndex,world:worlds[worldIndex],weapons,classes,tick});
 for(const c of wss.clients)if(c.readyState===WebSocket.OPEN)c.send(state);
},1000/30);
server.listen(PORT,"0.0.0.0",()=>{
 console.log(`Dungeon Legends listening on ${PORT}`);
 for(const ns of Object.values(os.networkInterfaces()))for(const n of ns||[])if(n.family==="IPv4"&&!n.internal)console.log(`Open: http://${n.address}:${PORT}`);
});