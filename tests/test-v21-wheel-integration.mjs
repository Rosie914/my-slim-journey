import assert from 'node:assert/strict';
import {durationFromParts,mountDurationWheel} from '../src/duration-wheel.mjs';
export function verifyWheel(assert,durationFromParts,mountDurationWheel){
 const make=(max)=>{const attrs=new Map([['aria-valuemax',String(max)]]),events={};const rows=Array.from({length:max+1},()=>({selected:false,classList:{toggle(k,v){this.owner.selected=v}}}));for(const r of rows)r.classList.owner=r;
 return {scrollTop:0,firstElementChild:{getBoundingClientRect:()=>({height:32})},querySelectorAll:()=>rows,setAttribute:(k,v)=>attrs.set(k,v),getAttribute:k=>attrs.get(k),addEventListener:(k,f)=>events[k]=f,emit:(k,e)=>events[k](e),rows};};
 const h=make(24),m=make(59),field={value:'30'},panel={hidden:true},label={},done={},toggle={setAttribute(){},focus(){}};
 const refs={'[name="duration_minutes"]':field,'[data-duration-toggle]':toggle,'.msj-duration-panel':panel,'[data-duration-value]':label,'[data-wheel="hours"]':h,'[data-wheel="minutes"]':m,'[data-duration-done]':done};
 let busy=false;const w=mountDurationWheel({querySelector:s=>refs[s]},{isBusy:()=>busy});
 const roll=(el,v)=>{el.scrollTop=32*v;el.emit('scroll',{});};
 assert.equal(field.value,'30');assert.equal(panel.hidden,true);toggle.onclick();assert.equal(m.scrollTop,960);roll(m,0);assert.equal(field.value,'1');assert.equal(m.scrollTop,32);assert.equal(m.getAttribute('aria-valuenow'),'1');
 roll(h,24);assert.equal(field.value,'1440');assert.equal(m.scrollTop,0);roll(m,59);assert.equal(field.value,'1440');assert.equal(m.scrollTop,0);assert.equal(m.getAttribute('aria-valuenow'),'0');done.onclick();assert.equal(panel.hidden,true);
 w.set(165);assert.equal(label.textContent,'2 小時 45 分鐘');toggle.onclick();assert.equal(h.scrollTop,64);assert.equal(m.scrollTop,1440);
 m.emit('keydown',{key:'ArrowUp',preventDefault(){}});assert.equal(field.value,'166');busy=true;roll(m,10);assert.equal(field.value,'166');busy=false;w.set(30);assert.equal(panel.hidden,true);assert.equal(field.value,'30');
 assert.equal(durationFromParts(-1,20),30);assert.equal(durationFromParts(0,60),30);assert.equal(durationFromParts(1,1.5),30);
}
verifyWheel(assert,durationFromParts,mountDurationWheel);
console.log('PASS duration picker DOM fixture, boundary normalization, keyboard and reset');
