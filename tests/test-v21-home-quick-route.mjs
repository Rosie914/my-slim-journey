import assert from 'node:assert/strict';
import {homeQuickMealType,canOpenHomeMeal,canOpenHomeActivity} from '../src/home-quick-route.mjs';
export function testHomeRoute(assert,api){
 const {homeQuickMealType,canOpenHomeMeal,canOpenHomeActivity}=api;
 for(const type of ['breakfast','lunch','dinner','snack','other'])assert.equal(homeQuickMealType(type),type);
 for(const type of [undefined,null,'','constructor','__proto__','早餐','future',{}])assert.equal(homeQuickMealType(type),'');
 const base={owner:'a',currentOwner:'a',tab:'meals',date:'2026-12-09',diaryDate:'2026-12-09'};
 assert.equal(canOpenHomeMeal(base),true);
 for(const changes of [{currentOwner:'b'},{tab:'home'},{diaryDate:'2026-12-08'},{date:'bad',diaryDate:'bad'},{owner:'',currentOwner:''},{owner:null,currentOwner:null}])assert.equal(canOpenHomeMeal({...base,...changes}),false);
 assert.equal(canOpenHomeActivity({...base,tab:'activity'}),true);
 assert.equal(canOpenHomeActivity({...base,tab:'activity',currentOwner:'b'}),false);
 assert.equal(canOpenHomeActivity(base),false);
}
testHomeRoute(assert,{homeQuickMealType,canOpenHomeMeal,canOpenHomeActivity});
console.log('PASS home shortcut route and account/date guards');
