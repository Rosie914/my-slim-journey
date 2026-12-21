import test from 'node:test';
import assert from 'node:assert/strict';
import {priorFoods,waitingMeals,lunchAfter,repeatedIndexes,carryEntry} from '../src/meal-carry.mjs';
import {repeatItem,repeatOverlap} from '../src/meal-repeat.mjs';
import {existingFoods} from '../src/day-copy.mjs';
const item=Object.freeze({food_name:'水餃',quantity:'6 顆',calories:300,protein_g:12,carbs_g:36,fat_g:12,nutrition_source:'ai_estimate',confidence:'low',sodium_mg:540,id:'old',owner:'test'});
const meal=Object.freeze({meal_items:[item],meal_type:'dinner',source:'ai_photo',photo_path:'private',notes:'old',eaten_at:'2026-12-31T15:59:59Z'});

test('lunch follows the selected dinner date in Taipei even when logging later',()=>{
 assert.equal(lunchAfter(meal,'2027-01-03'),'2027-01-01');
 assert.equal(lunchAfter({...meal,eaten_at:'2026-12-31T16:00:00Z'},'2027-01-03'),'2027-01-02');
 assert.equal(lunchAfter({...meal,eaten_at:'2028-02-28T10:00:00Z'},'2028-03-02'),'2028-02-29');
 assert.equal(lunchAfter({...meal,meal_type:'breakfast'},'2027-01-03'),'2027-01-04');
});
test('pick only final prior evening actual foods, excluding planned or out-of-range rows',()=>{
 const rows=[meal,{...meal,source:'planned'},{...meal,meal_type:'lunch'},{...meal,eaten_at:'invalid'},{...meal,eaten_at:'2026-12-31T16:00:00Z'},{...meal,eaten_at:'2026-12-30T15:59:59Z'},{...meal,meal_items:[null,{food_name:' '}]}];
 const foods=priorFoods(rows,'2027-01-01','dinner');
 assert.equal(foods.length,1);
 assert.deepEqual([foods[0].quantity,foods[0].confidence,foods[0].nutrition_source],['6 顆','low','ai_estimate']);
 assert.equal(priorFoods(rows,'2027-01-01','lunch').length,1);
 assert.equal(priorFoods(rows,'2027-01-04','dinner').length,0);
});
test('make a separate pending lunch without a photo, identifiers or notes',()=>{
 const foods=priorFoods([meal],'2027-01-01','dinner');
 const copy=carryEntry('lunch','2027-01-01',foods);
 assert.equal(copy.eaten_at,'2027-01-01T04:00:00.000Z');assert.equal(copy.meal_type,'lunch');
 assert.equal(copy.notes,null);assert.equal(copy.source,'planned');
 assert.ok(!('photo_path' in copy));assert.ok(!('id' in foods[0]));assert.ok(!('owner' in foods[0]));
 foods[0].quantity='3 顆';assert.equal(item.quantity,'6 顆');
});
test('portion multipliers preserve AI source, missing nutrition and distinct servings',()=>{
 const half=repeatItem(item,3),larger=repeatItem(item,9);
 assert.deepEqual([half.quantity,half.calories,half.protein_g,half.fiber_g,half.sodium_mg,half.confidence],['3 顆',150,6,null,270,'low']);
 assert.equal(larger.calories,450);assert.equal(item.calories,300);
 const split=repeatItem({...item,quantity:'1/3 碗'},1/6);
 assert.equal(split.quantity,'0.1667 碗');assert.equal(split.calories,150);
});
test('same-name dishes in separate dinner entries start with just one checked',()=>{
 const source=[meal,{...meal,meal_items:[{...item,food_name:'水 餃'},{food_name:'青菜'}]},meal];
 assert.deepEqual([...repeatedIndexes(priorFoods(source,'2027-01-01','dinner'))],[1,3]);
});
test('pending jobs warn only on the target day and in the same meal type',()=>{
 const pending={meal_type:'lunch',items:[item],source:'planned',eaten_at:'2026-12-31T16:00:00Z'};
 const rows=waitingMeals([{meals:[pending,{...pending,eaten_at:'2026-12-31T15:59:59Z'}]},{meals:[{...pending,eaten_at:'bad'}]}],'2027-01-01');
 assert.equal(rows.length,1);assert.equal(existingFoods(rows)('lunch','水 餃'),true);
 assert.equal(existingFoods(rows)('dinner','水餃'),false);
 assert.deepEqual(repeatOverlap(rows,[pending]),['水餃']);
 assert.deepEqual(waitingMeals([{meals:[pending]}],'2026-12-31'),[]);
});
