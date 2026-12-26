import test from 'node:test';
import assert from 'node:assert/strict';
import {weightPace} from '../src/weight-pace.mjs';
import {compareMonths} from '../src/month-overview.mjs';
import {shift} from '../src/period-report.mjs';

const end='2026-12-26';
const profile={_stages:[{target_date:'2027-02-01',target_weight_kg:62}]};
const series=(a,b,c)=>Array.from({length:21},(_,i)=>({
 logged_at:shift(end,i-20)+'T08:00:00Z',weight_kg:[a,b,c][Math.floor(i/7)]
}));
const logs=series(63.5,63.25,63);
const pace=rows=>weightPace(rows,end,profile);
test('estimate crosses year and ignores later dates and older duplicate',()=>{
 const extra=[{logged_at:end+'T01:00:00Z',weight_kg:80},{logged_at:'2026-12-27T01:00:00Z',weight_kg:65}];
 const x=pace([...logs,...extra]);
 assert.equal(x.rate,-0.25);
 assert.equal(x.eta,'2027-01-23');
});
test('stable and reversing trends have no projected day',()=>{
 const flat=pace(series(63,63.05,63.06));
 assert.equal(flat.state,'近三週持平');
 assert.equal(flat.eta,null);
 assert.equal(pace(series(64,63,63.2)).eta,null);
});
test('sparse, stale, distant and opposite trends suppress dates',()=>{
 for(const list of [logs.slice(5),logs.slice(0,-3),series(70,69.8,69.6),series(63,64,65)])assert.equal(pace(list).eta,null);
 assert.equal(pace(logs.slice(5)).state,'量測不足');
});
test('future date and completed stage do not create another forecast',()=>{
 assert.equal(weightPace(logs,end,profile,'2026-12-24').eta,null);
 assert.equal(pace(series(63,62,61)).eta,null);
});
test('equal day windows compare only overlapping month lengths',()=>{
 const rows=(start,count)=>Array.from({length:count},(_,i)=>({day:shift(start,i),weight:70-i/10,bodyFat:null}));
 const html=compareMonths(rows('2026-03-01',31),rows('2026-02-01',28),[],[],{},'2026-04-01');
 assert.match(html,/前 28 天/);
 assert.match(html,/03\/01–03\/28/);
 assert.match(html,/-2.7 kg/);
 assert.doesNotMatch(html,/-3.0 kg/);
 assert.doesNotMatch(compareMonths(rows('2026-03-01',2),rows('2026-02-01',28),[],[],{},'2026-04-01'),/-0.1 kg/);
});
