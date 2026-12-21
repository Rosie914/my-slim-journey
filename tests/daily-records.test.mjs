import test from 'node:test';
import assert from 'node:assert/strict';
import {mealIdeas} from '../src/meal-prep.mjs';
import {regularFoods} from '../src/meal-flow.mjs';
import {summarizeDay,summarizeDailyMap} from '../src/activity-dedupe.js';

const today='2026-12-22';
const food=(food_name,quantity='1 份',calories=100)=>({food_name,quantity,calories,protein_g:7,carbs_g:10,fat_g:3});
const toast=food('吐司'),coffee=food('拿鐵','1 杯',150);
const breakfast=(day,meal_items,source='manual')=>({
  eaten_at:day+'T07:00:00+08:00',meal_type:'breakfast',source,meal_items
});
const suggest=rows=>mealIdeas(rows,today,today,'breakfast');
test('a recurring weekday combination counts distinct Taipei dates, independent of item order',()=>{
  const rows=['2026-12-15','2026-12-08','2026-12-08'].map(d=>breakfast(d,[toast,coffee]));
  rows[0].meal_items.reverse();
  for(const day of ['2026-12-09','2026-12-10','2026-12-11'])rows.push(breakfast(day,[food('饅頭'),coffee]));
  const [first,second]=suggest(rows);
  assert.deepEqual([first.days,first.same,first.weekday,second.days],[2,2,'二',3]);
  assert.equal(first.items[0].food_name,'拿鐵');
});
test('a complete earlier record keeps its exact portion, values and brand',()=>{
  const latte={...coffee,brand:'甲店'};
  const rows=[breakfast('2026-12-21',[toast,{...latte,quantity:'半杯',calories:75,fat_g:null}]),breakfast('2026-12-13',[toast,latte])];
  for(const item of [suggest(rows)[0].items[1],regularFoods(rows,today,today,'breakfast').find(g=>g.items[0].food_name.includes('拿鐵')).items[0]]){
    assert.deepEqual([item.food_name,item.quantity,item.calories,item.fat_g],['甲店 拿鐵','1 杯',150,3]);
  }
  assert.equal(latte.food_name,'拿鐵');
});
test('scheduled or recorded meals suppress exact suggestions, without affecting other brands',()=>{
  const rows=['2026-12-15','2026-12-08'].map(day=>breakfast(day,[toast,coffee]));
  rows.push(breakfast('2026-12-19',[toast,{...coffee,brand:'乙店'}]));
  for(const source of ['planned','manual']){
    const records=[...rows,breakfast(today,[coffee,toast],source)];
    assert.equal(suggest(records).length,1);
    assert.equal(suggest(records)[0].items[1].food_name,'乙店 拿鐵');
    assert.deepEqual(regularFoods(records,today,today,'breakfast'),[]);
  }
});
test('no training on plans, future meals, other meal types, or dates outside the four-week window',()=>{
  const pair=[toast,coffee];
  const rows=[breakfast('2026-12-15',pair,'planned'),breakfast('2026-11-23',pair),breakfast('2026-12-23',pair),
    {...breakfast('2026-12-20',pair),meal_type:'lunch'}];
  assert.deepEqual(suggest(rows),[]);
  assert.equal(suggest([...rows,breakfast('2026-11-24',pair)]).length,1);
});
test('daily and weekly totals agree, retaining original workouts for corrections',()=>{
  const workout={activity_type:'健走',duration_minutes:30,calories_burned:130,steps:2500,logged_at:'2026-12-21T16:05:00Z'};
  const health={...workout,notes:'HealthKit'};
  const summary={activity_type:'Apple 健康每日摘要',calories_burned:424,resting_calories:1313,steps:8642,logged_at:workout.logged_at};
  const rows=[workout,health,summary],result=summarizeDay(rows);
  const week=summarizeDailyMap([...rows,{...workout,logged_at:'2026-12-21T15:55:00Z'}]);
  assert.deepEqual(week.get(today),result);
  assert.equal(week.get('2026-12-21').minutes,30);
  assert.deepEqual([result.minutes,result.steps,result.calories,result.totalCalories,result.workoutCalories],[30,8642,424,1737,130]);
  assert.equal(result.suppressed[0].entry,workout);
  assert.equal(result.workouts[0],health);
  assert.equal(rows.length,3);
});
