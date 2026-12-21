// Preferences only contain card IDs. Preserve the actual card elements and their listeners.
const cards=[
  ['nutrition','當日營養攝取','.home-nutrition'],
  ['quick','快速記錄','#msjDailyQuick'],
  ['activity','每日活動','.msj-activity-card'],
  ['coach','本週赤字概況','.home-coach'],
  ['weight','體重進度','.home-weight'],
  ['fat','體脂進度','.msj-home-fat']
];
const ids=cards.map(([id])=>id);
const known=list=>Array.isArray(list)?list.filter(id=>ids.includes(id)):[];
export function homeLayout(value){
  const order=[...new Set([...known(value?.order),...ids])];
  const hidden=order.filter(id=>known(value?.hidden).includes(id));
  return {order,hidden};
}
export function moveCard(order,id,index){
  if(!order.includes(id)||!Number.isInteger(index)||index<0||index>=order.length)return order;
  const next=order.filter(key=>key!==id);
  next.splice(index,0,id);
  return next;
}
const prefKey=uid=>'msj:home-layout:v1:'+uid;
export function readLayout(uid,storage){
  try{return homeLayout(JSON.parse((storage??localStorage).getItem(prefKey(uid))));}
  catch{return homeLayout();}
}
export function saveLayout(uid,value,storage){
  const clean=homeLayout(value);
  (storage??localStorage).setItem(prefKey(uid),JSON.stringify(clean));
  return clean;
}
const handle='<svg viewBox="0 0 24 24" aria-hidden="true">'+[6,12,18].map(y=>'<circle cx="9" cy="'+y+'" r="1.7"/><circle cx="15" cy="'+y+'" r="1.7"/>').join('')+'</svg>';
const arrow='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15l7-7 7 7"/></svg>';
export function mountHomeLayout(app,uid){
  const home=app.querySelector('.home-dashboard'),header=app.querySelector('.app-header');
  if(!home||!header||!uid||header.querySelector('.layout-open'))return;
  const nodes=new Map(cards.map(([id,,selector])=>[id,home.querySelector(selector)]));
  const opener=document.createElement('button');
  opener.type='button';opener.className='layout-open';opener.setAttribute('aria-haspopup','dialog');
  opener.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></svg>編排';
  header.prepend(opener);
  const empty=document.createElement('button');
  empty.type='button';empty.className='layout-empty';empty.textContent='所有卡片已隱藏，點此重新編排';
  empty.onclick=()=>opener.click();
  function apply({order,hidden}){
    for(const id of order){
      const card=nodes.get(id);
      if(!card)continue;
      card.hidden=hidden.includes(id);
      home.append(card);
    }
    if(order.every(id=>hidden.includes(id)))home.append(empty);
    else empty.remove();
  }
  let saved=readLayout(uid);
  apply(saved);
  opener.onclick=()=>{
    if(home.inert||!home.isConnected||app.querySelector(".layout-editor[open]"))return;
    let draft=homeLayout(saved),drag=null,frame=0;
    const dialog=document.createElement('dialog');
    dialog.className='layout-editor';
    dialog.setAttribute('aria-labelledby','layoutTitle');
    dialog.innerHTML=`<div class="layout-head"><div><h2 id="layoutTitle">編排首頁</h2>
      <p>拖曳左側圓點，或用箭頭排序</p></div><button type="button" data-reset>還原預設</button></div>
      <ol aria-label="首頁卡片順序"></ol>
      <div class="layout-foot"><p role="status"></p>
      <div><button type="button" data-cancel>取消</button><button type="button" data-apply>儲存</button></div></div>`;
    header.after(dialog);
    const list=dialog.querySelector('ol'),status=dialog.querySelector('[role=status]');
    const labels=new Map(cards.map(([id,label])=>[id,label]));
    const rows=new Map(cards.map(([id,label])=>{
      const row=document.createElement('li');row.dataset.card=id;
      row.innerHTML=`<span class="layout-grip" aria-hidden="true">${handle}</span><b>${label}</b>
        <button type="button" data-shift="-1" aria-label="上移${label}">${arrow}</button>
        <button type="button" data-shift="1" aria-label="下移${label}">${arrow}</button>
        <button type="button" role="switch" aria-label="顯示${label}"><span></span></button>`;
      return [id,row];
    }));
    function paint(message=''){
      draft.order.forEach((id,i)=>{
        const row=rows.get(id);
        if(list.children[i]!==row)list.insertBefore(row,list.children[i]||null);
        row.querySelector('[data-shift="-1"]').disabled=i===0;
        row.querySelector('[data-shift="1"]').disabled=i===draft.order.length-1;
        row.querySelector('[role=switch]').setAttribute('aria-checked',String(!draft.hidden.includes(id)));
      });
      status.textContent=message||('顯示 '+(ids.length-draft.hidden.length)+' / '+ids.length+' 張 · 僅儲存在此裝置');
    }
    function move(id,to){
      draft.order=moveCard(draft.order,id,to);
      paint(labels.get(id)+'已移到第 '+(draft.order.indexOf(id)+1)+' 位');
    }
    list.onclick=e=>{
      const btn=e.target.closest('button');
      if(!btn||drag)return;
      const row=btn.closest('li'),id=row.dataset.card;
      if(btn.dataset.shift){
        move(id,draft.order.indexOf(id)+Number(btn.dataset.shift));
        (btn.disabled?row.querySelector('[data-shift]:enabled'):btn).focus({preventScroll:true});
        row.scrollIntoView({block:'nearest'});
      }else{
        draft.hidden=draft.hidden.includes(id)?draft.hidden.filter(k=>k!==id):[...draft.hidden,id];
        paint();
      }
    };
    // Capture on the list, which stays in place. Preview the order with transforms
    // so pointer cancellation never commits an unfinished drag.
    function preview(){
      if(!drag||!dialog.isConnected)return;
      const {row,y,offset,from}=drag;
      const box=list.getBoundingClientRect();
      const delta=y<box.top+26?-5:y>box.bottom-26?5:0;
      if(delta)list.scrollTop+=delta;
      const top=list.firstElementChild.offsetTop+box.top-list.scrollTop;
      const step=list.children[1].offsetTop-list.children[0].offsetTop;
      const dy=Math.max(-from*step,Math.min((ids.length-1-from)*step,y-offset-top-from*step));
      const to=drag.to=from+Math.round(dy/step);
      Array.from(list.children).forEach((el,i)=>{
        const shift=el===row?dy:i>from&&i<=to?-step:i<from&&i>=to?step:0;
        el.style.transform='translateY('+shift+'px)';
      });
      if(delta)frame=requestAnimationFrame(preview);
    }
    list.onpointerdown=e=>{
      if(drag||e.button!==0||!e.isPrimary||!e.target.closest('.layout-grip'))return;
      const row=e.target.closest('li'),from=draft.order.indexOf(row.dataset.card);
      e.preventDefault();list.setPointerCapture(e.pointerId);
      drag={row,from,to:from,pointer:e.pointerId,y:e.clientY,offset:e.clientY-row.getBoundingClientRect().top};
      row.classList.add('lifted');
    };
    list.onpointermove=e=>{
      if(drag?.pointer!==e.pointerId)return;
      drag.y=e.clientY;cancelAnimationFrame(frame);preview();
    };
    function finish(commit){
      if(!drag)return;
      const {row,from,to}=drag;
      drag=null;cancelAnimationFrame(frame);
      row.classList.remove('lifted');
      for(const el of list.children)el.style.removeProperty('transform');
      if(commit&&from!==to)move(row.dataset.card,to);
    }
    list.onpointerup=e=>{if(drag?.pointer===e.pointerId)finish(true);};
    list.onpointercancel=list.onlostpointercapture=e=>{if(drag?.pointer===e.pointerId)finish(false);};
    dialog.querySelector('[data-reset]').onclick=()=>{
      finish(false);draft=homeLayout();paint('已還原預設，按儲存後套用');list.scrollTop=0;
    };
    dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
    dialog.querySelector('[data-apply]').onclick=()=>{
      if(drag||!home.isConnected)return;
      try{saved=saveLayout(uid,draft);}
      catch{status.textContent='無法儲存，請確認裝置儲存空間後重試';return;}
      apply(saved);dialog.close();
    };
    dialog.onclose=()=>{finish(false);dialog.remove();};
    paint();dialog.showModal();
  };
}
