// Pins are a device preference and do not overwrite another device's order.
export function rankCombos(entries,pins){
  const rank=id=>pins.indexOf(id)<0?Infinity:pins.indexOf(id);
  return entries.slice().sort((a,b)=>rank(a.combo.id)-rank(b.combo.id));
}

export async function uploadCombo(db,uid,c){
  const payload={user_id:uid,id:c.id,name:c.name,items:c.items,deleted:c.deleted};
  const {error}=await db.from('meal_combos').upsert(payload,{onConflict:'user_id,id',ignoreDuplicates:!c.deleted});
  if(error)throw error;
  // A queued rename may refer to a new, previously unsent record. The insert
  // above handles that case. Never rename over a newer name or a tombstone.
  if(!c.deleted&&c.renameFrom){
    const result=await db.from('meal_combos').update({name:c.name})
      .eq('user_id',uid).eq('id',c.id).eq('deleted',false).eq('name',c.renameFrom);
    if(result.error)throw result.error;
  }
}

export function mergeCombos(rows,pending,current,valid){
  const sent=new Map(pending.map(c=>[c.id,c]));
  const merged=new Map(rows.filter(c=>c.deleted||valid(c)).map(c=>[c.id,{...c,pending:false}]));
  let conflict=false;
  for(const c of current){
    const ack=sent.get(c.id),remote=merged.get(c.id);
    if(c.pending&&(!ack||ack.deleted!==c.deleted||ack.name!==c.name)){
      merged.set(c.id,c);
    }else if(!remote)merged.set(c.id,c);
    else if(ack?.renameFrom&&(remote.deleted||remote.name!==ack.name))conflict=true;
  }
  return {records:[...merged.values()],conflict};
}

export function comboManagement({host,esc,normalize,list,pins,storePins,write,redraw,locked}){
  let removed=null;
  const panel=host.closest('details');
  const button=(attr,text)=>`<button type="button" ${attr}>${text}</button>`;
  function draw(){
    const records=list();
    const entries=rankCombos(records.map((combo,index)=>({combo,index})).reverse(),pins());
    const undo=removed?`<div class="combo-removed"><span>已刪除「${esc(removed.name)}」</span>${button('data-restore-combo','復原')}</div>`:'';
    host.innerHTML=undo+(entries.length?entries.map(({combo:c,index:i})=>{
      const pinned=pins().includes(c.id);
      const complete=c.items.every(x=>x.calories!=null&&String(x.calories).trim()&&Number.isFinite(+x.calories));
      const kcal=complete?' · '+Math.round(c.items.reduce((sum,x)=>sum+Number(x.calories),0))+' kcal':'';
      return `<details class="combo-card" data-entry="${i}">
        <summary><b>${pinned?'★ ':''}${esc(c.name)}</b><small>${c.items.length} 項${kcal}</small></summary>
        <p>${c.items.map(x=>esc([x.food_name,x.quantity].filter(Boolean).join(' '))).join('、')}</p>
        <div class="combo-options">${button('data-combo="'+i+'"','加入本餐')}${button('data-pin-combo aria-pressed="'+pinned+'"',pinned?'取消置頂':'置頂')}${button('data-combo-delete="'+i+'"','刪除')}</div>
        <div class="combo-rename"><input data-rename-input aria-label="組合名稱" maxlength="60" value="${esc(c.name)}">${button('data-rename-combo','更名')}</div>
        <small role="status"></small>
      </details>`;
    }).join(''):'<p class="diary-note">將固定早餐等存成組合，下次一鍵加入。</p>');
  }
  function show(){
    panel.open=true;
    panel.querySelector('summary').focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
  }
  function handle(b){
    if(b.matches('[data-manage-combos]')){show();return true;}
    if(!b.matches('[data-restore-combo],[data-combo-delete],[data-pin-combo],[data-rename-combo]'))return false;
    const card=b.closest('.combo-card'),rows=list(),c=card&&rows[Number(card.dataset.entry)];
    const message=text=>{
      const target=card?.querySelector('[role=status]')||panel.querySelector('[data-combo-status]');
      target.textContent=text;
      target.scrollIntoView({block:'nearest'});
      return true;
    };
    if(locked())return message('同步中，請稍候再試。');
    const duplicate=name=>rows.some(r=>r!==c&&normalize(r.name)===normalize(name));
    const prior=removed;
    try{
      if(b.hasAttribute('data-restore-combo')&&prior){
        if(rows.length>=50)return message('最多 50 組，請先刪除不用的組合。');
        if(duplicate(prior.name))return message('已有同名組合，請先更名再復原。');
        // Cloud tombstones are permanent. Restoration creates a new record.
        removed=null;
        write([...rows,{name:prior.name,items:prior.items}]);
        show();
      }else if(c&&b.hasAttribute('data-pin-combo')){
        const pinned=pins().includes(c.id);
        storePins((pinned?pins().filter(id=>id!==c.id):[c.id,...pins()]).filter(id=>rows.some(r=>r.id===id)));
        redraw();
        show();
      }else if(c&&b.hasAttribute('data-rename-combo')){
        const name=card.querySelector('input').value.trim();
        if(!name)return message('請輸入組合名稱。');
        if(name===c.name)return message('名稱沒有變更。');
        if(duplicate(name))return message('已有同名組合，請換個名稱。');
        write(rows.map(r=>r===c?{...c,name,renameFrom:c.renameFrom||c.name,pending:true}:r));
      }else if(c&&confirm('刪除「'+c.name+'」？已記錄的餐點會保留。')){
        removed=c;
        write(rows.filter(r=>r!==c));
        show();
      }
    }catch{
      removed=prior;
      return message('裝置儲存失敗，請再試一次。');
    }
    return true;
  }
  host.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&e.target.matches('[data-rename-input]')){
      e.preventDefault();e.target.nextElementSibling.click();
    }
  };
  return {draw,handle};
}
