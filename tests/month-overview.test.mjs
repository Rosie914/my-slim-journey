import test from 'node:test';
import assert from 'node:assert/strict';
import {change,monthOverview} from '../src/month-overview.mjs';
import {reportRange,aggregatePeriod} from '../src/period-report.mjs';

const today='2027-01-04',range=reportRange('month',today,today);
const at=d=>'2027-01-0'+d+'T08:00:00Z';
const meals=[1,2,3,4].map(d=>({eaten_at:at(d),source:d===3?'planned':'manual',meal_items:[{calories:d===1?1250:1500}]}));
const activities=[1,2,3,4].map(d=>({logged_at:at(d),activity_type:'Apple 健康每日摘要',total_calories:1400}));
const weights=[{logged_at:at(1),weight_kg:66,body_fat_pct:22},{logged_at:at(2),body_fat_pct:21.5},{logged_at:at(3),weight_kg:65},{logged_at:at(4),weight_kg:61}];
const daily=aggregatePeriod(range.start,range.end,{weights,meals,activities}).daily;
const profile={start_weight_kg:70,_stages:[{target_weight_kg:60,target_date:'2027-03-01'}]};
const view=(data=daily,food=meals)=>monthOverview(range,data,food,activities,{},profile,today);

test('only completed dates count, surplus offsets deficit and planned-only day is missing',()=>{
 const html=view();
 assert.match(html,/2 \/ 3 天可計算/);
 assert.match(html,/累積赤字<\/span><b>50 kcal/);
 assert.match(html,/01\/03 · 尚無飲食紀錄/);
 assert.match(html,/value="50"/);
 assert.match(html,/還差 5.0 kg/);
});
test('weight and body fat compare their own endpoints',()=>{
 assert.equal(change(daily,'weight').to,'2027-01-03');
 assert.equal(change(daily,'bodyFat').to,'2027-01-02');
 assert.equal(change(daily,'bodyFat').diff,-0.5);
 assert.match(view(),/個百分點/);
});
test('one measurement is not zero change and missing energy is not balance',()=>{
 assert.equal(change(daily.slice(0,1),'weight').diff,null);
 assert.equal(change([],'weight'),null);
 assert.match(view(daily,[]),/累積熱量收支<\/span><b>—/);
 assert.equal(view([]),'');
});
test('a net surplus has its own label and historical month does not use later weights',()=>{
 assert.match(view(daily,meals.slice(1)),/累積盈餘<\/span><b>100 kcal/);
 assert.doesNotMatch(view(),/61\.0 kg/);
});
