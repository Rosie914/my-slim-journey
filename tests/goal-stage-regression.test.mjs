import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateNutrition} from '../src/nutrition.js';
const profile={height_cm:161,birth_date:'1993-09-14',sex:'female',goal_mode:'lose',_stages:[{target_date:'2027-01-17',target_weight_kg:49},{target_date:'2027-02-16',target_weight_kg:48.5}]};
const today='2026-12-18';
test('deadline benchmark uses latest weight',()=>assert.equal(calculateNutrition(profile,49.6,today).requiredDailyDeficit,154));
test('reached stage advances to next unmet goal',()=>{const g=calculateNutrition(profile,49,today);assert.equal(g.targetWeight,48.5);assert.equal(g.requiredDailyDeficit,64);});
test('all stages reached means zero benchmark',()=>assert.equal(calculateNutrition(profile,48.5,today).requiredDailyDeficit,0));
test('expired stages are excluded',()=>assert.equal(calculateNutrition(profile,49.6,'2027-03-01').targetWeight,null));
test('intake minimum remains separate from deadline',()=>assert.ok(calculateNutrition(profile,49.6,today).calorieTarget>=1200));

import { selectGoalStage } from '../src/nutrition.js';
import { summarizeDailyMap, summarizeDay } from '../src/activity-dedupe.js';

test('an early milestone changes the card and benchmark together, despite an older trend', () => {
  const p = {...profile, _stages:[...profile._stages].reverse(),
    _weightTrend:{recent:{days:5,average:50.6}}};
  const g = calculateNutrition(p, 48.9, today);
  assert.equal(g.metabolicWeight, 50.6);
  assert.equal(g.currentWeight, 48.9);
  assert.equal(g.requiredDailyDeficit, 51);
  assert.equal(g.targetWeight, selectGoalStage(p,48.9,today).target_weight_kg);
  assert.equal(p._stages[0].target_weight_kg, 48.5);
});
test('deadline uses current weight when the last observation was higher', () => {
  const p = {...profile, _stages:[{target_date:'2027-01-17',target_weight_kg:48.5}],
    _weightTrend:{recent:{days:7,average:50.1}}};
  assert.equal(calculateNutrition(p,49.1,today).plannedDeficit,154);
});
test('a deadline today does not project a week of change into one day', () => {
  const g = calculateNutrition(profile,49.6,'2027-01-17');
  assert.equal(g.requiredWeekly,0);
  assert.equal(g.requiredDailyDeficit,0);
});
test('the same historical day uses its own stage and ignores invalid dates', () => {
  const p = {...profile,_stages:[{target_date:'2027-02-30',target_weight_kg:48}, ...profile._stages]};
  assert.equal(selectGoalStage(p,49.6,'2027-01-17').target_weight_kg,49);
  assert.equal(selectGoalStage(p,49.6,'2027-01-18').target_weight_kg,48.5);
  assert.equal(selectGoalStage(p,49.6,'2027-02-18'),null);
});
test('missing measurements fall back to start weight, then earliest valid stage', () => {
  assert.equal(selectGoalStage({...profile,start_weight_kg:49},null,today).target_weight_kg,48.5);
  assert.equal(selectGoalStage(profile,null,today).target_weight_kg,49);
});
const summary = {activity_type:'Apple 健康每日摘要',logged_at:'2026-12-17T16:00:00Z'};
test('total minus resting gives activity without adding workouts again', () => {
  const d=summarizeDay([{...summary,total_calories:1410,resting_calories:1210},
    {activity_type:'跑步',calories_burned:150}]);
  assert.equal(d.activeCalories,200);
  assert.equal(d.calories,200);
  assert.equal(d.totalCalories,1410);
});
test('missing readings remain unknown and zero is preserved', () => {
  assert.equal(summarizeDay([{...summary,total_calories:1100,resting_calories:1200}]).activeCalories,null);
  assert.equal(summarizeDay([{...summary,calories_burned:0,steps:0}]).calories,0);
});
test('a malformed timestamp cannot hide days on either side of Taipei midnight', () => {
  const d=summarizeDailyMap([{...summary,logged_at:'invalid'}, {...summary,steps:10},
    {...summary,logged_at:'2026-12-17T15:59:59Z',steps:5000}]);
  assert.equal(d.size,2);
  assert.equal(d.get('2026-12-17').steps,5000);
  assert.equal(d.get('2026-12-18').steps,10);
});
