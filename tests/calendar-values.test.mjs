import test from 'node:test';
import assert from 'node:assert/strict';
import {mondayIndex,calendarValues,calendarMarkup} from '../src/value-calendar.mjs';
const date='2026-12-01', month='2026-12',logged_at='2026-11-30T16:30:00Z';
const watch={logged_at,activity_type:'Apple 健康每日摘要',steps:12400,calories_burned:440};
const run={logged_at,activity_type:'跑步',duration_minutes:30,calories_burned:200};
test('Monday grid alignment and leap day',()=>{
 assert.equal(mondayIndex(date),1);
 assert.equal(mondayIndex('2026-12-06'),6);
 const grid=calendarMarkup('2028-02',date,date,'steps',calendarValues([],'steps','2028-02'));
 assert.equal(grid.match(/data-date=/g).length,29);
});
test('Taipei midnight and Move never double-count a workout',()=>{
 const rows=[watch,run];
 assert.equal(calendarValues(rows,'workoutCalories',month).values.get(date),200);
 assert.equal(calendarValues(rows,'activeCalories',month).values.get(date),440);
 assert.equal(calendarValues(rows,'steps',month).values.get(date),12400);
 assert.equal(calendarValues(rows,'steps','2026-11').values.size,0);
});
test('real zero remains visible and gaps do not lower the mean',()=>{
 const result=calendarValues([watch,{...watch,steps:0,logged_at:'2026-12-02T05:00Z'}],'steps',month);
 assert.equal(result.avg,'6200');
 const grid=calendarMarkup(month,date,date,'steps',result);
 assert.ok(grid.includes('<small>0</small>'));
 assert.equal(grid.match(/<small>/g).length,2);
 assert.equal(calendarValues([watch],'workoutCalories',month).avg,null);
});
test('latest valid weight and fat can come from different rows',()=>{
 const rows=[{logged_at,weight_kg:60,body_fat_pct:21},{logged_at:'2026-12-01T03:00Z',weight_kg:59.5,body_fat_pct:null}];
 assert.equal(calendarValues(rows,'weight_kg',month).avg,'59.5');
 assert.equal(calendarValues(rows,'body_fat_pct',month).avg,'21.0');
});
