import test from 'node:test';
import assert from 'node:assert/strict';
import {manualFood,manualBatch,portionReminder,parseFoodPortion,resolveFoodMemory} from '../src/food-memory.mjs';
import {basis,pickerSuggestions} from '../src/meal-portion.mjs';
const food=(food_name,quantity,calories)=>({item:{food_name,quantity,calories,protein_g:12,carbs_g:36,fat_g:12,serving_weight_g:null}});
const known=[food('水餃','6 顆',300),food('拿鐵','1 杯',180)];
test('Taiwanese food descriptions keep the name separate from a stated portion',()=>{
 for(const [phrase,food_name,quantity] of [
  ['鮮蝦蒸餃 6 顆','鮮蝦蒸餃','6 顆'],['十二顆水餃','水餃','12 顆'],['半杯拿鐵','拿鐵','0.5 杯'],
  ['兩片全麥吐司','全麥吐司','2 片'],['地瓜 1/2 條','地瓜','0.5 條'],['鮮奶 250 cc','鮮奶','250 ml'],
  ['白飯兩口','白飯','2 口'],['白飯兩小口','白飯','2 小口'],['雞肉飯半碗','雞肉飯','0.5 碗'],
  ['無糖豆漿½杯','無糖豆漿','0.5 杯'],['一杯半奶茶','奶茶','1.5 杯'],['三杯雞半份','三杯雞','0.5 份'],
  ['茶葉蛋２顆','茶葉蛋','2 顆'],['7-ELEVEN 黑咖啡 1 杯','7-ELEVEN 黑咖啡','1 杯']
 ])assert.deepEqual(manualFood(phrase),{food_name,quantity},phrase);
});
test('ambiguous phrases, named dishes and ranges stay editable without inferred nutrition',()=>{
 for(const phrase of ['三杯雞','一口酥','水餃 6 至 8 顆','水餃6-8顆','水餃0顆','兩人平分半份','拿鐵半杯、吐司兩片','昨天水餃6顆','總共兩份','水餃6顆剩下2顆','1盒12顆雞蛋','餅乾 1/0 份']){
  assert.deepEqual(manualFood(phrase),{food_name:phrase,quantity:'1 份'},phrase);
 }
});
test('same-unit scaling works with Chinese counts, containers, bites and fractions',()=>{
 assert.deepEqual(parseFoodPortion('二十一顆'),{count:21,unit:'顆'});
 assert.deepEqual(basis({quantity:'兩小口'}),{count:2,unit:'小口'});
 for(const u of ['瓶','罐','袋','盒','口','小口','匙','大匙','粒','捲']){
  const r=resolveFoodMemory('測試兩'+u,[food('測試','4 '+u,200)]);
  assert.equal(r.items[0].calories,100);
 }
 assert.equal(parseFoodPortion('三分之一碗').count,1/3);
 assert.equal(parseFoodPortion('12/0杯'),null);
});
test('two explicit servings use matching records exactly once, with or without spaces',()=>{
 for(const phrase of ['水餃十二顆＋半杯拿鐵','12顆水餃 + 拿鐵 0.5 杯','水餃12顆、半杯拿鐵']){
  const r=resolveFoodMemory(phrase,known);
  assert.equal(r.kind,'matched');
  assert.deepEqual(r.items.map(i=>i.calories),[600,90]);
  assert.deepEqual(r.items.map(i=>i.protein_g),[24,6]);
  assert.equal(r.items[0].serving_weight_g,null);
 }
 assert.equal(known[0].item.calories,300);
 assert.equal(pickerSuggestions('水餃 7 顆',known)[0].item.calories,350);
});
test('mixed batches preserve missing values and never map bites to a bowl',()=>{
 const r=resolveFoodMemory('水餃七顆＋白飯兩口',[...known,food('白飯','1 碗',200)]);
 const [dumplings,rice]=manualBatch(r.groups);
 assert.equal(dumplings.calories,350);
 assert.deepEqual(rice,{food_name:'白飯',quantity:'2 口',nutrition_source:'manual'});
 assert.equal(resolveFoodMemory('白飯兩口').kind,'unresolved');
 assert.equal(resolveFoodMemory('白飯兩口',[food('白飯','1 小口',6)]).kind,'unresolved');
 assert.equal(resolveFoodMemory('拿鐵半杯',[food('拿鐵','300 ml',120)]).kind,'unresolved');
});
test('meal and date guards, ambiguous brands and shared meals do not auto-fill',()=>{
 assert.equal(resolveFoodMemory('午餐水餃6顆',known,{mealType:'dinner'}).kind,'meal_mismatch');
 assert.equal(resolveFoodMemory('昨天水餃6顆＋半杯拿鐵',known).kind,'unresolved');
 const dup=resolveFoodMemory('水餃6顆＋半杯拿鐵',[...known,food('水餃','6 顆',250)]);
 assert.equal(dup.kind,'ambiguous');assert.equal(manualBatch(dup.groups),null);
 for(const text of ['水餃6顆、兩人平分','水餃6顆、拿鐵','水餃6顆＋兩人平分','拿鐵+燕麥奶']){
  assert.equal(manualBatch(resolveFoodMemory(text,known).groups),null);
 }
});
test('AI checks flag differences without changing the estimate or counting it twice',()=>{
 const item={food_name:'白飯',quantity:'1 碗',calories:200};
 const warning=portionReminder('白飯兩口、半杯拿鐵',[item,{food_name:'拿鐵',quantity:'0.5杯'}]);
 assert.equal(warning.size,1);assert.match(warning.get(item),/2 口.*1 碗/);
 assert.equal(item.calories,200);assert.equal(item.quantity,'1 碗');
 assert.equal(portionReminder('白飯一碗',[item]).size,0);
 assert.equal(portionReminder('白飯半碗',[item,{...item}]).size,0);
 assert.equal(portionReminder('鮮奶250cc',[{food_name:'鮮奶',quantity:'250ml'}]).size,0);
});
