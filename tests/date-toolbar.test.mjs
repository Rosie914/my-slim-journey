import test from 'node:test';
import assert from 'node:assert/strict';
import {dayCaption,dateToolbar,paintDateToolbar,measurementDrafts} from '../src/date-toolbar.mjs';
import {swipeIntent,swipeDayOffset} from '../src/home-swipe.js';

test('Taipei day labels handle leap day and the year boundary',()=>{
 assert.equal(dayCaption('2026-12-21','2026-12-21'),'12 月 21 日 · 今天');
 assert.equal(dayCaption('2026-12-20','2026-12-21'),'12 月 20 日 · 週日');
 assert.equal(dayCaption('2027-01-01','2026-12-31'),'2027/01/01 週五');
 assert.equal(dayCaption('2028-02-29','2028-03-01'),'2 月 29 日 · 週二');
});
test('each date toolbar provides its own date control and a single pair of arrows',()=>{
 for(const prefix of ['diary','anWeight','anActivity']){
  const bar=dateToolbar(prefix);
  assert.equal((bar.match(/data-day-change=/g)||[]).length,2);
  assert.ok(bar.includes('id="'+prefix+'Today"'));
  assert.ok(bar.includes('aria-controls="'+prefix+(prefix==='diary'?'CalendarGrid':'Calendar')+'"'));
  assert.match(bar,/aria-expanded="false"/);
 }
});
test('arrow labels follow the current mode and Today remains reachable when browsing',()=>{
 const el=()=>({setAttribute(name,value){this[name]=value;}});
 const prev=el(),next=el(),today=el(),toggle=el();
 toggle.parentElement={dataset:{},querySelectorAll:()=>[prev,next],querySelector:()=>today};
 const draw=(open,month)=>paintDateToolbar(toggle,'2026-12-21','2026-12-21',open,month);
 draw(false,'2026-12');
 assert.equal(prev['aria-label'],'前一天');assert.equal(today.hidden,true);
 draw(true,'2027-01');
 assert.equal(toggle['aria-expanded'],'true');assert.equal(next['aria-label'],'下一個月');
 assert.equal(toggle.textContent,'2027 年 1 月');assert.equal(today.hidden,false);
});
test('unsubmitted measurements stay with one date, do not leak into edits or another mount',()=>{
 const form={elements:{weight_kg:{value:'52.1'},body_fat_pct:{value:'21.4'}},dataset:{}};
 const {weight_kg:w,body_fat_pct:f}=form.elements,drafts=measurementDrafts(form);
 drafts.remember('2026-12-31');drafts.restore('2027-01-01');assert.deepEqual([w.value,f.value],['','']);
 w.value='51';drafts.remember('2027-01-01');drafts.restore('2026-12-31');assert.deepEqual([w.value,f.value],['52.1','21.4']);
 form.dataset.editId='edit';w.value='55';drafts.remember('2026-12-31');delete form.dataset.editId;
 drafts.restore('2026-12-31');assert.equal(w.value,'52.1');
 drafts.saved('2026-12-31');drafts.restore('2026-12-31');assert.deepEqual([w.value,f.value],['','']);
 drafts.restore('2027-01-01');assert.deepEqual([w.value,f.value],['51','']);
 measurementDrafts(form).restore('2027-01-01');assert.equal(w.value,'');
});
test('scrolling vertically cannot turn into a date swipe halfway through',()=>{
 const intent=swipeIntent(4,23);
 assert.equal(swipeDayOffset(90,26,250,swipeIntent(90,26,intent)),0);
 assert.equal(swipeDayOffset(-260,12,450,swipeIntent(-260,12)),1);
 assert.equal(swipeDayOffset(135,15,400,swipeIntent(135,15)),-1);
});
