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

export function monthOverview(range,daily,meals,activities,goal,profile,today,prior=[]){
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
    ${compareMonths(daily,prior,meals,activities,goal,today)}
    <details><summary>計算方式與缺漏${elapsedDays>knownDays?' · '+(elapsedDays-knownDays)+' 天未計入':''}</summary>
      <p>每日消耗扣除已吃餐點，再合計有數值的已結束日期。漏記餐點可能使赤字偏高。</p>
      ${knownDays>appleDays?'<p>缺少 Apple 總消耗時，以目前估算的基礎代謝 × 1.2 加上去重後的運動消耗。</p>':''}
      <p>比較本月首末量測日，每天採最後一筆有效值。${stage?'階段依目前設定與報表截止日推算，進度採本月最後量得的體重。':''}</p>
      ${report.days.filter(d=>d.estimate===null).map(d=>`<div class="month-missing">${md(d.date)} · ${d.status}</div>`).join('')}
    </details>
  </section>`;
}

export function compareMonths(current,prior,meals,activities,goal,today){
  const days=Math.min(current.length,prior.length);
  if(!days)return '';
  function column(rows){
    const same=rows.slice(0,days);
    const r=summarizeRangeDeficit(meals,goal,same[0].day,same.at(-1).day,today,activities);
    const metric=(key,unit)=>{
      const n=same.filter(d=>Number.isFinite(d[key])).length;
      const diff=change(same,key)?.diff;
      return [n>=3?(diff>0?'+':'')+value(diff)+unit:'—',n];
    };
    const mean=r.knownDays?Math.round(r.knownSum/r.knownDays):0;
    return [md(same[0].day)+'–'+md(same.at(-1).day),
      [r.knownDays>=3?(mean>0?'+':'')+number(mean):'—',r.knownDays],
      metric('weight',' kg'),metric('bodyFat','')];
  }
  const left=column(prior),right=column(current);
  const cell=([v,n])=>`<div><b>${v}</b><small>${n} 天</small></div>`;
  return `<details class="month-compare"><summary>與上月同期比較 · 前 ${days} 天</summary>
    <div class="pace-compare"><small>指標</small><small>${left[0]}</small><small>${right[0]}</small>
    ${['日均收支','體重變化','體脂變化'].map((label,i)=>`<span>${label}</span>${cell(left[i+1])}${cell(right[i+1])}`).join('')}</div>
    <p>各項至少 3 天有資料才顯示。日均收支以 kcal 計，正數為赤字，負數為盈餘。體重與體脂比較各期首末量測，體脂單位為百分點。</p>
    </details>`;
}
