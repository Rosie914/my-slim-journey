import test from 'node:test';
import assert from 'node:assert/strict';
import {dayTone,dateMark,monthDays,toneDetail,toneReason} from '../src/diary-tools.mjs';
const goals={ready:true,calorieTarget:1500,carbs:150};
test('color follows the day across energy and carb views',()=>{
 for(const [calories,carbs_g,tone] of [[1725,150,'energy'],[1501,150,''],[1724,150,''],[1500,151,''],[1500,172,''],[1500,173,'carb'],[1725,151,'energy'],[1725,173,'both'],[1501,173,'carb'],[1500,150,'']]){
  const day={actual:1,calories,carbs_g};
  assert.equal(dayTone(day,goals),tone);
  for(const metric of ['calories','carbs_g']){
   const cell=dateMark(day,metric,goals);
   assert.equal(cell.html.includes('data-tone='),!!tone);
   if(tone)assert.ok(cell.html.includes('data-tone="'+tone+'"'));
  }
 }
});
test('planned meals and missing fields do not fabricate a high day',()=>{
 const meal=(source,carbs_g)=>({source,eaten_at:'2026-12-01T12:00:00Z',meal_items:[{calories:460,carbs_g}]});
 const mark=monthDays([meal('manual',null),meal('planned',200)],'2026-12-01',new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei'})).get('2026-12-01');
 assert.equal(mark.carbs_g,null);
 assert.equal(dayTone(mark,goals),'');
 assert.match(toneDetail(mark,goals),/碳水 —/);
 assert.doesNotMatch(dateMark(mark,'carbs_g',goals).html,/data-tone/);
 assert.equal(dayTone({actual:1,calories:1501},null),'');
});

test('1200 kcal goal has a neutral margin and a threshold inclusive at 1380',()=>{
 const target={...goals,calorieTarget:1200};
 for(const kcal of [1200,1220,1350,1379]){
   assert.equal(dayTone({actual:1,calories:kcal,carbs_g:110},target),'');
 }
 assert.equal(dayTone({actual:1,calories:1380,carbs_g:110},target),'energy');
 assert.equal(dayTone({actual:1,calories:1250,carbs_g:173},target),'carb');
 assert.equal(dayTone({actual:1,calories:1380,carbs_g:173},target),'both');
});

test('selected day explains each crossed threshold and skips incomplete values',()=>{
 const target={ready:true,calorieTarget:1200,carbs:130};
 const day={actual:1,calories:1380,carbs_g:150};
 assert.equal(toneReason({...day,carbs_g:149,calories:1250},target),'');
 assert.match(toneReason(day,target),/兩者皆高.*1380 kcal.*150 g/);
 assert.match(toneReason({...day,calories:null},target),/^高碳日/);
 assert.equal(dayTone(day,{...target,carbs:0}),'energy');
 assert.equal(toneReason({...day,actual:0},target),'');
});
