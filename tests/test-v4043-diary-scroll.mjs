import assert from 'node:assert/strict';import {test} from 'node:test';import {existsSync} from 'node:fs';import {readFile} from 'node:fs/promises';
const root=existsSync(new URL('../web-source/src/diary-day-scroll.mjs',import.meta.url))?'../web-source/src/':'../src/';
const {createDiaryScrollGuard}=await import(root+'diary-day-scroll.mjs');
function fixture(){
 const listeners=new Map(),frames=[],timers=new Map(),scrolls=[];let next=0;
 const overview={style:{minHeight:''},isConnected:true,getBoundingClientRect:()=>({height:300})};
 const viewport={scrollX:0,scrollY:600,scrollTo:(...args)=>scrolls.push(args)};
 const events={addEventListener:(t,fn)=>{listeners.set(t,fn)},removeEventListener:(t,fn)=>{if(listeners.get(t)===fn)listeners.delete(t)}};
 const guard=createDiaryScrollGuard({overview,viewport,events,raf:fn=>frames.push(fn),setTimer:fn=>{timers.set(++next,fn);return next},clearTimer:id=>timers.delete(id)});
 return {guard,overview,viewport,scrolls,listeners,timers,frames,flush:async()=>{await Promise.resolve();while(frames.length)frames.shift()();}};
}
test('preserves scroll only when the user has not moved',async()=>{const a=fixture();a.guard.run(()=>Promise.resolve());assert.equal(a.overview.style.minHeight,'300px');await a.flush();assert.deepEqual(a.scrolls,[[0,600]]);assert.equal(a.listeners.size,0);const b=fixture();b.guard.run(()=>Promise.resolve());b.listeners.get('touchstart')();await b.flush();assert.deepEqual(b.scrolls,[]);assert.equal(b.timers.size,0);});
test('new gestures, detached pages and timeout release prior guard',async()=>{const c=fixture();let done;const first=new Promise(r=>done=r);c.guard.run(()=>first);c.viewport.scrollY=400;c.guard.run(()=>Promise.resolve());done();await c.flush();assert.deepEqual(c.scrolls,[[0,400]]);const d=fixture();d.guard.run(()=>new Promise(()=>{}));d.overview.isConnected=false;d.guard.cancel();assert.deepEqual(d.scrolls,[]);assert.equal(d.listeners.size,0);assert.equal(d.overview.style.minHeight,'');const e=fixture();e.guard.run(()=>new Promise(()=>{}));[...e.timers.values()][0]();assert.deepEqual(e.scrolls,[[0,600]]);assert.equal(e.listeners.size,0);});
test('both arrows and swipes use the same step handler',async()=>{const m=await readFile(new URL(root+'meal-suite.js',import.meta.url),'utf8'),c=await readFile(new URL(root+'diary-nutrition-charts.js',import.meta.url),'utf8');assert.match(m,/changeDay:stepDay/);assert.match(m,/addEventListener\('msj:diary-day-step'/);assert.match(c,/CustomEvent\('msj:diary-day-step'/);assert.doesNotMatch(c,/addEventListener\(['"]touch(?:start|end|move)/);});