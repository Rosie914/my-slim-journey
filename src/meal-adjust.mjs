import {intakeState} from './diary-actions.mjs';
import {editPortionControl} from './meal-portion.mjs';
import {shift} from './period-report.mjs';

const metrics=['calories','protein_g','carbs_g','fat_g'];
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
const known=value=>(typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isFinite(+value)&&+value>=0;
const round=n=>Math.round(n*10000)/10000;

export function editTotals(items){
  return Object.fromEntries(metrics.map(k=>[k,items.length&&items.every(x=>known(x[k]))?items.reduce((s,x)=>s+Number(x[k]),0):null]));
}
export function editSource(meal,planned,future,prior,items){
  if(future||planned)return 'planned';
  if(meal.source!=='planned')return meal.source;
  if(prior&&prior!=='planned')return prior;
  return intakeState({...meal,meal_items:items},true);
}

// Each preset uses the original portion of every current row, even after another preset.
// Read the entire set before changing any row. An incomplete or custom row opts out the whole meal.
export function portionStep(controls,factor){
  if(controls.length<2||![.25,.5,.75,1].includes(factor))return null;
  const before=[],after=[];
  for(const c of controls){
    if(!c||!(c.count>0)||!Number.isFinite(c.count)||!known(c.value)||+c.value<.001)return null;
    const next=round(c.count*factor);
    if(next<.001||!Number.isFinite(next))return null;
    before.push(+c.value);after.push(next);
  }
  return {before,after,same:before.every((v,i)=>v===after[i])};
}

export function mountMealAdjust(form,{meal,types,date,today,visibleDate,dialogDate}){
  const q=s=>form.querySelector(s),all=s=>[...form.querySelectorAll(s)];
  const select=form.elements.meal_type,when=form.elements.meal_date,clock=form.elements.time;
  const target=q('[data-items]'),footer=q('[data-edit-footer]'),submit=q('[type=submit]');
  let planned=meal.source==='planned',undo=null,applying=false;
  const selector=document.createElement('div');
  selector.className='ms-smart-meals';selector.setAttribute('role','group');selector.setAttribute('aria-label','修改餐別');
  for(const [value,label] of Object.entries(types)){
    const button=document.createElement('button');
    button.type='button';button.textContent=label;button.dataset.editType=value;
    button.onclick=()=>{select.value=value;drawState();};
    selector.append(button);
  }
  select.closest('label').hidden=true;
  form.prepend(selector);
  for(const b of all('[data-edit-eaten]'))b.onclick=()=>{
    if(when.value>today())return;
    planned=b.dataset.editEaten==='no';drawState();
  };
  const quick=q('[data-edit-dates]');
  for(const [i,label] of ['昨天','今天','明天'].entries()){
    const button=document.createElement('button');
    button.type='button';button.textContent=label;button.dataset.editDay=String(i-1);
    button.onclick=()=>{when.value=shift(today(),i-1);drawState();};
    quick.append(button);
  }
  function drawState(){
    const dest=when.value,day=today(),later=dest>day,unrecorded=later||planned;
    for(const b of selector.children)b.setAttribute('aria-pressed',String(b.dataset.editType===select.value));
    for(const b of quick.children)b.setAttribute('aria-pressed',String(dest===shift(day,Number(b.dataset.editDay))));
    for(const b of all('[data-edit-eaten]')){
      b.disabled=later&&b.dataset.editEaten==='yes';
      b.setAttribute('aria-pressed',String(unrecorded===(b.dataset.editEaten==='no')));
    }
    q('[data-clock]').textContent=(clock.value||'時間')+' · 日期與備註';
    dialogDate.textContent=(dest?visibleDate(dest):'請選日期')+(later?' · 未來日期先記為未吃':'');
    submit.textContent=dest&&dest!==date?'移到 '+Number(dest.slice(5,7))+'/'+Number(dest.slice(8,10)):'儲存修改';
    q('[data-edit-count]').textContent=(unrecorded?'未吃 · ':'')+target.children.length+' 項';
  }
  function draw(){
    drawState();
    const rows=[...target.children];
    const totals=editTotals(rows.map(row=>Object.fromEntries(metrics.map(k=>{
      const input=row.querySelector('[data-n="'+k+'"]');
      return [k,input.validity.badInput?null:input.value];
    }))));
    q('[data-edit-kcal]').textContent=totals.calories==null?'熱量待補':fmt.format(totals.calories)+' kcal';
    q('[data-edit-macros]').textContent=metrics.slice(1).map((k,i)=>['蛋白質','碳水','脂肪'][i]+' '+(totals[k]==null?'—':fmt.format(totals[k])+'g')).join(' · ');
    const controls=rows.map(editPortionControl);
    const section=q('[data-whole]');
    section.hidden=rows.length<2||controls.some(c=>!c);
    for(const b of all('[data-whole-factor]')){
      const step=portionStep(controls,Number(b.dataset.wholeFactor));
      b.disabled=!step;
      b.setAttribute('aria-pressed',String(!!step?.same));
    }
    q('[data-back-portion]').hidden=!undo;
  }
  function apply(controls,values){
    applying=true;
    try{controls.forEach((c,i)=>c.set(values[i]));}finally{applying=false;draw();}
  }
  q('[data-whole]').onclick=e=>{
    const b=e.target.closest('[data-whole-factor]');
    if(!b||b.disabled)return;
    const controls=[...target.children].map(editPortionControl);
    const step=portionStep(controls,Number(b.dataset.wholeFactor));
    if(!step||step.same)return;
    undo=step.before;
    apply(controls,step.after);
  };
  q('[data-back-portion]').onclick=()=>{
    const controls=[...target.children].map(editPortionControl),values=undo;
    if(!values||controls.length!==values.length||controls.some(c=>!c))return;
    undo=null;apply(controls,values);
  };
  footer.prepend(q('.edit-undo'));
  form.addEventListener('input',event=>{
    if(applying)return;
    if(target.contains(event.target)){undo=null;draw();}
    else if(event.target===clock||event.target===when)drawState();
  });
  form.addEventListener('edit-items',()=>{undo=null;draw();});
  form.addEventListener('invalid',e=>{
    for(let el=e.target.closest('details');el&&form.contains(el);el=el.parentElement.closest('details'))el.open=true;
  },true);
  draw();
  return ()=>planned;
}
