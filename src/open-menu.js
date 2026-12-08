  function openMenu(type = "") {
    const date = selected;
    const draftKey = `msj:meal-draft:v1:${uid}:${date}:${type || 'auto'}`;
    let draft = {};
    try { draft = JSON.parse(sessionStorage.getItem(draftKey) || '{}') || {}; } catch {}
    let entries = [], personal = [], remote = [], revision = 0, photoFile = null, photoAttached = false, saving = false;
    let personalError = '', catalogNote = '';
    const aliases = {雞蛋:'egg',蛋:'egg',雞腿:'chicken thigh',雞胸:'chicken breast',白飯:'white rice cooked',地瓜:'sweet potato',豆腐:'tofu',牛奶:'milk',香蕉:'banana',花椰菜:'broccoli',鮭魚:'salmon',燕麥:'oats',吐司:'bread',杏仁:'almonds'};
    const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().trim().replace(/\s+/g,' ');
    const clean = item => Object.fromEntries(['food_name','quantity','serving_weight_g','nutrition_source','confidence',...keys].map(key => [key,item[key] ?? null]));
    const scale = (item, factor) => {
      const result = clean(item);
      for (const key of ['serving_weight_g',...keys]) if (result[key] != null) result[key] = Math.round(Number(result[key])*factor*100)/100;
      const match = String(item.quantity || '').match(/^\s*(\d+(?:\.\d+)?)\s*(.*)$/);
      result.quantity = factor === 1 ? item.quantity : match ? `${Math.round(Number(match[1])*factor*100)/100} ${match[2]}`.trim() : `${item.quantity || '原份量'} × ${factor}`;
      return result;
    };
    openView('menu', `<section class="ms-smart" data-smart>
      <div class="ms-smart-meals" role="group" aria-label="餐別">${Object.entries(types).map(([key,label])=>`<button type="button" data-meal="${key}" aria-pressed="false">${label}</button>`).join('')}</div>
      <label class="ms-smart-time">用餐時間 <input type="time" data-time value="${esc(draft.time || timeFormatter.format(new Date()))}" required></label>
      <div class="ms-smart-input"><label for="msSmartQuery">今天吃了什麼？</label><textarea id="msSmartQuery" rows="2" maxlength="2000" placeholder="例如：半根香蕉、一杯拿鐵、6 顆水餃">${esc(draft.query || '')}</textarea>
        <div class="ms-smart-actions"><button type="button" data-search>搜尋食物</button><button type="button" data-ai>✦ 智慧辨識</button></div>
        <div class="ms-smart-tools"><label class="ms-smart-photo" for="msSmartPhoto">拍照／選照片</label><input id="msSmartPhoto" type="file" accept="image/jpeg,image/png,image/webp"><button type="button" data-barcode class="diary-link">輸入條碼</button><button type="button" data-manual class="diary-link">手動新增</button></div>
        <div data-photo-preview hidden></div><button type="button" data-photo-analyze hidden>辨識照片</button>
      </div>
      <p data-smart-status class="diary-note" role="status" aria-live="polite"></p>
      <section data-smart-results aria-label="食物搜尋結果"></section>
      <div class="ms-smart-manage"><button type="button" data-yesterday class="diary-link">加入昨天同餐</button><button type="button" data-manage class="diary-link">管理常吃食物</button></div>
      <section data-smart-basket><h3>本餐清單</h3><p data-empty class="diary-note">點選食物右側的 ＋，可以連續新增。</p><div data-smart-items></div><details data-split><summary>自煮分裝（選填）</summary><div class="ms-grid"><label>整鍋共幾份<input type="number" data-total min="0.01" step="any" value="${esc(draft.total || 1)}"></label><label>這餐吃幾份<input type="number" data-eaten min="0.01" step="any" value="${esc(draft.eaten || 1)}"></label></div></details></section>
      <footer class="ms-smart-footer"><div><small data-count>本餐 0 項</small><strong data-calories>0 kcal</strong><small data-macros></small></div><button type="button" data-save disabled>儲存飲食</button></footer>
    </section>`);
    const root = body.querySelector('[data-smart]');
    const q = sel => root.querySelector(sel);
    const input = q('#msSmartQuery'), time = q('[data-time]'), results = q('[data-smart-results]'), list = q('[data-smart-items]');
    let mealType = Object.hasOwn(types,draft.mealType) ? draft.mealType : type || suggestedMealType();
    const live = () => root.isConnected && dialog.open && body.contains(root);
    const status = message => { if(live()) q('[data-smart-status]').textContent = message; };
    function setMeal(value) {
      mealType = value;
      root.querySelectorAll('[data-meal]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.meal===value)));
      persist(); renderResults();
    }
    function snapshot(row, original) {
      const getValue = key => row.querySelector(`[data-n="${key}"]`)?.value;
      const result = {...original,food_name:getValue('food_name') || '',quantity:getValue('quantity') || null,nutrition_source:row.dataset.source || original.nutrition_source || 'manual',confidence:row.dataset.adjusted==='true'?'medium':original.confidence || 'medium'};
      for (const key of ['serving_weight_g',...keys]) result[key]=num(getValue(key));
      return clean(result);
    }
    function currentItems(strict=false) {
      return [...list.querySelectorAll('.ms-item')].map(row=>{
        const original = entries[Number(row.dataset.originalIndex)] || {};
        return strict ? readItem(row,original) : snapshot(row,original);
      });
    }
    function persist() {
      try { sessionStorage.setItem(draftKey,JSON.stringify({query:input.value,time:time.value,mealType,items:currentItems(),total:q('[data-total]').value,eaten:q('[data-eaten]').value,hadPhoto:photoAttached})); } catch {}
    }
    function portioned(strict=false) {
      const items = currentItems(strict), total = Number(q('[data-total]').value), eaten = Number(q('[data-eaten]').value);
      if (total===1 && eaten===1) return items;
      if (![total,eaten].every(v=>Number.isFinite(v)&&v>0)||eaten>total) throw Error('請確認分裝份數：食用份數不能超過總份數。');
      return items.map(item=>scale(item,eaten/total));
    }
    function updateBasket() {
      const count = list.children.length;
      q('[data-empty]').hidden = count>0;
      q('[data-count]').textContent = `本餐 ${count} 項`;
      try {
        const items=portioned();
        const sum=key=>items.some(x=>x[key]==null||!Number.isFinite(Number(x[key])))?null:items.reduce((a,x)=>a+Number(x[key]),0);
        const kcal=sum('calories');
        q('[data-calories]').textContent=kcal==null?'熱量待補':`${number.format(kcal)} kcal`;
        q('[data-macros]').textContent=count?['protein_g','carbs_g','fat_g'].map((key,i)=>`${['蛋白質','碳水','脂肪'][i]} ${sum(key)==null?'—':number.format(sum(key))+'g'}`).join(' · '):'';
        q('[data-save]').disabled=saving||!count;
      } catch(error) {q('[data-calories]').textContent='請確認分裝份數';q('[data-macros]').textContent='';q('[data-save]').disabled=true;}
      persist();
    }
    function append(item, expanded=false) {
      const base=clean(item), index=entries.push(base)-1;
      const wrapper=document.createElement('div');wrapper.className='ms-smart-item';
      wrapper.innerHTML=`<div class="ms-smart-item-head"><div><b data-item-name>${esc(base.food_name || '自訂食物')}</b><small data-item-summary></small></div><button type="button" data-remove-smart class="diary-link" aria-label="移除食物">移除</button></div><details ${expanded?'open':''}><summary>調整份量／營養</summary><div class="ms-smart-factor"><label>份量倍率<input data-factor type="number" min="0.01" step="any" value="1"></label><button type="button" data-scale class="diary-link">套用倍率</button></div>${itemForm(base,index)}<p class="diary-note">變更份量文字不會自動換算營養，請使用倍率或手動修改數值。</p></details>`;
      wrapper.querySelector('.ms-remove')?.remove();
      list.append(wrapper); updateItem(wrapper);
    }
    function updateItem(wrapper) {
      const row=wrapper.querySelector('.ms-item'), item=snapshot(row,entries[Number(row.dataset.originalIndex)] || {});
      wrapper.querySelector('[data-item-name]').textContent=item.food_name || '自訂食物';
      wrapper.querySelector('[data-item-summary]').textContent=`${item.quantity || '未填份量'} · ${item.calories==null?'熱量待補':number.format(item.calories)+' kcal'} · ${sourceLabels[item.nutrition_source]||'手動輸入'}`;
      updateNutritionStatus(row);
    }
    function add(items) {items.forEach(item=>append(item,!item.food_name||item.calories==null));updateBasket();status(`已加入 ${items.length} 項食物，可繼續新增。`);}
    function ranked() {
      const query=normalize(input.value), seen=new Set();
      return personal.filter(entry=>!query||normalize(entry.item.food_name+' '+(entry.brand||'')).includes(query))
        .sort((a,b)=>Number(b.favorite)-Number(a.favorite)||Number(normalize(b.item.food_name)===query)-Number(normalize(a.item.food_name)===query)||(query?0:Number(b.type===mealType)-Number(a.type===mealType))||b.frequency-a.frequency||b.order-a.order)
        .filter(entry=>{const signature=JSON.stringify([normalize(entry.item.food_name),entry.item.quantity,entry.item.serving_weight_g,...keys.map(key=>entry.item[key])]);if(seen.has(signature))return false;seen.add(signature);return true;}).slice(0,query?14:8);
    }
    function resultRow(entry,index,kind) {
      const item=entry.item;
      return `<button type="button" class="ms-smart-result" data-result="${kind}:${index}"><span><b>${esc(item.food_name)}</b><small>${esc(item.quantity || '份量待確認')} · ${esc(entry.label)}</small></span><span>${item.calories==null?'待補':number.format(item.calories)+' kcal'} <i aria-hidden="true">＋</i></span></button>`;
    }
    let visiblePersonal=[];
    function renderResults() {
      if(!live())return;
      visiblePersonal=ranked();
      const query=normalize(input.value), matchingRemote=remote.filter(entry=>entry.query===query);
      results.innerHTML=`<h3>${query?'搜尋結果':'常吃與最近紀錄'}</h3>${visiblePersonal.map((entry,index)=>resultRow(entry,index,'personal')).join('')}${matchingRemote.length?`<h3>食物資料庫</h3>${matchingRemote.map(entry=>resultRow(entry,remote.indexOf(entry),'remote')).join('')}<p class="diary-note">來源：<a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener noreferrer">Open Food Facts</a>（ODbL）、USDA FoodData Central。請核對品牌、烹調方式及份量。</p>`:''}${personalError?`<p class="diary-note">${esc(personalError)}</p>`:''}${catalogNote?`<p class="diary-note">${esc(catalogNote)}</p>`:''}${!visiblePersonal.length&&!matchingRemote.length?'<p class="diary-note">可直接搜尋資料庫，或用智慧辨識解析完整餐點。</p>':''}`;
    }
    async function loadPersonal() {
      const outcomes=await Promise.allSettled([recentMeals(new Date().toISOString(),100),db.from('user_favorite_foods').select('*').eq('user_id',uid).order('updated_at',{ascending:false}).limit(100)]);
      if(!live())return;
      const recent=outcomes[0].status==='fulfilled'?outcomes[0].value:[];
      const favorite=outcomes[1].status==='fulfilled'&&!outcomes[1].value.error?outcomes[1].value.data||[]:[];
      if(outcomes[0].status==='rejected'||outcomes[1].status==='rejected'||outcomes[1].value?.error)personalError='部分個人紀錄暫時無法載入，仍可搜尋或辨識。';
      const counts=new Map();
      for(const meal of recent)for(const item of meal.meal_items||[]){const name=normalize(item.food_name);counts.set(name,(counts.get(name)||0)+1);}
      personal=[...favorite.filter(item=>item.food_name).map((item,index)=>({item:clean({...item,quantity:item.serving_label,nutrition_source:'favorite'}),brand:item.brand,favorite:true,label:'常吃',frequency:counts.get(normalize(item.food_name))||0,order:100-index})),...recent.flatMap((meal,index)=>(meal.meal_items||[]).filter(item=>item.food_name).map(item=>({item:clean(item),favorite:false,type:meal.meal_type,label:'吃過的食物',frequency:counts.get(normalize(item.food_name))||0,order:100-index})))];
      renderResults();
    }
    async function searchCatalog() {
      const query=input.value.trim();if(!query)return status('請先輸入食物名稱或條碼。');
      if(query.length>100)return status('整餐描述請使用智慧辨識；資料庫搜尋請輸入單一食物名稱。');
      const key=normalize(query), request=++revision, barcode=/^\d{8,14}$/.test(query);
      catalogNote='搜尋資料庫中…';remote=[];renderResults();
      const branded=async()=>{const {data,error}=await db.functions.invoke('search-branded-foods',{body:{query}});if(error||data?.error)throw Error('商品資料庫暫時無法使用');return (data?.products||[]).slice(0,8).map(food=>({item:brandedPortion(food,food.servingAmount>0?food.servingAmount:100),label:'包裝食品',query:key}));};
      const ingredient=async()=>{const params=new URLSearchParams({query:aliases[query]||query,dataType:'SR Legacy',pageSize:'8',api_key:'DEMO_KEY'});const response=await fetch('https://api.nal.usda.gov/fdc/v1/foods/search?'+params,{referrerPolicy:'no-referrer'});if(!response.ok)throw Error('一般食材資料庫暫時無法使用');const data=await response.json();return (data.foods||[]).map(food=>({item:catalogPortion(food,100),label:'一般食材 · 每 100 g',query:key}));};
      const jobs=barcode?[branded()]:query.length<2?[ingredient()]:[branded(),ingredient()];
      const found=await Promise.allSettled(jobs);
      if(!live()||request!==revision||normalize(input.value)!==key)return;
      remote=found.flatMap(result=>result.status==='fulfilled'?result.value:[]).filter(entry=>entry.item.food_name);
      const failed=found.filter(result=>result.status==='rejected').length;
      catalogNote=failed?`有 ${failed} 個資料來源暫時無法使用。可繼續使用個人紀錄或智慧辨識。`:remote.length?'':'資料庫沒有符合的結果，可使用智慧辨識。';renderResults();
    }
    async function runLocked(action) {
      if(saving||busy)return;
      saving=true;setBusy(true);root.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=true);
      try{await action();}catch(error){status(error.message||'操作失敗，已保留輸入及餐點草稿。');}finally{saving=false;setBusy(false);if(live()){root.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=false);updateBasket();}}
    }
    input.oninput=()=>{revision++;remote=[];catalogNote='';renderResults();persist();};
    input.onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();void searchCatalog();}};
    root.addEventListener('input',event=>{
      const wrapper=event.target.closest('.ms-smart-item'), row=event.target.closest('.ms-item');
      if(row&&['quantity','serving_weight_g',...keys].includes(event.target.dataset.n)){row.dataset.source='manual';row.dataset.adjusted='true';}
      if(wrapper)updateItem(wrapper);
      if(event.target!==input)updateBasket();
    });
    root.addEventListener('change',persist);
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||saving||busy)return;
      if(button.dataset.meal){setMeal(button.dataset.meal);return;}
      if(button.hasAttribute('data-search')){void searchCatalog();return;}
      if(button.hasAttribute('data-barcode')){input.placeholder='輸入包裝上的 8–14 位數字條碼';input.focus();return;}
      if(button.hasAttribute('data-manual')){input.removeAttribute('inputmode');append({food_name:input.value.trim(),nutrition_source:'manual'},true);updateBasket();return;}
      if(button.hasAttribute('data-manage')){persist();openFavorites(mealType);return;}
      if(button.dataset.result){const [kind,index]=button.dataset.result.split(':');const item=(kind==='personal'?visiblePersonal:remote)[Number(index)]?.item;if(item)add([item]);return;}
      if(button.hasAttribute('data-remove-smart')){button.closest('.ms-smart-item').remove();updateBasket();return;}
      if(button.hasAttribute('data-scale')){const wrapper=button.closest('.ms-smart-item'), row=wrapper.querySelector('.ms-item'), factor=Number(wrapper.querySelector('[data-factor]').value);if(!Number.isFinite(factor)||factor<=0)return status('份量倍率必須大於 0。');const item=scale(snapshot(row,entries[Number(row.dataset.originalIndex)]),factor);for(const key of ['quantity','serving_weight_g',...keys])row.querySelector(`[data-n="${key}"]`).value=item[key]??'';row.dataset.source='manual';row.dataset.adjusted='true';wrapper.querySelector('[data-factor]').value=1;updateItem(wrapper);updateBasket();return;}
      if(button.hasAttribute('data-yesterday')){void runLocked(async()=>{const previous=shiftDay(date,-1);const {data,error}=await db.from('meals').select('meal_items(*)').eq('user_id',uid).eq('meal_type',mealType).neq('source','planned').gte('eaten_at',midnight(previous)).lt('eaten_at',midnight(date));if(error)throw error;const items=(data||[]).flatMap(meal=>meal.meal_items||[]);if(!items.length)return status('昨天這個餐別沒有紀錄。');add(items);});return;}
      if(button.hasAttribute('data-ai')){const text=input.value.trim();if(!text)return status('請先輸入飲食內容。');void runLocked(async()=>{status('AI 正在辨識…');const {data,error}=await db.functions.invoke('parse-meal-text',{body:{text,selectedDate:date}});if(error)throw error;if(!data?.success||!data.items?.length)throw Error(data?.error||'未辨識到食物，請修改描述後重試。');add(data.items.map(item=>({...item,nutrition_source:item.nutrition_source||'ai_estimate',confidence:item.confidence||'medium'})));input.value='';revision++;remote=[];catalogNote='';renderResults();persist();});return;}
      if(button.hasAttribute('data-photo-analyze')){if(!photoFile)return;const file=photoFile;void runLocked(async()=>{status('AI 正在辨識照片…');const imageBase64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('照片讀取失敗。'));reader.readAsDataURL(file);});const {data,error}=await db.functions.invoke('analyze-food',{body:{imageBase64,mimeType:file.type}});if(error)throw error;if(!data?.analysis?.items?.length)throw Error(data?.error||'未辨識到食物。');photoAttached=true;add(data.analysis.items.map(item=>({...item,nutrition_source:item.nutrition_source||'ai_estimate',confidence:item.confidence||'medium'})));q('[data-photo-analyze]').hidden=true;persist();});return;}
      if(button.hasAttribute('data-save')){void runLocked(async()=>{if(!time.value||!/^\d{2}:\d{2}$/.test(time.value))throw Error('請填寫用餐時間。');const items=portioned(true);if(!items.length)throw Error('請先新增食物。');if(items.some(item=>keys.slice(0,4).some(key=>item[key]==null))&&!confirm('部分營養資料尚未填寫，仍要儲存嗎？未填數值不會視為 0。'))return;let path=null;const source=photoAttached&&photoFile?'ai_photo':items.some(item=>item.nutrition_source==='ai_estimate')?'ai_text':'manual';if(photoAttached&&photoFile){path=`${uid}/${Date.now()}-${crypto.randomUUID()}.${photoFile.type.split('/')[1]}`;const {error}=await db.storage.from('meal-photos').upload(path,photoFile,{contentType:photoFile.type});if(error)throw error;}try{await save(db,[{meal_type:mealType,source:sourceFor(date,source),eaten_at:new Date(date+'T'+time.value+':00+08:00').toISOString(),photo_path:path,items}]);}catch(error){if(path)await db.storage.from('meal-photos').remove([path]).catch(()=>{});throw error;}try{sessionStorage.removeItem(draftKey);}catch{}dialog.close();refresh('已儲存飲食。');});}
    });
    q('#msSmartPhoto').onchange=event=>{
      if(photoAttached){status('本餐已辨識一張照片。可移除食物，或儲存後另新增照片餐點。');return;}
      const file=event.target.files?.[0];photoFile=null;q('[data-photo-analyze]').hidden=true;q('[data-photo-preview]').hidden=true;
      if(!file)return;
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024){status('請選擇 10 MB 以下的 JPG、PNG 或 WebP 照片。');return;}
      photoFile=file;clearPhotoPreview();photoPreviewUrl=URL.createObjectURL(file);const img=document.createElement('img');img.src=photoPreviewUrl;img.alt='餐點照片預覽';q('[data-photo-preview]').replaceChildren(img);q('[data-photo-preview]').hidden=false;q('[data-photo-analyze]').hidden=false;status('');
    };
    if(Array.isArray(draft.items))draft.items.forEach(item=>append(item));
    root.querySelectorAll('[data-meal]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.meal===mealType)));
    if(draft.hadPhoto)status('已恢復辨識結果；原始照片不會隨草稿恢復。');
    updateBasket();renderResults();void loadPersonal();
  }
