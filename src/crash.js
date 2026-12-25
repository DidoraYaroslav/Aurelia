// The flight origin stays at the gondola. Debris uses the same local metre scale.
let crash=null, skinGroup, skinMesh, shreds, debrisRoot, particles, groundMask, lightA,lightB, scorch;
const damageTime=J(-1),collapse=J(0),droppers=[],scorched=[],sparks=[],smokePuffs=[];
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const smooth=(a,b,t)=>ease((t-a)/(b-a));
const signed=()=>random()*2-1;
function bend(x,y,z){
 let r=clamp((y-9)/27),soft=clamp((72-abs(x))/21);
 let pinch=(.74+.14*cos(x*.116)+.12*cos(x*.36+y*.16))*soft;
 let kink=sin(x*.27+z*.23)+sin(x*.712+y*.249)*.65;
 return V(-x*.076+1.2*kink,(-r*17.8*pinch+3.4*sin(x*.106)+kink*1.83)*soft,-z*pinch*(.34+.097*kink))
}
function prepareEnvelope(shell){
 skinGroup=shell;shell.userData.breakup='shell';
 for(let obj of shell.children){
 let g=obj.geometry,m=obj.material=obj.material.clone(),p=g.attributes.position;
 let isCloth=!!m.map;
 if(isCloth){skinMesh=obj;m.side=T.DoubleSide}
 let folds=new Float32Array(p.count*3);
 for(let i=0;i<p.count;i++)bend(p.getX(i),p.getY(i),p.getZ(i)).toArray(folds,i*3);
 g.setAttribute('fold',new T.BufferAttribute(folds,3));
 const patch=(sh,depth)=>{
 sh.uniforms.foldAmount=collapse;sh.uniforms.ripAge=damageTime;
 sh.vertexShader='attribute vec3 fold;uniform float foldAmount;varying vec3 skinPoint;\n'+sh.vertexShader.replace('#include <begin_vertex>',`vec3 transformed=position+fold*foldAmount;skinPoint=position;`);
 if(!isCloth)return;
 sh.fragmentShader=`uniform float ripAge;varying vec3 skinPoint;
 float fray(vec3 p){
 return sin(p.x*1.62+p.z*2.17)*.39+sin(p.x*3.31+p.y*1.74)*.16+sin(p.y*1.51+p.x*.78)*.49+sin(p.x*6.4+p.y*4.2)*.093;
 }
 float wound(vec3 p){
 float n=fray(p);
 float r=length((p-vec3(13.,36.2,18.9))*vec3(.58,1.,.88));
 float v=r-((4.7+10.8*smoothstep(.82,6.7,ripAge))*smoothstep(-.02,.26,ripAge)+n*1.71);
 float split=abs(p.y-36.+.136*(p.x-13.)+n*.7)+abs(p.x-13.)*.16+max(0.,14.-p.z)-3.41*smoothstep(0.,.19,ripAge);
 float second=length((p-vec3(-20.,43.,13.))*vec3(.53,1.,1.))-10.*smoothstep(2.64,6.1,ripAge)+n*1.2;
 float third=length((p-vec3(37.,37.,-14.))*vec3(.65,1.,.9))-14.*smoothstep(3.15,8.74,ripAge)+n*2.;
 return min(min(v,split),min(second,third));
 }
 `+sh.fragmentShader;
 if(depth){sh.fragmentShader=sh.fragmentShader.replace('#include <alphatest_fragment>','#include <alphatest_fragment>\n if(ripAge>=0.&&wound(skinPoint)<0.)discard;');return}
 sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 // Stitching and a woven surface locked to the balloon's material coordinates.
 // Fade features below their pixel footprint instead of flickering in motion.
 {
 vec2 panel=vMapUv*vec2(48.,32.);
 vec2 edge=abs(fract(panel+.5)-.5);
 vec2 span=max(fwidth(panel),vec2(.00001));
 float seamX=1.-smoothstep(.002,.009+span.x,abs(edge.x-.021));
 float seamY=1.-smoothstep(.002,.008+span.y,abs(edge.y-.018));
 vec2 thread=.52+.48*sin(panel.yx*vec2(201.06193,150.79645));
 thread=mix(thread,vec2(.52),smoothstep(vec2(.005),vec2(.022),span.yx));
 float seam=max(seamX*thread.x,seamY*thread.y);
 float weave=(sin(panel.x*703.71675)+sin(panel.y*835.66365))*.019;
 diffuseColor.rgb*=1.-seam*.198*(1.-smoothstep(.007,.045,max(span.x,span.y)))+
 weave*(1.-smoothstep(.001,.004,max(span.x,span.y)));
 }
 float borderGlow=0.;
 if(ripAge>=0.){
 float v=wound(skinPoint);
 if(v<0.)discard;
 float burn=smoothstep(.32,2.8,ripAge);
 float soot=1.-smoothstep(0.,1.45+burn*10.4+max(ripAge-3.,0.)*2.1,v);
 float cracks=fray(skinPoint*4.)*.1;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.036+cracks*.11,.013,.006),soot*.976);
 if(!gl_FrontFacing)diffuseColor.rgb*=.19;
 borderGlow=burn*(1.-smoothstep(.03,1.46+cracks,v))*(1.24+.33*sin(7.*ripAge+2.*skinPoint.x));
 }
 `).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 totalEmissiveRadiance+=borderGlow*vec3(2.,.19,.003);`);
 };
 m.onBeforeCompile=sh=>patch(sh,false);m.customProgramCacheKey=()=>isCloth?'burning-cloth':'bending-frame';
 let depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});depth.onBeforeCompile=sh=>patch(sh,true);depth.customProgramCacheKey=()=>isCloth?'cloth-depth':'truss-depth';obj.customDepthMaterial=depth
 }
}
function initIncident(){
 // In the normal sky view the ground is distant. Near impact we also write its
 // depth into the ship pass, so wreckage can pass behind a ridge or sink.
 let mat=new T.ShaderMaterial({uniforms:{land:uniforms.land,start:uniforms.start,world:J(V())},colorWrite:false,side:T.DoubleSide,
 vertexShader:`uniform sampler2D land;uniform vec2 start;uniform vec3 world;
 void main(){vec2 footprint=position.xz;
 float r=max(abs(footprint.x),abs(footprint.y));footprint*=mix(.208,1.,smoothstep(0.,6300.,r));
 vec2 p=footprint+start;float h=max(335.,texture2D(land,p/24576.).r*4220.);
 gl_Position=projectionMatrix*viewMatrix*vec4(vec3(p.x,h,p.y)-world,1.);}`,
 fragmentShader:'void main(){gl_FragColor=vec4(0.);}'});
 groundMask=new T.Mesh(ground.geometry,mat);groundMask.frustumCulled=false;
 debrisRoot=group(scene);debrisRoot.visible=false;
 lightA=new T.PointLight(0xff6a17,0,98,1.83);lightB=new T.PointLight(0xff9a38,0,124,1.83);
 scene.add(lightA,lightB);
 createRags();createParticles();
}
function overlayTerrain(){
 groundMask.material.uniforms.world.value.set(state.x,state.alt,state.z);renderer.render(groundMask,camera)
}
function createRags(){
 shreds=group(hull);shreds.visible=false;
 let ash=standard(0x41251a,.12,.85,{side:T.DoubleSide}),edge=standard(0x251917,.13,.58,{side:T.DoubleSide});
 for(let i=0;i<25;i++){
 let a=i*tau/25,k=1+signed()*.24;
 let g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute([0,-.85,0,0,.83,0,-1.27,.74,1.67,-2.1,-.24,2.19,-3.16,.32,2.7,-1.4,-.91,1.27],3));g.setIndex([0,1,2,0,2,5,2,3,5,2,4,3]);g.computeVertexNormals();
 let obj=mesh(shreds,g,i%3?ash:edge);obj.userData={a,k};obj.castShadow=false;
 }
 for(let x of [3,10,17,24]){
 let g=group(shreds,x,30,0);g.userData={rib:x};
 ring(g,'steel',0,0,0,R(x)-2.5,.14,0,36);
 rod(g,'bronze',[0,15.6,0],[0,-9.3,12.9],.102)
 }
}
function animateRips(t){
 let r=(4.7+10.8*smooth(.82,6.7,t))*smooth(-.02,.26,t);
 for(let f of shreds.children){
 if(f.userData.rib!==undefined){f.scale.y=1-collapse.value*.57;f.position.y=30-8*collapse.value;continue}
 let {a,k}=f.userData,x=13+.025*k+(r*1.54)*cos(a),y=36.2+r*.9*sin(a),z=sqrt(max(0,R(x)**2-(y-30)**2)),v=bend(x,y,z);
 f.position.set(x,y,z-.45).addScaledVector(v,collapse.value);f.rotation.set(.49*sin(7.1*t+3*a),-.3-.54*sin(5*t+a),a,'ZXY');f.scale.setScalar(k*smooth(0,.27,t)*(1-smooth(2.8,5.5,t)))
 }
}
// Retain the original triangulation and UVs. A wavy sector boundary gives the
// cloth torn edges, while the boat breaks along its frames.
function partitionWreck(){
 if(droppers.length)return;
 let map=new Map(),nextId=0,local=new T.Matrix4(),v=V(),normal=V();
 hull.updateWorldMatrix(true,true);let inv=hull.matrixWorld.clone().invert();
 for(let unit of hull.children){
 let what=unit.userData.breakup;if(!what)continue;
 let uid=nextId++;
 for(let obj of unit.children){
 if(!obj.isMesh||obj.material.transparent)continue;
 let geo=obj.geometry,a=geo.attributes,ids=geo.index.array,cloth=obj===skinMesh;
 let transform=local.multiplyMatrices(inv,obj.matrixWorld),nm=new T.Matrix3().getNormalMatrix(transform);
 let pos=a.position,fold=a.fold,arr=pos.array;
 let tint=obj.material.color.clone();let dark=cloth?.78:what==='shell'?.5:.77;
 if(obj.material.isMeshBasicMaterial)tint.set(0x69513c);
 for(let i=0;i<ids.length;i+=3){
 let i0=3*ids[i],i1=3*ids[i+1],i2=3*ids[i+2];
 let x=(arr[i0]+arr[i1]+arr[i2])/3,y=(arr[i0+1]+arr[i1+1]+arr[i2+1])/3,z=(arr[i0+2]+arr[i1+2]+arr[i2+2])/3;
 let key;
 if(what==='shell'){
 let phi=(Math.atan2(y-30,z)+tau)%tau;
 if(cloth&&((x-13)**2*.34+(y-36)**2+(z-19)**2<177||(x+20)**2*.38+(y-43)**2+(z-13)**2<72))continue;
 let strip=floor((x+74+(cloth?1.53*sin(y*2.59+z):0))/(cloth?13:19));
 key=(cloth?'F':'S')+strip+'.'+floor(phi*(cloth?9:5)/tau)
 }else if(what==='boat')key='B'+floor((x+35)/7)+'.'+(z>0?1:0);
 else if(what==='cabin')key='C'+uid+'.'+(x>0?1:0)+'.'+(z>0?1:0);
 else key='E'+uid;
 let f=map.get(key);
 if(!f){f={points:[],normals:[],uv:[],tints:[],index:[],refs:new Map(),cloth,what};map.set(key,f)}
 for(let k=0;k<3;k++){
 let j=ids[i+k],hash=j+obj.id*200000;let n=f.refs.get(hash);
 if(n===undefined){
 n=f.points.length/3;f.refs.set(hash,n);
 v.fromBufferAttribute(pos,j);if(fold)v.addScaledVector(normal.fromBufferAttribute(fold,j),.86);v.applyMatrix4(transform);
 f.points.push(v.x,v.y,v.z);normal.fromBufferAttribute(a.normal,j).applyNormalMatrix(nm);f.normals.push(normal.x,normal.y,normal.z);
 if(cloth)f.uv.push(a.uv.getX(j),a.uv.getY(j));
 let heat=cloth?.18+.68*clamp(abs(x-8)/55+cos(phiForColor(y,z))*.18):dark;
 f.tints.push(tint.r*heat,tint.g*(cloth?heat*.84:heat),tint.b*(cloth?heat*.66:heat));
 }
 f.index.push(n)
 }
 }
 }
 }
 const metal=standard(0xffffff,.42,.53,{vertexColors:true,side:T.DoubleSide});
 const skin=standard(0xffffff,.11,.82,{map:skinMesh.material.map,vertexColors:true,side:T.DoubleSide});
 for(let f of map.values()){
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(f.points,3));g.setAttribute('normal',new T.Float32BufferAttribute(f.normals,3));g.setAttribute('color',new T.Float32BufferAttribute(f.tints,3));
 if(f.cloth)g.setAttribute('uv',new T.Float32BufferAttribute(f.uv,2));g.setIndex(f.index);g.computeBoundingBox();
 let center=g.boundingBox.getCenter(V());g.translate(-center.x,-center.y,-center.z);g.computeBoundingSphere();
 let m=mesh(debrisRoot,g,f.cloth?skin:metal);m.castShadow=false;
 droppers.push({obj:m,base:center,radius:clamp(g.boundingSphere.radius*.28,.4,4.1),cloth:f.cloth,engine:f.what==='motor',small:false})
 }
 for(let i=0;i<190;i++){
 let plank=i%3!==0,m=box(debrisRoot,plank?(i%2?'wood':'cedar'):(i%5?'steel':'gold'),0,0,0,1+random()*5,.09+.19*random(),.14+.35*random());
 m.castShadow=false;let dims=m.scale.clone();droppers.push({obj:m,base:V(signed()*32,random()*4,signed()*5),radius:.24,cloth:false,small:true,dims})
 }
}
function phiForColor(y,z){return y*.469+z*.216}

// Camera-facing volumes with advected 3D turbulence. Their centres and scales
// are simulated in metres; the noise is shared with the cloud pass.
function createParticles(){
 const count=720;let billboard=new T.PlaneGeometry(1,1),g=new T.InstancedBufferGeometry();
 g.index=billboard.index;g.setAttribute('position',billboard.attributes.position);g.setAttribute('uv',billboard.attributes.uv);
 for(let [name,sz]of [['centre',3],['lifeSize',4],['field',4]])g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(count*sz),sz).setUsage(T.DynamicDrawUsage));
 let mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{air:uniforms.noiseTex,tick:J(0)},
 vertexShader:`attribute vec3 centre;attribute vec4 lifeSize;attribute vec4 field;
 varying vec2 st;varying vec4 fx;varying float life;
 void main(){
 st=uv*2.-1.;fx=field;life=lifeSize.z;
 vec4 p=modelViewMatrix*vec4(centre,1.);
 float a=lifeSize.w;mat2 rot=mat2(cos(a),sin(a),-sin(a),cos(a));
 p.xy+=rot*(position.xy*lifeSize.xy);
 gl_Position=projectionMatrix*p;
 }`,
 fragmentShader:`
 precision highp sampler3D;
 uniform sampler3D air;uniform float tick;
 varying vec2 st;varying vec4 fx;varying float life;
 void main(){
 vec2 p=st;float r=length(p);
 if(r>1.)discard;
 float age=life,kind=fx.x;
 vec3 col=vec3(1.);float opacity=0.;
 if(kind>3.5){
 opacity=pow(1.-r,kind>4.5?2.8:.9)*(1.-age);
 col=mix(vec3(1.,.23,.018),vec3(1.,.969,.56),max(0.,1.-r*1.8-age*.84));
 }else{
 float s=fx.y;
 vec3 pos=vec3(p*.37,s+age*.21);
 pos.y-=age*.52;pos.x+=sin(tick*2.+s)*age*.096;
 float fine=texture(air,pos*2.71).r-.5;
 float noise=texture(air,pos+fine*.116).r*.61+(fine+.5)*.276+texture(air,pos*6.67).r*.114;
 float v=noise-.5;
 float edge=1.-r+v*1.31;
 if(kind<.5){
 float glow=clamp(edge*1.4-age*.62-p.y*.23+.06,0.,1.);
 col=mix(vec3(.581,.04,.007),vec3(1.,.273,.01),smoothstep(.0,.42,glow));
 col=mix(col,vec3(1.,.767,.116),smoothstep(.36,.765,glow));
 col=mix(col,vec3(1.,.987,.795),smoothstep(.724,.99,glow));
 opacity=smoothstep(.078,.43,edge-age*.14)*(1.-smoothstep(.57,1.,age))*(1.-smoothstep(.51,1.,r));
 }else{
 float shade=clamp(.26+noise*.56+p.y*.155,0.,1.);
 if(kind<1.5){
 col=mix(vec3(.032,.028,.029),vec3(.33,.317,.31),shade*shade+.25*age);
 col+=vec3(.37,.106,.021)*max(0.,1.-age*3.)*(.62-p.y*.38);
 }else if(kind<2.5){
 col=mix(vec3(.286,.234,.192),vec3(.92,.833,.686),shade);
 }else col=mix(vec3(.42,.56,.67),vec3(.99,.995,1.),shade);
 opacity=smoothstep(.051,.733,edge)*smoothstep(.0,.115,age)*(1.-smoothstep(.36,1.,age))*(1.-smoothstep(.62,1.,r));
 }
 }
 gl_FragColor=vec4(col,clamp(opacity*fx.z,0.,1.));
 }`});
 particles=new T.Mesh(g,mat);particles.frustumCulled=false;particles.renderOrder=16;particles.visible=false;scene.add(particles);g.instanceCount=0
}
function puff(kind,pt,vel,life,size,growth,alpha,aspect=1){
 if(smokePuffs.length>=718)return;
 smokePuffs.push({kind,p:pt.clone(),v:vel,life,age:0,size,growth,alpha,aspect,s:random()*17,rot:kind===0?signed()*.49:kind===4?signed()*2.5:signed()*pi,spin:signed()*.84})
}
function spray(pt,n,impact=false){
 for(let j=0;j<n;j++){
 let speed=(impact?64:34)*(.25+random()),a=random()*tau;
 let v=V(cos(a)*speed,(.09+random())*speed,sin(a)*speed);
 puff(4,pt,v,(impact?1.14:.68)+random()*.82,.114+random()*.48,0,1.72,2+random()*3)
 }
}
function fireSource(pt,intensity,dir,smoky=true){
 if(intensity<.035)return;
 let v=V(dir.x+signed()*4,12+random()*13,dir.z+signed()*4);
 let wide=clamp(intensity,.25,1.45);
 puff(0,pt,v,.42+random()*.7,(5+random()*8)*wide,5.4*wide,.98,1.38+random()*.44);
 if(smoky&&random()<.57)puff(1,pt.clone().add(V(0,5.8*wide,0)),V(dir.x*1.44+signed()*5,16+random()*12,dir.z*1.44+signed()*5),3.4+random()*3.2,(10+random()*6)*wide,(23+random()*27)*wide,.84);
 if(random()<.38)puff(4,pt,V(dir.x+signed()*12,9+random()*26,dir.z+signed()*10),.47+random()*1.28,.16+random()*.27,.07,1.53,3.2)
}
function updateParticles(dt,step){
 let c=crash;
 for(let j=smokePuffs.length-1;j>=0;j--){
 let f=smokePuffs[j];f.age+=dt;
 if(f.age>=f.life){smokePuffs[j]=smokePuffs[smokePuffs.length-1];smokePuffs.pop();continue}
 let plume=f.kind===1;
 f.p.addScaledVector(f.v,dt);
 f.p.x-=step.x;f.p.z-=step.z;
 f.p.y-=step.y*(plume?.21:f.kind===0?.057:.114);
 if(f.kind===4||f.kind===3)f.v.y-=dt*26.2;
 if(plume){f.v.y+=1.73*dt;f.v.x-=dt*.76}
 f.depth=f.p.distanceToSquared(eye);
 }
 if(!c.hit){
 let t=c.time,fold=collapse.value,heat=smooth(.52,1.97,t),wind=V(-5.2-c.speed0*.19,0,.3).applyAxisAngle(vertical,state.yaw);
 let pit=V(13,36,19).addScaledVector(bend(13,36,19),fold).applyQuaternion(ship.quaternion);
 if(c.lastTime<.07&&t>=.07){
 spray(pit,46);blastSound(.54);for(let j=0;j<15;j++)puff(2,pit,V(signed()*11,signed()*6+2,8+random()*19).applyQuaternion(ship.quaternion),.68+random()*.66,2.1,9,.51)
 }
 if(c.lastTime<.71&&t>=.71){spray(pit,42);blastSound(.77);puff(5,pit,V(),.84,18,26,1.22)}
 c.stock+=dt*(34+61*heat);
 while(c.stock>=1){
 c.stock--;
 let width=3.8+smooth(.7,6,t)*46,x=13+signed()*width;
 let ang=(random()<.77?.395:.974)+signed()*.5;
 if(random()<smooth(2.2,5,t)*.21)ang=pi-ang;
 let p=V(...surf(x,ang,.48)),amount=heat*(.53+random()*.59);
 p.addScaledVector(bend(...p.toArray()),fold).applyQuaternion(ship.quaternion);
 fireSource(p,amount,wind)
 }
 lightA.position.copy(pit).add(V(-1,3,6).applyQuaternion(ship.quaternion));lightB.position.copy(V(-22,45-17*fold,14).applyQuaternion(ship.quaternion));
 lightA.intensity=(.77+.138*sin(t*14.73)+.091*sin(t*42.1))*heat*1840;lightB.intensity=smooth(2.4,5,t)*(864+221*sin(t*21.1));
 }else{
 let t=c.since;
 c.stock+=dt*(34*exp(-t*.156)+3)*(c.wet?.15:1);
 while(c.stock>=1){
 c.stock--;let angle=floor(random()*7)*tau/7,r=12+cos(angle*2)*9;
 let x=r*cos(angle)+signed()*3,z=r*sin(angle)+signed()*3,y=localFloor(x,z);
 let pt=V(x,y+1.02,z);let intensity=(1.24*exp(-t*.129)+.13)*(c.wet?.15:1);
 fireSource(pt,intensity,V(-4,0,1),true)
 }
 lightA.intensity=c.flare*4300;lightB.intensity=c.flare*2600;
 }
 smokePuffs.sort((a,b)=>(b.depth??1)-(a.depth??1));
 const g=particles.geometry,at=g.attributes;
 for(let i=0;i<smokePuffs.length;i++){
 let f=smokePuffs[i],life=f.age/f.life,w=f.size+f.growth*(1-(1-life)**2);
 at.centre.setXYZ(i,f.p.x,f.p.y,f.p.z);
 at.lifeSize.setXYZW(i,w,w*f.aspect,life,f.rot+f.spin*life);
 at.field.setXYZW(i,f.kind,f.s,f.alpha,0)
 }
 g.instanceCount=smokePuffs.length;for(let key of ['centre','lifeSize','field'])at[key].needsUpdate=true;
 particles.material.uniforms.tick.value=c.time;
}
function blastSound(volume){
 if(!audioCtx||!state.sound||!master)return;
 let ctx=audioCtx,now=ctx.currentTime,duration=1.89,buf=ctx.createBuffer(1,round(ctx.sampleRate*duration),ctx.sampleRate),data=buf.getChannelData(0);
 for(let j=0;j<data.length;j++){
 let t=j/ctx.sampleRate;
 data[j]=signed()*(1.38*exp(-t*3.86)+.65*exp(-t*11.2))+.48*sin(300*t+6.6*sin(12*t))*exp(-t*3.74)
 }
 let src=ctx.createBufferSource(),low=ctx.createBiquadFilter(),gain=ctx.createGain();
 gain.gain.value=volume;src.buffer=buf;low.type='lowpass';low.frequency.setValueAtTime(3400,now);low.frequency.exponentialRampToValueAtTime(88,now+duration*.9);src.connect(low);low.connect(gain);gain.connect(master);src.start();
 src.onended=()=>{src.disconnect();low.disconnect();gain.disconnect()}
}

function localFloor(x,z){return terrainHeight(state.x+x,state.z+z)-state.alt}
function clearanceNow(){
 let best=1e7;
 function check(x,y,z){
 let p=V(x,y,z).applyQuaternion(ship.quaternion);
 let d=p.y-localFloor(p.x,p.z);
 if(d<best){best=d;crash.contact.copy(p)}
 }
 for(let x=-32;x<=32;x+=8){check(x,-6.8,0);check(x,-3,-4);check(x,-3,4)}
 for(let x=-70;x<=70;x+=7){
 for(let a of [-2.34,-1.57,-.81]){let p=V(...surf(x,a));p.addScaledVector(bend(p.x,p.y,p.z),collapse.value);check(p.x,p.y,p.z)}
 }
 return best
}
function scatter(){
 const c=crash,s=state;
 c.hit=true;c.since=0;c.flare=2.4;c.stock=0;s.speed=s.lift=0;
 c.wet=terrainHeight(s.x+c.contact.x,s.z+c.contact.z)<=335.01;
 c.origin=c.contact.clone();
 hull.visible=false;debrisRoot.visible=true;
 $('#repeat').hidden=false;
 let forward=V(cos(s.yaw),0,-sin(s.yaw));
 for(let f of droppers){
 const m=f.obj;m.visible=true;m.quaternion.copy(ship.quaternion);
 m.position.copy(f.base).applyQuaternion(ship.quaternion);
 let force=f.small?37:f.cloth?19:f.engine?23:14;
 let ejection=V(m.position.x*.041+signed(),random()*.7,m.position.z*.061+signed()).normalize();
 f.v=ejection.multiplyScalar(force*(.58+random()*1.23)).addScaledVector(forward,6.7);
 f.v.y+=f.small?random()*24:f.cloth?signed()*9:-7;
 f.spin=V(signed(),signed(),signed()).multiplyScalar((f.small?6:f.cloth?2.25:1.86)*(.25+random()));
 if(f.small){m.rotation.set(random()*3,random()*3,random()*3);m.scale.copy(f.dims)}else m.scale.setScalar(1);
 f.rest=false;f.bounces=0;
 }
 let epicenter=c.origin.clone().add(V(0,2,0));lightA.position.copy(epicenter).add(V(0,10,0));lightB.position.set(0,9,0);
 blastSound(1.66);spray(epicenter,128,true);
 for(let i=0;i<59;i++){
 let a=random()*tau,r=11+random()*32;
 let point=i%3===1?V(signed()*19,random()*14,signed()*11):epicenter;
 let steam=c.wet?3:2;
 puff(steam,point,V(cos(a)*r,4+random()*(c.wet?40:12),sin(a)*r),2.2+random()*2,4,18+random()*25,.87);
 if(i<27)puff(0,point,V(cos(a)*r*.65,random()*23,sin(a)*r*.65),.5+random()*.91,6+random()*8,21+random()*13,1,.96)
 }
 for(let i=0;i<12;i++)puff(1,epicenter,V(signed()*12,random()*21,signed()*14),3+random()*2,13,41,.76);
 puff(5,epicenter,V(0,7,0),.86,26,123,1.76)
}
function wreckMotion(dt){
 const c=crash;
 c.since+=dt;
 c.flare=1.87*exp(-c.since*2.5)+(c.wet?.031:.32)*(.84+.13*sin(c.time*16.3))*exp(-c.since*.171);
 let steps=max(1,Math.ceil(dt/.018)),h=dt/steps*(.28+.72*smooth(.06,.93,c.since));
 let turn=new T.Quaternion(),angles=new T.Euler(),a=V();
 for(let f of droppers){
 if(f.rest)continue;
 const o=f.obj,p=o.position,v=f.v,spin=f.spin;
 for(let j=0;j<steps;j++){
 let drag=exp(-h*(f.cloth?.395:.143));v.multiplyScalar(drag);v.y-=h*(f.cloth?14.9:23.8);
 p.addScaledVector(v,h);angles.set(spin.x*h,spin.y*h,spin.z*h);o.quaternion.premultiply(turn.setFromEuler(angles));
 let groundY=localFloor(p.x,p.z),surface=groundY+f.radius;
 if(p.y<surface){
 if(groundY+state.alt<=335.01){
 v.multiplyScalar(exp(-h*3.4));v.y=-2;spin.multiplyScalar(.896);
 p.y-=h*1.7;
 if(p.y<groundY-22)f.rest=true;
 continue
 }
 p.y=surface;
 a.set(localFloor(p.x-2,p.z)-localFloor(p.x+2,p.z),4,localFloor(p.x,p.z-2)-localFloor(p.x,p.z+2)).normalize();
 let norm=v.dot(a);
 if(norm<0)v.addScaledVector(a,-norm*(f.small?1.46:1.27));
 v.multiplyScalar(.71);spin.multiplyScalar(.71);
 if(f.bounces<2&&norm< -6&&random()<.37&&smokePuffs.length<530)puff(2,p,V(signed()*3,3+random()*4,signed()*3),1.17,1,f.radius*3,.69);
 f.bounces++;
 if((v.length()<1.29&&f.bounces>5)||f.bounces>33){f.rest=true;break}
 }
 }
 if(c.since>19)f.rest=true
 }
}
function crashView(dt){
 let c=crash,t=c.time,post=c.hit?smooth(0,3.15,c.since):0;
 let grav=1.-smooth(70,780,c.clearance);
 let a=state.yaw-.41+c.spin+.42*smooth(1,14,t)+post*.36;
 let pitch=clamp(.115+.151*smooth(1,5,t)+grav*.325+c.elevation+post*.21,-.32,1.46);
 let mul=max(.878,mix(1.22,1.49,clamp(aspect-.49))/aspect);
 let dist=mul*c.scale*(177+24*smooth(1.4,7.75,t)+23*grav+post*38-15*smooth(3,11,c.since));
 aim.set(3,23-collapse.value*9,0).applyQuaternion(ship.quaternion);
 if(c.hit)aim.lerp(c.origin.clone().multiplyScalar(.45).add(V(0,8,0)),post);
 let bestY=-Infinity;
 let dx=sin(a)*cos(pitch)*dist,dz=cos(a)*cos(pitch)*dist;
 for(let i=3;i<=16;i++){
 let w=i/16,limit=localFloor(aim.x+dx*w,aim.z+dz*w);
 bestY=max(bestY,(limit+10-aim.y)/w);
 }
 let yy=max(sin(pitch)*dist,bestY);
 c.height=c.height===null?yy:max(bestY,damp(c.height,yy,5,dt));
 eye.set(dx,c.height,dz).add(aim);
 let shock=(t<1?1.77*exp(-t*6.3):0)+(c.hit?6.4*exp(-3.14*c.since):0)+.136*sin(t*8);
 eye.x+=shock*cos(43*t);eye.y+=shock*sin(57*t);
 camera.fov=39+post*4+shock*.49;camera.position.copy(eye);camera.up.copy(vertical);camera.lookAt(aim)
}
function startIncident(arson=false){
 if(crash||state.paused||passengerBusy())return;
 cancelPassenger();
 if(state.hide)hideUI();
 let saved={...state};keys.clear();clearTimeout(toastID);$('#toast').classList.remove('show');D.activeElement?.blur();
 state.mode=0;state.turn=0;
 crash={saved,arson,speed0:state.speed,time:0,lastTime:-.01,since:0,hit:false,flare:0,spin:0,elevation:0,scale:1,stock:0,height:null,contact:V(),clearance:0,stage:''};
 crash.clearance=crash.initial=max(24,clearanceNow());
 damageTime.value=.001;shreds.visible=true;particles.visible=true;
 $('#display').classList.add('danger');$('#situation').hidden=false;$('#repeat').hidden=true;
 $('#eventName').textContent=arson?'Passenger started a fire':'Envelope rupture';
 partitionWreck();
 resetClock()
}
function stopIncident(){
 crash=null;keys.clear();damageTime.value=-1;collapse.value=0;
 hull.visible=true;shreds.visible=false;debrisRoot.visible=false;particles.visible=false;
 lightA.intensity=lightB.intensity=0;
 smokePuffs.length=0;particles.geometry.instanceCount=0;
 $('#shock').style.opacity='0';$('#situation').hidden=true;$('#display').classList.remove('danger');
 if(state.hide){state.hide=false;$('#display').classList.remove('clean')}
}
function restartFlight(){
 if(!crash)return;
 $('#reset').click()
}
function replayIncident(){
 if(!crash?.hit)return;
 let saved=crash.saved,arson=crash.arson,settings={sound:state.sound};
 stopIncident();Object.assign(state,saved,settings,{mode:0,paused:false,hide:false});controls(0);motion(0);startIncident(arson)
}
function runIncident(dt){
 let c=crash,s=state,step=V(-s.x,-s.alt,-s.z);
 c.lastTime=c.time;c.time+=dt;s.t+=dt;
 let t=c.time;
 if(!c.hit){
 damageTime.value=t;collapse.value=.86*smooth(1.27,8.79,t);
 s.speed=c.speed0*exp(-.181*t);
 s.x+=cos(s.yaw)*s.speed*dt;s.z-=sin(s.yaw)*s.speed*dt;s.distance+=s.speed*dt;
 // Accelerated cinematic time at altitude, slowing down for ground contact.
 let accel=clamp(12+.039*c.initial,14,166);
 let drop=min(max(0,t-1.54)*accel,43+max(0,c.clearance)*.845,726);
 s.lift=-drop;s.alt+=s.lift*dt;
 let dive=smooth(.78,5.4,t),roll=smooth(0,4.7,t);
 s.pitch=damp(s.pitch,-dive*(.687+.145*sin(1.3*t))-.042*sin(3.46*t),2.89,dt);
 s.roll=damp(s.roll,roll*(.28*sin(1.08*t)+.092*cos(2.61*t))-.14*dive,3.7,dt);
 ship.rotation.set(s.roll,s.yaw,s.pitch,'YXZ');
 animateRips(t);
 for(let f of moves)f(s.t,dt);
 c.clearance=clearanceNow();
 if(c.clearance<=0){
 s.alt-=c.clearance;c.clearance=0;scatter()
 }
 }else wreckMotion(dt);
 step.add(V(s.x,s.alt,s.z));
 let name=c.hit?(c.wet?'Water impact':'Impact'):c.arson&&t<2.92?'Passenger started a fire':t<.91?'Envelope rupture':t<2.92?'Fire on board':'Falling';
 if(name!==c.stage){c.stage=name;$('#eventName').textContent=name}
 $('#shock').style.opacity=String(c.hit?.75*exp(-c.since*5.81):.189*exp(-abs(t-.739)*7.66));
 crashView(dt);updateParticles(dt,step);updateSound()
}
