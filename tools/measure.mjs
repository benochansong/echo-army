import {preview} from 'vite'
import {chromium} from '@playwright/test'
import {mkdirSync,writeFileSync} from 'node:fs'
const tag=process.argv[2]||'local'
mkdirSync('.tmp',{recursive:true})
const server=await preview({build:{outDir:'.tmp/measure'},preview:{host:'127.0.0.1',port:5357,strictPort:true}})
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']})
try{
const data={version:browser.version(),runs:{}}
for(const kind of (process.argv[3]||'ABCD')){
 const p=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
 p.on('pageerror',e=>console.error(e.message))
 await p.goto('http://127.0.0.1:5357/')
 await p.waitForFunction(()=>!!window.measure)
 data.runs[kind]=[]
 for(let i=0;i<4;i++){
 const a=await p.evaluate(k=>window.measure(k),kind)
 console.log(kind,i,a.t,a.win,a.rows.length,a.info.gpu)
 if(kind==='A'?a.t!==468:kind==='D'?a.win!==4:a.t!==708)throw Error('scene failed')
 data.runs[kind].push(a)
 writeFileSync('.tmp/'+tag+'.json',JSON.stringify(data))
 }
 await p.close()
}
}finally{await browser.close();server.httpServer.close()}
