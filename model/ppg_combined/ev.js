const fs=require('fs'),{ArraySource}=require('./ppg.cjs');let src=fs.readFileSync('/home/claude/m/pulse.js','utf8');
const light="if(a.length<150||a.filter(s=>s.r>60&&s.r>s.g*1.5).length<a.length*.8)";
eval(src+';globalThis.P=pulseCalc');eval(src.replace(light,'if(a.length<150)').replace('function pulseCalc','function pulseAny')+';globalThis.Q=pulseAny');
const med=v=>{const s=[...v].sort((a,b)=>a-b);return s.length?(s[(s.length-1)>>1]+s[s.length>>1])/2:null};
for(const n of ['dev','test','ub']){const S=JSON.parse(fs.readFileSync(`h_${n}.json`));
const out=S.map(s=>{const W=new ArraySource().run(s.a.map(p=>({t:p.t*1000,r:p.r,g:p.g,b:p.b})));const good=W.filter(w=>w.quality&&w.quality.good&&w.heartRate>0),any=W.filter(w=>w.heartRate>0);
const r=(n=='ub'?Q:P)(s.a);return{ref:s.ref,model:s.model,conf:s.conf,lib:med(good.map(w=>w.heartRate)),libAny:med(any.map(w=>w.heartRate)),goodFrac:W.length?good.length/W.length:0,snr:med(W.map(w=>w.snr_dB).filter(Number.isFinite))||0,reader:r.err?null:r.bpm,used:r.err?0:r.used/r.of}});
fs.writeFileSync(`e_${n}.json`,JSON.stringify(out));console.log(n,out.length,'library gave a good reading for',out.filter(o=>o.lib!==null).length,'| any reading',out.filter(o=>o.libAny!==null).length)}
