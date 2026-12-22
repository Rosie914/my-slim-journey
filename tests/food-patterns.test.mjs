import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesForEstimate} from '../src/meal-compare.mjs';
import {mealPatterns,mealBreakdown} from '../src/meal-recall.mjs';

const rice={food_name:'白飯',quantity:'半碗',nutrition_source:'ai_estimate',calories:100,protein_g:2,carbs_g:22,fat_g:0};
const entry=(calories,recordDays,favorite=false)=>({recordDays,favorite,item:{...rice,calories,quantity:'1 碗',protein_g:4,carbs_g:48,nutrition_source:favorite?'favorite':'manual'}});
test('rank every compatible reference before limiting and project to the requested portion',()=>{
 const rows=[entry(202,1),entry(210,3),entry(220,4),entry(230,9),entry(240,0,true)];
 assert.deepEqual(matchesForEstimate(rice,rows).map(r=>r.item.calories),[120,115,110]);
});
test('duplicate nutrition retains the strongest matching history',()=>{
 const result=matchesForEstimate(rice,[entry(240,1),entry(240,8)]);
 assert.equal(result.length,1);assert.equal(result[0].days,8);
});
test('incompatible serving, different brand and AI history are excluded',()=>{
 const a=entry(210,8);a.item.quantity='1 杯';
 assert.deepEqual(matchesForEstimate(rice,[a,{...entry(240,8),brand:'ABC'},{item:rice}]),[]);
});
const row=(day,quantity,meal_type='lunch',source='manual')=>({eaten_at:'2026-12-'+day+'T16:30:00Z',source,meal_type,meal_items:[{...rice,quantity}]});
const top=rows=>mealPatterns(rows,'2026-12-02','2026-12-09').top[0];
test('split portions sum within a Taipei meal, planned and out-of-range items do not count',()=>{
 const rows=[row('01','半碗'),row('01','1/2 碗'),row('02','一碗'),row('04','一碗','lunch','planned'),row('08','一碗')];
 assert.deepEqual(top(rows),{name:'白飯',days:2,serving:{label:'午餐 · 1 碗',days:2}});
 assert.match(mealBreakdown(rows,'2026-12-02','2026-12-09',true),/午餐 · 1 碗/);
});
test('ties between meal slots do not imply a typical serving',()=>{
 assert.equal(top([row('01','半碗'),row('02','半碗'),row('03','半碗','dinner'),row('04','半碗','dinner')]).serving,undefined);
});
test('incomplete or mixed portions do not manufacture a repeated serving',()=>{
 for(const q of ['1 杯','少許',null])assert.equal(top([row('01','半碗'),row('02','半碗'),row('02',q)]).serving,undefined);
});
