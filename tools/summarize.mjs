import {readFileSync} from 'node:fs'
const sections={A:r=>!r[7],FX:r=>r[7],full:()=>true,I:r=>r[1]>=120&&r[1]<216,II:r=>r[1]>=420&&r[1]<516}
const sum=a=>a.reduce((s,v)=>s+v,0)
const quant=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*p)-1]
const fmt=n=>Number(n.toFixed(3))
for(const file of process.argv.slice(2)){
 const data=JSON.parse(readFileSync(file))
 console.log(file,data.version)
 for(const [kind,all] of Object.entries(data.runs)){
 if(!all.length)continue
 const [warm,...runs]=all
 console.log(kind,'startup',fmt(warm.info.load),'first render',fmt(warm.rows[0][0]),'first shot',fmt(warm.rows.find(r=>r[1]>=120)?.[0]??0),'missed',runs.at(-1)?.missed,'buffers',[...new Set(all.flatMap(a=>a.rows.map(r=>r[9])))])
 if(!runs.length)continue
 for(const part of kind==='A'?['A','FX']:kind==='D'?['full']:['full','I','II']){
 const rows=runs.flatMap(a=>a.rows.filter(sections[part])),dt=rows.map(r=>r[0]),max=i=>Math.max(...rows.map(r=>r[i])),mean=i=>sum(rows.map(r=>r[i]))/rows.length
 console.log('| '+[kind+(part==='full'||part==='A'?'':' '+part),rows.length,fmt(1000*rows.length/sum(dt)),fmt(quant(dt,.5)),fmt(quant(dt,.95)),fmt(max(0)),dt.filter(v=>v>50).length,fmt(mean(2)),fmt(mean(3)),max(4),max(5),max(6),fmt(max(10))].join(' | ')+' |')
 }
 }
}
