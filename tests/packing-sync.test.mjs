import test from 'node:test';
import assert from 'node:assert/strict';
import {distribute,readRatio,rememberRatio} from '../src/meal-prep.mjs';
import {activityStatus,healthPanel,syncLabel,refreshSyncStamp} from '../src/journey-review.mjs';
import {summarizeDay} from '../src/activity-dedupe.js';
import {waitingMeals,lunchAfter} from '../src/meal-carry.mjs';
import {repeatOverlap} from '../src/meal-repeat.mjs';

const items=[
  {food_name:'水餃',quantity:'12 顆',calories:600,protein_g:24,fiber_g:null},
  {food_name:'湯',quantity:'3 碗',calories:180,protein_g:12},
  {food_name:'拿鐵',quantity:'1 杯',calories:120,protein_g:4}
];
test('pack selected dishes, redistribute dinner-only food, leave personal portions intact',()=>{
 const original=structuredClone(items);
 const {current,rest,lunch}=distribute(items,[true,true,false],[1,2,1],[true,false,true]);
 assert.deepEqual(current.map(x=>x.quantity),['3 顆','1 碗','1 杯']);
 assert.deepEqual(rest.map(x=>x.quantity),['6 顆','2 碗']);
 assert.deepEqual(lunch.map(x=>x.quantity),['3 顆']);
 assert.equal(lunch[0].protein_g,6);
 assert.equal(lunch[0].fiber_g,null);
 assert.equal([...current,...rest,...lunch].reduce((sum,x)=>sum+x.calories,0),900);
 assert.deepEqual(items,original);
});
test('disabling all lunch items never makes a second meal or drops food',()=>{
 const {current,lunch,rest}=distribute(items,[true,true,true],[1,0,2],[false,false,false]);
 assert.deepEqual(current,items);
 assert.deepEqual([lunch,rest],[[],[]]);
 assert.deepEqual(distribute(items,[true,true,true],[1,1,0]).lunch,[]);
 assert.throws(()=>distribute(items,[true,true,true],[1,1,1],[true]));
 assert.throws(()=>distribute(items,[true,true,true],[0,1,1]));
});
test('last ratio is device and account specific, optional and bounded',()=>{
 const prev=globalThis.localStorage;
 try{
  const data=new Map();
  globalThis.localStorage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  rememberRatio('alice',[1,1.5,1]);rememberRatio('alice',[0,1,1]);
  assert.deepEqual(readRatio('alice'),[1,1.5,1]);
  assert.equal(readRatio('bob'),null);
  assert.deepEqual([...data.values()],['[1,1.5,1]']);
  globalThis.localStorage={getItem(){throw Error('unavailable')}};
  assert.equal(readRatio('alice'),null);
 }finally{globalThis.localStorage=prev;}
});
test('overlap check includes offline lunch across a Taipei year boundary',()=>{
 const target=lunchAfter({meal_type:'dinner',eaten_at:'2026-12-31T15:55:00Z'},'2026-12-01');
 assert.equal(target,'2027-01-01');
 const batch=[{meal_type:'lunch',items:[items[0]],eaten_at:'2027-01-01T04:00:00Z'}];
 const pending=waitingMeals([{meals:batch}],target);
 assert.deepEqual(repeatOverlap(pending,batch),['水餃']);
 assert.deepEqual(waitingMeals([{meals:batch}],'2026-12-31'),[]);
});
const date='2026-12-22',summary={activity_type:'Apple 健康每日摘要',steps:0,calories_burned:0,resting_calories:1200};
test('sync indicators distinguish unavailable, incomplete, mismatched, zero and future values',()=>{
 const check=day=>activityStatus(day,date,date);
 assert.equal(check(null).kind,'error');
 assert.equal(check({steps:1250}).kind,'empty');
 assert.equal(activityStatus({},'2026-12-23',date).kind,'future');
 assert.equal(check(summarizeDay([summary])).kind,'ready');
 assert.equal(check(summarizeDay([{...summary,total_calories:1700}])).kind,'check');
 assert.match(check({dailySteps:0,totalCalories:1234}).hint,/活動熱量、靜態熱量/);
 assert.match(healthPanel({dailySteps:0},date),/0 步/);
});
test('account stamp uses Taipei calendar days and does not expose server errors',()=>{
 const now=Date.parse('2026-12-21T16:05:00Z');
 const ok={last_sync_at:'2026-12-21T15:55:00Z'};
 assert.match(syncLabel([ok],now),/昨天 23:55/);
 const failed={last_sync_error:'private',last_used_at:'2026-12-21T16:03:00Z'};
 assert.match(syncLabel([ok,failed],now),/未完成/);
 assert.doesNotMatch(syncLabel([ok,failed],now),/private/);
 assert.match(syncLabel([ok,failed,{last_sync_at:'2026-12-21T16:04:00Z'}],now),/今天 00:04/);
});
test('an older request cannot overwrite a newer sync stamp',async()=>{
 let resolve;
 const delayed=new Promise(done=>{resolve=done});
 const db=reply=>({from(){return this},select(){return this},eq(){return this},is(){return this},order(){return this},limit(){return reply}});
 const el={isConnected:true};
 const first=refreshSyncStamp(db(delayed),'uid',el);
 await refreshSyncStamp(db({data:[]}),'uid',el);
 resolve({error:Error('offline')});await first;
 assert.equal(el.textContent,syncLabel([]));
});
