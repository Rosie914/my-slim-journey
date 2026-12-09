import assert from 'node:assert/strict';
import {test} from 'node:test';
import {quickCopyPortion,quickMealCalories,quickMealItems} from '../src/meal-quick-picks.mjs';
test('copy portions use unmodified original base',()=>{
 for(const n of ['0.5','1.5','2'])assert.deepEqual(quickCopyPortion(n),{mode:'multiple',factor:n});
 for(const n of ['1',undefined,null,'0','NaN','999'])assert.deepEqual(quickCopyPortion(n),{mode:'original'});
 const item={food_name:'測試餐點',calories:200,protein_g:null};const copied=quickMealItems([item]);assert.equal(copied[0].calories,200);assert.equal(copied[0].protein_g,null);assert.equal(quickMealCalories(copied),200);assert.equal(item.calories,200);
});
