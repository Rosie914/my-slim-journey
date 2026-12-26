import {aggregatePeriod,shift} from './period-report.mjs';
import {selectGoalStage} from './nutrition.js';

export function weightPace(logs,end,profile={},today=end){
  const {daily}=aggregatePeriod(shift(end,-20),shift(end,1),{weights:logs});
  const groups=[0,7,14].map(i=>{
    const rows=daily.slice(i,i+7).filter(d=>d.weight!==null);
    return {start:daily[i].day,days:rows.length,mean:rows.length?rows.reduce((s,d)=>s+d.weight,0)/rows.length:null};
  });
  const latest=daily.filter(d=>d.weight!==null).at(-1);
  const stage=selectGoalStage(profile,latest?.weight,end);
  const result={groups,stage,eta:null,rate:null,state:'量測不足'};
  if(end>today)return {...result,state:'尚未到所選日期'};
  if(groups.some(g=>g.days<3))return result;
  const [a,b,c]=groups.map(g=>g.mean);
  const first=b-a,last=c-b,rate=(c-a)/2;
  result.rate=rate;
  if(Math.max(Math.abs(first),Math.abs(last))<0.1-1e-9)return {...result,state:'近三週持平'};
  if(first*last<=0||Math.abs(rate)<0.1-1e-9)return {...result,state:'近期有波動'};
  result.state=rate<0?'持續下降':'持續上升';
  const mode=profile.goal_mode||'lose';
  if(!stage||!['gain','lose'].includes(mode))return result;
  const direction=mode==='lose'?-1:1;
  const gap=(Number(stage.target_weight_kg)-c)*direction;
  if(gap<=0)return {...result,note:'最近 7 天均重已達階段目標'};
  if(rate*direction<=0||Math.min(Math.abs(first),Math.abs(last))<0.1-1e-9)return result;
  if(latest.day<shift(end,-2))return {...result,note:'最近 3 天沒有量測，暫不推估'};
  const days=Math.ceil(gap*7/Math.abs(rate)-1e-8);
  if(days>90)return {...result,note:'推算超過 90 天，暫不顯示日期'};
  result.eta=shift(end,Math.max(1,days));
  return result;
}

export function paceCard(logs,end,profile,today){
  const {groups,stage,eta,rate,state,note}=weightPace(logs,end,profile,today);
  const md=d=>d.slice(5).replace('-','/');
  const kg=v=>v.toFixed(2);
  const caption=eta?'預估達標日約 '+eta.replaceAll('-','/'):note||(!stage?'目前沒有可對照的階段目標':rate===null?'每組至少量 3 天，才能比較趨勢':'趨勢尚不足以推估達標日');
  return `<div class="pace-panel">
    <div class="pace-head"><strong>${state}</strong><span>${rate===null?'截至 '+md(end):(rate>0?'+':'')+kg(Math.abs(rate)<0.005?0:rate)+' kg／週'}</span></div>
    <div class="pace-groups">${groups.map(g=>`<div><small>${md(g.start)} 起</small><b>${g.mean===null?'—':kg(g.mean)}</b><small>${g.days} 天</small></div>`).join('')}</div>
    <p>${caption}</p>
    ${stage?`<small>目標 ${Number(stage.target_weight_kg)} kg · 期限 ${stage.target_date.replaceAll('-','/')}</small>`:''}
    <details><summary>查看趨勢算法</summary>
      <p>截至 ${end.replaceAll('-','/')}，往回分成三組 7 天，每天取最後一次有效體重，再算各組平均（kg）。兩次變化都小於 0.1 kg 時標示持平。</p>
      <p>每組至少 3 天、最近 3 天有量測，且均重連續兩次朝目標變化至少 0.1 kg，才用首末均重差除以 2 推算每週速度。日期從所選日按最近一組均重延伸，最遠 90 天，僅供參考。</p>
    </details></div>`;
}
