import test from 'node:test';
import assert from 'node:assert/strict';
import {trendLineChart} from '../src/trend-charts.js';

const chart = (values,target=null) => trendLineChart(values.map((value,i)=>({
  date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10), value
})),{unit:'%',label:'體脂',panel:true,target});

test('Actual measurements only, including isolated days and a trailing gap',()=>{
  const html=chart([24,null,23.8,23.6,null],19);
  assert.match(html,/<path d="M[^"]+ M[^"]+ L/);
  assert.equal(html.match(/data-chart-point=/g).length,3);
  assert.equal(html.match(/aria-pressed="true"/g).length,1);
  assert.match(html,/aria-pressed="true" aria-label="2026-01-04：23.6 %"/);
  assert.match(html,/目標 19.0%/);
  assert.doesNotMatch(html,/stroke-dasharray/);
});

test('Dense lines keep accessible targets, even with no intermediate dot',()=>{
  const html=chart(Array(90).fill(22),22.2);
  assert.equal(html.match(/data-chart-point=/g).length,90);
  assert.match(html,/class="msj-chart-dot" r="0"/);
  assert.match(html,/stroke-dasharray/);
  assert.doesNotMatch(html,/NaN|Infinity/);
});

test('No measurement, one measurement, and 7 or 30 days',()=>{
  assert.doesNotMatch(chart([null,NaN]),/<svg|NaN|Infinity/);
  assert.match(chart([23]),/23.0%&#10;01\/01/);
  for(const days of [7,30]){
    const html=chart(Array(days).fill(23));
    assert.match(html,/class="msj-chart-dot" r="2(\.7)?"/);
    assert.equal(html.match(/data-chart-point=/g).length,days);
  }
});
