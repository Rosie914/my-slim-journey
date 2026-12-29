import {monthDays,dateMark,toneKey,calendarColorHint} from './diary-tools.mjs';
import {calendarValues,mondayIndex,metricPreference} from './value-calendar.mjs';
import {loadBalanceMonth,loadHistoryAll} from './deficit-insights.js';

const modes={calories:'攝取',carbs_g:'碳水',activeCalories:'活動',balance:'收支',weight_kg:'體重'};
const units={calories:'kcal',carbs_g:'g',activeCalories:'kcal',balance:'kcal',weight_kg:'kg'};
const taipei=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei'});
function move(month,offset){
  const [year,number]=month.split('-').map(Number);
  return new Date(Date.UTC(year,number-1+offset,1)).toISOString().slice(0,7);
}

export function mountHomeMonth({trigger,db,uid,selected,today,goals,pick}){
  trigger.onclick=()=>{
    const dialog=document.createElement('dialog');
    dialog.className='home-month';dialog.setAttribute('aria-label','數據月曆');
    dialog.innerHTML=`<header><b>數據月曆</b><button type="button" data-close aria-label="關閉月曆">×</button></header>
      <div class="hm-month"><button type="button" data-prev aria-label="上一個月">‹</button><strong></strong><button type="button" data-next aria-label="下一個月">›</button></div>
      <div class="hm-modes" role="group" aria-label="顯示指標">${Object.entries(modes).map(([key,label])=>`<button type="button" data-key="${key}">${label}</button>`).join('')}</div>
      <p class="hm-status" role="status"></p><div class="hm-grid"></div><div class="hm-legend">${toneKey()}</div>
      <footer><label>跳至日期 <input type="date" value="${selected}"></label><button type="button" data-now>今天</button></footer>`;
    trigger.closest('#overview-page').append(dialog);
    const q=s=>dialog.querySelector(s),grid=q('.hm-grid'),status=q('.hm-status');
    let month=selected.slice(0,7),metric=metricPreference(uid,'home-month',Object.keys(modes)),version=0;
    const cache=new Map();
    function once(key,read){
      if(!cache.has(key))cache.set(key,read().catch(err=>{cache.delete(key);throw err}));
      return cache.get(key);
    }
    function choose(day){dialog.close();pick(day);}
    async function draw(){
      const token=++version,key=metric,current=month;
      const next=move(current,1),start=current+'-01',end=next+'-01';
      const count=new Date(Date.parse(end+'T00:00Z')-86400000).getUTCDate();
      const dates=Array.from({length:count},(_,i)=>current+'-'+String(i+1).padStart(2,'0'));
      const nutrition=key==='calories'||key==='carbs_g';
      const legend=q('.hm-legend');
      legend.hidden=true;
      function paint(cells=new Map()){
        grid.innerHTML=[...'一二三四五六日'].map(x=>'<span>'+x+'</span>').join('')+'<i></i>'.repeat(mondayIndex(start))+dates.map(date=>{
          const cell=cells.get(date);
          return `<button type="button" data-day="${date}" aria-pressed="${date===selected}" ${date===today?'aria-current="date"':''} aria-label="${date}，${modes[key]}，${cell?.text||'無數值'}">${Number(date.slice(-2))}${cell?.html||''}</button>`;
        }).join('');
      }
      q('.hm-month strong').textContent=current.replace('-',' 年 ')+' 月';
      for(const b of dialog.querySelectorAll('[data-key]'))b.setAttribute('aria-pressed',String(b.dataset.key===key));
      paint();status.textContent='讀取中…';
      const rows=(table,fields)=>once(current+table,()=>loadHistoryAll(db,table,uid,fields,start,end));
      const cells=new Map();
      let note='';
      try{
        if(nutrition||key==='balance'){
          const meals=await rows('meals','eaten_at,source,meal_items(calories,protein_g,carbs_g)');
          if(key==='balance'){
            const result=await once(current+'balance',()=>loadBalanceMonth(db,uid,current,meals,async d=>(await goals([d])).get(d),today));
            for(const [day,cell] of result.dates)cells.set(day,cell);
            note='＋ 赤字　− 盈餘 · 今天為暫時差額';
          }else{
            const marks=monthDays(meals,today,taipei);
            const actual=[...marks.keys()].filter(d=>marks.get(d).actual).sort();
            let targets=new Map();
            if(actual.length){
              try{targets=await once(current+'goals',()=>goals(actual));}
              catch{note='目標暫時無法讀取';}
            }
            for(const [day,mark] of marks)cells.set(day,dateMark(mark,key,targets.get(day)));
            const hasGoals=[...targets.values()].some(g=>g.ready);
            if(hasGoals)note=calendarColorHint;
            if(token===version)legend.hidden=!hasGoals;
          }
        }else{
          const weight=key==='weight_kg';
          const records=await rows(weight?'weight_logs':'activity_logs',weight?'logged_at,weight_kg':'*');
          const {values,format}=calendarValues(records,key,current);
          for(const [day,value] of values)cells.set(day,{html:'<small>'+format(value)+'</small>',text:format(value)+' '+units[key]});
        }
        if(token!==version||!dialog.open)return;
        paint(cells);
        status.textContent=(key==='activeCalories'?'全天活動消耗':modes[key])+'（'+units[key]+'）'+(note?' · '+note:'');
      }catch{if(token===version&&dialog.open)status.innerHTML='讀取失敗 <button type="button" data-retry>再試一次</button>';}
    }
    dialog.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.hasAttribute('data-close'))return dialog.close();
      if(b.dataset.day)return choose(b.dataset.day);
      if(b.hasAttribute('data-now'))return choose(today);
      if(b.dataset.key){metric=b.dataset.key;metricPreference(uid,'home-month',Object.keys(modes),metric);}
      if(b.hasAttribute('data-prev'))month=move(month,-1);
      if(b.hasAttribute('data-next'))month=move(month,1);
      void draw();
    };
    q('input').onchange=e=>{if(e.target.value)choose(e.target.value);};
    dialog.onclose=()=>{version++;dialog.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});};
    dialog.showModal();void draw();
  };
}
