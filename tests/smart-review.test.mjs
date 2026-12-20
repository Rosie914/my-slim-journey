import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchesForEstimate,repeatedEstimates} from '../src/meal-compare.mjs';
import {coachWeek,sourceReview} from '../src/coach-week.mjs';
import {lastWorkout,stepMinutes,workoutDrafts} from '../src/workout-draft.mjs';

const ref={food_name:'水餃',quantity:'6 顆',calories:300,protein_g:12,carbs_g:36,fat_g:12,fiber_g:2,nutrition_source:'manual'};
const ai={...ref,quantity:'三顆',calories:180,confidence:'low',nutrition_source:'ai_estimate'};
const match=(changes={},target=ai)=>matchesForEstimate(target,[{item:{...ref,...changes}}]);

test('reference scales the basis once and leaves the selected half-portion to the form',()=>{
 const before=JSON.stringify([ref,ai]);
 const [choice]=matchesForEstimate(ai,[{item:ref}],{mode:'count','base-count':'3','eat-count':'1.5',unit:'顆'});
 assert.deepEqual(choice.item,{...ref,quantity:'三顆',calories:150,protein_g:6,carbs_g:18,fat_g:6,fiber_g:1,sodium_mg:null,sugar_g:null,serving_weight_g:null,confidence:'medium'});
 assert.equal(JSON.stringify([ref,ai]),before);
 assert.equal(match({quantity:'1 杯'},{...ai,quantity:'半杯'})[0].item.calories,150);
 assert.equal(match({quantity:'100 毫升'},{...ai,quantity:'0.2 L'})[0].item.calories,600);
});
test('reject mismatched names, brands, units, missing nutrition and unreliable sources',()=>{
 for(const bad of [{food_name:'煎水餃'},{quantity:'6 個'},{quantity:'0 顆'},{quantity:'100 克'},{calories:' '},{protein_g:null},{confidence:'low'},{nutrition_source:'ai_estimate'},{nutrition_source:null},{calories:9999}])assert.deepEqual(match(bad),[]);
 assert.deepEqual(match({},ref),[]);
 assert.deepEqual(matchesForEstimate(ai,[{item:ref,brand:'甲'}]),[]);
 assert.equal(matchesForEstimate({...ai,food_name:'甲 水餃'},[{item:ref,brand:'甲'}]).length,1);
 for(const control of [{unit:'克','base-count':'3'},{unit:'顆','base-count':'4'}])assert.deepEqual(matchesForEstimate(ai,[{item:ref}],{...control,mode:'count'}),[]);
});
test('equivalent matches collapse and repeated AI names are flagged without merging items',()=>{
 const options=matchesForEstimate(ai,[{item:{...ref,nutrition_source:'favorite'}},{item:ref},{item:{...ref,calories:315}}]);
 assert.equal(options.length,2);assert.equal(options[0].item.nutrition_source,'favorite');
 assert.deepEqual(repeatedEstimates([ref,ref]),[]);
 assert.deepEqual(repeatedEstimates([ai,{...ref,food_name:'水 餃'},ref]),['水餃 × 3']);
});
const meal=(eaten_at,items,source='manual')=>({eaten_at,meal_items:items,source});
test('Coach uses independent complete days, includes true zero and excludes planned, today and Taipei boundary',()=>{
 const week=coachWeek([
   meal('2026-12-13T15:59:59Z',[ref]),meal('2026-12-13T16:00:00Z',[ref]),
   meal('2026-12-14T09:40:00Z',[ref]),meal('2026-12-15T00:00:00Z',[{...ref,protein_g:null}]),
   meal('2026-12-16T00:00:00Z',[{...ref,calories:null}]),
   meal('2026-12-17T00:00:00Z',[{...ref,calories:0,protein_g:0}]),
   meal('2026-12-18T00:00:00Z',[ref],'planned'),meal('2026-12-19T00:00:00Z',[]),
   meal('2026-12-20T16:00:00Z',[ref]),meal('bad',[ref])
 ],'2026-12-21');
 assert.equal(week.mealDays,5);
 assert.deepEqual(week.summary.calories,{days:3,average:300,sum:900});
 assert.deepEqual(week.summary.protein,{days:3,average:12,sum:36});
 assert.deepEqual(week.sources.protein,[{name:'水餃',total:36,days:2,latest:'2026-12-16'}]);
 assert.equal(week.sources.calories[0].latest,'2026-12-15');
});
test('Coach escapes food names and hides empty rankings',()=>{
 const week=coachWeek([meal('2026-12-19T21:00:00Z',[{...ref,food_name:'<b>早餐</b>'}])],'2026-12-21');
 const markup=sourceReview(week);
 assert.match(markup,/&lt;b&gt;早餐/);assert.doesNotMatch(markup,/<b>早餐/);
 assert.match(markup,/data-source-day="2026-12-20"/);
 assert.equal(sourceReview(coachWeek([],'2026-12-21')),'');
});
test('repeat workout uses the latest eligible session, never carries energy, steps or notes',()=>{
 const r={activity_type:'飛輪',duration_minutes:35,calories_burned:120,notes:'test',steps:15,logged_at:'2026-12-14T16:00:00Z'};
 const records=[{...r,logged_at:'2026-12-15T16:00:00Z'},r,{...r,logged_at:'2026-12-14T03:00:00Z',duration_minutes:26},{...r,logged_at:'2026-12-15T10:00:00Z',activity_type:'Apple 健康每日摘要'}];
 assert.deepEqual(lastWorkout(records,'2026-12-15'),{name:'飛輪',minutes:35,date:'2026-12-15'});
 assert.equal(lastWorkout(records,'2026-12-13'),null);
 assert.equal(lastWorkout([{...r,duration_minutes:null}],'2026-12-16'),null);
 assert.deepEqual([stepMinutes(1439,5),stepMinutes('3',-5),stepMinutes(35,5)],[1440,1,40]);
});
test('workout drafts isolate days and preserve new entries while editing',()=>{
 const fields={};for(const name of ['notes','duration_minutes','calories_burned','steps','logged_at','activity_type'])fields[name]={value:''};
 const summary={open:false},toggle={before(){},after(){}};
 const form={elements:fields,dataset:{},querySelector:s=>s==='.workout-details'?summary:toggle,reset:()=>{for(const field of Object.values(fields))field.value='';summary.open=false}};
 const wheel={commit(){},close(){},set(n){fields.duration_minutes.value=String(n)}};
 const previous=globalThis.document;
 try{
   globalThis.document={createElement:()=>({dataset:{},setAttribute(){}})};
   const drafts=workoutDrafts(form,{open:true},wheel,{},()=>false);
   drafts.reset('a');fields.activity_type.value='飛輪';fields.notes.value='短程';summary.open=true;wheel.set(45);
   drafts.remember('a');drafts.restore('b');assert.equal(fields.notes.value,'');assert.equal(fields.duration_minutes.value,'30');
   drafts.remember('b');assert.equal(drafts.has('b'),false);
   drafts.restore('a');assert.equal(fields.notes.value,'短程');assert.equal(fields.duration_minutes.value,'45');assert.equal(summary.open,true);
   form.dataset.editId='10';fields.notes.value='編輯';drafts.remember('a');drafts.restore('a');assert.equal(fields.notes.value,'短程');
   drafts.drop('a');assert.equal(drafts.restore('a'),false);assert.equal(drafts.changed(),false);
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
