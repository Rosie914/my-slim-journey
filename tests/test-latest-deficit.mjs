import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateNutrition,renderNutritionBasis} from '../src/nutrition.js';

const profile={height_cm:161,sex:'female',birth_date:'1993-09-14',start_weight_kg:51,
  _stages:[{target_weight_kg:48.5,target_date:'2026-12-24'}],
  _weightTrend:{recent:{days:6,average:49+5/6}}};
const goal=(kg,date='2026-12-15')=>calculateNutrition(profile,kg,date);

test('Latest measurement drives daily and weekly benchmarks, average drives BMR',()=>{
  const g=goal(49.1);
  assert.equal(g.currentWeight,49.1);
  assert.equal(g.daysRemaining,9);
  assert.equal(g.plannedDeficit,513);
  assert.equal(g.plannedDeficit*7,3591);
  assert.equal(g.bmr,1179);
  assert.equal(g.tdee,1415);
  assert.equal(g.calorieTarget,1200);
  assert.match(renderNutritionBasis(g),/49.1 − 48.5/);
  assert.equal(goal(49.4).plannedDeficit,770);
});
test('Reached, overdue, due today and missing measurement',()=>{
  assert.equal(goal(48.5).plannedDeficit,0);
  assert.equal(goal(48).plannedDeficit,0);
  assert.equal(goal(49.1,'2026-12-24').plannedDeficit,0);
  assert.equal(goal(49.1,'2026-12-25').plannedDeficit,0);
  assert.equal(goal(null).usingStartWeight,true);
  assert.equal(goal(null).currentWeight,51);
  assert.equal(goal(49.1,'2026-12-14').plannedDeficit,462);
});
