import test from 'node:test';
import assert from 'node:assert/strict';
import {syncState,coverageNote,dayStrip} from '../src/journey-review.mjs';

test('account delay starts after 24 hours and the latest attempt takes precedence',()=>{
 const t=Date.parse('2026-12-25T16:00Z');
 const old={last_sync_at:new Date(t).toISOString()};
 const fail={last_used_at:new Date(t+5000).toISOString(),last_sync_error:'private'};
 assert.equal(syncState([old],t+86400000).kind,'ready');
 assert.equal(syncState([old],t+86400001).kind,'stale');
 assert.equal(syncState([old,fail],t+86400001).kind,'failed');
 assert.equal(syncState([fail,{last_sync_at:new Date(t+6000).toISOString()}],t+6000).kind,'ready');
 assert.equal(syncState([],t).kind,'none');
 assert.equal(syncState([{}],t).kind,'waiting');
});

test('only closed days count and inconsistent totals take priority across year end',()=>{
 const date='2027-01-02';
 const activity={days:new Map([['2026-12-31',{dailySteps:0}],['2026-12-30',{activeCalories:300,totalCalories:100}]])};
 const note=coverageNote(activity,date,'2027-01-01');
 assert.match(note,/1 天熱量待核對、1 天部分收到、3 天無摘要/);
 assert.match(note,/data-health-day="2026-12-30"/);
 assert.equal(coverageNote(activity,date,'2026-12-27'),'');
 assert.equal(coverageNote(null,date,date),'');
});

test('daily links use selected measurements, separate missing reads from zero and prioritize repairs',()=>{
 const date='2026-12-25',counts={incomplete:2,drafts:1,eaten:3};
 const html=dayStrip(date,counts,{dailySteps:0},new Map([['2026-12-24',50]]));
 assert.match(html,/data-review-missing/);
 assert.match(html,/0 步/);
 assert.match(html,/記體重/);
 assert.match(dayStrip(date,{...counts,incomplete:0},{},null),/data-open-drafts/);
 assert.doesNotMatch(dayStrip(date,null,null,null),/記一餐|記體重|0 步/);
});
