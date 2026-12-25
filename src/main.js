'use strict';
const T=THREE, D=document, $=s=>D.querySelector(s), $$=s=>[...D.querySelectorAll(s)], pi=Math.PI, tau=pi*2, rad=pi/180, {sin,cos,abs,min,max,sqrt,pow,exp,floor,round}=Math, V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), clamp=(x,a=0,b=1)=>min(b,max(a,x)), mix=(a,b,t)=>a+(b-a)*t, damp=(a,b,k,dt)=>mix(a,b,1-exp(-k*dt)), sat=clamp;
let seed=1753;const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
let canvas=$('#flight'),gl,renderer,camera,scene,ship,hull,skyCam,sunPass,sunRT,skyPass,cloudPass,finalPass,ground,cloudRT,landRT,cloudTex,terrainTex,volume,terrainData,shadowLight,rim,ambient,uniforms;
const state={x:12480,z:12480,alt:3360,yaw:0,roll:0,pitch:0,speed:23,target:23,lift:0,turn:0,distance:0,t:0,paused:false,mode:0,hide:false,sound:false,fps:0};
let aspect=1;
const WIDTH=3840,HEIGHT=2160,TARGET_FPS=120,FRAME_MS=1000/TARGET_FPS;
const sun=V(.783,.083,-.648).normalize();
const moves=[],keys=new Set(),tint=new T.Color(),shipOrigin=V(),eye=V(),viewDir=V(),right=V(),up=V(),aim=V(),J=(v)=>({value:v});
function hardware(){
 gl=canvas.getContext("webgl2",{antialias:true,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
 if(!gl)throw Error('WebGL 2 is required. Enable hardware acceleration in your browser and reopen the game.');
 renderer=new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:false,powerPreference:"high-performance"});
 const dims=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
 if(min(renderer.capabilities.maxTextureSize,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))<4096||dims[0]<WIDTH||dims[1]<HEIGHT)throw Error('Ultra mode requires 4K rendering and support for 4,096 × 4,096 textures.');
 renderer.autoClear=false;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 renderer.debug.onShaderError=(gl,p,vs,fs)=>{let m=gl.getProgramInfoLog(p)+' '+gl.getShaderInfoLog(vs)+' '+gl.getShaderInfoLog(fs);console.error(m);fail('Could not initialize the graphics engine. '+m)};
 camera=new T.PerspectiveCamera(40,1,.08,1500);
 scene=new T.Scene();ship=new T.Group();scene.add(ship);hull=new T.Group();ship.add(hull);
 ambient=new T.HemisphereLight(0xdbeaff,0x858591,1.9);scene.add(ambient);
 shadowLight=new T.DirectionalLight(0xffe1b5,2.8);shadowLight.castShadow=true;
 Object.assign(shadowLight.shadow.camera,{left:-78,right:78,top:65,bottom:-65,near:20,far:310});shadowLight.shadow.mapSize.set(4096,4096);shadowLight.shadow.bias=-.00012;shadowLight.shadow.normalBias=.014;
 renderer.shadowMap.autoUpdate=false;
 scene.add(shadowLight,shadowLight.target);
 rim=new T.DirectionalLight(0xffefd0,1.28);rim.position.set(-.4,.44,.78);scene.add(rim);
 let tex=paint(512,256,(c,w,h)=>{
 let g=c.createLinearGradient(0,0,0,h);for(let [y,color] of [[0,'#547eb1'],[.34,'#add0ef'],[.485,'#fff6dd'],[.505,'#4e5361'],[.64,'#756655'],[.9,'#928c88'],[1,'#6a7383']])g.addColorStop(y,color);c.fillStyle=g;c.fillRect(0,0,w,h);c.fillStyle='#fff';c.fillRect(185,84,40,30);c.fillRect(385,82,90,29)
 });tex.mapping=T.EquirectangularReflectionMapping;scene.environment=tex;
}
async function loadData(name){
 if(typeof BIN!=='undefined'){
 let chars=atob(BIN[name]),a=new Uint8Array(chars.length);for(let i=0;i<a.length;i++)a[i]=chars.charCodeAt(i);
 let s=new Blob([a]).stream().pipeThrough(new DecompressionStream('deflate'));
 return new Uint8Array(await new Response(s).arrayBuffer())
 }let r=await fetch(name+'.bin');if(!r.ok)throw new Error('Could not load the terrain.');return new Uint8Array(await r.arrayBuffer())
}
function texture3(data,x,y,z,rg=false){
 let t=new T.Data3DTexture(data,x,y,z);t.format=rg?T.RGFormat:T.RedFormat;t.type=T.UnsignedByteType;t.wrapS=t.wrapR=T.RepeatWrapping;t.wrapT=rg?T.ClampToEdgeWrapping:T.RepeatWrapping;t.minFilter=t.magFilter=T.LinearFilter;t.unpackAlignment=1;t.needsUpdate=true;return t
}
function terrainHeight(x,z){
 let u=x/24-.5,v=z/24-.5,a=floor(u),b=floor(v);function height(i,j){return terrainData[((j&1023)*1024+(i&1023))*4]*4220/255}
 return max(335,mix(mix(height(a,b),height(a+1,b),u-a),mix(height(a,b+1),height(a+1,b+1),u-a),v-b))
}
async function landscapes(){
 let [a,b,c]=await Promise.all(['cloud','detail','terrain'].map(loadData));volume=a;terrainData=c;
 cloudTex=texture3(a,256,64,256,true);let detail=texture3(b,64,64,64);
 terrainTex=new T.DataTexture(c,1024,1024);terrainTex.wrapS=terrainTex.wrapT=T.RepeatWrapping;terrainTex.minFilter=terrainTex.magFilter=T.LinearFilter;terrainTex.needsUpdate=true;
 uniforms={impact:J(new T.Vector4(0,0,0,0)),crashing:J(0),cloud:J(cloudTex),noiseTex:J(detail),land:J(terrainTex),inMist:J(0),origin:J(V()),sun:J(sun),front:J(viewDir),rgt:J(right),topV:J(up),clock:J(0),start:J(new T.Vector2()),screen:J(new T.Vector2()),resolution:J(new T.Vector2()),nearClip:J(2.),farClip:J(42000),landRGB:J(null),landDepth:J(null),cloudRGB:J(null),shaftsRGB:J(null),cloudView:J(new T.Matrix3()),cloudOffset:J(V())};
 skyCam=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const common=`
 precision highp sampler3D;
 uniform sampler3D cloud,noiseTex;
 uniform sampler2D land,landRGB,cloudRGB,landDepth;
 uniform vec3 origin,sun,front,rgt,topV;
 uniform float clock,nearClip,farClip,inMist;
 uniform vec2 start,screen,resolution;
 const float haze=0.,weather=0.;
 uniform vec4 impact;uniform float crashing;
 float sat(float a){return clamp(a,0.,1.);}
 vec3 ray(vec2 v){return normalize(front+rgt*(v.x*2.-1.)+topV*(v.y*2.-1.));}
 float hash(vec2 v){return fract(52.982*fract(dot(v,vec2(.06711056,.00583715))));}
 float fb(vec3 p){return texture(noiseTex,p).r;}
 vec3 glow(float d){return vec3(1.,.855,.61)*(pow(d,6.)*.091+pow(d,62.)*.187+pow(d,520.)*.262);}
 vec3 atmosphere(vec3 dir){
 float d=max(0.,dot(sun,dir)),f=pow(1.-sat(dir.y),11.);
 vec3 sky=mix(vec3(.082,.246,.472),vec3(.42,.66,.864),pow(1.-sat(dir.y),3.26));
 sky=mix(sky,vec3(.965,.898,.772),f*mix(.63,.87,d*d));
 sky=mix(sky,vec3(.29,.405,.51),.61*haze);
 sky+=glow(d)*vec3(1.,.81-haze*.22,.67-haze*.43);
 return sky;
 }
 vec3 cloudUVW(vec3 p){return vec3((p.x+clock*4.9)/12288.,(p.y-1600.)/1720.,(p.z+clock*1.4)/12288.);}
 float landZ(vec2 uv){return dot(texture(land,uv).rg,vec2(4220.,0.));}
 `;
 function quad(fs,background=false){
 let m=new T.ShaderMaterial({uniforms,depthTest:background,depthWrite:false,vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,1.,1.);}',fragmentShader:common+'\nvarying vec2 st;\n'+fs}),o=new T.Mesh(new T.PlaneGeometry(2,2),m);o.frustumCulled=false;return o
 }
 skyPass=quad(`
 void main(){
 vec3 dir=ray(st);float d=max(dot(sun,dir),0.);
 vec3 rgb=atmosphere(dir);
 if(dir.y>0.008){
 vec2 xy=(origin.xz+dir.xz*(7300.-origin.y)/dir.y+clock*vec2(10.,2.))*.000034;
 xy=mat2(.8,-.6,.6,.8)*xy;
 vec3 uv=vec3(xy.x*.88,xy.y*1.55,.74);uv.y+=fb(uv*.91)*.124;
 float w=fb(uv)*.65+fb(uv*2.8)*.235+fb(uv*6.5)*.115;
 w+=(fb(uv*vec3(7.,18.,3.))-.5)*.048+(fb(uv*vec3(13.,44.,2.))-.5)*.019;
 float cirrus=smoothstep(.515,.84,w)*smoothstep(.01,.24,dir.y);
 rgb=mix(rgb,vec3(1.,.96,.87)+glow(d),cirrus*.83);
 }
 float sunCore=smoothstep(.999907,.99993,d);
 rgb=mix(rgb,min(rgb,vec3(1.,.886,.712)),smoothstep(.974,.9992,d));
 rgb+=vec3(1.,.825,.58)*sunCore;
 gl_FragColor=vec4(rgb,1.);
 }`,true);
 let n=440,geom=new T.PlaneGeometry(2,2,n,n);
 let pos=geom.attributes.position;
 for(let i=0;i<pos.count;i++){let x=pos.getX(i),z=pos.getY(i),k=max(abs(x),abs(z)),e=(.15+.85*k*k)*28100;pos.setXYZ(i,x*e,0,z*e)}
 ground=new T.Mesh(geom,new T.ShaderMaterial({uniforms,side:T.DoubleSide,vertexShader:common+`
 varying vec3 P;varying float H;
 void main(){
 vec2 footprint=position.xz;
 if(crashing>.5){
 float reach=max(abs(footprint.x),abs(footprint.y));
 footprint*=mix(.208,1.,smoothstep(0.,6300.,reach));
 }
 vec2 xz=footprint+start;
 H=landZ(xz/24576.);
 P=vec3(xz.x,max(335.,H),xz.y);
 gl_Position=projectionMatrix*viewMatrix*vec4(P-origin,1.);
 }`,fragmentShader:common+`
 varying vec3 P;varying float H;
 void main(){
 vec3 v=P-origin;float dist=length(v);vec3 rayD=normalize(v);float d=max(dot(sun,rayD),0.);
 vec2 uv=P.xz/24576.;vec3 tx=texture(land,uv).rgb;
 vec3 N=normalize(vec3(landZ(uv-vec2(.00097,0.))-landZ(uv+vec2(.00097,0.)),48.,landZ(uv-vec2(0.,.00097))-landZ(uv+vec2(0.,.00097))));
 float detail=fb(P*.00057)*.53+fb(P*.0029)*.3+fb(P*.015)*.17;
 vec3 probe=cloudUVW(P+sun*clamp((2240.-P.y)/sun.y,0.,14000.));
 float oc=texture(cloud,probe).r;
 float lit=mix(1.,.52,smoothstep(.075,.37,oc-weather*.1)* (1.-smoothstep(1940.,2830.,P.y)));
 vec3 col;
 if(H<335.05){
 vec2 wave=P.xz*vec2(.0014,.008)+clock*.003;
 float w1=fb(vec3(wave,clock*.006))-.5;
 float w2=fb(vec3(wave*2.5,clock*.004))-.5;
 {
 float ripple=1.-smoothstep(1300.,7800.,dist);
 w1+=(fb(vec3(wave*vec2(8.2,6.7),clock*.047))-.5)*ripple*.29;
 w2+=(fb(vec3(wave.yx*vec2(11.4,5.),clock*.031))-.5)*ripple*.22;
 }
 vec3 wN=normalize(vec3(w1*.16,1.,w2*.24));
 vec3 refl=reflect(rayD,wN);float spec=pow(max(dot(sun,refl),0.),310.);
 vec3 sea=mix(vec3(.045,.181,.224),vec3(.113,.462,.465),.28+.67*smoothstep(238.,335.,H));
 col=mix(sea,atmosphere(refl)*.83,.05+.74*pow(1.-sat(-rayD.y),4.));
 col*=lit;col+=spec*vec3(1.,.86,.58)*1.4*lit;
 }else{
 float slope=1.-N.y;
 float rock=smoothstep(.1,.34,slope+detail*.24)+smoothstep(1240.,1820.,H)*.6;
 vec3 crd=vec3(P.x+.54*P.y,P.y*1.69,P.z-P.y*.45)*.0049;
 float scree=fb(crd)*.482+fb(crd*3.2)*.26+fb(crd*7.6)*.165+fb(crd*14.6)*.093;
 float cut=abs(fb(vec3(P.x*.006,P.y*.0017,P.z*.006))-.5);
 float strata=fb(vec3(crd.x*.3,crd.y*1.86,crd.z*.15));
 {
 // Fractured rock outside the coarser height field, fading to avoid shimmer.
 float nearRock=1.-smoothstep(2200.,9400.,dist);
 float seams=abs(fb(crd*6.7+strata*.26)-.5);
 float chips=fb(crd*19.6)-.5;
 float grit=fb(crd*37.4)-.5;
 float ledge=(smoothstep(.007,.09,seams+chips*.094)-.62)*.14;
 scree=clamp(scree+nearRock*(ledge+chips*.126+grit*.084),0.,1.);
 N=normalize(N+nearRock*vec3(chips,ledge,grit)*.27);
 }
 float snow=smoothstep(.27,.44,(H-1970.)*.00064+detail*.341-slope*.89+(scree-.42)*1.34+strata*.212-cut*.44);
 
 vec3 forest=mix(vec3(.095,.192,.166),vec3(.427,.473,.217),smoothstep(.25,.8,detail));
 vec3 stone=mix(vec3(.103,.101,.104),vec3(.576,.54,.511),scree);
 col=mix(forest,stone,sat(rock));col=mix(col,vec3(.943,.95,.967),snow);
 N=normalize(N+vec3(fb(P*.0015)-.5,(detail-.5),fb(P.zxy*.00195)-.5)*.37);
 float t=max(dot(N,sun),0.);
 col=mix(col,col*.62,smoothstep(.41,.8,slope+(detail-.5)*.32));
 col*=(.56+.86*scree+.35*(strata-.5))*(.45+.55*tx.g)*(vec3(.594,.694,.855)+vec3(1.42,1.23,.881)*t*lit*(.43+.57*tx.b));
 col*=.75+.25*lit;
 }
 if(impact.z>0.){
 float r=length(P.xz-impact.xy);
 float hot=exp(-r*.023);
 float ember=exp(-impact.z*.41);
 float burn=(1.-smoothstep(21.,62.,r+36.*(detail-.5)))*smoothstep(0.,.75,impact.z);
 if(H>335.05)col=mix(col,vec3(.087,.05,.032)*(.54+detail),burn*.96);
 else col+=vec3(.48,.64,.65)*exp(-abs(r-impact.z*21.)*.38)*ember;
 col+=vec3(1.,.36,.043)*hot*(impact.w+ember*.48);
 }
 float air=1.-exp(-dist*.000056);
 vec3 fog=mix(vec3(.356,.523,.678),atmosphere(rayD),smoothstep(3300.,24500.,dist));
 col=mix(col,fog,sat(air+.1+.1*haze));col=mix(col,atmosphere(rayD),smoothstep(11800.,22000.,dist));
 gl_FragColor=vec4(col,1.);
 }`}));
 ground.frustumCulled=false;
 cloudPass=quad(`
 void main(){
 vec3 dir=ray(st);
 float Z=texture(landDepth,st).x;
 float maxDist=min(22500.,nearClip*farClip/((farClip-Z*(farClip-nearClip))*max(.12,dot(dir,front))));
 float d=max(dot(sun,dir),0.);
 float dy=abs(dir.y)<.0001?.0001:dir.y;
 float startD=(1603.-origin.y)/dy,endD=(3317.-origin.y)/dy;
 float lo=max(1.,min(startD,endD)),hi=min(maxDist,max(startD,endD));
 vec3 accum=vec3(0.);
 vec3 hash3=fract(gl_FragCoord.xyx*vec3(.1031,.11369,.13787));
 hash3+=dot(hash3,hash3.yzx+33.33);
 float tr=1.,rnd=fract((hash3.x+hash3.y)*hash3.z);
 vec3 sky=atmosphere(dir);
 if(hi>lo){
 float ds=clamp((hi-lo)/78.75,14.,135.);
 float t=lo+rnd*ds*.82;
 float halo=pow(d,12.);
 vec3 litCol=mix(vec3(1.096,.996,.884),vec3(1.17,.67,.447),haze);
 vec3 darkCol=mix(vec3(.245,.371,.549),vec3(.208,.236,.382),haze);
 for(int i=0;i<101;i++){
 if(t>hi||tr<.009)break;
 vec3 p=origin+dir*t;
 vec3 uvw=cloudUVW(p);
 vec2 base=texture(cloud,uvw).rg;
 float stride=ds;
 float den=base.r-weather*.179;
 if(den>.025){
 vec3 u=(p+vec3(clock*4.91,clock*.64,clock*1.42))*.000837;
 float e=fb(u)*.63+fb(u*2.7)*.265+fb(u*7.8)*.105;
 {
 float eddy=fb(u*16.7+vec3(0.,clock*.013,0.))-.5;
 e+=eddy*.073*(1.-smoothstep(2400.,8800.,t));
 }
 den=max(0.,den-.278+(e-.49)*.69);
 if(den>.001){
 float opacity=1.-exp(-den*ds*.0142);
 float h=smoothstep(.05,.86,uvw.y);
 float sunAmount=base.g;
 float cavity=(texture(cloud,cloudUVW(p+sun*68.)).r-base.r);
 float powder=exp(-den*6.);
 float slopeLight=e-fb(u+sun*.037);
 float shade=sat(sunAmount*.83+.136*h+.334*(e-.54)-cavity*.61+slopeLight*.73);
 {
 float canopy=texture(cloud,cloudUVW(p+sun*193.)).r;
 float bounce=(1.-smoothstep(.07,.47,canopy))*powder;
 shade=sat(shade+(base.r-canopy)*.188+bounce*.048);
 }
 vec3 color=mix(darkCol*(.73+.27*h),litCol,pow(shade,1.076));
 color+=vec3(.146,.12,.091)*powder*(.18+halo*1.43)*(.32+sunAmount);
 float air=1.-exp(-t*.000056);
 color=mix(color,mix(vec3(.52,.676,.825),sky,smoothstep(1800.,15500.,t)),air);
 color+=glow(d)*(.13+.47*halo);
 accum+=color*opacity*tr;tr*=1.-opacity;
 }
 }else{stride=ds*1.49;}
 t+=stride;
 }
 }
 gl_FragColor=vec4(accum,1.-tr);
 }`);
 // Integrate broad solar shafts once per updated volume. Sampling that field
 // avoids a twenty-tap radial search at each of 8.29 million output pixels.
 sunPass=quad(`
 void main(){
 float align=dot(sun,front);
 vec2 lightPos=vec2(dot(sun,rgt)/dot(rgt,rgt),dot(sun,topV)/dot(topV,topV))*(.5/max(.28,align))+.5;
 vec2 delta=(lightPos-st)*.0308;
 float j=hash(gl_FragCoord.xy),radiance=0.;
 for(int i=0;i<20;i++){
 vec4 occ=texture(cloudRGB,st+delta*(float(i)+j));
 radiance+=max(0.,.9-occ.a+.17*occ.r);
 }
 gl_FragColor=vec4(radiance*.05,0.,0.,1.);
 }`);
 finalPass=quad(`
 uniform mat3 cloudView;
 uniform vec3 cloudOffset;
 uniform sampler2D shaftsRGB;
 void main(){
 vec3 rd=ray(st);
 vec3 projected=cloudView*(rd+cloudOffset);
 vec2 cv=projected.xy*(.5/projected.z)+.5;
 vec3 rgb=texture(landRGB,st).rgb;
 vec2 texel=vec2(.54)/resolution;
 vec4 filtered=(texture(cloudRGB,cv+texel)+texture(cloudRGB,cv-texel)+texture(cloudRGB,cv+texel*vec2(-1.,1.))+texture(cloudRGB,cv+texel*vec2(1.,-1.)))*.25;
 vec4 mist=mix(texture(cloudRGB,cv),filtered,.41+.25*inMist);
 float l=max(0.,dot(rd,sun));
 rgb=rgb*(1.-mist.a)+mist.rgb;
 float align=dot(sun,front);
 if(align>.28){
 vec2 s=vec2(dot(sun,rgt)/dot(rgt,rgt),dot(sun,topV)/dot(topV,topV))*(.5/align)+.5;
 vec2 delta=s-st;
 float ray=texture(shaftsRGB,cv).r;
 rgb+=vec3(.114,.081,.03)*ray*pow(l,3.5)*smoothstep(.0,.53,mist.a+.2-rd.y);
 vec2 offs=delta*vec2(screen.x,1.);
 float dist=length(offs);
 vec2 radial=normalize(vec3(offs,.0001)).xy;
 float bands=smoothstep(.29,.79,fb(vec3(radial*1.38,.43+clock*.002)));
 float shafts=smoothstep(.12,.89,bands)*max(0.,1.-dist*1.19)*smoothstep(-.1,.3,offs.y);
 rgb+=vec3(.056,.048,.039)*shafts;
 rgb+=vec3(.119,.076,.046)*bands*(1.-smoothstep(.0,1.12,dist))*mix(.32,1.,mist.a);
 vec2 tanS=(st-.5)*vec2(screen.x,1.);
 vec2 solar=(s-.5)*vec2(screen.x,1.);
 float facing=smoothstep(.74,.95,align);
 rgb+=vec3(.32,.133,.062)*facing*exp(-45.*length(tanS+solar*.33));
 rgb+=vec3(.126,.188,.12)*facing*(1.-smoothstep(.032,.05,length(tanS+solar*.64)))*.35;
 rgb+=vec3(.139,.18,.12)*facing*(1.-smoothstep(.011,.014,length(tanS+solar*.55)))*.67;
 rgb+=vec3(.135,.076,.053)*facing*exp(-25.*length(tanS+solar*.88));
 }
 rgb=mix(rgb,mix(vec3(.68,.745,.814),vec3(.5,.486,.584),haze),inMist);
 rgb+=(hash(gl_FragCoord.xy)-.5)/217.;
 gl_FragColor=vec4(rgb,1.);
 }`);
 landRT=new T.WebGLRenderTarget(4,4);landRT.depthTexture=new T.DepthTexture(4,4,T.UnsignedIntType);
 cloudRT=new T.WebGLRenderTarget(4,4,{depthBuffer:false});
 sunRT=new T.WebGLRenderTarget(WIDTH/4,HEIGHT/4,{format:T.RedFormat,depthBuffer:false});
 uniforms.shaftsRGB.value=sunRT.texture;
 uniforms.landRGB.value=landRT.texture;uniforms.landDepth.value=landRT.depthTexture;uniforms.cloudRGB.value=cloudRT.texture;
}
// Keep the game at UHD even on smaller displays. Use window dimensions only
// for the camera projection so scaling the canvas preserves scene proportions.
function size(){
 aspect=max(1,innerWidth)/max(1,innerHeight);
 if(canvas.width!==WIDTH||canvas.height!==HEIGHT)renderer.setSize(WIDTH,HEIGHT,false);
 if(gl.isContextLost())return;
 if(gl.drawingBufferWidth!==WIDTH||gl.drawingBufferHeight!==HEIGHT){
 throw Error('Your browser could not allocate a 3840 × 2160 buffer. The game requires 4K rendering in WebGL 2.')
 }
 landRT.setSize(WIDTH,HEIGHT);cloudRT.setSize(WIDTH/2,HEIGHT/2);
 uniforms.screen.value.set(aspect,1);uniforms.resolution.value.set(cloudRT.width,cloudRT.height);
 camera.aspect=aspect;camera.updateProjectionMatrix();lastCloud=-1;lastTrack=null;
 $('#frameSize').textContent=gl.drawingBufferWidth+' × '+gl.drawingBufferHeight
}
let lastShadow=-1,lastCloud=-1;
const cloudEye=V(),cloudDir=V(),cloudUp=V();
// Reproject the last volume into the current camera between full integrations.
// Immediately trace new rays on camera cuts, fast motion, zoom or a crash.
function atmospherePass(u,t){
 const age=t-lastCloud,delta=u.cloudOffset.value;
 delta.copy(u.origin.value).sub(cloudEye);
 delta.x+=age*4.9;delta.z+=age*1.4;
 const refresh=lastCloud<0||age<0||age>=.0248||crash||state.fog>.035||
 delta.lengthSq()>.81||cloudDir.dot(viewDir)<.999991||cloudUp.distanceToSquared(up)>.000002;
 if(refresh){
 lastCloud=t;cloudEye.copy(u.origin.value);cloudDir.copy(viewDir);cloudUp.copy(up);delta.set(0,0,0);
 const rx=1/right.lengthSq(),uy=1/up.lengthSq();
 u.cloudView.value.set(right.x*rx,right.y*rx,right.z*rx,up.x*uy,up.y*uy,up.z*uy,viewDir.x,viewDir.y,viewDir.z);
 renderer.setRenderTarget(cloudRT);renderer.render(cloudPass,skyCam);
 if(viewDir.dot(sun)>.27){renderer.setRenderTarget(sunRT);renderer.render(sunPass,skyCam)}
 }else delta.multiplyScalar(1/1950)
}
function environment(){
 let u=uniforms,st=state,t=st.t;
 camera.getWorldDirection(viewDir);let f= Math.tan(camera.fov*rad*.5);
 right.set(1,0,0).applyQuaternion(camera.quaternion).multiplyScalar(f*aspect);up.set(0,1,0).applyQuaternion(camera.quaternion).multiplyScalar(f);
 u.origin.value.set(st.x,st.alt,st.z).add(eye);
 let origin=u.origin.value;
 u.start.value.set(round(origin.x/24)*24,round(origin.z/24)*24);
 u.clock.value=t;
 u.crashing.value=crash?1:0;
 if(crash&&crash.hit)u.impact.value.set(st.x,st.z,crash.since+.01,crash.flare);
 else u.impact.value.set(0,0,0,0);
 let xPos=(origin.x+t*4.9)/48-.5,yPos=(origin.y-1600)/1720*64-.5,zPos=(origin.z+t*1.4)/48-.5;
 let cx=floor(xPos),cy=floor(yPos),cz=floor(zPos);
 let rho=0;
 for(let a=0;a<=1;a++)for(let b=0;b<=1;b++)for(let c=0;c<=1;c++){
 let h=cy+b;
 if(h<0||h>=64)continue;
 rho+=volume[(((cz+c&255)*64+h)*256+(cx+a&255))*2]/255*(1-abs(xPos-cx-a))*(1-abs(yPos-cy-b))*(1-abs(zPos-cz-c))
 }
 let inside=clamp((rho-.224)*1.36);
 let near=state.fog||0;state.fog=mix(near,inside,.045);
 u.inMist.value=min(crash?.61:.89,state.fog*1.59);if(!scene.fog)scene.fog=new T.FogExp2(0xadbed0,.00015);scene.fog.density=.00019+min(state.fog,crash?.37:.79)*.00656;
 shadowLight.position.copy(sun).multiplyScalar(165);shadowLight.intensity=3.55*(1-near*.82);rim.intensity=.912;
 ambient.intensity=1.76;
 camera.near=2;camera.far=42000;camera.updateProjectionMatrix();camera.position.set(0,0,0);camera.updateMatrixWorld();
 // The far-plane sky now shades only the pixels left uncovered by terrain.
 renderer.setRenderTarget(landRT);renderer.clear();renderer.render(ground,camera);renderer.render(skyPass,skyCam);
 atmospherePass(u,t);
 renderer.setRenderTarget(null);renderer.render(finalPass,skyCam);
 camera.position.copy(eye);camera.near=(state.mode===0&&!passengerBusy()) ? .17 : .045;camera.far=2600;camera.updateProjectionMatrix();camera.updateMatrixWorld();renderer.clearDepth();
 if(crash&&crash.clearance<1000)overlayTerrain();
 // Cache the high-resolution shadow atlas for one 120 Hz interval.
 if(t<lastShadow||t-lastShadow>=1/60-.00025||crash){
 renderer.shadowMap.needsUpdate=true;lastShadow=t
 }
 renderer.render(scene,camera)
}
function paint(w,h,fn){
 // Rasterize the vector art and the wood grain at twice the linear resolution.
 const fine=(w===1024&&h===1024)||(w===384&&h===384)||(w===512&&h<250);
 const scale=fine?2:1;
 let c=D.createElement('canvas');c.width=w*scale;c.height=h*scale;
 let ctx=c.getContext('2d');ctx.scale(scale,scale);fn(ctx,w,h);
 let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=min(w>=1024?16:8,renderer.capabilities.getMaxAnisotropy());t.wrapS=t.wrapT=T.RepeatWrapping;return t
}
function standard(color,metalness=0,roughness=.66,extra={}){
 return new T.MeshStandardMaterial({color,metalness,roughness,...extra})
}
const basic=(color,opt={})=>new T.MeshBasicMaterial({color,...opt});
let M={},geos={};
function materials(){
 let boards=paint(1024,1024,(c,w,h)=>{
 for(let i=0;i<32;i++){
 let y=i*32;
 for(let a=-1;a<3;a++){
 let x=a*512+(i*137)%512;
 c.fillStyle='hsl('+(24+random()*7)+',42%,'+(33+random()*17)+'%)';c.fillRect(x,y,512,32);
 for(let j=0;j<100;j++){c.fillStyle=random()>.54?'rgba(36,7,4,.105)':'rgba(255,215,140,.074)';c.fillRect(x+random()*410,y+random()*31,random()*104,.3+random()*1.5)}
 c.save();c.beginPath();c.rect(x,y,512,32);c.clip();
 for(let k=0;k<21;k++){
 const center=y+(k+.5)*1.52,phase=(i*5.3+a+k*.12);
 c.beginPath();c.lineWidth=.32+.22*(1+sin(k*2.7));
 c.strokeStyle=k%3?'rgba(56,22,8,.11)':'rgba(255,230,179,.13)';
 for(let px=0;px<=512;px+=4){
 let curve=sin(phase+px*.029)*1.13+sin(phase*1.3+px*.087)*.36;
 curve+=4.*sin((center-y)*.2)*exp(-((px-256-i%5*28)**2)/1700);
 c.lineTo(x+px,center+curve)
 }
 c.stroke()
 }
 c.restore();
 c.strokeStyle='#40291f';c.lineWidth=1.6;c.strokeRect(x,y,512,32);c.fillStyle='#3b3028';for(let k of [7,25])for(let m of [6,505]){c.beginPath();c.arc(x+m,y+k,1.66,0,tau);c.fill();
 c.beginPath();c.strokeStyle='#d5b785';c.lineWidth=.53;c.arc(x+m,y+k,1.2,.07,2.56);c.stroke()}
 }
 }
 });
 let fine=boards.clone();fine.repeat.set(.291,.25);fine.needsUpdate=true;
 M={
 steel:standard(0x3a4349,.78,.37),aluminium:standard(0xacadb1,.78,.37),bronze:standard(0x86522a,.64,.39),
 navy:standard(0x12273a,.52,.38),black:standard(0x15191d,.35,.58),gold:standard(0xc89852,.79,.265),brass:standard(0xe5b666,.63,.355),
 ivory:standard(0xeee1c3,.11,.49),white:standard(0xe9e4d6,.15,.45),wood:standard(0x68351e,.04,.43),dark:standard(0x2c1a18,.09,.4),cedar:standard(0xb7743c,.04,.39),
 plank:standard(0xffffff,0,.61,{map:fine}), floor:standard(0xcbb096,0,.68,{map:boards}),red:standard(0x902b20,.42,.39),
 leather:standard(0x783428,.05,.5),rope:standard(0x514939,.14,.84),
 window:standard(0x273947,.45,.18,{emissive:0x8d4818,emissiveIntensity:.47}),glass:standard(0x597889,.29,.12,{transparent:true,opacity:.24,depthWrite:false,side:T.DoubleSide}),
 light:basic(0xffdc8b),hot:basic(0xfff1c4),green:basic(0x7cffae),ruby:basic(0xff4720),
 }
 geos.box=new T.BoxGeometry();geos.ball=new T.SphereGeometry(1,14,10);geos.pipe=new T.CylinderGeometry(1,1,1,8);
}
function group(parent,x=0,y=0,z=0){let g=new T.Group();parent.add(g);g.position.set(x,y,z);return g}
function mesh(p,geo,m,x=0,y=0,z=0){
 let o=new T.Mesh(geo,typeof m==='string'?M[m]:m);o.position.set(x,y,z);o.castShadow=!o.material.transparent&&!o.material.isMeshBasicMaterial;o.receiveShadow=!o.material.isMeshBasicMaterial;p.add(o);return o
}
function box(p,m,x,y,z,a,b,c){let o=mesh(p,geos.box,m,x,y,z);o.scale.set(a,b,c);return o}
function ball(p,m,x,y,z,a,b=a,c=a){let o=mesh(p,geos.ball,m,x,y,z);o.scale.set(a,b,c);return o}
function cylinder(p,m,x,y,z,r,h,n=16,axis=1,r2=r){
 let key='c'+n+'-'+round(r2/r*1000);
 let g=geos[key]??=new T.CylinderGeometry(r2/r,1,1,n);
 let o=mesh(p,g,m,x,y,z);o.scale.set(r,h,r);if(axis===0)o.rotation.z=-pi/2;if(axis===2)o.rotation.x=pi/2;return o
}
function ring(p,m,x,y,z,r,thick,axis=2,n=36){
 let o=mesh(p,new T.TorusGeometry(r,thick,6,n),m,x,y,z);if(axis===0)o.rotation.y=pi/2;if(axis===1)o.rotation.x=pi/2;return o
}
let vertical=V(0,1,0);
function rod(p,m,a,b,r=.04,n=7){
 let A=V(...a),B=V(...b),d=B.clone().sub(A),o=cylinder(p,m,...A.add(B).multiplyScalar(.5).toArray(),r,d.length(),n);o.quaternion.setFromUnitVectors(vertical,d.normalize());return o
}
function wire(p,m,points,r=.035,segments=16,n=6){
 return mesh(p,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(a=>V(...a))),segments,r,n,false),m)
}
function plate(p,m,pts,z,thick=.18,bevel=.04){
 let sh=new T.Shape(pts.map(a=>new T.Vector2(...a)));let geo=new T.ExtrudeGeometry(sh,{depth:thick,bevelEnabled:!!bevel,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2});return mesh(p,geo,m,0,0,z-thick/2)
}
function batch(root){
 let mats=new Map(),tmp=V(),normal=new T.Matrix3();root.updateWorldMatrix(true,true);let inverse=root.matrixWorld.clone().invert();
 root.traverse(o=>{
 if(!o.isMesh)return;
 let g=o.geometry,m=o.material;if(!mats.has(m))mats.set(m,{pos:[],nor:[],uv:[],ind:[]});
 let buf=mats.get(m),off=buf.pos.length/3,mt=new T.Matrix4().multiplyMatrices(inverse,o.matrixWorld);normal.getNormalMatrix(mt);
 let a=g.attributes,ct=a.position.count;
 for(let i=0;i<ct;i++){
 tmp.fromBufferAttribute(a.position,i).applyMatrix4(mt);buf.pos.push(tmp.x,tmp.y,tmp.z);
 tmp.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);buf.nor.push(tmp.x,tmp.y,tmp.z);
 buf.uv.push(a.uv?.getX(i)||0,a.uv?.getY(i)||0)
 }
 let idx=g.index;if(idx)for(let i=0;i<idx.count;i++)buf.ind.push(off+idx.array[i]);else for(let i=0;i<ct;i++)buf.ind.push(off+i)
 });
 root.clear();for(let [m,b] of mats){
 let g=new T.BufferGeometry();for(let [k,x,s]of [['position','pos',3],['normal','nor',3],['uv','uv',2]])g.setAttribute(k,new T.Float32BufferAttribute(b[x],s));g.setIndex(b.ind);g.computeBoundingSphere();mesh(root,g,m)
 }
}
function insignia(c,x,y,s,col){
 c.save();c.translate(x,y);c.scale(s,s);c.fillStyle=c.strokeStyle=col;c.lineWidth=3;
 for(let d of [-1,1]){c.save();c.scale(d,1);for(let i=0;i<4;i++){c.beginPath();c.moveTo(36,-22+i*12);c.lineTo(140-i*19,-27+i*12);c.lineTo(128-i*19,-17+i*12);c.lineTo(36,-14+i*12);c.fill()}c.restore()}
 c.beginPath();c.arc(0,0,30,0,tau);c.stroke();
 c.beginPath();for(let i=0;i<16;i++){let t=i*pi/8,r=i%2?6:i%4?17:40;c.lineTo(r*sin(t),r*cos(t))}c.fill();c.restore()
}
function linen(){
 let tex=paint(4096,2048,(c,w,h)=>{
 let g=c.createLinearGradient(0,0,0,h);
 for(let [k,col] of [[0,'#73726b'],[.144,'#c3bba4'],[.26,'#e1d6b8'],[.5,'#f4ead6'],[.74,'#e1d6b8'],[.856,'#c3bba4'],[1,'#73726b']])g.addColorStop(k,col);c.fillStyle=g;c.fillRect(0,0,w,h);
 for(let i=0;i<48;i++)for(let j=0;j<64;j++){
 c.fillStyle='rgba(70,45,17,'+random()*.064+')';c.fillRect(w*i/48,h*j/64,w/48,h/64)
 }
 for(let f of [0,1]){
 let y=h*(f?.25:.75);
 // At -Z both tangents of the cylindrical UV chart face the opposite way.
 c.save();c.translate(2048,y);if(f)c.scale(-1,-1);
 c.fillStyle='#192f3d';
 for(let k of [93,119])c.fillRect(-2100,k,4200,k===93?20:7);
 c.fillStyle='#c1934e';c.fillRect(-2100,107,4200,4);
 c.fillStyle='#1b2a35';c.font='bold 146px Georgia,serif';c.textAlign='center';c.textBaseline='middle';
 let text='AURELIA';for(let i=0;i<text.length;i++)c.fillText(text[i],(i-3)*143+232,-17);
 insignia(c,-566,-19,1.28,'#1a2b36');c.restore()
 }
 for(let x of [0,530,3290,3700,4028]){
 c.fillStyle='#192d38';let b=x===0?470:x===530?102:x===3290?48:x===3700?34:94;
 c.fillRect(x,0,b,h);c.fillStyle='#c69b55';for(let i of [x+8,x+b-12])c.fillRect(i,0,5,h);
 }
 for(let i=0;i<=32;i++){
 let y=i*h/32;let gg=c.createLinearGradient(0,y,0,y+64);
 for(let [p,o] of [[0,.21],[.04,.095],[.27,.018],[.56,0],[.9,.062],[1,.175]])gg.addColorStop(p,'rgba(32,21,14,'+o+')');
 c.fillStyle=gg;c.fillRect(0,y,w,64);c.fillStyle='rgba(255,246,218,.55)';c.fillRect(0,y+1,w,1.7);c.fillStyle='rgba(31,29,23,.33)';c.fillRect(0,y-1,w,1.4);
 }
 for(let i=0;i<48;i++){let x=i*w/48;c.fillStyle='rgba(55,35,12,.24)';c.fillRect(x,0,2,h);c.fillStyle='rgba(255,244,211,.43)';c.fillRect(x+2,0,2,h)}
 let pixels=c.getImageData(0,0,w,h),a=pixels.data;for(let j=0;j<a.length;j+=4){let v=(random()-.5)*19;a[j]+=v;a[j+1]+=v;a[j+2]+=v}c.putImageData(pixels,0,0)
 });return standard(0xffffff,.19,.63,{map:tex})
}
const R=x=>19.7*pow(clamp(1-(x/72)**2),.545)*(1+.127*x/72);
const surf=(x,a,k=0,r=R(x)+k)=>[x,30+sin(a)*r,cos(a)*r];
function envelope(){
 let shell=group(hull),A=[],U=[],I=[],N=192,K=192;
 for(let i=0;i<=N;i++){
 let u=i/N,x=72*-cos(pi*u);
 for(let j=0;j<=K;j++){
 let v=j/K,a=v*tau-pi/2;
 let r=R(x)*(1-.0048*cos(32*a)-.0012*cos((x+72)*tau/6));
 A.push(...surf(x,a,0,r));U.push((x+72)/144,v);let l=i*(K+1)+j;
 if(j<K&&i<N)I.push(l,l+K+1,l+1,l+1,l+K+1,l+K+2)
 }}
 let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(A,3));geo.setAttribute('uv',new T.Float32BufferAttribute(U,2));geo.setIndex(I);geo.computeVertexNormals();mesh(shell,geo,linen());
 for(let x of [-70,-66,-60,-54,-49,-42,-30,-18,-6,6,18,30,42,54,60,66,70]){
 let r=R(x);ring(shell,[54,-54,66,-60,-49].includes(x)?'gold':'steel',x,30,0,r+.017,abs(x)>48?.161:.066,0,96)
 }
 for(let j=0;j<16;j++){
 let a=j*tau/16;
 let pts=Array.from({length:41},(_,i)=>surf(-71.7*cos(pi*i/40),a,.075));
 wire(shell,j%4===0?'bronze':'steel',pts,j%4===0?.093:.042,60,5);
 }
 for(let s of [-1,1]){
 for(let x of [-48,-36,-24,-12,0,12,24,36,48]){
 let bottom=[x*.666,-.12,4.65*s],aa=s===1?-.55:pi+.55;
 let top=surf(x,aa,.08),mid=[x*.86,7,7.15*s];
 rod(shell,'steel',bottom,top,.071);// Leave the opening between the lookout and the lifebuoy clear.
 const anchor=x===0&&s>0?5.15:bottom[0]+(x>0?-7:7);
 rod(shell,'steel',[anchor,.12,bottom[2]],top,.049);
 ball(shell,'brass',...top,.32,.24,.24);
 rod(shell,'bronze',bottom,mid,.09);
 rod(shell,'steel',mid,top,.054);
 if(x<48)rod(shell,'steel',mid,[(x+12)*.86,7,7.15*s],.047);
 rod(shell,'gold',bottom,[mix(bottom[0],top[0],.14),mix(bottom[1],top[1],.14),mix(bottom[2],top[2],.14)],.145);
 }
 wire(shell,'navy',Array.from({length:27},(_,i)=>surf(-65+5*i,s>0?-.59:pi+.59,.05)),.22,50);
 for(let j=0;j<3;j++){
 wire(shell,j?'brass':'navy',Array.from({length:27},(_,i)=>surf(-65+5*i,s>0?-.72+j*.012:pi+.72-j*.012,.05)),j?.057:.15,45);
 }
 }
 for(let a=0;a<4;a++){
 let fin=group(shell,0,30,0);fin.rotation.x=a*pi/2;
 let points=[[-70,3],[-73,20],[-68,21.5],[-57,20.4],[-38,11],[-45,6]];
 plate(fin,'navy',points,0,.68,.167);
 for(let s of [-1,1]){
 for(let [index,colour] of [[0,'brass'],[1,'ivory'],[2,'brass']]){
 let d=index===0?0:index===1?1:3,dx=index===1?1.6:.56;
 plate(fin,colour,[[-69+d,6],[-71+d,21.1],[-71+d+dx,21.1],[-69+d+dx,6]],.543*s,.054,0)
 }
 for(let x=-63;x<=-48;x+=3.6)rod(fin,'steel',[x,8,.534*s],[x-1.5,min(20,11+(-x-38)*.48),.534*s],.072);
 rod(fin,'gold',[-73,20,.356*s],[-68,21.5,.356*s],.137);
 rod(fin,'gold',[-68,21.5,.356*s],[-57,20.4,.356*s],.137);rod(fin,'gold',[-57,20.4,.356*s],[-38,11,.356*s],.124);
 }
 rod(fin,'steel',[-64,19.75,.25],[-62,0,19.9],.047);rod(fin,'steel',[-64,19.75,.25],[-46,1,12.7],.048);
 ball(fin,a%2?'ruby':'light',-68,21.48,0,.215)
 }
 for(let s of [-1,1]){
 ball(shell,'navy',s*70.6,30,0,2.6,4.1,4.1);cylinder(shell,'brass',s*72.6,30,0,1.35,1.2,24,0);ball(shell,'gold',s*73.24,30,0,.9,1.15,1.15);
 ring(shell,'gold',s*71,30,0,3.82,.24,0);cylinder(shell,'steel',s*74.15,30,0,.141,3.4,10,0)
 }
 rod(shell,'steel',[10,49.8,0],[10,52.4,0],.07);ball(shell,'ruby',10,52.4,0,.17);rod(shell,'steel',[10,52.4,0],[-47,45,0],.031);
 batch(shell);prepareEnvelope(shell)
}
function engine(x,y,z,s,r=1){
 let e=group(hull,x,y,z);e.scale.setScalar(r);
 for(let offs of [-2.5,2.5]){
 for(let h of [0,5.4])rod(e,'steel',[offs,0,0],[offs+1,h-2,-s*(abs(z)-4.2)/r],.14);
 rod(e,'steel',[offs,.53,0],[offs*.4,12,s*(R(x)-abs(z)-3)/r],.105);
 }
 ball(e,'navy',.5,0,0,5.2,1.41,1.41);cylinder(e,'steel',-2.25,0,0,1.23,2,24,0);
 for(let i=0;i<12;i++){
 let a=group(e);a.rotation.x=i*tau/12;
 cylinder(a,'bronze',-2.05,1.28,0,.26,.8,10);for(let j=0;j<4;j++)cylinder(a,'aluminium',-2.05,1.42+j*.1,0,.31,.047,10);
 rod(a,'steel',[-1.81,1.57,0],[-.71,1.36,0],.073)
 }
 for(let i=0;i<4;i++)ring(e,i%2?'gold':'steel',-.93+i*1.1,0,0,1.372-abs(i-1.4)*.047,.09,0);
 for(let s of [-1,1])for(let i=0;i<6;i++)box(e,'black',.24+i*.37,-.1,s*1.38,.17,.72,.12).rotation.z=.32;
 cylinder(e,'bronze',-3.78,0,0,.59,1.44,16,0);
 ball(e,'brass',-4.77,0,0,.85,.68,.68);cylinder(e,'gold',5.51,0,0,.471,.44,21,0,.354);ball(e,'light',5.723,0,0,.147,.314,.314);
 for(let i=0;i<2;i++)wire(e,'steel',[[2,.1,s*1.13],[.5,-1.68,s*1.26],[-2.7,-1.48,s*(1.19+i*.4)]],.19,12);
 batch(e);e.userData.breakup='motor';
 let rotor=group(hull,x-4.48*r,y,z);rotor.scale.setScalar(r);
 for(let j=0;j<4;j++){
 let g=group(rotor);g.rotation.x=j*pi/2;let blade=group(g);blade.rotation.y=1.31;
 plate(blade,'dark',[[-.12,.56],[-.39,2.89],[-.35,4.04],[-.064,4.32],[.17,4.27],[.43,3.5],[.41,2.27],[.13,.48]],0,.106,.071);
 for(let b of [-1,1])plate(blade,'brass',[[-.395,3.78],[-.36,4.02],[.303,4.02],[.36,3.78]],b*.116,.03,0)
 }
 ring(rotor,basic(0xdcc5a4,{transparent:true,opacity:.14,depthWrite:false}),0,0,0,4.05,.074,0,64);
 batch(rotor);rotor.userData.breakup='propeller';moves.push((t,dt)=>{rotor.rotation.x+=dt*s*(5+state.speed*.34)})
}
function halfWidth(x){return 5.36*pow(max(.0001,1-((x-1)/35)**4),.59)}
function deckBody(){
 let body=group(hull),xs=Array.from({length:71},(_,i)=>i-34),curves=[[-.17,1],[-.57,1.018],[-1,.986],[-2.99,.933],[-3.28,.925],[-4,.89],[-5.6,.76],[-6.24,.53],[-6.61,.22],[-6.71,.01]];
 for(let s of [-1,1]){
 let pos=[],uv=[],ind=[];
 for(let i=0;i<xs.length;i++){
 let x=xs[i],w=halfWidth(x);
 for(let [j,[h,k]] of curves.entries()){
 pos.push(x,h*(.3+.7*w/5.36),s*w*k);uv.push(x/9,k);let a=i*curves.length+j;if(i<70&&j<curves.length-1)ind.push(a,a+1,a+10,a+10,a+1,a+11)
 }}
 let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(ind);geo.computeVertexNormals();M.navy.side=T.DoubleSide;mesh(body,geo,'navy');
 for(let [h,k,m,r] of [[-.09,1,'wood',.201],[-.34,1.02,'brass',.115],[-.79,1.009,'gold',.076],[-3.16,.945,'gold',.123],[-3.44,.926,'ivory',.06],[-5.87,.7,'bronze',.103]]){
 wire(body,m,xs.map(x=>[x,h*(.3+.7*halfWidth(x)/5.36),s*halfWidth(x)*k]),r,90)
 }
 for(let x=-27.5;x<30;x+=1.52){
 let w=halfWidth(x),g=group(body,x,-1.956*(.3+.7*w/5.36),s*w*.974);
 g.rotation.y=-s*Math.atan(halfWidth(x+.5)-halfWidth(x-.5));
 g.rotation.x=.09*s;
 box(g,'bronze',0,0,0,1.255,1.354,.138);
 box(g,'window',0,0,s*.04,1.13,1.19,.165);
 box(g,'gold',0,0,s*.135,.045,1.18,.035);
 box(g,'gold',0,.342,s*.136,1.13,.039,.037);
 if(random()<.72){let mat=random()>.4?'light':basic(0xd69a55);if(typeof mat!=='string')mat=M.dimmer??=mat;box(g,mat,0,.475,s*.131,1.04,.094,.02)}
 if(w>4.45){
 let h=group(body,x,-4.35,s*w*.861);h.rotation.y=g.rotation.y;h.rotation.x=.326*s;
 ring(h,'brass',0,0,0,.318,.058,2,16);cylinder(h,'window',0,0,0,.273,.066,16,2);
 }
 }
 for(let [m,y,r] of [['wood',1.09,.077],['brass',1.01,.027],['steel',.66,.018],['steel',.33,.018]]){
 wire(body,m,xs.map(x=>[x,y,s*max(0,halfWidth(x)-.145)]),r,96)
 }
 for(let x=-33;x<36;x+=1.5){
 let z=s*(halfWidth(x)-.148);rod(body,'black',[x,-.03,z],[x,1.08,z],.042);
 for(let y of [.06,.96])cylinder(body,'gold',x,y,z,.072,.115,8)
 }
 for(let x=-28;x<=30;x+=4.6){
 let z=s*(halfWidth(x)-.184);
 cylinder(body,'bronze',x,1.18,z,.131,.214,8);cylinder(body,'light',x,1.377,z,.11,.23,8);cylinder(body,'gold',x,1.529,z,.165,.094,8,1,.054)
 }
 }
 let pos=[],idx=[],uv=[];
 for(let i=0;i<xs.length;i++){
 let x=xs[i],w=halfWidth(x);for(let s of [1,-1]){pos.push(x,.016,s*w);uv.push(x/7.7,s*w/7.7)}
 let a=i*2;if(i<70)idx.push(a,a+2,a+1,a+1,a+2,a+3)
 }
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();mesh(body,g,'floor');
 for(let x of [-24,-12,0,12,24]){
 for(let s of [-1,1]){let a=[x,0,s*(halfWidth(x)-.21)],b=[x*1.18,14,s*9.2];rod(body,'navy',a,b,.18);rod(body,'gold',a,[mix(x,b[0],.2),2.8,mix(a[2],b[2],.2)],.216);
 for(let y of [2.82,3.1,6.08,9.5,12.92])ball(body,'bronze',mix(x,b[0],y/14),y,mix(a[2],b[2],y/14),.219);
 rod(body,'steel',b,[x*1.13,8,0],.08)
 }
 rod(body,'steel',[x*1.103,8,-7.68],[x*1.103,8,7.68],.155)
 }
 for(let s of [-1,1])for(let x of [-20,17])engine(x,3.65,s*10.8,s,x<0?1:.87);
 for(let x of [-16,-2,12]){
 ball(body,'steel',x,-6.34,0,3.84,.92,1.32);ring(body,'bronze',x,-6.34,0,.903,.093,0)
 }
 for(let x of [-18,19])for(let s of [-1,1]){
 let z=1.75*s;rod(body,'steel',[x-1.44,-5.74,z],[x,-8.25,z]);rod(body,'steel',[x+1.44,-5.74,z],[x,-8.25,z]);cylinder(body,'black',x,-8.11,z,.68,.424,18,2);cylinder(body,'gold',x,-8.11,z,.334,.48,18,2)
 }
 batch(body);body.userData.breakup='boat'
}
function cabin(x,l,w,bridge=false){
 let p=group(hull,x,0,0);
 for(let s of [1,-1])for(let k=0;k<2;k++){
 let side=group(p,k?s*l/2:0,0,k?0:s*w/2);side.rotation.y=k?pi/2:0;let L=k?w:l;
 box(side,'wood',0,.45,0,L,.87,.19);box(side,'gold',0,.914,0,L,.09,.25);
 box(side,'navy',0,2.874,0,L,.32,.2);box(side,bridge?'glass':'window',0,1.823,0,L,1.79,.081);
 let n=k&&bridge?3:round(L/1.22);for(let i=0;i<=n;i++){
 let a=-L*.5+i*L/n;
 box(side,'navy',a,1.48,0,.101,2.94,.233);box(side,'brass',a,1.47,.116,.046,2.94,.03);
 if(i<n){box(side,'gold',a+L/(2*n),2.33,0,L/n,.051,.11);box(side,'bronze',a+L/(2*n),.432,0,L/n-.24,.61,.212);box(side,'wood',a+L/(2*n),.432,0,L/n-.32,.52,.22)}
 }
 }
 box(p,'navy',0,3.12,0,l+.6,.25,w+.6);box(p,'brass',0,3.235,0,l+.7,.085,w+.7);box(p,'ivory',0,3.34,0,l+.41,.165,w+.4);
 for(let i=-2;i<=2;i++)box(p,'bronze',i*l/5,3.44,0,.065,.068,w+.3);
 for(let s of [-1,1]){
 ball(p,'light',s*l*.28,2.93,0,.41,.122,.41);
 for(let xx of [-1,1]){let z=s*(w*.5+.16);box(p,'bronze',xx*(l*.5-.17),2.5,z,.213,.62,.26);box(p,'light',xx*(l*.5-.17),2.51,z+s*.065,.173,.45,.25)}
 }
 for(let i of [-1,1]){
 cylinder(p,'steel',-l*.29,3.98,i*w*.29,.32,1.18);cylinder(p,'gold',-l*.29,4.43,i*w*.29,.381,.18);ball(p,'navy',-l*.29,4.61,i*w*.29,.495,.17,.495)
 }
 batch(p);p.userData.breakup='cabin'
}
let orb={a:-.55,b:.152,r:188},look={yaw:0,pitch:0,fov:65},free=V(),deckIndex=-1,toastID,lastTrack=null,pan=V(),sceneReady=false;
const cams=$$('#cams button');
function notify(s,d=2700){clearTimeout(toastID);$('#toast').textContent=s;$('#toast').classList.add('show');toastID=setTimeout(()=>$('#toast').classList.remove('show'),d)}
function controls(mode){
 if(crash||passengerBusy())return;
 let prev=state.mode;state.mode=mode;keys.clear();
 cams.forEach((b,i)=>b.setAttribute('aria-pressed',i===mode));
 if(mode===0){
 if(prev===0){orb={a:-.55,b:.152,r:188};pan.set(0,0,0)}
 }else if(mode===1){
 deckIndex=(deckIndex+1)%4;
 let station=deckStations[deckIndex];look={yaw:station[3],pitch:station[4],fov:66};
 notify(station[5]+'  ·  '+(deckIndex+1)+' / 4',2050);
 }else if(mode===2){look={yaw:0,pitch:-.214,fov:68}}
 else{
 if(prev===0||prev===3){free.set(-9.96,2.36,.276);look={yaw:-.358,pitch:-.251,fov:66}}
 else{free.copy(eye).applyQuaternion(ship.quaternion.clone().invert());look.fov=67}
 notify('WASD to move    ·    Q / E to descend or ascend    ·    Shift to speed up',3500)
 }
}
const deckStations=[[-10.4,1.72,2.44,.06,-.152,'Promenade deck'],[-4.55,1.57,.38,-2.1,-.247,'Breakfast on deck'],[13.6,1.65,-3.93,2.76,-.117,'Port side'],[28.78,1.68,1.71,.21,-.117,'Bow']];
function zoom(delta){
 if(passengerBusy())return;
 if(crash){crash.scale=clamp(crash.scale*exp(delta*.001),.48,2.7);return}
 if(state.mode===0)orb.r=clamp(orb.r*exp(delta*.001),14,780);
 else if(state.mode===3){let f=V(cos(look.yaw)*cos(look.pitch),sin(look.pitch),-sin(look.yaw)*cos(look.pitch));free.addScaledVector(f,-delta*.017);free.clampLength(0,540)}
 else look.fov=clamp(look.fov+delta*.035,27,89)
}
function rotate(dx,dy,dragPan){
 if(passengerBusy())return;
 if(crash){crash.spin-=dx*.005;crash.elevation=clamp(crash.elevation+dy*.0046,-.46,.95);return}
 if(state.mode===0){
 if(dragPan){let v=V(-dx,dy,0).applyQuaternion(camera.quaternion).multiplyScalar(orb.r*.00134);pan.add(v.applyQuaternion(ship.quaternion.clone().invert())).clampLength(0,84)}
 else{orb.a-=dx*.005;orb.b=clamp(orb.b+dy*.0048,-1.32,1.41)}
 }else{look.yaw+=dx*.0043;look.pitch=clamp(look.pitch+dy*.0043,-1.49,1.49)}
}
const active=(...k)=>k.some(v=>keys.has(v));
function updateCamera(dt){
 if(passengerBusy()){passengerCamera();return}
 let m=state.mode,qs=ship.quaternion;
 if(m===0){
 let d=orb.r*max(.86,mix(1.18,1.52,clamp(aspect-.49))/aspect);
 aim.copy(pan).add(V(-9,21,0)).applyQuaternion(qs);
 eye.set(sin(orb.a)*cos(orb.b)*d,sin(orb.b)*d,cos(orb.a)*cos(orb.b)*d).applyAxisAngle(vertical,state.yaw).add(aim);
 camera.fov=39;
 }else{
 if(m===3){
 let velocity=dt*(active('ShiftLeft','ShiftRight')?26:4.1);
 let fw=+active('KeyW')-active('KeyS'),lr=+active('KeyD')-active('KeyA'),ud=+active('KeyE')-active('KeyQ');
 let v=V(fw*cos(look.pitch),ud+fw*sin(look.pitch),lr).applyAxisAngle(vertical,look.yaw);
 free.addScaledVector(v,velocity);free.clampLength(0,540);eye.copy(free);
 }else if(m===2)eye.set(21.395,1.695,0);
 else eye.fromArray(deckStations[deckIndex]);
 aim.set(cos(look.yaw)*cos(look.pitch),sin(look.pitch),-sin(look.yaw)*cos(look.pitch)).add(eye);
 eye.applyQuaternion(qs);aim.applyQuaternion(qs);camera.fov=look.fov
 }
 camera.position.copy(eye);camera.up.copy(vertical);if(m!==0)camera.up.applyQuaternion(qs);camera.lookAt(aim)
}
function motion(dt){
 if(!crash)tickPassenger(dt);
 if(crash){runIncident(dt);return}
 let s=state,fly=s.mode!==3;
 let throttle=+active('ArrowUp')-active('ArrowDown')+(fly?(+active('KeyW')-active('KeyS')):0);
 let rudder=+active('ArrowLeft')-active('ArrowRight')+(fly?(+active('KeyA')-active('KeyD')):0);
 let elevator=+active('KeyR','Space')-active('KeyF','ControlLeft')+(fly?(+active('KeyE')-active('KeyQ')):0);
 s.target=clamp(s.target+dt*throttle*11,0,52);s.speed=damp(s.speed,s.target,1.45,dt);s.turn=damp(s.turn,clamp(rudder,-1,1),2.45,dt);
 s.lift=damp(s.lift,clamp(elevator,-1,1)*32,1.28,dt);
 s.yaw+=dt*s.turn*.194;s.x+=cos(s.yaw)*s.speed*dt;s.z-=sin(s.yaw)*s.speed*dt;s.distance+=s.speed*dt;
 let floorAlt=520;for(let d=-80;d<=308;d+=24){for(let a of [-28,0,28])floorAlt=max(floorAlt,terrainHeight(s.x+cos(s.yaw)*d+a*sin(s.yaw),s.z-sin(s.yaw)*d+a*cos(s.yaw))+196-abs(d)*.52)}
 s.alt=clamp(s.alt+s.lift*dt,floorAlt,5400);
 s.roll=damp(s.roll,-s.turn*.086,2.5,dt);s.pitch=damp(s.pitch,s.lift*.00251+.0014*(s.target-s.speed),1.9,dt);
 s.t+=dt;
 ship.rotation.set(s.roll+.008*sin(.44*s.t),s.yaw,s.pitch+.0042*sin(.53*s.t),'YXZ');
 for(let f of moves)f(s.t,dt);
 updateCamera(dt);updateSound()
}
let prevAlt=-1,prevSpeed=-1;
const readAltitude=$('#alt'),readSpeed=$('#speed'),headingScale=$('#scale'),bearingText=$('#bearing');
function display(){
 let s=state;
 if(s.hide)return;
 const altitude=round(s.alt),speed=round(s.speed*3.6);
 if(altitude!==prevAlt){readAltitude.textContent=altitude.toLocaleString('en-US');prevAlt=altitude}
 if(speed!==prevSpeed){readSpeed.textContent=speed;prevSpeed=speed}
 let d=((90-s.yaw/rad)%360+360)%360,can=headingScale;
 let id=round(d*10);if(lastTrack===id)return;lastTrack=id;
 let w=can.clientWidth,h=can.clientHeight;
 if(can.width!==2*w||can.height!==2*h){can.width=2*w;can.height=2*h}
 let c=can.getContext('2d');c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,w,h);
 bearingText.textContent=String(round(d)%360).padStart(3,'0')+'°';
 c.textAlign='center';c.textBaseline='middle';
 for(let a=floor((d-60)/5)*5;a<=d+60;a+=5){
 let x=w*.5+(a-d)*w/103,b=(a+360)%360,f=b%45===0;
 c.fillStyle=f?'#fff2d1':'#fff';c.globalAlpha=f?1:b%15===0?.91:.64;c.fillRect(x-.59,h-(f?14:b%15===0?12:8),f?1.55:1.08,f?10:b%15===0?8:4);
 if(b%15===0&&(w>245||b%30===0)){c.font=(f?'600 14px':'12px')+' Segoe UI, sans-serif';c.fillText(f?['N','NE','E','SE','S','SW','W','NW'][b/45]:b,x,h-23)}
 }
}
let audioCtx,master,engineNoise,windFilter;
function updateSound(){
 if(!master)return;
 let at=audioCtx.currentTime;
 master.gain.setTargetAtTime(!state.paused&&state.sound&&!D.hidden?Number($('#volumeSlider').value)*.006:0.0001,at,.11);
 engineNoise.frequency.setTargetAtTime(crash?max(0,41-crash.time*8):34+state.speed*.8,at,.2);windFilter.frequency.setTargetAtTime(260+state.speed*13+(state.mode===2?-180:0),at,.24)
}
async function sound(on){
 if(!audioCtx&&on){
 try{
 audioCtx=new (window.AudioContext||window.webkitAudioContext)();master=audioCtx.createGain();master.gain.value=0;master.connect(audioCtx.destination);
 let buf=audioCtx.createBuffer(1,audioCtx.sampleRate*3,audioCtx.sampleRate),a=buf.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=random()*2-1;
 let noise=audioCtx.createBufferSource();noise.buffer=buf;noise.loop=true;windFilter=audioCtx.createBiquadFilter();windFilter.type='lowpass';noise.connect(windFilter);windFilter.connect(master);noise.start();
 engineNoise=audioCtx.createOscillator();engineNoise.type='triangle';let g=audioCtx.createGain();g.gain.value=.16;engineNoise.connect(g);g.connect(master);engineNoise.start();
 let wob=audioCtx.createOscillator(),amp=audioCtx.createGain();wob.frequency.value=5.92;amp.gain.value=.055;wob.connect(amp);amp.connect(g.gain);wob.start()
 }catch{notify('Sound is unavailable in this browser.');return}
 }
 if(on)await audioCtx.resume();
 state.sound=on;$('#sound use').setAttribute('href',on?'#volume':'#mute');$('#sound').classList.toggle('on',on);$('#sound').setAttribute('aria-label',on?'Mute':'Unmute');updateSound()
}
function dialog(id){
 holdPassenger(!!id||D.hidden);state.paused=!!id;keys.clear();
 $('#overlay').hidden=!id;
 for(let s of ['help','options','resume'])$('#'+s).hidden=id!==s;
 if(id==='options')$('#clear').hidden=passengerBusy();
 if(id==='options')$('#rate').textContent=state.fps>0?'Current '+round(state.fps)+' fps':'Measuring…';
 if(id==='resume')$('#flightLog').textContent='Distance flown '+(state.distance/1000).toFixed(2)+' km   ·   '+round(state.alt).toLocaleString('en-US')+' m above sea level';
 if(id)$('#overlay .close').focus();else{D.activeElement?.blur();resetClock()}
 updateSound()
}
function hideUI(){if(passengerBusy())return;state.hide=!state.hide;$('#display').classList.toggle('clean',state.hide);dialog(null)}
function lighting(){
 shadowLight.color.set(0xffcf96);ambient.color.set(0xe1efff);rim.color.set(0xffecd3)
}
function bind(){
 initIncident();
 $('#eject').onclick=()=>ejectPassenger();
 $('#incident').onclick=()=>startIncident();$('#restart').onclick=restartFlight;$('#repeat').onclick=replayIncident;
 cams.forEach((b,i)=>b.onclick=()=>{controls(i);b.blur()});
 let drag=null;
 canvas.onpointerdown=e=>{
 if(e.pointerType!=='mouse'||state.paused)return;
 canvas.setPointerCapture(e.pointerId);
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey}
 };
 canvas.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId||state.paused)return;
 rotate(e.clientX-drag.x,e.clientY-drag.y,drag.pan);drag.x=e.clientX;drag.y=e.clientY
 };
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null};
 canvas.oncontextmenu=e=>e.preventDefault();canvas.onwheel=e=>{e.preventDefault();zoom(clamp(e.deltaY*(e.deltaMode===1?28:1),-130,130))};
 $('#pause').onclick=()=>dialog('resume');$('#guide').onclick=$('#how').onclick=()=>dialog('help');$('#settings').onclick=()=>dialog('options');$('#continue').onclick=$('.close').onclick=()=>dialog(null);
 $('#overlay').onclick=e=>{if(e.target===$('#overlay'))dialog(null)};
 $('#clear').onclick=$('#restore').onclick=hideUI;
 $('#reset').onclick=()=>{if(crash)stopIncident();resetPassenger();Object.assign(state,{x:12480,z:12480,alt:3360,yaw:0,speed:23,turn:0,roll:0,pitch:0,target:23,lift:0,distance:0,t:0,fog:0});state.mode=0;deckIndex=-1;controls(0);dialog(null)};
 $('#sound').onclick=()=>sound(!state.sound);$('#volumeSlider').oninput=()=>{if(!state.sound)sound(true);updateSound()};
 $('#full').onclick=async()=>{try{if(D.fullscreenElement)await D.exitFullscreen();else await D.documentElement.requestFullscreen()}catch{notify('For full screen, open the game in a separate tab and press F11.')}};
 addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey)return;
 let c=e.code;if(c==='Escape'||c==='KeyP'){if(!e.repeat)dialog(state.paused?null:'resume');return}
 if(state.paused)return;
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(c))e.preventDefault();
 if((c==='Enter'||c==='NumpadEnter')&&passengerBusy()){
 e.preventDefault();if(!e.repeat)ejectPassenger();return
 }
 if(passengerBusy()&&c!=='KeyM'&&c!=='KeyI'&&c!=='Slash')return;
 keys.add(c);if(e.repeat)return;
 if(c==='KeyX'){if(!crash)startIncident();else if(crash.hit)replayIncident();return}
 if(crash&&c==='Enter'){e.preventDefault();restartFlight();return}
 if(c==='KeyC')controls((state.mode+1)%4);if(/^Digit[1-4]$/.test(c))controls(Number(c.at(-1))-1);
 if(c==='Slash'||c==='KeyI')dialog('help');if(c==='KeyH')hideUI();if(c==='KeyM')sound(!state.sound)
 });
 addEventListener('keyup',e=>keys.delete(e.code));
 addEventListener('blur',()=>{keys.clear();drag=null});
 D.addEventListener('visibilitychange',()=>{holdPassenger(state.paused||D.hidden);resetClock();updateSound()});
 addEventListener('resize',()=>{size();if(state.paused&&!failed)environment()});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail('Your browser paused 3D rendering. Trying to restore the view…')});canvas.addEventListener('webglcontextrestored',()=>location.reload())
}
let lastTime=0,nextFrame=0,totalTime=0,frames=0,failed=false;
function resetClock(){
 lastTime=performance.now();nextFrame=lastTime+FRAME_MS;
 frames=0;totalTime=0
}
// Carry the fractional remainder across vblanks on 144/165/240 Hz displays.
// After a missed deadline, never run a burst of catch-up renders.
function due(now){
 if(now+.35<nextFrame)return false;
 nextFrame+=FRAME_MS;
 if(nextFrame<=now)nextFrame=now+FRAME_MS;
 return true
}
function fail(message){failed=true;$('#boot').hidden=false;$('#boot').style.opacity=1;$('.line').hidden=true;$('#progress').textContent=message}
function frame(now){
 if(failed)return;
 if(!state.paused&&!D.hidden&&due(now)){
 const elapsed=max(0,(now-lastTime)*.001);lastTime=now;
 motion(min(elapsed,.125));environment();display();
 frames++;totalTime+=elapsed;
 if(totalTime>=1){
 state.fps=frames/totalTime;totalTime=0;frames=0
 }
 }
 requestAnimationFrame(frame)
}
function waitFrame(){return new Promise(r=>requestAnimationFrame(r))}
async function boot(){
 try{
 hardware();await landscapes();materials();$('#progress').textContent='Assembling the airship';await waitFrame();
 envelope();deckBody();cabin(22,8,5.4,true);cabin(-20.6,10.2,6.25);
 if(typeof details==='function')details();
 if(typeof crew==='function')crew();airLife();person(6.58,3.96,1.16,'rowdy',3,0);
 lighting();size();bind();$('#progress').textContent='Climbing above the clouds';await waitFrame();motion(0);environment();display();
 if(failed)return;
 await waitFrame();$('#boot').style.opacity=0;setTimeout(()=>{if(!failed)$('#boot').hidden=true},450);
 resetClock();requestAnimationFrame(frame)
 }catch(e){console.error(e);fail('Could not start the flight. '+e.message)}
}
window.addEventListener('error',e=>{if(e.message)fail(e.message)});
function shade(p,x,z,wide,deep){
 M.occlusion??=basic(0x100905,{transparent:true,opacity:.67,depthWrite:false,map:paint(128,128,c=>{
 let g=c.createRadialGradient(64,64,4,64,64,64);g.addColorStop(0,'#fff');g.addColorStop(.5,'#ffffff80');g.addColorStop(1,'#ffffff00');c.fillStyle=g;c.fillRect(0,0,128,128)
 })});
 let o=mesh(p,geos.plane??=new T.PlaneGeometry(),M.occlusion,x,.026,z);o.rotation.x=-pi/2;o.scale.set(wide,deep,1);return o
}
function breakfast(p,x,z){
 let table=group(p,x,0,z);shade(table,0,0,3.42,1.82);
 cylinder(table,'dark',0,.724,0,.636,.083,46);ring(table,'gold',0,.735,0,.642,.012,1);
 cylinder(table,'plank',0,.778,0,.637,.026,46);
 cylinder(table,'navy',0,.39,0,.079,.66);cylinder(table,'bronze',0,.083,0,.326,.118,21,1,.102);
 for(let h of [.151,.609,.655])cylinder(table,'brass',0,h,0,.113,.029);
 for(let s of [1,-1]){
 let chair=group(table,s*.847,0,0);chair.rotation.y=s===1?pi:0;
 for(let t of [-1,1]){
 for(let k of [-1,1])rod(chair,'wood',[t*.235,.029,k*.202],[t*.192,.475,k*.17],.025);
 rod(chair,'wood',[-.17,.41,t*.195],[-.24,.932,t*.195],.029);
 rod(chair,'brass',[-.225,.214,t*.175],[.222,.214,t*.175],.014);
 }
 box(chair,'leather',0,.48,0,.443,.088,.449);box(chair,'wood',0,.424,0,.459,.052,.461);
 box(chair,'leather',-.216,.781,0,.083,.316,.395).rotation.z=.132;box(chair,'gold',-.245,.944,0,.062,.018,.435);
 cylinder(table,'ivory',s*.37,.802,0,.143,.019,32,1,.162);
 ring(table,'gold',s*.37,.815,0,.149,.004,1,32);
 for(let j=0;j<3;j++){ball(table,'cedar',s*.37,.83,j*.02-.02,.081,.023,.057);ball(table,j===2?'leaf':'tomato',s*(.401-j*.037),.853,.068,.028)}
 box(table,'ivory',s*.324,.795,s*.232,.197,.007,.078);
 for(let j of [-1,1]){
 box(table,'aluminium',s*.365,.81,j*.223,.19,.009,.014);
 ball(table,'aluminium',s*.275,.81,j*.223,.032,.007,.021)
 }
 let cup=group(table,.308*s,.806,-s*.154);
 cylinder(cup,'white',0,0,0,.086,.014);if((x<0&&s<0)||(x>0&&s>0)){cylinder(cup,'white',0,.054,0,.043,.091,20,1,.057);cylinder(cup,'dark',0,.101,0,.052,.003,20);ring(cup,'white',0,.055,.058,.029,.006,0,14)}
 }
 cylinder(table,'porcelain',0,.889,.24,.047,.2,14,1,.021);
 for(let j=0;j<6;j++){
 let a=j*2.4,end=[cos(a)*.09,1.12+.08*random(),.24+sin(a)*.09];
 rod(table,'leaf',[0,.95,.24],end,.0035);ball(table,j%2?'red':'ivory',...end,.038,.033,.034)
 }
 cylinder(table,'aluminium',.01,.894,-.168,.083,.19,18);ring(table,'dark',.1,.89,-.168,.058,.012,2,16);
 ball(table,'aluminium',.01,.993,-.168,.083,.033,.083);ball(table,'black',.01,1.026,-.168,.019)
}
function chest(p,x,z,s=1){
 let a=group(p,x,0,z);a.scale.setScalar(s);shade(a,0,0,1.64,1.24);
 box(a,'wood',0,.383,0,1.15,.711,.731);box(a,'cedar',0,.666,0,1.189,.132,.772);
 for(let i of [-1,1]){
 box(a,'leather',i*.394,.383,0,.081,.732,.79);box(a,'gold',i*.395,.566,.405,.116,.131,.012);
 for(let k of [-1,1]){
 box(a,'dark',i*.548,.386,k*.37,.059,.747,.055);
 for(let h of [.087,.686])box(a,'bronze',i*.548,h,k*.37,.093,.097,.079)
 }}
 box(a,'brass',0,.537,.412,.152,.143,.038);box(a,'dark',0,.521,.435,.03,.05,.008);
}
function consoleDials(){
 let p=group(hull,23.38,0,0);
 box(p,'wood',.21,.46,0,.81,.88,3.97);box(p,'dark',.21,.763,0,.92,.091,4.07);
 box(p,'navy',.03,.981,0,.341,.389,3.76);box(p,'brass',.01,1.177,0,.345,.037,3.8);
 for(let z of [-1.5,-1,-.5,0,.5,1,1.5]){
 let c=group(p,-.17,1.013,z);c.rotation.z=-.23;
 cylinder(c,'brass',0,0,0,.184,.121,32,0);
 cylinder(c,'ivory',-.064,0,0,.157,.015,32,0);
 let face=mesh(c,new T.CircleGeometry(.157,48),dialTexture(z),-.075,0,0);face.rotation.y=-pi/2;
 let stud=group(hull,23.115,1.035,z);stud.rotation.z=-.23;let hand=group(stud);
 box(hand,'red',0,.046,0,.01,.134,.011);ball(hand,'bronze',0,0,0,.022);
 moves.push(t=>{hand.rotation.x=[4.788*((2.66+state.speed*.2)/12-.5),4.788*(3.6*state.speed/200-.5),4.788*(state.alt/6000-.5),pi/2-state.yaw,4.788*state.lift/80,4.788*(state.target/52-.5),4.788*(state.speed/60-.5)][round(2*z)+3]+sin(t*3.63+z)*.008});
 }
 cylinder(p,'steel',-.49,.868,0,.07,.87,16,0);cylinder(p,'gold',-.77,.868,0,.151,.142,24,0);
 let wheel=group(hull,22.59,.868,0);
 ring(wheel,'wood',0,0,0,.438,.042,0,56);ring(wheel,'brass',0,0,0,.402,.012,0,56);
 for(let i=0;i<8;i++){
 let a=group(wheel);a.rotation.x=i*pi/4;cylinder(a,'bronze',0,.25,0,.022,.419);cylinder(a,'wood',0,.503,0,.034,.179,12);ball(a,'gold',0,.591,0,.038)
 }
 cylinder(wheel,'navy',0,0,0,.113,.16,20,0);
 batch(wheel);moves.push(t=>wheel.rotation.x=-state.turn*.83+sin(t*.27)*.023);
 for(let s of [-1,1]){
 let lever=group(p,-.287,.934,s*1.32);
 cylinder(lever,'bronze',0,0,0,.16,.189,18,2);
 for(let k of [-1,1]){rod(lever,'gold',[0,0,.056*k],[-.26,.214,.056*k],.015);ball(lever,k===1?'red':'black',-.264,.216,.056*k,.041)}
 }
 box(p,'plank',-2.18,.83,-2.12,2.55,.131,.827);box(p,'wood',-2.18,.436,-2.12,2.33,.813,.705);
 box(p,'ivory',-2.09,.904,-2.09,1.23,.008,.619);for(let i=0;i<9;i++)box(p,'bronze',-2.5+random()*.83,.911,-2.17+random()*.16,.17,.004,.013).rotation.y=random()*pi;
 for(let i=0;i<4;i++)box(p,i%2?'dark':'red',-2.901,.941+i*.06,-2.07,.28,.057,.37).rotation.y=random()*.2;
 batch(p)
}
function details(){
 M.leaf=standard(0x395834);M.tomato=standard(0xb94421);M.porcelain=standard(0x537c80,.21,.26);
 let p=group(hull);
 breakfast(p,-6.5,2.88);breakfast(p,4.72,-2.78);
 for(let [x,z]of [[1,3.86],[10,3.86],[-10,-3.94],[-1,-3.94],[-28,2.65],[28,-2.72]]){
 let b=group(p,x,0,z);shade(b,0,0,2.89,1.54);if(z<0)b.rotation.y=pi;
 for(let i of [-1,1]){
 for(let s of [1,-1])cylinder(b,'navy',i*.92,.27,s*.246,.034,.49,9);
 rod(b,'steel',[i*.92,.428,.28],[i*.92,1.033,.371],.034);
 box(b,'wood',i*.92,.717,.02,.072,.063,.627);cylinder(b,'steel',i*.92,.574,-.221,.022,.265,9)
 }
 for(let i=0;i<4;i++){box(b,'cedar',0,.495,(i-1.5)*.141,2.048,.055,.132);box(b,'wood',0,.624+i*.118,.299+i*.018,2.054,.109,.053)}
 }
 for(let a of [[-13,3.05,.88],[-13.64,2,.72],[-14.7,2,.92],[13.6,2.94,1.07],[15,2.68,.91],[-27.42,-1.58,1.12],[16.85,-3.42,.76],[-12.97,-2.52,.88]])chest(p,...a);
 for(let [x,z]of [[-11,4.71],[8.2,4.79],[-11,-4.74],[8.2,-4.75],[-26,-3.82],[22,4.57]]){
 let g=group(p,x,.769,z);ring(g,'red',0,0,0,.383,.093,2,32);
 for(let i=0;i<4;i++){
 let a=group(g);a.rotation.z=i*pi/2+.3;
 mesh(a,new T.TorusGeometry(.383,.098,8,5,.347),'ivory')
 }
 }
 for(let s of [-1,1]){
 for(let x of [-8.9,-1.89,7.9,15.9]){
 let g=group(p,x,0,s*4.18);
 cylinder(g,'navy',0,.313,0,.24,.578,14,1,.308);ring(g,'gold',0,.586,0,.307,.026,1,18);
 for(let i=0;i<23;i++){
 let a=i*2.4,len=.2+.32*random(),dx=cos(a),dz=sin(a);
 let o=ball(g,'leaf',dx*.172,.606+len*.419,dz*.172,.071,len*.691,.041);o.rotation.order='YXZ';o.rotation.set(0,-a,-random()*.98);
 if(i%5===0)ball(g,'ivory',dx*.171,.68+len*.962,dz*.171,.031)
 }
 }
 for(let j=0;j<3;j++){
 let z=s*(3.5+j*.1);ring(p,'rope',30,.122+j*.048,z,.495-j*.052,.041,1,24);
 }
 for(let x of [-26,-15.1,17.54,26.6]){
 let z=2.69*s;cylinder(p,'navy',x,.556,z,.2,1.071,12);cylinder(p,'brass',x,1.1,z,.236,.04);
 ball(p,'light',x,1.286,z,.154,.216,.154);cylinder(p,'bronze',x,1.496,z,.205,.109,14,1,.072)
 }
 }
 for(let x of [-15.04,17.94]){
 let g=group(p,x,0,0);box(g,'wood',0,1.157,0,.214,2.277,1.365);box(g,'navy',0,1.631,0,.257,.936,1.163);
 for(let z of [-.61,.61,0])box(g,'bronze',0,1.177,z,.282,2.28,.056);ball(g,'brass',.18,1.039,.148,.066)
 }
 for(let x of [-2.6,12]){
 let g=group(p,x,0,-3.2);
 box(g,'navy',0,.49,0,1.45,.924,.749);box(g,'gold',0,.966,0,1.5,.049,.761);
 for(let i=0;i<5;i++){box(g,'steel',0,.169*i+.128,.387,1.313,.142,.022);box(g,'brass',0,.169*i+.128,.404,.33,.022,.023)}
 for(let k of [-1,1]){cylinder(g,'steel',k*.36,1.178,0,.254,.383,21);ring(g,'gold',k*.36,1.36,0,.243,.036,1);cylinder(g,'black',k*.36,1.405,0,.061,.162)}
 }
 for(let x of [-31,32]){
 let g=group(p,x,0,0);shade(g,0,0,2.5,2.5);
 for(let [y,r,h,m]of [[.136,.812,.206,'navy'],[.319,.57,.208,'bronze'],[.589,.454,.511,'steel'],[.887,.641,.121,'bronze'],[.993,.53,.107,'gold']])cylinder(g,m,0,y,0,r,h,22);
 for(let i=0;i<6;i++)ring(g,'rope',0,.46+i*.064,0,.461,.037,1,30);
 }
 rod(p,'bronze',[-32,0,0],[-33.71,8.6,0],.099);ball(p,'gold',-33.72,8.62,0,.216);
 batch(p);consoleDials();
 let flagGeo=new T.PlaneGeometry(5.48,2.41,24,9);
 let flagMat=standard(0xffffff,.03,.73,{side:T.DoubleSide,map:paint(512,224,(c,w,h)=>{
 c.fillStyle='#1b3045';c.fillRect(0,0,w,h);c.fillStyle='#b08852';for(let y of [8,207])c.fillRect(0,y,w,9);
 insignia(c,256,112,1.21,'#f6dea2')
 })});let flag=mesh(hull,flagGeo,flagMat,-36.167,7.154,0),attr=flagGeo.attributes.position,original=attr.array.slice();
 moves.push(t=>{for(let i=0;i<attr.count;i++){let x=original[i*3],y=original[i*3+1],f=1-(x+2.74)/5.48;attr.setXYZ(i,x-y*.195,y-.44*f+.177*f*sin(t*3.52+x*1.7),f*(.39*sin(t*4.5+x*2.16+y*.68)+.14*sin(t*7.14+x*5.1)))}attr.needsUpdate=true;flagGeo.computeVertexNormals()})
}
function form(parent,m,sections,n=16){
 let pos=[],idx=[],uv=[];for(let j=0;j<sections.length;j++){
 let [y,a,b=a,x=0,z=0]=sections[j];
 for(let i=0;i<n;i++){
 let f=i/n*tau,k=j*n+i,l=j*n+(i+1)%n;
 pos.push(x+a*cos(f),y,z+b*sin(f));uv.push(i/n,j/sections.length);
 if(j)idx.push(k-n,k,l,l,l-n,k-n)
 }}
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return mesh(parent,g,m)
}
let uniformFabric;
function dress(g){
 if(!uniformFabric)uniformFabric=standard(0xffffff,.046,.77,{vertexColors:true});
 batch(g);
 let p=[],n=[],col=[],idx=[];
 for(let o of g.children){
 let base=p.length/3,a=o.geometry.attributes,ci=o.material.color;
 for(let i=0;i<a.position.count;i++){p.push(a.position.getX(i),a.position.getY(i),a.position.getZ(i));n.push(a.normal.getX(i),a.normal.getY(i),a.normal.getZ(i));col.push(ci.r,ci.g,ci.b)}
 for(let i of o.geometry.index.array)idx.push(base+i)
 }
 let b=new T.BufferGeometry();for(let [k,a]of [['position',p],['normal',n],['color',col]])b.setAttribute(k,new T.Float32BufferAttribute(a,3));b.setIndex(idx);g.clear();mesh(g,b,uniformFabric)
}
function face(parent,skin,hair,hat,style,civilian=false){
 let g=group(parent,0,.574,0);
 cylinder(g,skin,-.007,-.014,0,.061,.126,12);
 form(g,skin,[
 [.003,.002,.002,.057],[.014,.044,.042,.053],[.035,.066,.063,.032],[.062,.084,.074,.013],[.098,.092,.081,.004],[.124,.095,.081,.0],[.155,.096,.079,-.001],[.181,.084,.072,-.006],[.196,.061,.056,-.016],[.203,.008,.008,-.023]
 ],24);
 let lip=standard(0x88493b),brow=hair;
 for(let s of [-1,1]){
 ball(g,skin,-.004,.087,s*.081,.018,.033,.013);
 ball(g,lip,-.001,.085,s*.092,.009,.015,.004);
 let eye=group(g,.088,.109,.034*s);eye.rotation.y=-.39*s;
 ball(eye,'ivory',-.001,0,0,.005,.0046,.014);ball(eye,'dark',.0035,.0008,0,.003,.0043,.0047);
 ball(eye,skin,.001,.0065,0,.0041,.0037,.016);
 rod(eye,brow,[0,.013,-.014*s],[-.002,.016,.009*s],.0038);rod(eye,brow,[-.002,.016,.009*s],[-.007,.012,.021*s],.0026);
 ball(g,hair,-.013,.131,.076*s,.035,.037,.008)
 }
 form(g,skin,[[.065,.006,.008,.103],[.077,.014,.015,.103],[.085,.013,.01,.101],[.126,.006,.006,.093]],10);
 ball(g,lip,.095,.046,0,.004,.0045,.024);
 ball(g,hair,-.05,.144,0,.068,.073,.079);ball(g,hair,.002,.177,0,.095,style===2?.074:.041,.085);
 if(style===2||style===5){ball(g,hair,-.106,.093,0,.059,.05,.066);ball(g,hair,-.076,.105,0,.045,.079,.081)}
 if(style===0||style===3){ball(g,hair,.093,.057,0,.011,.0063,.032);if(style===3)ball(g,hair,.062,.019,0,.047,.022,.055)}
 if(civilian){
 let brim=group(g,-.012,.155,0);brim.rotation.x=-.18;brim.rotation.z=.092;
 form(brim,'dark',[[0,.158,.139],[.009,.162,.14],[.013,.106,.095],[.088,.092,.084],[.102,.081,.076],[.095,.004,.004]],40);
 form(brim,hat,[[.014,.109,.096],[.042,.103,.093]],32);
 ball(brim,'gold',-.008,.028,.098,.014,.011,.003);
 ball(brim,'dark',0,.002,0,.156,.005,.139);
 dress(brim);g.remove(brim);g.userData.fedora=brim;
 ball(g,skin,.11,.077,0,.014,.011,.014);
 for(let n of [-1,1]){ball(g,hair,.097,.057,.02*n,.012,.009,.024).rotation.x=.21*n;
 rod(g,hair,[.094,.119,.015*n],[.079,.128,.052*n],.0045,8)}
 }else if(style!==2){
 let cap=group(g,0,.167,0);cap.rotation.z=-.052;
 form(cap,hat,[[0,.099,.086],[.023,.105,.089],[.045,.124,.099,.004],[.064,.118,.094,.004],[.076,.06,.057],[.077,.001,.001]],24);
 form(cap,'black',[[-.005,.102,.086],[.018,.107,.091]],24);ball(cap,'black',.091,.002,0,.061,.008,.075);
 for(let h of [.002,.015]){let band=ring(cap,'brass',0,h,0,.105,.002,1,24);band.scale.y=.871}
 ball(cap,'gold',.112,.03,0,.007,.014,.012);
 }
 dress(g);
 if(civilian){
  g.add(g.userData.fedora);
  const mouth=group(g,.098,.041,0);
  ball(mouth,'dark',0,0,0,.005,.015,.025);
  ball(mouth,'ivory',.003,.008,0,.002,.004,.016);
  ball(mouth,lip,.001,-.011,0,.003,.004,.019);dress(mouth);
  g.userData.mouth=mouth
 }
 return g
}
function person(x,z,angle,role,style,phase){
 const civilian=role==='rowdy';
 const clothes=['#182b3e','#e0d2af','#79342a','#465652','#bca27e','#ecdfc4','#30475b'];
 let skin=standard([0xc68768,0xd6976d,0xdca47e,0xaa6a4d,0xe0a179,0xc98663,0xc58b67][style]);
 let hair=standard([0x392718,0x301e19,0x663621,0x382921,0x37231b,0x42251c,0x5c4535][style]);
 let coat=standard(civilian?'#963725':clothes[style]),trousers=standard([0x1e2834,0x33271e,0x3d2324,0x363d3c,0x3a3027,0x323238,0x1d2b3c][style]);
 let actor=group(hull,x,0,z);actor.rotation.y=angle;let seated=role==='eat'||role==='drink',walk=role==='walk'||role==='steward',captain=style===0,mechanic=role==='work';
 let height=seated?.554:.951;
 let root=group(actor,0,height,0),spine=group(root),torso=group(spine),head=face(spine,skin,hair,captain?'ivory':coat,style,civilian);
 let female=style===2||style===5;
 if(civilian){
  form(torso,trousers,[[-.119,.01,.062],[-.098,.079,.11],[-.058,.122,.174],[.008,.133,.181],[.105,.121,.163]],24);
  for(const n of [1,-1])ball(torso,trousers,-.037,.01,n*.084,.096,.108,.096)
 }
 form(torso,coat,[...(civilian?[[.073,.126,.166]]:[[-.094,.074,.149],[-.068,.13,.177],[.034,.129,.174]]),[.131,.121,.159],[.194,.115,.151],[.223,.123,.15],[.278,.128,.174],[.392,.145,.196,.008],[.472,.134,.214],[.508,.107,.213,-.006],[.526,.095,.181],[.558,.066,.099],[.559,.046,.046]],18);
 if(!seated&&female)form(torso,trousers,[[-.267,.184,.21],[-.09,.142,.194],[0,.126,.16]]);
 let belt=group(torso,0,.091,0);form(belt,'dark',[[-.023,.13,.17],[.016,.129,.169]]);box(belt,'gold',.131,0,0,.009,.031,.072);
 cylinder(torso,'ivory',0,.553,0,.077,.067,16);
 for(let s of [-1,1]){
 if(civilian)continue;
 let v=rod(torso,style===1||style===5?'navy':'ivory',[.084,.53,.058*s],[.142,.348,.003*s],.018);v.scale.x*=.46;
 rod(torso,coat,[.08,.537,.104*s],[.139,.303,.016*s],.022);

 box(torso,'dark',.012,.514,.153*s,.097,.027,.127);
 for(let f of [-1,0,1])box(torso,'gold',.018,.532,(.153+f*.027)*s,.092,.007,.011);
 for(let i=0;i<5;i++)ball(torso,'gold',.135+.014*sin((i+.05)*.76),.184+i*.055,.039*s,.0075);
 box(torso,coat,.126,.357,.11*s,.017,.074,.085).rotation.y=-s*.41;
 box(torso,coat,.133,.381,.11*s,.023,.028,.09).rotation.y=-s*.41;
 }
 if(role==='steward'){
 box(torso,'white',.116,.048,0,.046,.422,.315);ball(torso,'black',.101,.502,0,.034,.024,.064)
 }
 if(civilian){
 for(const [x,y] of [[.122,.142],[.117,.197],[.126,.252],[.136,.307],[.146,.362]])ball(torso,'brass',x,y,0,.009);
 // Fitted shirt front between two rolled lapels, a silk bow and pocket watch.
 ball(torso,'ivory',.129,.468,0,.03,.088,.075);
 const edge=standard(0x5e231c),velvet=standard(0x222831);
 for(let n of [-1,1]){
  const lapel=[[.068,.533,.107*n],[.119,.51,.096*n],[.139,.454,.068*n],[.154,.42,.036*n],[.154,.378,0]];
  wire(torso,coat,lapel,.024,18,12);
  wire(torso,edge,lapel.map(([x,y,z])=>[x+.02,y-.006,z+.008*n]),.003,18);
  rod(torso,'ivory',[.083,.546,.056*n],[.15,.482,.034*n],.019);
  ball(torso,velvet,.16,.507,.034*n,.018,.026,.032).rotation.x=-n*.27;
  box(torso,edge,.1,.247,.1*n,.022,.017,.094).rotation.y=-n*.61;
  box(torso,edge,.091,.132,.106*n,.019,.063,.015).rotation.y=-n*.59
 }
 ball(torso,velvet,.17,.507,0,.019,.021,.018);
 ring(torso,'brass',.091,.243,.13,.01,.0025,0,14);
 wire(torso,'brass',[[.091,.248,.13],[.127,.179,.093],[.137,.185,.047],[.127,.252,0]],.0025,18);
 }
 dress(torso);
 let legs=[],arms=[];
 for(let s of [-1,1]){
 let thigh=group(actor),shin=group(actor),foot=group(actor);
 form(thigh,trousers,[[-1.03,.067,.069],[-.92,.084,.074],[-.87,.076,.074],[-.71,.081,.078],[-.47,.097,.087],[-.16,.108,.091],[.04,.102,.087],[.14,.067,.074]],12);
 form(shin,trousers,[[-1.03,.073,.058],[-.95,.072,.061],[-.901,.083,.067],[-.85,.071,.057],[-.773,.078,.061],[-.692,.066,.056],[-.38,.079,.066,-.009],[-.21,.078,.068],[-.05,.071,.07],[.057,.072,.068]],12);
 ball(foot,'dark',.063,-.026,0,.145,.064,.063);box(foot,'black',.064,-.069,0,.255,.039,.121);ball(foot,'black',.168,-.043,0,.051,.043,.063);ball(foot,'dark',.013,.02,0,.081,.062,.062);
 if(civilian){
  ball(thigh,trousers,0,-.98,0,.078,.191,.072);
  ball(thigh,trousers,0,.015,0,.101,.207,.088);
  ball(shin,trousers,0,-.89,0,.077,.047,.067)
 }
 dress(thigh);dress(shin);dress(foot);legs.push([s,thigh,shin,foot]);
 let upper=group(spine),lower=group(spine),hand=group(spine);
 form(upper,civilian?'ivory':coat,[[-1.053,.057,.057],[-.93,.067,.061],[-.83,.062,.061],[-.607,.07,.067],[-.49,.067,.067],[-.164,.079,.072],[.041,.076,.071],[.159,.063,.054],[.23,.026,.024]],12);
 form(lower,civilian?'ivory':coat,[[-1.,.046,.041],[-.898,.051,.048],[-.754,.051,.051],[-.69,.047,.048],[-.57,.059,.053],[-.43,.055,.052],[-.22,.064,.058],[.02,.061,.056],[.128,.04,.042]],12);
 for(let y of [-.875,-.802])cylinder(lower,captain?'gold':'dark',0,y,0,.053,.037,12);
 cylinder(lower,'ivory',0,-1.008,0,.043,.075,12);
 ball(hand,skin,0,0,0,.043,.062,.035);
 for(let i=0;i<4;i++)ball(hand,skin,(i-1.5)*.017,-.036,s*.007,.011,.046-.004*abs(i-1.54),.017);
 ball(hand,skin,.033,.002,-s*.023,.021,.048,.018);
 if(s>0&&role==='drink'){
 cylinder(hand,'ivory',.042,.011,-.034,.041,.103,20,1,.058);
 cylinder(hand,'dark',.042,.065,-.034,.051,.002);ring(hand,'ivory',.042,.018,.025,.033,.006,0,15)
 }
 if(s>0&&role==='eat'){
 rod(hand,'aluminium',[-.047,-.016,.047],[.095,.034,-.095],.005);
 ball(hand,'aluminium',.099,.036,-.097,.031,.006,.018)
 }
 if(role==='watch'){
 cylinder(hand,'black',.023,.033,-.032*s,.037,.188,16,0,.047);cylinder(hand,'gold',.107,.033,-.032*s,.051,.023,16,0);cylinder(hand,'steel',.127,.033,-.032*s,.043,.015,16,0)
 }
 if(s===-1&&role==='steward'){
 cylinder(hand,'aluminium',.067,.061,0,.214,.027,20);
 for(let k of [-1,1]){cylinder(hand,'white',.078,.124,k*.092,.047,.095);cylinder(hand,'dark',.078,.172,k*.092,.04,.002)}
 }
 if(civilian){
  ball(upper,'ivory',0,-.999,0,.063,.196,.059);
  ball(upper,'ivory',0,.028,0,.078,.19,.075);
  for(const y of [-.745,-.694,-.651])ring(upper,'ivory',0,y,0,.067,.0036,1,17)
 }
 dress(upper);dress(lower);dress(hand);arms.push([s,upper,lower,hand])
 }
 const footShade=shade(actor,0,0,.95,.75);
 let turnTime=0,speed=0;
 const down=V(0,-1,0);
 function bone(g,A,B){
 g.position.copy(A);let v=B.clone().sub(A);g.scale.y=v.length();g.quaternion.setFromUnitVectors(down,v.normalize())
 }
 function solve(a,b,from,to,pole,len){
 let mid=from.clone().lerp(to,.5),v=to.clone().sub(from).normalize();
 let offset=pole.addScaledVector(v,-pole.dot(v)).normalize().multiplyScalar(sqrt(max(.00004,len**2-from.distanceToSquared(to)*.25)));
 mid.add(offset);bone(a,from,mid);bone(b,mid,to)
 }
 if(civilian){
 installPassenger({actor,root,spine,head,legs,arms,solve,footShade});return
 }
 moves.push((t,dt)=>{
 let k=t+phase;
 actor.visible=true;
 if(!actor.visible)return;
 let stride=0;
 if(walk){
 let len=role==='steward'?10.47:15.32,total=2*len+4,cycle=k%total;
 let f=cycle<len?cycle:cycle<len+2?len:cycle<2*len+2?2*len+2-cycle:0;
 speed=clamp(min(abs(cycle-len),abs(cycle-len-2),abs(cycle-2*len-2),cycle,total-cycle)*3);
 if(cycle>len&&cycle<len+2||cycle>len*2+2)speed=0;
 actor.position.x=x+f*1.13;actor.rotation.y=angle+pi*clamp((cycle-len)/2)+pi*clamp((cycle-len*2-2)/2);
 stride=k*5.78;
 }
 let act=pow(max(0,sin(k*(role==='drink'?.95:1.29))),1.65);
 root.position.y=height+(walk?.026*speed*abs(sin(stride)):0);
 spine.rotation.z=seated?-.13+.096*act:mechanic?-.36+.082*sin(2.1*k):walk?-.055+.014*sin(stride):.015*sin(k);
 spine.rotation.y=role==='watch'?.34*sin(k*.43):walk?.095*sin(stride)*speed:.053*sin(k*.74);
 head.rotation.y=role==='watch'?0:.213*sin(.81*k)+.148*sin(k*.38);
 head.rotation.z=seated?-.095+.164*act:mechanic?-.161+.121*sin(k):.074*sin(.96*k)+.022*sin(3*k);
 for(let [s,a,b,foot]of legs){
 let from=V(-.008,root.position.y,s*.096),to=V(seated?.42:s*.067,.114,s*(seated?.139:.121));
 if(walk){
 to.x=s*.307*sin(stride)*speed;
 to.y+=.15*speed*pow(max(0,s*cos(stride)),1.35);foot.rotation.z=-.19*speed*max(0,s*cos(stride+.69))
 }
 foot.position.copy(to);solve(a,b,from,to,V(1,0,s*.075),.434)
 }
 for(let [s,a,b,hand]of arms){
 let from=V(.008,.445,s*.201),to=V(.074,-.154,s*.246);
 if(walk)to.x=.051-s*.195*sin(stride)*speed;
 if(role==='steward'&&s<0)to.set(.379,.24,-.17);
 if(seated){
 to.set(.386,.361,s*.188);
 if(s>0){if(role==='drink'){to.set(mix(.432,.103,act),mix(.388,.55,act),mix(.189,.043,act));hand.rotation.z=act*.76}
 else{to.set(mix(.393,.064,act),mix(.346,.576,act),mix(.181,.104,act));hand.rotation.y=act*.16}}
 }
 if(role==='watch'){
  const react=passenger?.reaction||0;
  to.set(.226,.648,s*.073).lerp(V(.36,.245,s*.074),react);
  if(s===1){
   actor.rotation.y=angle+1.65*react;
   head.rotation.z+=react*(passenger?.phase==='throw'?clamp(.52-passenger.anim*.33,-.71,.16):.019)
  }
 }
 if(mechanic)to.set(.416+.062*sin(k*2+s),.25+.085*cos(k*2+s),s*.191);
 if(role==='read')to.set(.39,.05+.055*sin(k*1.6+s),s*.154);
 if(role==='rest')to.set(.421,.182,s*.175);
 solve(a,b,from,to,V(-.45,-1,s*.271),.309);hand.position.copy(to)
 }
 })
}
function crew(){
 person(-7.347,2.88,0,'eat',1,1.8);person(-5.653,2.88,pi,'drink',2,4.9);
 person(3.873,-2.78,0,'drink',6,3.3);person(5.567,-2.78,pi,'eat',4,.3);
 person(-10.23,-.86,0,'walk',0,3.27);person(-1.04,1.35,0,'steward',5,7.21);
 person(11.98,-2.424,pi/2,'work',3,.77);person(-2.56,-2.45,pi/2,'work',6,2.45);
 person(4.615,4.53,-pi/2,'watch',0,6.5);person(-4.38,-4.67,pi/2,'rest',5,4.8);
 person(20.98,-1.386,pi/2,'read',0,.74);person(29.12,-2.46,.83,'watch',6,1.3)
}
function dialTexture(z){
 const names=['RPM','SPEED','ALTITUDE','HEADING','CLIMB','THRUST','SPEED'];
 const units=['× 100','km/h','km','deg','m/s','%','m/s'];
 let j=round(2*z)+3,base=[12,200,6,360,80,100,60][j],dial=paint(384,384,(c,w,h)=>{
 let grad=c.createRadialGradient(179,187,58,190,192,194);grad.addColorStop(0,'#fcf6dd');grad.addColorStop(.84,'#d4c093');grad.addColorStop(1,'#715033');
 c.fillStyle=grad;c.fillRect(0,0,w,h);c.translate(192,192);
 c.strokeStyle='#443727';c.lineWidth=3;
 for(let r of [134,181]){c.beginPath();c.arc(0,0,r,0,tau);c.stroke()}
 c.fillStyle='#3e352e';c.textAlign='center';c.textBaseline='middle';c.font='bold 20px Georgia';c.fillText(names[j],0,55);c.font='18px Georgia';c.fillText(units[j],0,81);
 insignia(c,0,-58,.24,'#956530');
 for(let i=0;i<=(j===3?59:50);i++){
 let a=j===3?tau*i/60:mix(-2.394,2.394,i/50);c.fillStyle=i>44&&j!==3?'#99301a':'#332a23';c.save();c.rotate(a);
 if(i%5===0)c.fillRect(-2.9,-170,5.8,31);else c.fillRect(-1.48,-170,2.96,14);c.restore();
 if(i%5===0){
 let value=j===3?i*6:j===4?round((i/50-.5)*base):round(i*base/50*10)/10;
 c.font='bold '+(j===3?20:21)+'px Georgia';c.fillText(value,sin(a)*110,-cos(a)*110)
 }
 }
 });
 let mat=standard(0xffffff,.05,.45,{map:dial});return mat
}
function airLife(){
 let flare=paint(128,128,c=>{
 let g=c.createRadialGradient(64,64,1,64,64,63);
 for(let [n,col]of [[0,'#ffffef'],[.067,'#ffc658da'],[.24,'#ff99354c'],[.52,'#f2852a17'],[1,'#ff631900']])g.addColorStop(n,col);
 c.fillStyle=g;c.fillRect(0,0,128,128)
 });
 let lampMat=new T.SpriteMaterial({map:flare,transparent:true,blending:T.AdditiveBlending,opacity:.68,depthWrite:false});
 let lamp=(x,y,z,size)=>{
 let a=new T.Sprite(lampMat);hull.add(a);a.position.set(x,y,z);a.scale.set(size,size,1)
 };
 for(let s of [1,-1]){
 for(let x=-28;x<=30;x+=4.6)lamp(x,1.377,s*(halfWidth(x)-.184),1.55);
 for(let x of [-26,-15.1,17.54,26.6])lamp(x,1.288,s*2.69,1.79);
 for(let x of [-20,17])lamp(x+(x<0?5.91:5.11),3.65,s*10.8,3.28);
 }
 let id=group(hull);
 for(let s of [-1,1]){
 let emblem=standard(0xf4d38a,.38,.42,{transparent:true,depthWrite:false,map:paint(512,244,(c,w,h)=>insignia(c,w/2,h/2,1.68,'#ffedb3'))});
 let plate=mesh(id,new T.PlaneGeometry(9.8,4.8),emblem,-60,46.85,s*.61);if(s<0)plate.rotation.y=pi;
 for(let j=0;j<3;j++){
 let line=group(id,-45.95+j*1.05,29,s*R(-46+j*1.05));
 line.rotation.y=s*-.225;
 for(let k=0;k<3;k++)box(line,'gold',0,-.09+k*.08,s*.12,.43-j*.07,.036,.062)
 }
 }
 for(let x of [-24,-12,0,12,24]){
 for(let s of [-1,1]){
 let a=[x*1.103,8,s*7.68],b=[x*1.18,14,s*9.2];
 rod(id,'bronze',a,b,.112);rod(id,'navy',a,[x*1.103,8,0],.1);
 rod(id,'steel',a,[x*1.103,12.25,s*2.1],.061)
 }}
 batch(id);
 // A small flock wheels in the updraft, each wing following its own flight stroke.
 let flock=group(scene),seaBird=standard(0xe8e6d9,.04,.91,{side:T.DoubleSide}),tip=standard(0x262937,0,.77,{side:T.DoubleSide});
 for(let i=0;i<9;i++){
 let bird=group(flock);let fus=group(bird);
 ball(fus,'white',0,0,0,.428,.123,.126);ball(fus,'white',.329,.054,0,.156,.136,.115);
 cylinder(fus,'gold',.496,.042,0,.053,.201,7,0,.004);
 ball(fus,'black',.391,.089,.09,.018);ball(fus,'black',.391,.089,-.09,.018);
 plate(fus,'ivory',[[-.331,-.07],[-.643,-.179],[-.66,.179],[-.331,.07]],0,.025,0).rotation.x=pi/2;batch(fus);
 let wings=[];
 for(let s of [-1,1]){
 let wing=group(bird);wings.push(wing);
 let makeWing=(points,m)=>{
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));g.setIndex([0,1,2,2,3,0]);g.computeVertexNormals();mesh(wing,g,m)
 };
 makeWing([[.209,0,0],[.119,.15,.626*s],[-.211,.168,.626*s],[-.26,0,0]],seaBird);
 makeWing([[.119,.15,.626*s],[-.093,.134,1.07*s],[-.321,.113,1.12*s],[-.211,.168,.626*s]],seaBird);
 makeWing([[-.093,.134,1.07*s],[-.323,.096,1.384*s],[-.399,.07,1.328*s],[-.321,.113,1.12*s]],tip)
 }
 let phase=i*4.51,dist=162+i*7;
 moves.push(t=>{
 let a=t*.062+i*.049-.68;
 bird.position.set(cos(a)*dist-17-i*2,-21+sin(phase)*7+11*sin(t*.228+phase)+4*cos(a*2),sin(a)*dist+i*2);
 bird.rotation.order='YXZ';bird.rotation.y=-a-1.571;bird.rotation.x=-.18+.18*sin(t*.81+phase);
 let stroke=.61*sin(t*5.15+phase)*clamp(1.77*sin(t*.74+phase),0,1)+.118;
 wings[0].rotation.x=stroke;wings[1].rotation.x=-stroke
 })
 }
 moves.push((t)=>{flock.visible=!crash&&state.alt>1240&&state.fog<.28;lampMat.opacity=.45+.1*sin(t*1.14)})
}
