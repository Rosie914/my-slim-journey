import assert from 'node:assert/strict';
import test from 'node:test';
import {distribute,breakfastIdeas} from '../src/meal-prep.mjs';
const pot=Object.freeze({food_name:'水餃',quantity:'12 顆',calories:600,protein_g:24,carbs_g:72,fat_g:24,serving_weight_g:300,fiber_g:null,sodium_mg:900});
const drink=Object.freeze({food_name:'拿鐵',quantity:'1 杯',calories:140,protein_g:7});
test('1:2:1 splits nutrients and portions while private drink stays intact',()=>{
 const {current,lunch,rest}=distribute([pot,drink],[true,false],[1,2,1]);
 assert.deepEqual(current[1],drink);
 assert.deepEqual(lunch,[current[0]]);
 assert.equal(rest[0].quantity,'6 顆');
 assert.equal(lunch[0].quantity,'3 顆');
 assert.equal(lunch[0].calories,150);
 assert.equal(lunch[0].protein_g,6);
 assert.equal(lunch[0].fiber_g,null);
 for(const k of ['carbs_g','fat_g','calories','sodium_mg','serving_weight_g'])assert.equal(current[0][k]+rest[0][k]+lunch[0][k],pot[k]);
});
test('half shares, no lunch, no companion and no checked food',()=>{
 assert.equal(distribute([pot],[true],[.5,1,.5]).lunch[0].quantity,'3 顆');
 assert.deepEqual(distribute([pot],[true],[1,1,0]).lunch,[]);
 assert.deepEqual(distribute([pot],[true],[1,0,1]).rest,[]);
 assert.deepEqual(distribute([pot],[false],[1,1,1]).current,[pot]);
 assert.deepEqual(distribute([pot],[false],[1,1,1]).lunch,[]);
 for(const weights of [[0,1,1],[1,NaN,1],[1,-1,1],[1,0,Infinity]])assert.throws(()=>distribute([pot],[true],weights));
});
const breakfast=(date,items,source='manual',meal_type='breakfast')=>({meal_type,eaten_at:date+'T00:00:00Z',meal_items:items,source});
test('combination frequency counts distinct days and uses latest complete meal',()=>{
 const last={...pot,quantity:'6 顆',calories:300,id:'ignored'};
 const history=[breakfast('2026-12-16',[pot,drink]),breakfast('2026-12-19',[drink,last]),breakfast('2026-12-16',[drink,pot]),breakfast('2026-12-17',[pot,drink],'planned'),breakfast('2026-12-20',[pot,drink]),breakfast('2026-11-21',[pot,drink]),breakfast('2026-12-14',[pot,drink],'manual','lunch')];
 const result=breakfastIdeas(history,'2026-12-22','2026-12-20');
 assert.equal(result.length,1);assert.equal(result[0].days,2);assert.equal(result[0].items[1].quantity,'6 顆');assert.ok(!('id' in result[0].items[1]));
 assert.deepEqual(breakfastIdeas(history.filter(m=>m.eaten_at.startsWith('2026-12')),'2026-12-16','2026-12-20'),[]);
});
test('Taipei midnight and single food breakfast require two actual days',()=>{
 const meal={...breakfast('2026-12-16',[drink]),eaten_at:'2026-12-16T16:01:00Z'};
 assert.deepEqual(breakfastIdeas([meal,meal],'2026-12-20','2026-12-20'),[]);
 assert.equal(breakfastIdeas([meal,breakfast('2026-12-16',[drink])],'2026-12-20','2026-12-20')[0].days,2);
});
