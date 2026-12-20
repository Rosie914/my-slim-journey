import {test} from 'node:test';
import assert from 'node:assert/strict';
import {weekSummary,periodStats,trendLineChart} from '../src/trend-charts.js';
import {changesFor,photoChoices} from '../src/meal-review.mjs';
import {checkPhotoSelection} from '../src/photo-queue-guard.mjs';
const points=[50,null,49.5,null,undefined,49,NaN].map((value,i)=>({value,date:'2026-12-1'+i}));
test('Only measured days count towards the period mean and first/last change',()=>{
 assert.deepEqual(periodStats(points),{days:3,mean:49.5,change:-1});
 assert.equal(weekSummary(points,' kg'),'7 天平均 49.5 kg · 量測 3 天');
 assert.deepEqual(periodStats([]),{days:0,mean:null,change:null});
 assert.equal(periodStats([{value:0}]).change,null);
});
test('Trend navigation only has buttons when a second measurement exists',()=>{
 const chart=trendLineChart(points,{panel:true,unit:'kg'});
 assert.equal((chart.match(/data-chart-point=/g)||[]).length,3);
 assert.match(chart,/data-step="-1"/);
 assert(!trendLineChart(points.slice(0,2),{panel:true}).includes('data-step'));
 assert(!chart.includes('NaN'));
});
test('Preview maps one-based operations without mutating the meal',()=>{
 const old=[{food_name:'水餃'},{food_name:'拿鐵'}],latte={food_name:'無糖拿鐵'},egg={food_name:'蛋'};
 assert.deepEqual(changesFor(old,[{op:'update',index:2,item:latte},{op:'add',item:egg},{op:'remove',index:1}]),[
 {label:'修改',from:old[1],to:latte},{label:'新增',from:null,to:egg},{label:'移除',from:old[0],to:null}]);
 assert.equal(old[1].food_name,'拿鐵');
});
test('A cover can only be chosen after analysis and opt-out survives subsequent analysis',()=>{
 const choices=photoChoices(),a={},b={},c={};
 choices.complete(a,'first');
 assert.equal(choices.choose(b),false);
 assert.equal(choices.attachment,'first');
 choices.keep(false);choices.complete(b,'second');assert.equal(choices.attachment,null);
 assert(choices.choose(b));choices.complete(c,'third');assert.equal(choices.attachment,'second');
 choices.keep(false);assert.equal(choices.attachment,null);choices.keep(true);
 assert.equal(choices.attachment,'second');
});
test('Adding more photos catches exact duplicates, validates limit and ignores stale selections',async()=>{
 const image=text=>new Blob([text],{type:'image/jpeg'}),files=[image('first'),image('first'),image('second')];
 assert.deepEqual((await checkPhotoSelection(files)).duplicates,[1]);
 assert.equal((await checkPhotoSelection(files,{isCurrent:()=>false})).status,'stale');
 await assert.rejects(()=>checkPhotoSelection([...files,...files]));
});
