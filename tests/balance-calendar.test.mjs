import test from 'node:test';
import assert from 'node:assert/strict';
import {balanceMonth,summarizeRangeDeficit,loadBalanceMonth} from '../src/deficit-insights.js';

const start='2026-12-01',today='2026-12-03';
const at=d=>'2026-12-0'+d+'T06:00:00Z';
const meal=(d,calories,source='manual')=>({eaten_at:at(d),meal_items:[{calories}],source});
const apple=(d,total)=>({logged_at:at(d),activity_type:'Apple 健康每日摘要',total_calories:total});
const report=(meals,activity=[],plan={bmr:1300})=>balanceMonth(summarizeRangeDeficit(meals,plan,start,today,today,activity));
test('Apple total excludes duplicate exercise and planned meals',()=>{
 const result=report([meal(1,1600),meal(1,300,'planned')],[apple(1,1800),{logged_at:at(1),activity_type:'健走',calories_burned:100}]);
 assert.equal(result.dates.get(start).text,'赤字 200 kcal');
 assert.match(result.dates.get(start).html,/\+200/);
});
test('current partial balance is separate from the closed-day average',()=>{
 const result=report([meal(1,1900),meal(3,300)],[apple(1,1800),apple(3,1000)]);
 assert.equal(result.dates.get(today).text,'暫時差額 +700 kcal');
 assert.equal(result.summary,'1 天平均盈餘 100 kcal');
 assert.match(result.dates.get(start).html,/−100/);
});
test('no full-day fallback for today, missing or planned-only intake',()=>{
 const result=report([meal(1,null),meal(2,400,'planned'),meal(3,300)]);
 assert.equal(result.dates.get(start).text,'熱量資料不完整');
 assert.equal(result.dates.get('2026-12-02').html,'');
 assert.equal(result.dates.get(today).text,'等待 Apple 總消耗');
 assert.match(result.summary,/尚無/);
});
test('estimated consumption has a label and true zero is visible',()=>{
 const result=report([meal(1,1560)]);
 assert.match(result.dates.get(start).html,/>0</);
 assert.match(result.dates.get(start).formula,/估算消耗 1560/);
 assert.match(result.summary,/含 1 天估算/);
});
test('future month skips database queries',async()=>{
 const result=await loadBalanceMonth(null,'user','2027-01',[],null,today);
 assert.equal(result.dates.size,0);
});
