// The alert uses elapsed foreground time. Poses and camera moves use the flight clock.
let passenger=null;
const alarmSeconds=10;
// Draw once per flight, independently of the seeded scenery generator.
function randomAlarmTime(){return 20+55*Math.random()}
function passengerBusy(){return !!passenger?.phase}
function installPassenger(rig){
 const {actor,arms}=rig;
 const p=passenger={...rig,home:actor.position.clone(),yaw:actor.rotation.y,center:V(),
  phase:'',alarmAt:randomAlarmTime(),gone:false,restoreHUD:false,clock:null,elapsed:0,anim:0};
 const bottle=group(arms[1][3],.043,.004,-.018),glass=standard(0x164336,.47,.19);
 form(bottle,glass,[[-.163,.037,.037],[-.155,.043,.043],[.016,.043,.043],[.048,.04,.04],[.077,.021,.021],[.158,.017,.017],[.16,.014,.014]],28);
 cylinder(bottle,glass,0,-.157,0,.039,.012,24);
 cylinder(bottle,'ivory',0,-.072,0,.0436,.102,28);
 for(let y of [-.119,-.026])cylinder(bottle,'gold',0,y,0,.044,.005,28);
 ball(bottle,'red',.042,-.072,0,.005,.028,.02);
 cylinder(bottle,'gold',0,.122,0,.0188,.045,22);
 ring(bottle,glass,0,.153,0,.017,.0045,1);
 batch(bottle);
 p.props=[rig.head.userData.fedora,bottle].map((o,i)=>({
  o,parent:o.parent,home:o.position.clone(),rest:o.quaternion.clone(),released:null,
  velocity:i?V(.94,3.97,6.76):V(-1.62,4.83,5.86),axis:i?V(1,.8,-.39).normalize():V(.2,1,.73).normalize()
 }));
 // Sleeves and palms move in the same deck coordinate system as the passenger.
 p.push=group(hull,...p.home.toArray());p.push.rotation.y=p.yaw;p.push.visible=false;
 const leather=standard(0x38241a,.11,.49);
 for(const s of [-1,1]){
  const g=group(p.push,0,0,s*.155);
  cylinder(g,'navy',.548,-.015,0,.085,.848,26,0,.14);
  for(let [x,r,l]of [[.156,.09,.042],[.204,.094,.016],[.246,.097,.016],[.285,.1,.016]])
   cylinder(g,'gold',x,-.015,0,r,l,28,0);
  cylinder(g,'ivory',.109,-.012,0,.072,.04,22,0);
  cylinder(g,leather,.065,-.009,0,.067,.085,22,0,.071);
  ball(g,leather,.016,.018,0,.055,.077,.065);
  for(let k=0;k<4;k++){
   const dz=s*(k-1.5)*.0275,dy=.147-.009*(k-1.23)**2;
   rod(g,leather,[.025,.049,dz],[.005,dy,dz*1.07],.016,12);
   ball(g,leather,.005,dy,dz*1.07,.016,.019,.016);
   rod(g,'dark',[.056,.009,dz*.69],[.04,.064,dz],.0026)
  }
  rod(g,leather,[.017,.005,-s*.034],[-.019,.055,-s*.082],.022,12);
  ball(g,leather,-.019,.055,-s*.082,.022);
  batch(g)
 }
 // Shared glow for the small flame, the rising embers and the flash on the envelope.
 const glow=paint(128,128,c=>{
  const grad=c.createRadialGradient(64,64,0,64,64,64);
  for(const [r,col] of [[0,'#fffef5'],[.09,'#ffed86'],[.24,'#ff9620d6'],[.54,'#ff421153'],[1,'#f8230800']])grad.addColorStop(r,col);
  c.fillStyle=grad;c.fillRect(0,0,128,128)
 });
 const ember=new T.SpriteMaterial({map:glow,transparent:true,blending:T.AdditiveBlending,depthWrite:false});
 p.fire=group(hull);p.fire.visible=false;p.origin=V();p.tip=V();p.pit=V(13,36,19);
 for(let i=0;i<18;i++){const o=new T.Sprite(ember);o.renderOrder=12;p.fire.add(o)}
 moves.push(t=>posePassenger(p,t))
}
function restoreProps(p){
 for(const item of p.props){
  if(item.released===null)continue;
  item.parent.add(item.o);item.o.position.copy(item.home);item.o.quaternion.copy(item.rest);item.released=null
 }
}
function thrownProps(p,air){
 // Preserve transforms at release, then let the bottle tumble and the hat glide.
 for(const [i,item] of p.props.entries()){
  const {o,velocity,axis}=item;
  if(item.released===null){
   hull.attach(o);
   item.released=air;item.start=o.position.clone();item.angle=o.quaternion.clone()
  }
  const dt=air-item.released;
  o.position.copy(item.start).addScaledVector(velocity,dt);
  o.position.y-=(i?4.905:3.35)*dt*dt;
  o.position.x-=(i?.58:1.5)*dt*dt;
  o.quaternion.setFromAxisAngle(axis,dt*(i?7.12:4.91)).multiply(item.angle)
 }
}
function bell(frequency,level=.26){
 if(!state.sound||!audioCtx||!master)return;
 const start=audioCtx.currentTime;
 for(const h of [1,2.34,3.73]){
  const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type='sine';o.frequency.value=frequency*h;
  o.onended=()=>{o.disconnect();g.disconnect()};
  g.gain.setValueAtTime(.0001,start);g.gain.exponentialRampToValueAtTime(level/h,start+.009);
  g.gain.exponentialRampToValueAtTime(.0001,start+.92/h);o.connect(g);g.connect(master);
  o.start(start);o.stop(start+1)
 }
}
function passengerTime(p){
 const now=performance.now();
 if(p.clock!==null){p.elapsed+=(now-p.clock)*.001;p.clock=now}
 return p.elapsed
}
function holdPassenger(hold){
 if(passenger?.phase!=='alarm')return;
 passengerTime(passenger);
 passenger.clock=hold?null:performance.now()
}
function setAlarmFace(t){
 const p=passenger,number=Math.ceil(t*10);
 if(number===p.tenths)return;
 const sec=Math.ceil(t);
 if(sec<=3&&sec>0&&sec!==p.lastBell){p.lastBell=sec;bell(678,.19)}
 p.tenths=number;
 $('#secondsText').textContent=(number/10).toFixed(1);
 $('#remaining').style.strokeDashoffset=String(100-100*t/alarmSeconds);
 $('#distress').classList.toggle('urgent',t<=3)
}
function startPassenger(){
 if(!passenger||passenger.gone||passengerBusy()||crash||state.paused||D.hidden)return;
 const p=passenger;
 p.restoreHUD=state.hide;if(state.hide)hideUI();
 keys.clear();clearTimeout(toastID);$('#toast').classList.remove('show');D.activeElement?.blur();
 Object.assign(p,{alarmAt:Infinity,phase:'alarm',elapsed:0,clock:performance.now(),anim:0,lastBell:0,tenths:-1});
 p.actor.visible=true;
 $('#display').classList.add('trouble');
 $('#distress').classList.remove('result');
 $('#warningTitle').textContent='Trouble on deck';
 $('#warningLine').textContent='A drunk passenger is threatening to set the airship on fire.';
 $('#eject').hidden=$('#seconds').hidden=$('#distress').hidden=false;
 setAlarmFace(alarmSeconds);bell(488)
}
function cancelPassenger(){
 const p=passenger;if(!p)return;
 p.alarmAt=Infinity;p.phase='';p.clock=null;p.anim=0;restoreProps(p);
 p.push.visible=p.fire.visible=false;
 if(!crash)lightA.intensity=0;
 $('#display').classList.remove('trouble');
 $('#distress').hidden=true
}
function resetPassenger(){
 cancelPassenger();const p=passenger;
 p.restoreHUD=p.gone=false;p.reaction=0;p.actor.visible=true;p.alarmAt=randomAlarmTime();
 posePassenger(p,0)
}
function ejectPassenger(){
 const p=passenger;
 if(p?.phase!=='alarm'||state.paused||D.hidden||crash)return;
 concludeAlarm(passengerTime(p)<alarmSeconds)
}
function concludeAlarm(safe){
 const p=passenger;
 p.phase=safe?'throw':'ignite';p.clock=null;p.anim=0;
 D.activeElement?.blur();keys.clear();
 $('#eject').hidden=$('#seconds').hidden=true;
 $('#distress').classList.add('result');
 $('#warningLine').textContent='';
 $('#warningTitle').textContent=safe?'Passenger overboard':'Time’s up';
 $('#distress').hidden=safe
}
function tickPassenger(dt){
 const p=passenger;
 p.reaction=damp(p.reaction||0,p.phase==='alarm'||(p.phase==='throw'&&p.anim<.85)?1:0,4.73,dt);
 if(!p.phase){if(state.t>=p.alarmAt)startPassenger();return}
 if(p.phase==='alarm'){
  const left=alarmSeconds-passengerTime(p);
  if(left<=0)concludeAlarm(false);else setAlarmFace(left);
  return
 }
 p.anim+=dt;
 if(p.phase==='throw'){
  if(p.anim>=.76&&$('#distress').hidden){$('#distress').hidden=false;bell(553,.17)}
  if(p.anim>=4.12){
   p.actor.visible=false;p.gone=true;
   cancelPassenger();keys.clear();
   if(p.restoreHUD)hideUI()
  }
 }else if(p.anim>=1.62){
  cancelPassenger();startIncident(true)
 }
}

// The pelvis follows a ballistic arc over the rail. The limbs keep moving around it.
function posePassenger(p,t){
 const {actor,root,spine,head,legs,arms,solve,footShade,home,phase,anim}=p;
 if(p.gone)return;
 const throwing=phase==='throw',igniting=phase==='ignite',alarm=phase==='alarm';
 const air=throwing?max(0,anim-.4)*.78:0,flail=smooth(0,.24,air);
 const brace=throwing?smooth(.15,.4,anim):0;
 const rowdy=alarm?1:throwing?1-brace:igniting?1-smooth(0,.34,anim):0;
 const raise=igniting?smooth(0,.36,anim):0;
 const sip=phase?0:pow(max(0,sin(t*.87)),3.3);
 const sway=sin(t*4.26)+.46*sin(t*6.2+.83),jerk=pow(max(0,sin(t*6.75-.3)),2.5);
 root.position.y=.95-rowdy*(.058+.031*sin(7.16*t))-.033*brace;
 actor.position.copy(home);
 actor.rotation.set(0,p.yaw+rowdy*.28*sin(t*3.54),0,'YXZ');
 p.center.copy(home);p.center.y=root.position.y;
 if(air>0){
  p.center.x-=.52*air+(.21+.032*state.speed)*air*air;
  p.center.y+=6.05*air-4.905*air*air;
  p.center.z+=6.08*air;
  actor.rotation.set(.34*sin(air*3.89),p.yaw+air*.98,air*2.73,'YXZ');
  actor.position.copy(p.center).sub(V(0,root.position.y,0).applyQuaternion(actor.quaternion))
 }
 footShade.visible=!air;
 head.userData.mouth.scale.y=.16+rowdy*(.54+.37*sin(t*13.7))+.99*flail;
 spine.rotation.set(.154*rowdy*sway+.027*sin(t*1.2),.22*rowdy*cos(t*4.54)-raise*.98,
  -.055+.022*sin(t*1.55)-rowdy*(.115+.11*jerk)+.19*brace+.2*raise+.08*sip);
 head.rotation.set(-.13*rowdy*sin(t*4.6)+.12*flail,.17*sin(t*.96)-rowdy*.27*sin(t*3.7),
  .24*sip+.14*rowdy*cos(t*5.12)+.18*brace+.53*raise);
 for(const [s,a,b,foot] of legs){
  const lift=rowdy*max(0,s*sin(t*4.65)),kick=sin(air*7+s*1.56);
  const to=V(s*.078+lift*.09,.113+.077*lift,s*(.156+.029*lift));
  to.lerp(V(.18+.312*kick,.295+.125*kick,s*(.206+.127*sin(air*5.4+s))),flail);
  foot.position.copy(to);foot.rotation.z=-.14*lift+flail*(-.67+.26*kick);
  solve(a,b,V(-.008,root.position.y,s*.096),to,V(1,0,s*.092),.434)
 }
 for(const [s,a,b,hand] of arms){
  const wave=sin(5.47*t+s),thrust=s<0?jerk:0;
  const to=s>0?V(mix(.207,.271,sip),mix(.084,.583,sip),mix(.253,.061,sip)):V(.067,-.138,-.252);
  to.lerp(V(.35+.094*cos(t*5.47+s)+thrust*.143,.455+.282*wave+.11*thrust,s*(.324+.13*sin(t*4.23+s))),rowdy);
  if(s<0)to.lerp(V(.14,.964,-.373),raise);
  to.lerp(V(.147+.13*sin(7*air+s),.662+.247*sin(air*6.9+s),s*(.533+.112*sin(air*6.27))),flail);
  hand.position.copy(to);hand.rotation.z=s>0?1.42*sip+rowdy*(.067+.42*wave)+flail*.78:raise*.13-rowdy*.47;
  solve(a,b,V(.008,.445,s*.201),to,V(-.45,-1,s*.271),.309)
 }
 if(air>.095)thrownProps(p,air);
 p.push.visible=throwing&&anim<.79;
 if(p.push.visible){
  const reach=smooth(.06,.405,anim),release=smooth(.41,.78,anim);
  for(let g of p.push.children){
   const s=Math.sign(g.position.z);
   g.position.set(1.65-1.51*reach+.91*release,.81+.463*reach-.64*release,s*(.36-.25*reach+.37*release));
   g.rotation.set(-s*.21,-s*(.25+.28*release),-.43+.153*reach)
  }
 }
 p.fire.visible=igniting||(alarm&&p.elapsed>=6.5);
 if(p.fire.visible)animateEmbers(p,t);
 else if(!crash)lightA.intensity=0
}
function animateEmbers(p,t){
 const a=p.phase==='ignite'?p.anim:0,path=smooth(.33,1.59,a);
 if(a<=.33){
  const hand=p.arms[0][3];
  p.origin.set(.046,.096,-.014).applyQuaternion(hand.quaternion).add(hand.position);
  for(const bone of [p.spine,p.root,p.actor])p.origin.applyQuaternion(bone.quaternion).add(bone.position);
 }
 const size=.175+path*4.9,burn=p.fire.children;
 for(let i=0;i<burn.length;i++){
  const f=i/burn.length,v=clamp(path-.137*f),m=burn[i];
  m.position.copy(p.origin).lerp(p.pit,v);
  m.position.z+=sin(pi*v)*3.2;
  m.position.x+=f*(.062+.89*v)*sin(24*t+i*14);
  m.position.y+=f*(.123-.99*v)+.025*f*sin(38*t+i*1.6);
  m.position.z+=f*(.044+v*.84)*cos(t*14+15*i);
  m.scale.setScalar(size*(i===0?1.75:.75)*(1-.84*f)*(.95+.12*sin(36*t+i)));
  m.scale.y*=1.63
 }
 p.tip.copy(burn[0].position);
 lightA.position.copy(p.tip).applyQuaternion(ship.quaternion);
 lightA.intensity=(.63+path*path*445)*(.88+.14*sin(t*33))
}
function passengerCamera(){
 const p=passenger,t=p.anim,h=p.home,q=ship.quaternion;
 const pushing=p.phase==='throw',fire=p.phase==='ignite';
 const rush=pushing?smooth(0,.386,t):0,follow=pushing?smooth(.409,1.34,t):0;
 const d=2.195+.045*sin(state.t*1.6)-rush*.946;
 eye.set(h.x+cos(p.yaw)*d,1.58+.018*sin(state.t*2.76),h.z-sin(p.yaw)*d);
 aim.set(h.x,1.053+.3*rush,h.z);
 camera.fov=53+3*rush;
 if(pushing){
  const air=max(0,t-.4);
  eye.lerp(V(h.x+.64-.27*air,2.075+.135*air,h.z+2.04+.29*air),follow);
  aim.lerp(p.center.clone().add(V(0,.083,0)),smooth(.328,.62,t));
  camera.fov+=9*smooth(.42,1,t)-23*smooth(1.29,3.9,t)
 }else if(fire){
  const lift=smooth(.13,.64,t);
  eye.x-=.86*lift;eye.z+=.22*lift;
  aim.lerp(p.tip,lift);camera.fov-=13*smooth(.5,1.6,t)
 }
 eye.applyQuaternion(q);aim.applyQuaternion(q);
 camera.position.copy(eye);camera.up.copy(vertical).applyQuaternion(q);camera.lookAt(aim)
}
