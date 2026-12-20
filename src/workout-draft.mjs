import {taipeiDay} from './activity-dedupe.js';

const fields=['activity_type','calories_burned','steps','notes'];
export function lastWorkout(records,date){
  let latest=null,stamp=-Infinity;
  for(const row of records){
    const name=String(row.activity_type||'').trim(),minutes=Number(row.duration_minutes);
    const at=Date.parse(row.logged_at);
    if(!name||name.length>80||/^Apple\s*健康(?:每日摘要)?$/i.test(name))continue;
    if(!Number.isInteger(minutes)||minutes<1||minutes>1440)continue;
    if(!Number.isFinite(at)||at<=stamp||taipeiDay(at)>date)continue;
    latest={name,minutes,date:taipeiDay(at)};stamp=at;
  }
  return latest;
}
export const stepMinutes=(value,step)=>Math.max(1,Math.min(1440,Number(value)+step));

// Owned by a single activity view. No local storage, cross-user drafts or auto-saves.
export function workoutDrafts(form,editor,wheel,status,isBusy){
  const drafts=new Map(),input=form.elements,options=form.querySelector('.workout-details');
  const toggle=form.querySelector('[data-duration-toggle]');
  for(const delta of [-5,5]){
    const b=document.createElement('button');
    b.type='button';b.dataset.durationStep=String(delta);
    b.textContent=delta<0?'−5':'+5';
    b.setAttribute('aria-label',(delta<0?'減少':'增加')+' 5 分鐘');
    b.onclick=()=>{
      if(isBusy())return;
      wheel.commit();wheel.set(stepMinutes(input.duration_minutes.value,delta));
    };
    if(delta<0)toggle.before(b);else toggle.after(b);
  }
  const changed=()=>fields.some(k=>input[k].value!=='')||input.duration_minutes.value!=='30';
  function remember(date){
    if(form.dataset.editId)return;
    if(editor.open)wheel.commit();else wheel.close();
    if(!changed()){drafts.delete(date);return;}
    const values=Object.fromEntries(fields.map(k=>[k,input[k].value]));
    drafts.set(date,{values,minutes:input.duration_minutes.value,details:options.open});
  }
  function reset(date){
    form.reset();delete form.dataset.editId;
    wheel.set(30);input.logged_at.value=date;
    form.querySelector('[type="submit"]').textContent='儲存活動';
    form.querySelector('#anActivityCancel').hidden=true;
    status.textContent='';
  }
  function restore(date){
    const saved=drafts.get(date);
    reset(date);
    if(saved){
      for(const key of fields)input[key].value=saved.values[key];
      options.open=saved.details;wheel.set(saved.minutes);editor.open=true;
      status.textContent='已帶回這天的草稿，儲存後才會記錄。';
    }
    return !!saved;
  }
  return {remember,restore,reset,changed,has:date=>drafts.has(date),drop:date=>drafts.delete(date)};
}
