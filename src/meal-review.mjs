// Only successfully analysed JPEGs can become meal attachments. Pending files
// stay in the browser and are never sent just because the user selected them.
export function photoChoices(){
  const ready=new Map();
  let selected=null,save=true;
  return {
    complete(file,blob){
      ready.set(file,blob);
      if(!selected)selected=file;
    },
    choose(file){
      if(!ready.has(file))return false;
      selected=file;save=true;return true;
    },
    forget(file){
      ready.delete(file);
      if(file===selected)selected=ready.keys().next().value??null;
    },
    keep(value){save=value;},
    get selected(){return selected;},
    get saving(){return save;},
    get attachment(){return save?ready.get(selected)??null:null;}
  };
}

export function photoCards(host,files,done,choices,urls){
  const grid=document.createElement('div');grid.className='review-photos';
  for(const [i,file] of files.entries()){
    const card=document.createElement('div'),img=document.createElement('img'),btn=document.createElement('button');
    img.alt='餐點照片 '+(i+1);img.decoding='async';
    try{
      const url=URL.createObjectURL(file);urls.add(url);
      img.onerror=()=>{img.hidden=true;};
      img.src=url;card.append(img);
    }catch{}
    btn.type='button';
    if(i<done){
      const selected=choices.saving&&choices.selected===file;
      btn.dataset.cover=String(i);btn.setAttribute('aria-pressed',String(selected));
      btn.textContent=selected?'✓ 隨餐儲存':'選為封面';
      btn.setAttribute('aria-label','第 '+(i+1)+' 張，'+btn.textContent);
    }else{
      btn.dataset.dropFile=String(i);btn.textContent='移除第 '+(i+1)+' 張';
    }
    card.append(btn);grid.append(card);
  }
  host.append(grid);
  if(done){
    const label=document.createElement('label'),check=document.createElement('input');
    label.className='photo-privacy';check.type='checkbox';check.checked=!choices.saving;check.dataset.noCover='';
    label.append(check,'只存飲食紀錄，不附照片');host.append(label);
  }
  const note=document.createElement('small');
  note.textContent=done?'可選一張已辨識的照片隨餐儲存。':'最多 4 張，可再加照片。按下辨識才會傳送給 AI。';
  host.append(note);
}

const line=item=>{
  if(!item)return '';
  const kcal=item.calories==null?'熱量待補':new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1}).format(item.calories)+' kcal';
  return [item.food_name,item.quantity,kcal].filter(Boolean).join(' · ');
};

export function changesFor(items,ops){
  return ops.map(op=>({
    label:({update:'修改',add:'新增',remove:'移除'})[op.op],
    from:op.op==='add'?null:items[Number(op.index)-1],
    to:op.op==='remove'?null:op.item
  }));
}

// The two-stage dialog keeps the existing draft intact until the user applies the result.
function modal(parent,title,contents,action,cancel,input){
  return new Promise(resolve=>{
    const box=document.createElement('dialog'),form=document.createElement('form');
    box.className='meal-review-popup';box.setAttribute('aria-label',title);
    const heading=document.createElement('h3'),foot=document.createElement('div');
    heading.textContent=title;foot.className='meal-review-actions';
    const back=document.createElement('button'),ok=document.createElement('button');
    back.type='button';back.textContent=cancel;ok.type='submit';ok.textContent=action;
    foot.append(back,ok);form.append(heading,contents,foot);box.append(form);
    parent.append(box);
    const close=()=>box.close();
    parent.addEventListener('close',close,{once:true});
    box.onclose=()=>{
      parent.removeEventListener('close',close);box.remove();
      resolve(box.returnValue==='apply'?(input?input.value.trim():true):false);
    };
    back.onclick=close;
    form.onsubmit=e=>{
      e.preventDefault();
      if(input&&!input.value.trim()){input.focus();return;}
      box.close('apply');
    };
    box.showModal();
    if(input)input.focus();
  });
}
export function requestCorrection(parent,item){
  const content=document.createElement('div'),name=document.createElement('p'),input=document.createElement('input');
  name.textContent=line(item);input.maxLength=360;input.required=true;
  input.placeholder='例如：去皮、只吃半份';input.setAttribute('aria-label','這項食物要怎麼改');
  content.append(name,input);
  return modal(parent,'只修正這一項',content,'AI 預覽','取消',input);
}
export function reviewChanges(parent,changes,shared=false){
  const contents=document.createElement('div');contents.className='change-list';
  for(const change of changes){
    const row=document.createElement('section'),label=document.createElement('small');
    label.textContent=change.label;row.append(label);
    if(change.from){
      const old=document.createElement('span');old.textContent=line(change.from);row.append(old);
    }
    if(change.to){
      const next=document.createElement('b');next.textContent=(change.from?'→ ':'')+line(change.to);
      const nutrients=document.createElement('small');
      nutrients.textContent=[['蛋白質','protein_g'],['碳水','carbs_g'],['脂肪','fat_g']].map(([name,k])=>name+' '+(change.to[k]==null?'—':Number(change.to[k]).toFixed(1)+'g')).join(' · ');
      row.append(next,nutrients);
    }
    contents.append(row);
  }
  if(shared){const note=document.createElement('p');note.textContent='分食中的餐點顯示分配前的數值，套用後可查看自己的份量。';contents.append(note);}
  return modal(parent,'確認 AI 修正',contents,'套用修正','保留原本');
}
