// Lightweight, accessible SVG line charts. Missing dates remain gaps.
// All weight and body-fat dates follow the same Taiwan calendar used by
// meal records, Apple Fitness syncing, the home dashboard and Coach.
const trendDateTW = new Intl.DateTimeFormat('en-CA', {
  timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'
});
const twDay = (date = new Date()) => trendDateTW.format(date);
const shiftTwDay = (date, days) => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0,10);
};
export function periodStats(points){
  const values=points.flatMap(({value})=>value!=null&&value!==''&&Number.isFinite(Number(value))?[Number(value)]:[]);
  const days=values.length;
  return {days,mean:days?values.reduce((a,b)=>a+b,0)/days:null,change:days>1?values.at(-1)-values[0]:null};
}
export function weekSummary(points,unit){
  const {days,mean}=periodStats(points);
  return days?'7 天平均 '+mean.toFixed(1)+unit+' · 量測 '+days+' 天':'近 7 天尚無量測';
}
function summaryRow(points,unit){
  const {mean,change}=periodStats(points);
  if(mean===null)return '';
  const delta=change===null?'':Math.abs(change)<.05?'首末持平':'首末差 '+(change>0?'+':'−')+Math.abs(change).toFixed(1)+(unit==='%'?' 個百分點':' kg');
  return '<div class="trend-values"><span>平均 <b>'+mean.toFixed(1)+unit+'</b></span><span>'+delta+'</span></div>';
}
export function trendLineChart(points, {unit = '', target = null, color = '#b58bc4', label = '變化趨勢', height = 160, panel = false} = {}) {
  const safe = v => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const known = points.flatMap(({date,value},i) =>
    value == null || !Number.isFinite(Number(value)) ? [] : [{i,date:String(date),value:Number(value)}]);
  const hasTarget = target != null && Number.isFinite(Number(target));
  const values = known.map(p => p.value);
  const low = Math.min(...values), high = Math.max(...values);
  const pad = Math.max((high-low)*.16, unit === '%' ? .35 : unit === 'kg' ? .3 : 20);
  // Keep distant goals in the header so the recorded changes remain legible.
  const showLine = hasTarget && target >= low-pad && target <= high+pad;
  const goal = hasTarget ? `<span class="msj-trend-goal ${showLine?'in-range':''}">目標 ${Number(target).toFixed(1)}${safe(unit)}</span>` : '';
  const title = panel ? `<div class="msj-trend-metric"><h3>${safe(label)}</h3><small>${known.length} 天有紀錄${goal}</small></div>` : '';
  if (!known.length) return title + `<p class="msj-trend-empty">尚無可顯示的${safe(label)}紀錄</p>`;
  if (showLine) values.push(Number(target));
  const min = Math.max(0, Math.floor((Math.min(...values)-pad)*10)/10);
  const max = Math.ceil((Math.max(...values)+pad)*10)/10;
  const W=340, L=37, R=12, T=13, bottom=height-30;
  const x = i => L+(W-L-R)*(points.length === 1 ? .5 : i/(points.length-1));
  const y = v => bottom-(v-min)/(max-min)*(bottom-T);
  const fmt = v => Number(v).toLocaleString('zh-TW',{maximumFractionDigits:1});
  const day = date => safe(String(date).slice(5).replace('-','/'));
  const readout = p => {
    const number = p.value.toLocaleString('zh-TW',{minimumFractionDigits:1,maximumFractionDigits:1})
      + (unit === '%' ? '' : ' ') + safe(unit);
    return panel ? number + '&#10;' + day(p.date) : day(p.date) + ' · ' + number;
  };
  const latest = known.at(-1);
  const selected = `<p class="msj-trend-selected" aria-live="polite">${readout(latest)}</p>`;
  const readoutControls = panel&&known.length>1?`<div class="step-readout"><button type="button" data-step="-1" aria-label="上一筆${safe(label)}">‹</button>${selected}<button type="button" data-step="1" aria-label="下一筆${safe(label)}" disabled>›</button></div>`:selected;
  const grid = [max, Math.round((max+min)*5)/10, min].map(v => `
    <line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="#eee9ed"/>
    <text x="${L-8}" y="${y(v)+4}" text-anchor="end" class="msj-chart-axis">${fmt(v)}</text>`).join('');
  const targetLine = showLine ? `<line x1="${L}" x2="${W-R}" y1="${y(target)}" y2="${y(target)}" stroke="#aa96ac" stroke-dasharray="5 5" stroke-width="1.4"/>` : '';
  const ticks = points.length >= 7 ? [0, Math.floor((points.length-1)/2), points.length-1] :
    points.length === 1 ? [0] : [0, points.length-1];
  const dates = ticks.map(i => `<text x="${x(i)}" y="${height-6}" text-anchor="${points.length===1?'middle':i===0?'start':i===points.length-1?'end':'middle'}" class="msj-chart-axis">${day(points[i].date)}</text>`).join('');
  // Start a new subpath after every unmeasured day.
  const path = known.map(({i,value},k) =>
    (known[k-1]?.i === i-1 ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(value).toFixed(2)).join(' ');
  const marks = known.map((p,k) => {
    const prev = known[k-1], next = known[k+1];
    const cx = x(p.i), cy = y(p.value);
    // Split adjacent hit areas at their midpoint. Leave long gaps inactive.
    const left = prev ? Math.min(22,(cx-x(prev.i))/2) : 22;
    const right = next ? Math.min(22,(x(next.i)-cx)/2) : 22;
    const isolated = prev?.i !== p.i-1 && next?.i !== p.i+1;
    const radius = isolated ? 2.9 : points.length <= 7 ? 2.7 : points.length <= 40 ? 2 : 0;
    const description = `${safe(p.date)}：${fmt(p.value)} ${safe(unit)}`;
    return `<g class="msj-chart-point" transform="translate(${cx} ${cy})">
      <rect x="${-left}" y="${T-cy-8}" width="${left+right}" height="${bottom-T+16}" fill="transparent"
        tabindex="0" role="button" aria-pressed="${p===latest}" aria-label="${description}" data-chart-point="${readout(p)}"><title>${description}</title></rect>
      <circle class="msj-chart-dot" r="${radius}" fill="${safe(color)}" aria-hidden="true" pointer-events="none"/>
      <g class="msj-chart-highlight" aria-hidden="true" pointer-events="none">
        <circle r="8" fill="${safe(color)}" opacity=".17"/>
        <circle r="4.5" fill="${safe(color)}" stroke="#fff" stroke-width="1.6"/>
      </g>
    </g>`;
  }).join('');
  return `<div class="msj-trend-graph">
    ${panel ? `<div class="msj-trend-summary">${title}${readoutControls}</div>` : ''}
    <svg viewBox="0 0 ${W} ${height}" role="group" aria-label="${safe(label)}折線圖，${known.length} 筆有效資料" preserveAspectRatio="xMidYMid meet">
      ${grid}${targetLine}
      <path d="${path}" fill="none" stroke="${safe(color)}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      ${marks}${dates}
    </svg>${panel ? '' : selected}</div>`;
}

export function goalProgress(start,current,target,unit,lowerIsBetter=true){
  if (![start,current,target].every(v=>v!=null&&Number.isFinite(Number(v)))) return '<p class="msj-trend-empty">設定目標並記錄數值後，即可顯示進度</p>';
  start=Number(start);current=Number(current);target=Number(target);
  const span=lowerIsBetter?start-target:target-start;
  const progress=span>0?Math.max(0,Math.min(100,(lowerIsBetter?start-current:current-start)/span*100)):current===target?100:0;
  const remaining=lowerIsBetter?Math.max(0,current-target):Math.max(0,target-current);
  return `<div class="msj-goal-progress"><div class="msj-goal-progress-label"><span>目標進度 ${Math.round(progress)}%</span><span>${remaining===0?'已達目標':`還差 ${remaining.toFixed(1)} ${unit}`}</span></div><div class="msj-goal-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress)}"><span style="width:${progress}%"></span></div></div>`;
}

export async function mountWeightTrends(db,uid,profile){
  const anchor=document.getElementById('anWeightTrend');
  if(!anchor)return;
  const existing=document.getElementById('msjWeightTrendPanel');
  if(existing)existing.remove();
  const panel=document.createElement('section');panel.id='msjWeightTrendPanel';panel.className='card msj-trends-panel';
  panel.innerHTML='<div class="msj-trend-heading"><h2>體重與體脂趨勢</h2><span data-as-of></span></div><div class="msj-trend-period" role="group" aria-label="趨勢期間"><button type="button" data-period="7" aria-pressed="false">7 天</button><button type="button" data-period="30" class="active" aria-pressed="true">30 天</button><button type="button" data-period="90" aria-pressed="false">90 天</button></div><div id="msjWeightTrendContent">正在載入…</div><p class="msj-trend-hint">點圖或按箭頭逐筆查看，未量測日留白</p>';
  const legacyCard=anchor.closest('section.card');
  legacyCard?.before(panel);
  if(legacyCard)legacyCard.hidden=true;
  let period=30,version=0,rows=[],endDate,error=null,loading=false;
  const content=panel.querySelector('#msjWeightTrendContent');
  const events=anchor;
  events.addEventListener('measurement-change',e=>{if(panel.isConnected)void reload(e.detail);});
  panel.addEventListener('click',event=>{
    const button=event.target.closest('[data-step]');
    if(!button)return;
    const graph=button.closest('.msj-trend-graph'),points=[...graph.querySelectorAll('[data-chart-point]')];
    const index=points.findIndex(p=>p.getAttribute('aria-pressed')==='true');
    points[index+Number(button.dataset.step)]?.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  });
  async function reload(day){
    const current=++version,collected=[];
    endDate=day||twDay();loading=true;rows=[];error=null;
    panel.querySelector('[data-as-of]').textContent='截至 '+endDate.replaceAll('-','/');
    content.textContent='正在載入…';
  try {
    const since=new Date(shiftTwDay(endDate,-89)+'T00:00:00+08:00');
    const until=new Date(shiftTwDay(endDate,1)+'T00:00:00+08:00');
    let complete=false;
    for(let page=0;page<20;page++){
      const {data,error:e}=await db.from('weight_logs').select('id,weight_kg,body_fat_pct,logged_at').eq('user_id',uid).gte('logged_at',since.toISOString()).lt('logged_at',until.toISOString()).order('logged_at',{ascending:true}).order('id').range(page*500,page*500+499);
      if(e)throw e;if(!panel.isConnected||version!==current)return;collected.push(...(data||[]));if(!data||data.length<500){complete=true;break;}
    }
    if(!complete)throw Error('紀錄過多，無法完整顯示 90 天趨勢');
    rows=collected.sort((a,b)=>Date.parse(a.logged_at)-Date.parse(b.logged_at)||String(a.id).localeCompare(String(b.id)));
  }catch(e){if(version!==current)return;error=e;}
    if(!panel.isConnected||version!==current)return;
    loading=false;draw();
  }
  function draw(){
    if(loading)return;
    if(error){content.textContent='趨勢資料載入失敗：'+error.message;return;}
    const today=endDate;
    const dates=Array.from({length:period},(_,i)=>shiftTwDay(today,i-period+1));
    const byDay=new Map();for(const r of rows){const day=twDay(new Date(r.logged_at));const p=byDay.get(day)||{};if(Number(r.weight_kg)>0)p.weight=Number(r.weight_kg);if(r.body_fat_pct!=null&&Number(r.body_fat_pct)>0)p.fat=Number(r.body_fat_pct);byDay.set(day,p);}
    const weights=dates.map(date=>({date,value:byDay.get(date)?.weight??null}));
    const fats=dates.map(date=>({date,value:byDay.get(date)?.fat??null}));
    const targetFat=profile?.target_body_fat_pct==null?null:Number(profile.target_body_fat_pct);
    content.innerHTML = `
      <div class="msj-trend-section">${trendLineChart(weights,{unit:'kg',label:'體重',color:'#847193',panel:true})}${summaryRow(weights,' kg')}</div>
      <div class="msj-trend-section">${trendLineChart(fats,{unit:'%',label:'體脂',color:'#b37c8e',target:targetFat,panel:true})}${summaryRow(fats,'%')}</div>`;
  }
  panel.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{period=Number(b.dataset.period);panel.querySelectorAll('[data-period]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b));});draw();});
  await reload(document.getElementById('measureDate')?.dateTime);
}
