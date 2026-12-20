import test from 'node:test';
import assert from 'node:assert/strict';
import {historyBounds,filterHistory,mealPatterns,mealBreakdown,aiMealSample,aiMealPreview} from '../src/meal-recall.mjs';

const meal=(date,name,kcal,protein,type='breakfast')=>({
  eaten_at:'2026-12-'+date+'T00:15:00+08:00',meal_type:type,source:'manual',
  meal_items:[{food_name:name,calories:kcal,protein_g:protein,fat_g:3,carbs_g:4}]
});
const sample=[meal(14,'無糖拿鐵',100,6),meal(14,'吐司',200,4),meal(15,'無糖拿鐵',140,8),
  meal(15,'水餃',300,null,'lunch'),{...meal(16,'吐司',900,20),source:'planned'},meal(17,'熱牛奶',120,4)];
const start='2026-12-14',end='2026-12-17';
test('split meals combine by Taiwan date, missing intake and planned meals stay distinct',()=>{
  const {breakdown,top,gaps}=mealPatterns(sample,start,end);
  assert.deepEqual(breakdown[0],{type:'breakfast',days:2,calories:{avg:220,days:2},protein:{avg:9,days:2}});
  assert.deepEqual(breakdown[1].protein,{avg:null,days:0});
  assert.deepEqual(top,[{name:'無糖拿鐵',days:2}]);
  assert.deepEqual(gaps,[{date:'2026-12-15',reason:'營養待補'},{date:'2026-12-16',reason:'未記錄'}]);
});
test('empty values exclude just the affected nutrient on that date, a measured zero is preserved',()=>{
 const {breakdown:[b]}=mealPatterns([meal(14,'水',0,0),meal(15,'蛋',60,6),meal(15,'奶',null,4)],start,end);
 assert.deepEqual(b.calories,{avg:0,days:1});assert.deepEqual(b.protein,{avg:5,days:2});
});
test('one recurring food shown once per distinct logged day',()=>{
 const rows=[meal(14,'<b>蛋</b>',65,5),meal(14,'<b>蛋</b>',65,5),meal(15,'<b>蛋</b>',65,5)];
 const html=mealBreakdown(rows,start,end,true);assert(!html.includes('<b>蛋</b>'));assert.match(html,/&lt;b&gt;蛋.*2 天/);
 assert.equal(mealBreakdown([],start,start),'');
});
test('search respects token order independence, status, meal type and notes',()=>{
 const both={...sample[0],meal_items:[...sample[0].meal_items,...sample[1].meal_items],notes:'早餐店 Ａ店'};
 assert.deepEqual(filterHistory([both,...sample],'吐司＋拿鐵 a店','breakfast','actual'),[both]);
 assert.deepEqual(filterHistory(sample,'吐司','','planned'),[sample[4]]);
 assert.deepEqual(filterHistory(sample,'水餃','dinner'),[]);
 assert.equal(filterHistory(sample,'','breakfast','actual').length,4);
});
test('month intervals are exclusive of next month and 90 days include today',()=>{
 assert.deepEqual(historyBounds('2026-12-20','2024-02'),{start:'2024-02-01',end:'2024-03-01'});
 assert.deepEqual(historyBounds('2026-12-20','2026-12'),{start:'2026-12-01',end:'2026-12-21'});
 assert.deepEqual(historyBounds('2026-12-20','2025-12'),{start:'2025-12-01',end:'2026-01-01'});
 const {start,end}=historyBounds('2026-12-20','');assert.equal((Date.parse(end)-Date.parse(start))/86400000,90);
 assert.throws(()=>historyBounds('2026-12-20','2027-01'));
});
test('the Coach preview uses only the limited payload, without photos or notes',()=>{
 const entry={...meal(14,'<img>',0,null),photo_path:'private',notes:'private'};entry.meal_items=Array(8).fill(entry.meal_items[0]);
 const payload=aiMealSample([sample[4],...Array(12).fill(entry)]);
 assert.equal(payload.length,10);assert.equal(payload[0].date,'2026-12-14');
 assert.equal(payload[0].items.length,6);assert.equal(payload[0].items[0].proteinG,null);
 assert(!JSON.stringify(payload).includes('private'));
 const view=aiMealPreview(payload);assert(!view.includes('<img>'));assert.match(view,/&lt;img&gt;/);
});
