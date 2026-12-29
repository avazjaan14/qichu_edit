const fs=require("fs"),A=require("assert");const src=fs.readFileSync(require("path").join(__dirname,"../ext/host/host.jsx"),"utf8");
const load=g=>new Function(...Object.keys(g),src+"\nreturn QichuEditHost;")(...Object.values(g));
class File{constructor(p){this.fsName=p;this.exists=true}}
// After Effects
class CompItem{constructor(){this.time=2;this.duration=20;const s=this;this.layers={add:()=>s.l={hasAudio:true,startTime:0,property:()=>({property:n=>(A.equal(n,"ADBE Audio Levels"),s.lv={setValue(v){this.v=v}})})}}}}
class FootageItem{};class ImportOptions{}
const comp=new CompItem(),app={project:{activeItem:comp,numItems:0,importFile:()=>({})},beginUndoGroup(){},endUndoGroup(){}};
let H=load({app,File,CompItem,FootageItem,ImportOptions});const R=p=>JSON.parse(H.run("insertSound",Object.assign({path:"a.wav"},p)));
A(R({level:-6,fadeIn:1,fadeOut:2}).ok);A.deepEqual(comp.lv.v,[-6,-6]);
const ev=(t,o)=>new Function("time","inPoint","outPoint","thisComp","value","return eval("+JSON.stringify(comp.lv.expression)+")")(t,2,o,{duration:20},[-6,-6])[0];
const near=(a,b)=>A(Math.abs(a-b)<.05,a+" vs "+b);
near(ev(2,60),-86);near(ev(2.5,60),-12.02);near(ev(3,60),-6);near(ev(10,60),-6);near(ev(19,60),-12.02);near(ev(20,60),-86);   // longer than comp: fades at comp end
near(ev(9,10),-12.02);near(ev(8,10),-6);                                                                                // trimmed: follows
comp.lv=null;A(R({level:0,fadeIn:0,fadeOut:0}).ok);A.equal(comp.lv,null);console.log("AE ok");
// Premiere
function ppro(len,names){const keys={};const lvl={displayName:names[1],setValue(v){keys.fixed=v},setTimeVarying(){},addKey(t){keys[t.toFixed(2)]=null},setValueAtKey(t,v){A(t.toFixed(2) in keys);keys[t.toFixed(2)]=v}};
const col=a=>Object.assign(a,{numItems:a.length});const clip={start:{seconds:5},end:{seconds:5+len},inPoint:{seconds:0},components:col([{matchName:"Internal Channel Volume Stereo",displayName:"x",properties:col([])},{matchName:names[0],displayName:"?",properties:col([{displayName:"Bypass"},lvl])}])};
const tr={clips:col([]),overwriteClip(){this.clips=col([clip])}};const root={children:col([{type:1,getMediaPath:()=>"a.wav"}])};
return [load({app:{project:{activeSequence:{getPlayerPosition:()=>({seconds:5}),audioTracks:Object.assign([tr],{numTracks:1})},rootItem:root}},File}),keys]}
const P=(len,p,n=["Internal Volume Stereo","Level"])=>{const[h,k]=ppro(len,n);const r=JSON.parse(h.run("insertSound",Object.assign({path:"a.wav",duration:len},p)));A(r.ok,r.error);A(!/could not/.test(r.data),r.data);return k};
let k=P(10,{level:0,fadeIn:1,fadeOut:2});near(k["1.00"],.1778);A.equal(k["0.00"],0);near(k["8.00"],.1778);A.equal(k["10.00"],0);
near(P(10,{level:-6}).fixed,.0891);k=P(1,{level:0,fadeIn:1,fadeOut:2});A.deepEqual(Object.keys(k).sort(),["0.00","0.33","1.00"]);
near(P(10,{level:6},["Internal Volume Stereo","Уровень"]).fixed,.3548);console.log("Premiere ok");
