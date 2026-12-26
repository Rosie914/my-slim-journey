import test from 'node:test';
import assert from 'node:assert/strict';
import {metricPreference,weekPair,weekMarkup,calendarValues} from '../src/value-calendar.mjs';

test('pair completed days only, across years, keeping genuine zero values',()=>{
 const data=new Map([['2027-01-02',999],['2027-01-01',0],['2026-12-25',42],['2026-12-31',5],['2026-12-19',2]]);
 assert.deepEqual(weekPair(data,'2027-01-02','2027-01-02'),{end:'2027-01-01',count:1,current:0,previous:42});
 assert.equal(weekPair(data,'2027-01-03','2027-01-02'),null);
 assert.equal(weekPair(data,'2026-12-31','2027-01-02').count,0);
});
test('fat comparison uses percentage points for Taipei dates and excludes incomplete pairs',()=>{
 const records=[{logged_at:'2026-12-31T16:05Z',body_fat_pct:21.1},{logged_at:'2026-12-24T16:05Z',body_fat_pct:22.3}];
 assert.match(weekMarkup(records,'body_fat_pct','2027-01-01','2027-01-04'),/−1.2 個百分點/);
 assert.match(weekMarkup([], 'steps','2027-01-01','2027-01-04'),/尚無/);
});
test('workout minutes do not convert summaries or missing durations to zero',()=>{
 const rows=['Apple 健康每日摘要','游泳','散步'].map((activity_type,i)=>({activity_type,logged_at:'2026-12-0'+(i+1)+'T01:00Z',duration_minutes:i===1?null:20}));
 assert.deepEqual([...calendarValues(rows,'minutes','2026-12').values],[['2026-12-03',20]]);
});
test('metric preference stays scoped to user and view, falling back for unavailable storage',()=>{
 const m=new Map(),storage={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)},keys=['weight','fat'];
 const read=(user,tab,next)=>metricPreference(user,tab,keys,next,storage);
 read('a','measure','fat');
 assert.equal(read('a','measure'),'fat');
 assert.equal(read('b','measure'),'weight');
 assert.equal(read('a','other'),'weight');
 assert.equal(metricPreference('a','measure',keys,'fat',{}),'weight');
});
