import assert from 'node:assert/strict';
import * as api from '../src/meal-quick-picks.mjs';
export function testQuickMeals(assert,api){
 const {quickMealItems,previousSameMeal,quickCombos,quickMealCalories}=api;
 const item={food_name:'測試早餐',quantity:'1份',calories:200,protein_g:null,id:'private-id',user_id:'owner'};
 const meal=(date,type='breakfast',source='manual')=>({eaten_at:date,meal_type:type,source,meal_items:[item]});
 const rows=[meal('2026-12-09T00:00:00Z'),meal('2026-12-08T23:59:00Z'),meal('2026-12-08T00:00:00Z','breakfast','planned'),meal('2026-12-07T23:30:00Z','lunch'),meal('2026-12-07T23:00:00Z'),meal('2026-12-05T00:00:00Z')];
 const prior=previousSameMeal(rows,'breakfast','2026-12-09');
 assert.equal(prior.date,'2026-12-08');assert.equal(prior.items[0].calories,200);assert.equal(prior.items[0].protein_g,null);assert.equal(Object.hasOwn(prior.items[0],'id'),false);assert.equal(Object.hasOwn(prior.items[0],'user_id'),false);
 assert.equal(previousSameMeal(rows,'dinner','2026-12-09'),null);assert.equal(previousSameMeal(rows,'breakfast','2026-12-05'),null);
 assert.equal(previousSameMeal([meal('invalid')],'breakfast','2026-12-09'),null);
 assert.equal(quickMealItems([{food_name:''}]),null);assert.equal(quickMealItems([]),null);assert.equal(quickMealItems(Array(101).fill(item)),null);
 const combos=quickCombos([{name:'',items:[item]},...Array.from({length:6},(_,i)=>({name:'組合'+i,items:[item]}))]);
 assert.equal(combos.length,4);assert.equal(combos[0].index,1);assert.equal(combos[3].index,4);assert.equal(combos[0].items[0].protein_g,null);
 assert.equal(quickMealCalories([item,item]),400);assert.equal(quickMealCalories([{...item,calories:null}]),null);assert.equal(quickMealCalories([{...item,calories:-1}]),null);assert.equal(quickMealCalories([{...item,calories:0}]),0);
 assert.equal(rows[0].meal_items[0].id,'private-id');
}
testQuickMeals(assert,api);
console.log('PASS quick meal history, Taipei date boundaries, planned exclusion, safe copy and unknown nutrition');
