import test from 'node:test';
import assert from 'node:assert/strict';
import {missingMeals,slotButtons,entryTime,regularFoods} from '../src/meal-flow.mjs';
import {homeQuickMealType,canOpenHomeMeal} from '../src/home-quick-route.mjs';
import {existingFoods,copiedStatus} from '../src/day-copy.mjs';

const today='2026-12-20',past='2026-12-19',next='2026-12-21';
const types={breakfast:'早餐',lunch:'午餐',dinner:'晚餐'};
test('past, current and future slots never suggest an already planned meal or an unread day',()=>{
  const rows=[{meal_type:'lunch',source:'planned'}];
  assert.deepEqual(missingMeals(rows,past,today),['breakfast','dinner']);
  assert.deepEqual(missingMeals(rows,today,today,'10:32'),['breakfast']);
  assert.deepEqual(missingMeals(rows,next,today),['breakfast','dinner']);
  assert.deepEqual(missingMeals(null,past,today),[]);
  assert.deepEqual(missingMeals([],today,today,'04:10'),[]);
  assert.deepEqual(missingMeals([],today,today,'16:20'),Object.keys(types));
});
test('home and diary use identical slots, never interpreting arbitrary data as a meal type',()=>{
  const slots=['dinner','breakfast','<bad>'];
  const original=slotButtons(slots,past,today,types);
  const home=slotButtons(slots,past,today,types,true);
  assert.equal(home.replaceAll('data-quick="meal" data-quick-meal-type','data-add-type'),original);
  assert.doesNotMatch(home,/bad/);
  assert.match(original,/快速補記/);
  assert.match(slotButtons(slots,next,today,types),/安排餐點/);
  assert.equal(slotButtons([],next,today,types),'');
  assert.equal(homeQuickMealType('constructor'),'');
  const state={owner:'tester',currentOwner:'tester',tab:'meals',date:past,diaryDate:past};
  assert.equal(canOpenHomeMeal(state),true);
  assert.equal(canOpenHomeMeal({...state,diaryDate:today}),false);
  assert.equal(canOpenHomeMeal({...state,tab:'home'}),false);
  assert.equal(canOpenHomeMeal({...state,owner:'other'}),false);
});
test('past breakfast is not timestamped at dinner and current time stays available',()=>{
  assert.equal(entryTime('breakfast',today,today,'dinner','18:31'),'08:00');
  assert.equal(entryTime('dinner',past,today,'dinner','18:31'),'18:00');
  assert.equal(entryTime('dinner',today,today,'dinner','18:31'),'18:31');
  assert.equal(entryTime('lunch',next,today,'dinner','18:31'),'12:00');
});
function meal(day,food_name='拿鐵',quantity='1 杯',extras={}){
  return {meal_type:'breakfast',source:'manual',eaten_at:'2026-12-'+day+'T00:00:00Z',meal_items:[
    {id:'private',food_name,quantity,calories:80,protein_g:4,notes:'private',...extras}
  ]};
}
test('recommend exact latest sample from repeated days without merging portions or leaking IDs',()=>{
  const rows=[meal(12),meal(13),meal(13),meal(18,'拿鐵','半杯'),meal(11,'饅頭'),meal(11,'饅頭')];
  const [idea,...rest]=regularFoods(rows,today,today,'breakfast');
  assert.equal(rest.length,0);assert.equal(idea.days,3);
  assert.equal(idea.items[0].quantity,'半杯');assert.equal(idea.items[0].calories,80);
  assert.ok(!('id' in idea.items[0])&&!('notes' in idea.items[0]));
  idea.items[0].quantity='2 杯';assert.equal(rows[3].meal_items[0].quantity,'半杯');
});
test('Taipei boundary, brand isolation and same meal restrictions on recommendations',()=>{
  const rows=[meal(10),{...meal(10),eaten_at:'2026-12-10T16:30:00Z'},
    meal(10,'牛奶','1 杯',{brand:'A'}),meal(11,'牛奶','1 杯',{brand:'B'}),
    meal(11,'吐司'),{...meal(12,'吐司'),source:'planned'},
    meal(10,'蛋'),{...meal(11,'蛋'),meal_type:'lunch'}];
  assert.deepEqual(regularFoods(rows,today,today,'breakfast').map(g=>g.items[0].food_name),['拿鐵']);
  assert.deepEqual(regularFoods([...rows,meal(20)],today,today,'breakfast'),[]);
  assert.deepEqual(regularFoods(rows,'2026-12-11',today,'breakfast'),[]);
  assert.deepEqual(regularFoods([meal(13),meal(14)],'2027-03-20','2027-03-20','breakfast'),[]);
});
test('same weekday can rank a recurring breakfast above a less relevant tie',()=>{
  const rows=[meal('06','饅頭'),meal(13,'饅頭'),meal(17),meal(18)];
  const [top]=regularFoods(rows,today,today,'breakfast');
  assert.equal(top.items[0].food_name,'饅頭');assert.equal(top.same,2);assert.equal(top.weekday,'日');
});
test('day copy duplicate checks normalize names within the destination meal, including planned entries',()=>{
  const matches=existingFoods([{...meal(16,'鮮奶 拿鐵'),source:'planned'},meal(10,'Ａ吐司')]);
  assert.equal(matches('breakfast','鮮奶拿鐵'),true);
  assert.equal(matches('breakfast','a吐司'),true);
  assert.equal(matches('lunch','鮮奶拿鐵'),false);
  assert.equal(matches('breakfast','拿鐵'),false);
});
test('day copies keep mixed meal states or apply explicit overrides, future is always planned',()=>{
  for(const choice of ['keep','manual','planned']){
    for(const source of ['planned','manual','ai_photo']){
      assert.equal(copiedStatus(source,choice,true),'planned');
      assert.equal(copiedStatus(source,choice,false),choice==='keep'?(source==='planned'?'planned':'manual'):choice);
    }
  }
});
