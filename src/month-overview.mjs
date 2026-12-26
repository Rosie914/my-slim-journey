import {summarizeRangeDeficit} from './deficit-insights.js';
import {selectGoalStage} from './nutrition.js';
import {shift} from './period-report.mjs';

const md=d=>d.slice(5).replace('-','/');
const number=n=>n.toLocaleString('zh-TW');
const value=n=>n.toFixed(1);

export function change(daily,key){
  const samples=daily.filter(row=>Number.isFinite(row[key]));
  if(!samples.length)return null;
  const first=samples[0],last=samples.at(-1);
  return {first:first[key],last:last[key],from:first.day,to:last.day,
    diff:samples.length>1?Math.round((last[key]-first[key])*10)/10:null};
}

function measure(label,unit,metric){
  if(!metric)return `<div>${label}<b>尚無量測</b></div>`;
  const {first,last,from,to,diff}=metric;
  if(diff===null)return `<div>${label}<b>${value(last)} ${unit}</b><small>${md(to)} · 僅量測一天</small></div>`;
  const changeUnit=unit==='%'?' 個百分點':' kg';
  return `<div>${label}變化<b>${diff>0?'+':diff<0?'−':''}${value(Math.abs(diff))}<small>${changeUnit}</small></b>
    <small>${value(first)} → ${value(last)} ${unit}</small><small>${md(from)} – ${md(to)}</small></div>`;
}

function progress(profile,weight,end){
  const mode=profile.goal_mode||'lose';
  const stage=selectGoalStage(profile,weight?.last,end);
  if(!stage||!['lose','gain'].includes(mode))return '';
  const target=Number(stage.target_weight_kg),start=Number(profile.start_weight_kg);
  const direction=mode==='lose'?1:-1;
  const gap=weight?(weight.last-target)*direction:null;
  const span=(start-target)*direction;
  const percent=gap!==null&&start>0&&span>0?Math.max(0,Math.min(100,Math.floor((start-weight.last)*direction/span*100+1e-7))):null;
  const status=gap===null?'缺少體重紀錄':gap<=0?'已達此目標':'還差 '+(gap<0.05?'不到 0.1':value(gap))+' kg';
  return `<div class="month-stage"><div><strong>階段目標 ${value(target)} kg</strong><span>${status}</span></div>
    ${percent===null?'':`<progress aria-label="從起始體重到階段目標" max="100" value="${percent}"></progress>`}
    <small>${percent===null?'':'從 '+value(start)+' kg 起算 · '+percent+'% · '}期限 ${stage.target_date.replaceAll('-','/')}</small></div>`;
}

export function monthOverview(range,daily,meals,activities,goal,profile,today){
  if(!daily.length)return '';
  const last=shift(range.end,-1);
  const report=summarizeRangeDeficit(meals,goal,range.start,last,today,activities);
  const {knownSum,knownDays,elapsedDays,appleDays}=report;
  const label=!knownDays?'累積熱量收支':knownSum>0?'累積赤字':knownSum<0?'累積盈餘':'收支平衡';
  const weight=change(daily,'weight'),fat=change(daily,'bodyFat');
  const stage=progress(profile,weight,last);
  return `<section class="month-overview" aria-label="每月減脂總覽">
    <header><strong>每月減脂總覽</strong><span>${knownDays} / ${elapsedDays} 天可計算</span></header>
    <div class="month-energy"><span>${label}</span><b>${knownDays?number(Math.abs(knownSum))+' kcal':'—'}</b></div>
    ${knownDays?`<small class="month-source">Apple 總消耗 ${appleDays} 天 · 估算消耗 ${knownDays-appleDays} 天</small>`:''}
    <div class="month-measures">${measure('體重','kg',weight)}${measure('體脂率','%',fat)}</div>
    ${stage}
    <details><summary>計算方式與缺漏${elapsedDays>knownDays?' · '+(elapsedDays-knownDays)+' 天未計入':''}</summary>
      <p>每日消耗扣除已吃餐點，再合計有數值的已結束日期。漏記餐點可能使赤字偏高。</p>
      ${knownDays>appleDays?'<p>缺少 Apple 總消耗時，以目前估算的基礎代謝 × 1.2 加上去重後的運動消耗。</p>':''}
      <p>比較本月首末量測日，每天採最後一筆有效值。${stage?'階段依目前設定與報表截止日推算，進度採本月最後量得的體重。':''}</p>
      ${report.days.filter(d=>d.estimate===null).map(d=>`<div class="month-missing">${md(d.date)} · ${d.status}</div>`).join('')}
    </details>
  </section>`;
}
