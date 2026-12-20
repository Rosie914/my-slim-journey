// Compact opt-in scroll picker; retain the existing duration_minutes form field.
export function normalizeDuration(value){
 const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=1440?n:30;
}
export function durationFromParts(hours,minutes){
 if(!Number.isInteger(hours)||hours<0||hours>24||!Number.isInteger(minutes)||minutes<0||minutes>59)return 30;
 return Math.max(1,Math.min(1440,hours*60+minutes));
}
export function durationWheelMarkup(){
 const column=(name,max,label)=>`<div class="msj-wheel-column"><div data-wheel="${name}" class="msj-wheel-scroll" role="spinbutton" tabindex="0" aria-label="${label}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="0">${Array.from({length:max+1},(_,i)=>`<div data-wheel-value="${i}" aria-hidden="true">${String(i).padStart(2,'0')}</div>`).join('')}</div><span class="msj-wheel-unit" aria-hidden="true">${label}</span></div>`;
 return `<div class="msj-duration-picker" data-duration-picker><span class="msj-duration-label" id="msjDurationLabel">運動時間</span><input name="duration_minutes" type="hidden" value="30"><button type="button" data-duration-toggle aria-expanded="false" aria-controls="msjDurationPanel" aria-labelledby="msjDurationLabel msjDurationValue"><span id="msjDurationValue" data-duration-value>30 分鐘</span><span aria-hidden="true">⌄</span></button><div id="msjDurationPanel" class="msj-duration-panel" hidden><div class="time-options" aria-label="常用分鐘">${[15,20,30,45,60].map(n=>`<button type="button" data-minutes="${n}">${n} 分</button>`).join('')}</div><div class="msj-wheel-pair">${column('hours',24,'小時')}${column('minutes',59,'分鐘')}</div><p>上下滑動選擇 · 1 分鐘至 24 小時</p><button type="button" data-duration-done>完成</button></div></div>`;
}
export function mountDurationWheel(root,{isBusy=()=>false}={}){
 const field=root.querySelector('[name="duration_minutes"]'),toggle=root.querySelector('[data-duration-toggle]'),panel=root.querySelector('.msj-duration-panel'),label=root.querySelector('[data-duration-value]');
 const hours=root.querySelector('[data-wheel="hours"]'),minutes=root.querySelector('[data-wheel="minutes"]');
 const rowHeight=el=>el.firstElementChild.getBoundingClientRect().height||32;
 const index=el=>Math.max(0,Math.min(Number(el.getAttribute('aria-valuemax')),Math.round(el.scrollTop/rowHeight(el))));
 const updateLabel=()=>{const n=normalizeDuration(field.value),h=Math.floor(n/60),m=n%60;label.textContent=h?`${h} 小時${m?' '+m+' 分鐘':''}`:`${m} 分鐘`;};
 const updateColumn=(el,n)=>{el.setAttribute('aria-valuenow',String(n));el.querySelectorAll('[data-wheel-value]').forEach((row,i)=>row.classList.toggle('is-selected',i===n));};
 const position=(el,n)=>{el.scrollTop=n*rowHeight(el);updateColumn(el,n);};
 const sync=()=>{const n=normalizeDuration(field.value);field.value=String(n);updateLabel();if(!panel.hidden){position(hours,Math.floor(n/60));position(minutes,n%60);}};
 const read=()=>{if(panel.hidden||isBusy())return;const h=index(hours),m=index(minutes),n=durationFromParts(h,m);field.value=String(n);const validH=Math.floor(n/60),validM=n%60;if(h!==validH)position(hours,validH);else updateColumn(hours,h);if(m!==validM)position(minutes,validM);else updateColumn(minutes,m);updateLabel();};
 const close=()=>{panel.hidden=true;toggle.setAttribute('aria-expanded','false');};
 const commit=()=>{read();close();sync();};
 toggle.onclick=()=>{if(isBusy())return;if(!panel.hidden){commit();return;}panel.hidden=false;toggle.setAttribute('aria-expanded','true');sync();};
 root.querySelector('[data-duration-done]').onclick=()=>{if(isBusy())return;commit();toggle.focus({preventScroll:true});};
 for(const b of panel.querySelectorAll('[data-minutes]'))b.onclick=()=>{
  if(isBusy())return;
  close();field.value=b.dataset.minutes;sync();toggle.focus({preventScroll:true});
 };
 for(const el of [hours,minutes]){
  el.addEventListener('scroll',read,{passive:true});
  el.addEventListener('click',e=>{const row=e.target.closest('[data-wheel-value]');if(!row||isBusy())return;position(el,Number(row.dataset.wheelValue));read();});
  el.addEventListener('keydown',e=>{const current=index(el),max=Number(el.getAttribute('aria-valuemax'));const next={ArrowUp:current+1,ArrowDown:current-1,PageUp:current+5,PageDown:current-5,Home:0,End:max}[e.key];if(next===undefined||isBusy())return;e.preventDefault();position(el,Math.max(0,Math.min(max,next)));read();});
 }
 sync();
 return {set(value){close();field.value=String(normalizeDuration(value));sync();},commit,sync,close};
}
