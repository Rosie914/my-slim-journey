import test from 'node:test';
import assert from 'node:assert/strict';
import {mealDrafts,discardDraft} from '../src/meal-drafts.mjs';
import {periodFood,healthPanel,refreshSyncStamp} from '../src/journey-review.mjs';
import {aggregatePeriod} from '../src/period-report.mjs';
function mock(){
 const values=new Map();
 return {get length(){return values.size},key:i=>[...values.keys()][i],setItem:(k,v)=>values.set(k,JSON.stringify(v)),getItem:k=>values.get(k)||null,removeItem:k=>values.delete(k)};
}
const auto='msj:meal-draft:v1:abc:2026-12-19:breakfast',stored='msj:offline-meal:v1:abc:2026-12-19:breakfast';
test('changed meal type, duplicate storage, inactive account, empty drafts and pending sync',()=>{
 const s=mock(),l=mock(),data={mealType:'lunch',items:[{food_name:'饅頭'}],requestId:'x'};
 s.setItem(auto,data);l.setItem(stored,data);s.setItem(auto.replace('abc','abcd'),data);s.setItem(auto.replace('breakfast','auto'),{items:[],query:'  '});
 const drafts=mealDrafts('abc','2026-12-19',[s,l]);
 assert.equal(drafts.length,1);assert.equal(drafts[0].label,'午餐');assert.equal(drafts[0].sources.length,2);
 l.setItem('msj:meal-outbox:v1:abc:x',{});assert.equal(mealDrafts('abc','',[s,l]).length,0);
});
test('newer data cannot be discarded by a stale screen',()=>{
 const s=mock(),l=mock();s.setItem(auto,{query:'飯'});l.setItem(stored,{query:'飯'});
 const [draft]=mealDrafts('abc','',[s,l]);l.setItem(stored,{query:'半碗飯'});
 assert.equal(discardDraft(draft),false);assert.equal(s.length,1);
 assert.equal(discardDraft(mealDrafts('abc','',[s,l])[0]),true);
 assert.equal(l.length+s.length,0);
});
test('day boundaries in Taipei, skipped plans, missing macros and known zero',()=>{
 const meals=[{source:'manual',eaten_at:'2026-12-14T16:00Z',meal_items:[{calories:180,protein_g:0,fat_g:5}]},
 {source:'planned',eaten_at:'2026-12-15T16:00Z',meal_items:[{calories:880,protein_g:180}]}];
 const period=aggregatePeriod('2026-12-15','2026-12-17',{meals});
 const html=periodFood(period,meals);
 assert.equal(period.mealDays,1);assert.equal(period.summary.protein.average,0);
 assert.match(html,/蛋白質 0 g/);assert.doesNotMatch(html,/880 kcal/);assert.match(html,/1 筆未吃/);
 assert.match(html,/1 天未記錄/);assert.match(html,/180 kcal/);assert.doesNotMatch(html,/碳水<b>0/);
 assert.match(periodFood({days:0},[]),/本期今天開始/);
});
test('Apple health differentiates missing, zero, manual steps, partial data and read failures',()=>{
 const date='2026-12-17',w=new Map([[date,48]]);
 assert.match(healthPanel({steps:100,hasResting:true},date,w,new Map()),/步數<b>尚無紀錄/);
 assert.match(healthPanel({dailySteps:0,hasResting:true},date,w,new Map()),/靜態熱量<b>有紀錄/);
 assert.match(healthPanel({dailySteps:0,totalCalories:0,totalResting:0,activeCalories:0},date,w,null),/活動資料齊全/);
 assert.match(healthPanel(null,date,null,null),/讀取失敗/);
});
test('last upload is account scoped, time-zoned and stale screens are ignored',async()=>{
 let owner;
 const target={isConnected:true};
 const chain=new Proxy({eq(k,v){owner=v;return chain},limit:async()=>({data:[{last_sync_at:'2026-12-19T16:30:00Z'}]})},{get:(t,k)=>t[k]||(()=>chain)});
 await refreshSyncStamp(chain,'abc',target);assert.equal(owner,'abc');assert.match(target.textContent,/12\/20.*00:30/);
 target.isConnected=false;await refreshSyncStamp({},'abc',target);assert.match(target.textContent,/00:30/);
 target.isConnected=true;await refreshSyncStamp({},'abc',target);assert.match(target.textContent,/無法讀取/);
});
