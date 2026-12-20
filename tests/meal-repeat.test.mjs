import test from 'node:test';
import assert from 'node:assert/strict';
import {repeatItem,repeatOverlap} from '../src/meal-repeat.mjs';
const dumplings=Object.freeze({food_name:'水餃',id:'original',quantity:'6 顆',nutrition_source:'manual',calories:300,carbs_g:36,protein_g:12,fat_g:12,fiber_g:2,sodium_mg:600,serving_weight_g:180});
test('scaled copies have independent quantity, nutrition and identity',()=>{
 const scaled=repeatItem(dumplings,3);
 assert.deepEqual([scaled.quantity,scaled.calories,scaled.protein_g,scaled.carbs_g,scaled.fat_g,scaled.sodium_mg,scaled.serving_weight_g,scaled.sugar_g],['3 顆',150,6,18,6,300,90,null]);
 assert.ok(!('id' in scaled));
 assert.equal(repeatItem(dumplings,8).calories,400);
 assert.equal(dumplings.calories,300);
 assert.equal(repeatItem({...dumplings,quantity:'半碗'},1).calories,600);
 assert.equal(repeatItem({...dumplings,quantity:'150 g'},75).quantity,'75 g');
 assert.equal(repeatItem({...dumplings,quantity:'1/3 杯'},1/3).quantity,'1/3 杯');
});
test('invalid amounts never become a zero calorie entry',()=>{
 for(const n of [NaN,0,-1,Infinity,10001])assert.throws(()=>repeatItem(dumplings,n));
});
test('duplicate warning compares names only within a meal type, even for partial copies',()=>{
 const one={meal_type:'lunch',items:[dumplings]};
 const old=[{meal_type:'lunch',meal_items:[{food_name:'水 餃'},{food_name:'白飯'}]}];
 assert.deepEqual(repeatOverlap(old,[one]),['水餃']);
 assert.deepEqual(repeatOverlap(old,[{...one,meal_type:'dinner'}]),[]);
 assert.deepEqual(repeatOverlap([],[one,one]),['水餃']);
});
