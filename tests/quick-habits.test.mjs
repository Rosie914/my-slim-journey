import test from 'node:test';
import assert from 'node:assert/strict';
import {mealIdeas,findCombos} from '../src/meal-prep.mjs';
import {workoutChoices,similarWorkout} from '../src/quick-entry.mjs';
import {readWorkoutFavorites,saveWorkoutFavorite,removeWorkoutFavorite} from '../src/workout-favorites.mjs';
import {durationFromParts} from '../src/duration-wheel.mjs';
const entry=(d,meal_type='lunch',quantity='1 碗')=>({meal_type,source:'manual',eaten_at:'2026-12-'+d+'T05:00:00Z',meal_items:[{food_name:'飯',quantity},{food_name:'蛋',quantity:'1 顆'}]});
test('meal suggestions follow the selected meal and retain latest actual portion',()=>{
 const history=[entry(15),entry(16,'lunch','半碗'),entry(16),entry(18,'dinner'),entry(19,'snack'),{...entry(17),source:'planned'}];
 const ideas=t=>mealIdeas(history,'2026-12-20','2026-12-20',t);
 assert.equal(ideas('breakfast').length,0);assert.equal(ideas('snack')[0].days,1);
 assert.equal(ideas('dinner')[0].days,1);assert.equal(ideas('lunch')[0].days,2);
 const last=ideas('lunch')[0].items[0];assert.equal(last.quantity,'半碗');
 last.quantity='2 碗';assert.equal(history[1].meal_items[0].quantity,'半碗');
});
test('do not look ahead on a backdated entry or rank older meals',()=>{
 const history=[entry(15),entry(18),{...entry(10),eaten_at:'2026-10-10T05:00:00Z'}];
 assert.equal(mealIdeas(history,'2026-12-15','2026-12-20','lunch').length,0);
 assert.equal(mealIdeas(history,'2026-12-18','2026-12-20','lunch')[0].days,1);
});
test('saved combos keep original index when searching by food or name',()=>{
 const c=[{name:'晚餐',items:[{food_name:'牛肉'}]},{name:'早餐',items:[{food_name:'拿鐵'}]}];
 assert.deepEqual(findCombos(c,'拿 鐵').map(m=>m.index),[1]);
 assert.deepEqual(findCombos(c,'餐').map(m=>m.index),[1,0]);
 assert.equal(findCombos(c,'蘋果').length,0);
});
test('quick workout names and durations exclude summary and previous energy',()=>{
 const rows=workoutChoices([{activity_type:'Apple 健康每日摘要'},{activity_type:'飛輪',duration_minutes:25,calories_burned:200}]);
 assert.deepEqual(rows.recent,[{name:'飛輪',minutes:25}]);assert(!rows.presets.some(x=>x.name==='飛輪'));
 assert.equal(durationFromParts(1,15),75);assert.equal(durationFromParts(0,0),1);
});
test('similar workout warns for minor differences or missing energy',()=>{
 const rows=[{activity_type:'健走',duration_minutes:30,calories_burned:130}];
 assert(similarWorkout(rows,{activity_type:'快走',duration_minutes:32}));
 assert(!similarWorkout(rows,{activity_type:'快走',duration_minutes:40}));
 assert(!similarWorkout(rows,{activity_type:'飛輪',duration_minutes:30}));
});
test('favorite workouts are isolated by account and editable',()=>{
 const d=new Map(),store={getItem:k=>d.get(k)??null,setItem:(k,v)=>d.set(k,v),removeItem:k=>d.delete(k)};
 const uid='ab456712-1111-4444-8888-123456789012';
 for(const minutes of [30,45])saveWorkoutFavorite(store,uid,{name:'瑜珈',minutes});
 assert.deepEqual(readWorkoutFavorites(store,uid),[{name:'瑜珈',minutes:45}]);
 assert.deepEqual(readWorkoutFavorites(store,uid.replace('ab','cd')),[]);
 removeWorkoutFavorite(store,uid,'瑜珈');assert.deepEqual(readWorkoutFavorites(store,uid),[]);
});
