import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
const {window:w}=new JSDOM('<html><body><div id="app"></div></body></html>',{url:'https://qa.invalid/',pretendToBeVisual:true});
for (const prop of ['window','document','Event','CustomEvent','FormData','HTMLElement','localStorage','sessionStorage','MutationObserver','location','navigator'])Object.defineProperty(globalThis,prop,{configurable:true,value:w[prop]});
globalThis.requestAnimationFrame=w.requestAnimationFrame.bind(w);
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
w.HTMLElement.prototype.scrollIntoView=()=>{};
w.matchMedia=()=>({matches:false,addEventListener(){}});
globalThis.fetch=async()=>Response.json({foods:[]});
const {renderMealSuite,initMealSuite}=await import('./src/meal-suite.js');
const items=[['水餃','6 顆',300,12,36,12],['無糖拿鐵','1 杯',140,7,11,7],['烤地瓜','150 g',129,2.4,30.15,0.15]].map(([food_name,quantity,calories,protein_g,carbs_g,fat_g])=>({food_name,quantity,calories,protein_g,carbs_g,fat_g,nutrition_source:'manual',confidence:'medium',fiber_g:2}));
const meal={id:'1',meal_type:'breakfast',source:'manual',eaten_at:new Date().toISOString(),meal_items:items,notes:'original note',photo_path:'test/abc.jpg'};
let archived=false;
const db={auth:{getUser:async()=>({data:{user:{id:'test'}}})},from(name){
  let update=null;
  const p=new Proxy({update(x){update=x;return p},then(ok){
    if(update){meal.source=update.source;return Promise.resolve({data:{id:meal.id,source:meal.source}}).then(ok)}
    return Promise.resolve({data:name==='meals'&&!archived?[structuredClone(meal)]:[]}).then(ok)
  }},{get(t,k){return t[k]||(()=>p)}});return p},
  rpc:async (n,d)=>{
    if(n==='msj_bin_list')return {data:archived?[{token:'qa-token',foods:'水餃、無糖拿鐵、烤地瓜',eaten_at:meal.eaten_at,meal_type:meal.meal_type,planned:meal.source==='planned'}]:[]};
    if(n==='msj_bin_move'){
      if(d.p_action==='archive'&&!archived)archived=true;
      else if(d.p_action==='restore'&&archived)archived=false;else return {error:true};
      return {data:{token:'qa-token',id:meal.id,eaten_at:meal.eaten_at}};
    }
    w.saved=d;return {data:{ok:true}}
  },functions:{invoke:async()=>({data:{products:[{name:'測試吐司',unit:'g',servingAmount:100,nutrients:{calories:240,protein_g:8,carbs_g:43,fat_g:4}}]}})}};
const q=s=>w.document.querySelector(s);
const wait=()=>new Promise(r=>setTimeout(r,60));
const click=s=>{assert.ok(q(s),s);q(s).click()};
const fill=(s,val)=>{q(s).value=val;q(s).dispatchEvent(new w.Event('input',{bubbles:true}))};
q('#app').innerHTML=renderMealSuite();
initMealSuite(db,'test');
await wait();
w.scrollBy=()=>{};
const {mountDiaryQuickActions}=await import('./src/diary-quick-actions.js');
const {mountDiaryNutritionCharts}=await import('./src/diary-nutrition-charts.js');
mountDiaryQuickActions();mountDiaryNutritionCharts(db,'test');await wait();
const kcal=()=>parseInt(q('.diary-calorie-summary strong').textContent,10);
assert.equal(kcal(),569);
for(const expected of [0,569,0,569]){
 click('.diary-eaten-toggle');await wait();
 assert.equal(kcal(),expected);assert.equal(q('.diary-eaten-toggle').getAttribute('aria-pressed'),String(expected>0));assert.equal(!!q('.msj-meal-nutrition'),expected>0);
}
click('[data-meal-action="delete"]');await wait();assert.equal(kcal(),0);click('[data-undo-meal]');await wait();assert.equal(kcal(),569);
click('.diary-eaten-toggle');await wait();click('[data-meal-action="edit"]');click('.ms-remove');click('.edit-undo');click('.meal-edit [type=submit]');await wait();
assert.equal(w.saved.p_meal.items.length,3);assert.equal(w.saved.p_meal.source,'planned');assert.equal(w.saved.p_meal.photo_path,'test/abc.jpg');
click('[data-meal-action="delete"]');await wait();click('#diaryBin');await wait();click('[data-restore]');await wait();assert.equal(kcal(),0);assert.equal(q('.diary-eaten-toggle').getAttribute('aria-pressed'),'false');
click('.diary-eaten-toggle');await wait();assert.equal(kcal(),569);
click('#diaryAdd');await wait();click('[data-eaten-choice=no]');click('[data-result="personal:0"]');click('[data-preset="0.5"]');click('[data-remove-smart]');assert.equal(q('[data-undo-remove]').hidden,false);click('[data-undo-remove]');assert.equal(q('[data-calories]').textContent,'150 kcal');click('[data-save]');await wait();assert.equal(w.saved.p_meals[0].source,'planned');
console.log('PASS day totals, graphs, repeated toggle, undo, archive restore, photo, edit and planned save');

click('#diaryAdd');await wait();
click('[data-result="personal:0"]');
assert.equal(q('[data-amount]').value,'6');
click('[data-preset="0.5"]');assert.equal(q('[data-calories]').textContent,'150 kcal');
click('[data-preset="2"]');assert.equal(q('[data-calories]').textContent,'600 kcal');
fill('[data-amount]','');assert.equal(q('[data-save]').disabled,true);
fill('[data-amount]',8);click('[data-save]');await wait();
const a=w.saved.p_meals[0].items[0];assert.deepEqual([a.quantity,a.calories,a.fat_g,a.protein_g,a.carbs_g],['8 顆',400,16,16,48]);
click('#diaryAdd');await wait();fill('#msSmartQuery','水餃 3 顆');click('[data-result="suggest:0"]');assert.equal(q('[data-calories]').textContent,'150 kcal');
click('[data-remove-smart]');click('[data-manual]');fill('[data-n="food_name"]','烤地瓜');click('.meal-inline button');fill('[data-amount]',100);assert.equal(q('[data-calories]').textContent,'86 kcal');
click('[data-remove-smart]');fill('#msSmartQuery','白飯');click('[data-result="suggest:0"]');click('.meal-unit');
assert.equal(q('[data-amount]').value,'150');fill('[data-amount]',75);click('.meal-unit');assert.equal(q('[data-amount]').value,'0.5');
click('[data-remove-smart]');click('[data-manual]');click('.meal-basis-options button:nth-child(4)');fill('[data-n="food_name"]','新商品');fill('[data-n="calories"]',240);fill('[data-n="protein_g"]',10);fill('[data-n="carbs_g"]',30);fill('[data-n="fat_g"]',8);
fill('[data-amount]',0.5);assert.equal(q('[data-calories]').textContent,'120 kcal');
click('[data-remove-smart]');fill('#msSmartQuery','吐司');click('[data-search]');await wait();click('[data-result="remote:0"]');fill('[data-amount]',80);
assert.equal(q('[data-calories]').textContent,'192 kcal');assert.equal(q('#msSmartQuery').value,'');
click('#diaryClose');click('#diaryAdd');await wait();assert.equal(q('[data-amount]').value,'80');assert.equal(q('[data-calories]').textContent,'192 kcal');
click('#diaryClose');click('[data-meal-action="edit"]');
assert.equal(document.querySelectorAll('dialog input[type=time]').length,1);
click('[data-preset="0.5"]');click('[type=submit]');await wait();
assert.equal(w.saved.p_meal.items[0].calories,150);assert.equal(w.saved.p_meal.notes,meal.notes);assert.equal(w.saved.p_meal.eaten_at,meal.eaten_at);
console.log('PASS meal screen history, presets, manual, grams, catalog, drafts, edit, save');
click('[data-meal-action=edit]');
click('[data-add-item]');await wait();
fill('.edit-picker input','無糖拿鐵 半杯');
click('.edit-picker [data-result]');
const last='.meal-edit [data-items]>.ms-item:last-child ';
assert.equal(q(last+'[data-n=calories]').value,'70');
assert.equal(q(last+'[data-amount]').value,'0.5');
click(last+'[data-plus]');assert.equal(q(last+'[data-n=calories]').value,'140');
click(last+'.ms-remove');click('.edit-undo');
click('[data-add-item]');fill('.edit-picker input','自訂早餐');click('[data-write]');
assert.equal(q(last+'[data-n=food_name]').value,'自訂早餐');
click(last+'.ms-remove');click('[data-add-item]');fill('.edit-picker input','白飯');
click('[data-dismiss]');click('.meal-edit [type=submit]');await wait();
assert.equal(w.saved.p_meal.items.length,4);assert.equal(w.saved.p_meal.items.at(-1).food_name,'無糖拿鐵');
assert.equal(w.saved.p_meal.items.at(-1).calories,140);assert.equal(w.saved.p_meal.photo_path,meal.photo_path);
assert.equal(meal.meal_items.length,3);
console.log('PASS edit lookup, half cup, manual entry, plus, undo, cancellation and photo preservation');
const d0=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const d1=new Date(Date.parse(d0+'T00:00:00Z')+86400000).toISOString().slice(0,10);
let prompts=0;
globalThis.confirm=()=>{prompts++;return false};
click('[data-meal-action=copy]');click('[data-today]');
const prior=w.saved;click('.meal-repeat [type=submit]');await wait();
assert.equal(prompts,1);assert.equal(w.saved,prior);assert.equal(q('dialog').open,true);
click('[data-lunch]');assert.equal(q('[data-destination]').value,d1);
assert.equal(q('.repeat-head select').value,'lunch');assert.equal(q('[type=time]').value,'12:00');
click('[data-adjust]');click('[data-preset="0.5"]');
click('.repeat-food:nth-child(3) [data-pick]');
assert.match(q('[data-totals]').textContent,/279 kcal/);
click('.meal-repeat [type=submit]');await wait();
const c=w.saved.p_meals[0];
assert.deepEqual([c.meal_type,c.eaten_at,c.source,c.items.length,c.items[0].calories,c.items[0].quantity,c.notes],['lunch',d1+'T04:00:00.000Z','planned',2,150,'3 顆',null]);
assert.equal(meal.meal_items[0].calories,300);assert.equal(q('#mealDiary').dataset.msjSelectedDate,d1);
click('#diaryToday');await wait();
click('[data-meal-action=edit]');fill('[name=meal_date]',d1);click('.meal-edit [type=submit]');await wait();
assert.deepEqual([w.saved.p_meal.id,w.saved.p_meal.source,w.saved.p_meal.photo_path,w.saved.p_meal.notes],['1','planned',meal.photo_path,meal.notes]);
assert.equal(new Date(Date.parse(w.saved.p_meal.eaten_at)+28800000).toISOString().slice(0,10),d1);
console.log('PASS duplicate cancellation, partial copy, no mutation, Taipei midnight and date correction');
const {mountRepeat}=await import('./src/meal-repeat.mjs');
const demo=document.createElement('form');document.body.append(demo);
const fixture=mountRepeat(demo,[meal,{...meal,meal_type:'lunch'}],{esc:x=>x,date:d0,today:d0,tomorrow:d1,options:t=>'<option>'+t+'</option>',clock:()=>'09:00',sourceLabel:()=>''});
assert.equal(fixture.read().length,2);demo.querySelector('[data-group]').click();assert.equal(fixture.read().length,1);
demo.querySelector('[data-eaten-choice=no]').click();assert.equal(fixture.read()[0].source,'planned');
demo.querySelectorAll('[data-group]')[1].click();assert.equal(demo.querySelector('[type=submit]').disabled,true);
console.log('PASS batch copy selection and status');
w.close();
