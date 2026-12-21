import test from 'node:test';
import assert from 'node:assert/strict';
import {aiMealSample,aiMealPreview,bindMealPreview,mealBreakdown} from '../src/meal-recall.mjs';
import {portionChecks} from '../src/food-memory.mjs';
import {missingCore} from '../src/nutrition-review.mjs';

const item={food_name:'白飯',quantity:'1 碗',calories:200,protein_g:4,carbs_g:44,fat_g:0};
const meal=(date,hour,meal_type='lunch')=>({meal_type,eaten_at:date+'T'+hour+':00:00+08:00',source:'manual',meal_items:[item]});
test('Coach spreads examples across Taipei dates and meal types despite a busy last day',()=>{
 const days=Array.from({length:7},(_,i)=>'2026-12-'+(21-i));
 const rows=days.map(day=>meal(day,'08','breakfast'));
 rows.push(meal(days[3],'12'),meal(days[5],'18','dinner'));
 for(let i=10;i<=22;i++)rows.push(meal(days[0],i,'snack'));
 const copy=structuredClone(rows);
 const selected=aiMealSample(rows);
 assert.equal(selected.length,10);
 assert.deepEqual([...new Set(selected.map(r=>r.date))],days);
 assert.equal(new Set(selected.map(r=>r.mealType)).size,4);
 assert.deepEqual(rows,copy);
});
test('Coach samples exclude planned meals, empty items, personal notes, photo paths and identifiers',()=>{
 const m=meal('2026-12-21','20'),r={...m,id:'private',photo_path:'private',notes:'private'};
 r.meal_items=Array.from({length:8},()=>({...item,id:'private',food_name:'<b>晚餐</b>',protein_g:null}));
 const selected=aiMealSample([r,{...r,source:'planned'},{...m,meal_items:[]},{...m,eaten_at:'invalid'}]);
 assert.equal(selected.length,1);
 assert.equal(selected[0].items.length,6);
 assert.equal(selected[0].items[0].proteinG,null);
 assert.ok(!JSON.stringify(selected).includes('private'));
 assert.ok(aiMealPreview(selected).includes('&lt;b&gt;晚餐&lt;/b&gt;'));
});
test('only checked examples are sent and a missing preview defaults to no meal details',()=>{
 const rows=aiMealSample([meal('2026-12-21','12'),meal('2026-12-20','08')]);
 const inputs=[{checked:false},{checked:true}],toggle={},counter={};
 const panel={querySelectorAll:()=>inputs,querySelector:key=>key==='[data-sample-toggle]'?toggle:counter};
 const share=bindMealPreview({querySelector:()=>panel},rows);
 assert.deepEqual(share.selected(),[rows[1]]);
 toggle.onclick();assert.deepEqual(share.selected(),[]);
 toggle.onclick();assert.deepEqual(share.selected(),rows);
 share.lock(true);assert.ok(inputs.every(e=>e.disabled)&&toggle.disabled);
 assert.deepEqual(bindMealPreview({querySelector:()=>null},rows).selected(),[]);
});
test('portion correction requires an unambiguous food and compatible units',()=>{
 const check=text=>portionChecks(text,[item]).get(item)?.quantity;
 assert.equal(check('半碗白飯'),'0.5 碗');
 assert.equal(check('白飯兩口'),null);
 assert.equal(check('白飯半碗，兩人平分'),null);
 assert.equal(check('白飯1碗、白飯2碗'),undefined);
 assert.equal(check('白飯一碗'),undefined);
 assert.equal(portionChecks('半碗白飯',[item,{...item}]).size,0);
 assert.equal(item.calories,200);
});
test('a real zero is valid, incomplete meals remain discoverable from the diary and Coach',()=>{
 assert.deepEqual(missingCore({meal_items:[item]}),[]);
 const m={...meal('2026-12-21','06'),meal_items:[{...item,calories:' ',carbs_g:-1,protein_g:false}]};
 assert.deepEqual(missingCore(m),['calories','protein_g','carbs_g']);
 assert.equal(missingCore({meal_items:[]}).length,4);
 assert.match(mealBreakdown([m],'2026-12-21','2026-12-22',true),/data-review-missing/);
});
