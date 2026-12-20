import assert from 'node:assert/strict';
import test from 'node:test';
import {nutrientSources,sourcePanel,dailyMeasurements,measurementSeries} from '../src/daily-review.mjs';
import {healthPanel,healthDay,refreshSyncStamp,syncLabel,periodFood} from '../src/journey-review.mjs';
import {reportRange,aggregatePeriod} from '../src/period-report.mjs';
import {summarizeDay} from '../src/activity-dedupe.js';
import {trendLineChart} from '../src/trend-charts.js';

const day='2026-12-21';
const meal={id:'x',meal_type:'breakfast',source:'manual',eaten_at:'2026-12-20T02:00:00Z',meal_items:[
  {food_name:'豆漿',quantity:'半杯',calories:50,protein_g:4,fat_g:null,carbs_g:2,sodium_mg:0},
  {food_name:'三明治',quantity:'1 份',calories:150,protein_g:6,fat_g:8,carbs_g:23,sodium_mg:300}]};
const planned={...meal,id:'y',source:'planned',meal_items:[{food_name:'茶',calories:0}]};

test('nutrient shares rank by amount and keep the correct meal and portion',()=>{
 const details=nutrientSources([meal,planned],'calories');
 assert.equal(details.total,200);assert.equal(details.missing,0);
 assert.deepEqual(details.foods.map(x=>[x.id,x.name,x.quantity,x.share]),[['x','三明治','1 份',75],['x','豆漿','半杯',25]]);
 assert.equal(nutrientSources([meal,planned],'protein_g').foods[0].share,60);
 assert.equal(nutrientSources([meal,planned],'calories',true).total,0);
 assert.equal(nutrientSources([meal,planned],'calories',true).foods[0].share,null);
 assert.equal(nutrientSources([meal,planned],'sodium_mg').foods[1].share,0);
 assert.equal(sourcePanel([planned],false),'');
});
test('missing nutrition is not zero, partial totals never generate percentages',()=>{
 for(const v of [null,undefined,false,' ',NaN,-2,Infinity]){
   const bad={...meal,meal_items:[{calories:v}]};
   const detail=nutrientSources([meal,bad],'calories');
   assert.deepEqual([detail.total,detail.subtotal,detail.missing],[null,200,1]);
   assert.ok(detail.foods.every(x=>x.share===null));
 }
 assert.equal(nutrientSources([{...meal,meal_items:[]}],'protein_g').missing,1);
 assert.match(sourcePanel([meal],false,'fat_g'),/已知小計 8 g · 1 項待補/);
 assert.match(sourcePanel([meal],false,'fiber_g'),/尚未填寫纖維/);
 assert.doesNotMatch(sourcePanel([{...meal,id:'"><i>',meal_items:[{food_name:'<script>',quantity:'<q>'}]}],false),/<script>|<q>|"><i>/);
});
test('seven complete days include yesterday on Monday and navigate without overlap',()=>{
 const latest=reportRange('recent',day,day);
 assert.deepEqual([latest.start,latest.end,latest.prior,latest.priorEnd,latest.current],
  ['2026-12-14',day,'2026-12-07','2026-12-14',true]);
 const previous=reportRange('recent',latest.previous,day);
 assert.deepEqual([previous.start,previous.end,previous.days],['2026-12-07','2026-12-14',7]);
 assert.deepEqual(reportRange('recent',previous.forward,day),latest);
 assert.equal(reportRange('week',day,day).days,0);
 assert.equal(reportRange('month',day,day).days,20);
});
test('rolling report uses an inclusive end picker through leap days and year boundaries',()=>{
 const leap=reportRange('recent','2024-03-01',day);
 assert.equal(leap.start,'2024-02-24');assert.equal(leap.end,'2024-03-02');
 assert.equal(reportRange('recent','2026-01-02',day).start,'2025-12-27');
 assert.equal(reportRange('recent','2027-01-02',day).end,day);
 assert.equal(reportRange('recent','bad',day).end,day);
});
test('coverage filters identify incomplete and planned days even when calories are known',()=>{
 const complete={...meal,eaten_at:'2026-12-18T10:00:00Z',meal_items:[meal.meal_items[1]]};
 const data=[meal,planned,complete];
 const p=aggregatePeriod('2026-12-18',day,{meals:data});
 assert.equal(p.summary.protein.days,2);assert.equal(p.summary.fat.days,1);
 const html=periodFood(p,data);
 assert.equal(html.match(/data-review-gap/g)?.length,2);
 assert.match(html,/data-filter-gaps/);assert.match(html,/脂肪待補/);
});
function weigh(id,date,weight_kg,body_fat_pct){return {id,logged_at:date,weight_kg,body_fat_pct};}
const logs=[
 weigh('a','2026-12-18T01:00Z',49,21.2),weigh('b','2026-12-18T02:00Z',51,null),
 weigh('c','2026-12-18T16:00Z',50,22),weigh('d','2026-12-20T02:00Z',52,21),
 weigh('e','2026-12-20T02:00Z',53,20),weigh('f','2026-12-20T07:00Z',null,20.5),
 weigh('g','2026-12-11T07:00Z',48,20),weigh('h','2026-12-12T07:00Z',49,null),
 weigh('i','2026-12-13T07:00Z',50,22),weigh('j','2026-12-22T07:00Z',71,31)
];
test('latest valid reading per metric matches period calculations regardless of input order and midnight',()=>{
 const days=dailyMeasurements([...logs].reverse());
 const period=aggregatePeriod('2026-12-18',day,{weights:logs});
 assert.equal(days.get('2026-12-18').weight.value,51);
 assert.equal(days.get('2026-12-18').bodyFat.value,21.2);
 assert.equal(days.get('2026-12-20').weight.value,53);
 for(const d of period.daily)for(const key of ['weight','bodyFat'])assert.equal(days.get(d.day)[key].value,d[key]);
});
test('two equal comparison windows, no future sample, rolling means require 3 days, unmeasured days remain gaps',()=>{
 const days=dailyMeasurements(logs);
 const {current,prior,points,difference}=measurementSeries(days,day,7,'weight');
 assert.deepEqual(current,{mean:154/3,days:3});assert.deepEqual(prior,{mean:49,days:3});
 assert.ok(Math.abs(difference-7/3)<1e-8);
 assert.equal(points.at(-1).rolling,null);
 assert.equal(points.at(-2).rolling,154/3);
 assert.equal(measurementSeries(days,day,7,'bodyFat').difference,null);
 assert.equal(measurementSeries(days,'2026-12-19',7,'weight').points.at(-1).rolling,151/3);
 assert.equal(measurementSeries(dailyMeasurements(logs.slice(0,3)),'2026-12-19',7,'weight').points.at(-1).rolling,null);
 const graph=trendLineChart(points,{moving:true,panel:true,unit:'kg'});
 assert.match(graph,/data-moving-line/);assert.doesNotMatch(graph,/NaN|Infinity/);
 assert.equal(graph.match(/data-chart-point=/g)?.length,3);
 assert.doesNotMatch(trendLineChart(points),/data-moving-line/);
});
test('health coverage separates workouts, zero readings, partial resting samples and unavailable sources',()=>{
 const a=summarizeDay([{activity_type:'Apple 健康每日摘要',resting_calories:640,steps:0},{activity_type:'快走',calories_burned:130}]);
 assert.deepEqual(healthDay(a,day,new Map(),null).values,[0,null,640,null,null,null]);
 assert.equal(healthDay(a,day,new Map(),null).count,2);
 const rendered=healthPanel({...a,days:new Map([[day,a]])},day,new Map([[day,51]]),null);
 assert.equal(rendered.match(/data-health-day=/g)?.length,7);
 assert.match(rendered,/0 步/);assert.match(rendered,/640 kcal/);assert.match(rendered,/51 kg/);
 assert.match(rendered,/體脂<b>無法讀取/);assert.doesNotMatch(rendered,/130 kcal/);
 assert.equal(healthDay(null,day,null,null).status[0],null);
});
test('a later failed upload is visible without exposing a raw message; a successful retry clears the warning',()=>{
 const bad={last_used_at:'2026-12-20T17:00Z',last_sync_error:'private debug value',last_sync_at:'2026-12-19T16:30Z'};
 assert.match(syncLabel([bad]),/未完成.*12\/20.*00:30/);
 assert.doesNotMatch(syncLabel([bad]),/private/);
 assert.doesNotMatch(syncLabel([bad,{last_sync_at:'2026-12-20T17:10Z'}]),/未完成/);
 assert.match(syncLabel([]),/沒有啟用/);
});
test('late sync responses cannot replace newer results in the same status element',async()=>{
 let release;
 const el={isConnected:true};
 const db=promise=>{const q=new Proxy({limit:()=>promise},{get:(t,k)=>t[k]||(()=>q)});return q;};
 const earlier=refreshSyncStamp(db(new Promise(resolve=>{release=resolve})),'x',el);
 await refreshSyncStamp(db(Promise.resolve({data:[{last_sync_at:'2026-12-21T02:20Z'}]})),'x',el);
 release({data:[]});await earlier;
 assert.match(el.textContent,/12\/21.*10:20/);
});
