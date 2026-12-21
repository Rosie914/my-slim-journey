import test from 'node:test';
import assert from 'node:assert/strict';
import {homeLayout,moveCard,readLayout,saveLayout} from '../src/home-layout.mjs';
import {trendLineChart,bindTrendSteps} from '../src/trend-charts.js';
import {reportRange,aggregatePeriod} from '../src/period-report.mjs';

const order=['nutrition','quick','activity','coach','weight','fat'];
test('default order, unknown cards, duplicate IDs and missing cards',()=>{
  assert.deepEqual(homeLayout(),{order,hidden:[]});
  assert.deepEqual(homeLayout({order:['weight','x','weight'],hidden:['fat','fat','other']}),
    {order:['weight','nutrition','quick','activity','coach','fat'],hidden:['fat']});
  assert.deepEqual(homeLayout({order:'quick',hidden:1}),homeLayout());
  assert.deepEqual(homeLayout({hidden:order}).hidden,order);
});
test('moves use the final row index and do not mutate the saved order',()=>{
  const saved=homeLayout(),draft=homeLayout(saved);
  draft.order=moveCard(draft.order,'nutrition',5);
  draft.hidden.push('fat');
  assert.deepEqual(draft.order,[...order.slice(1),'nutrition']);
  assert.deepEqual(saved,{order,hidden:[]});
  assert.deepEqual(moveCard(draft.order,'nutrition',0),order);
  for(const index of [-1,6,1.2,NaN])assert.deepEqual(moveCard(order,'quick',index),order);
  assert.deepEqual(moveCard(order,'bogus',1),order);
});
test('settings are isolated by account and contain no measurement data',()=>{
  const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  const layout={order:moveCard(order,'activity',0),hidden:['weight']};
  saveLayout('a',{...layout,weight_kg:65},storage);
  assert.deepEqual(JSON.parse([...values.values()][0]),layout);
  assert.deepEqual(readLayout('b',storage),homeLayout());
  assert.deepEqual(readLayout('a',storage),layout);
  saveLayout('a',homeLayout(),storage);
  assert.deepEqual(readLayout('a',storage),homeLayout());
});
test('corrupted settings and denied storage never break initial rendering',()=>{
  assert.deepEqual(readLayout('a',{getItem:()=>'{'}),homeLayout());
  const blocked=()=>{throw Error('storage denied');};
  assert.deepEqual(readLayout('b',{getItem:blocked}),homeLayout());
  assert.throws(()=>saveLayout('b',homeLayout(),{setItem:blocked}),/denied/);
});
test('week and month opening days are empty, recent seven days still covers yesterday',()=>{
  assert.equal(reportRange('week','2026-12-21','2026-12-21').days,0);
  assert.equal(reportRange('month','2027-01-01','2027-01-01').days,0);
  const range=reportRange('recent','2027-01-01','2027-01-01');
  assert.equal(range.start,'2026-12-25');
  assert.equal(range.end,'2027-01-01');
});
test('report charts navigate measurements only, and show no arrows for a single day',()=>{
  const period=aggregatePeriod('2026-12-18','2026-12-21',{weights:[18,20].map(d=>({logged_at:'2026-12-'+d+'T03:00Z',weight_kg:60+d/10}))});
  const points=period.daily.map(d=>({date:d.day,value:d.weight}));
  const chart=p=>trendLineChart(p,{panel:true,label:'體重',unit:'kg'});
  assert.equal((chart(points).match(/data-chart-point=/g)||[]).length,2);
  assert.equal((chart(points).match(/data-step=/g)||[]).length,2);
  assert.doesNotMatch(chart(points.slice(0,2)),/data-step=/);
  assert.doesNotMatch(chart([]),/data-chart-point=/);
  assert.equal(period.summary.weight.days,2);
});
test('chart arrows only act on the selected graph and stop at the endpoints',()=>{
  let listener,selected=1;
  const points=[0,1].map(i=>({getAttribute:()=>String(i===selected),dispatchEvent:()=>{selected=i;}}));
  const graph={querySelectorAll:()=>points};
  const step=n=>listener({target:{closest:()=>({closest:()=>graph,dataset:{step:String(n)}})}});
  bindTrendSteps({addEventListener:(key,fn)=>{assert.equal(key,'click');listener=fn;}});
  const prior=globalThis.MouseEvent;
  try{
    globalThis.MouseEvent=class {};
    step(-1);assert.equal(selected,0);
    step(-1);assert.equal(selected,0);
    step(1);assert.equal(selected,1);
    step(1);assert.equal(selected,1);
  }finally{if(prior)globalThis.MouseEvent=prior;else delete globalThis.MouseEvent;}
});
