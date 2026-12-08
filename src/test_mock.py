from pathlib import Path
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve().parent
mock=r'''
const uid='test',selected='2026-12-08',types={breakfast:'早餐',lunch:'午餐',dinner:'晚餐',snack:'點心',other:'其他'},keys=['calories','protein_g','carbs_g','fat_g','fiber_g','sugar_g','sodium_mg'];
const body=document.querySelector('#body'),dialog=document.querySelector('dialog');let busy=false,photoPreviewUrl=null,stored=[];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=x=>x===''||x==null?null:Number(x),number=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1}),timeFormatter={format:()=> '12:00'},sourceLabels={manual:'手動',favorite:'常吃',ai_estimate:'AI',food_database:'資料庫'};
const suggestedMealType=()=> 'lunch',openView=(v,html)=>{body.innerHTML=html;if(!dialog.open)dialog.showModal();},setBusy=v=>busy=v,clearPhotoPreview=()=>{},sourceFor=(date,source)=>source,refresh=()=>{},openFavorites=()=>{},shiftDay=()=> '2026-12-07',midnight=d=>d+'T00:00:00Z';
const food={food_name:'拿鐵',quantity:'200 ml',calories:120,protein_g:6,carbs_g:10,fat_g:6,nutrition_source:'manual'};
const recentMeals=async()=>[{meal_type:'lunch',meal_items:[food]}];
const query={select(){return this},eq(){return this},neq(){return this},order(){return this},limit(){return this},gte(){return this},lt(){return this},then(resolve){resolve({data:[],error:null})}};
let failAI=false,aiCalls=0;
const db={from:()=>query,functions:{invoke:async(name)=>{if(name==='parse-meal-text'){aiCalls++;if(failAI)return {error:new Error('模擬 AI 失敗')};return {data:{success:true,items:[{...food,food_name:'水餃',quantity:'6 顆',calories:270}]}};}return {data:{products:[]}};}}};
const save=async(db,meals)=>{stored.push(...meals);};
const itemForm=(item,index)=>`<div class="ms-item" data-original-index="${index}" data-source="${esc(item.nutrition_source||'manual')}"><button class="ms-remove">移除</button>${['food_name','quantity','serving_weight_g',...keys].map(k=>`<input data-n="${k}" value="${esc(item[k])}">`).join('')}</div>`;
const readItem=(row,original)=>{const get=k=>row.querySelector(`[data-n="${k}"]`).value;const item={food_name:get('food_name'),quantity:get('quantity'),nutrition_source:row.dataset.source};if(!item.food_name)throw Error('請輸入食物名稱');for(const k of ['serving_weight_g',...keys])item[k]=num(get(k));return item;};
const updateNutritionStatus=()=>{},catalogPortion=()=>food,brandedPortion=()=>food;
'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844}); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<dialog><div id="body"></div></dialog>'); page.evaluate("Object.defineProperty(window,'sessionStorage',{value:{data:{},getItem(k){return this.data[k]||null},setItem(k,v){this.data[k]=v},removeItem(k){delete this.data[k]}}})")
    page.add_script_tag(content=mock+(here/'open-menu.js').read_text()+ '\nopenMenu();')
    page.locator('[data-result="personal:0"]').wait_for();page.locator('#msSmartQuery').fill('拿鐵');page.locator('[data-result="personal:0"]').click();assert '120' in page.locator('[data-calories]').inner_text();assert page.evaluate('aiCalls')==0
    page.locator('.ms-smart-item details > summary').first.click();page.locator('[data-factor]').fill('0.5');page.locator('[data-scale]').click();assert '60' in page.locator('[data-calories]').inner_text()
    page.locator('#msSmartQuery').fill('六顆水餃');page.evaluate('failAI=true');page.locator('[data-ai]').click();page.get_by_text('模擬 AI 失敗').wait_for();assert page.locator('#msSmartQuery').input_value()=='六顆水餃';assert '60' in page.locator('[data-calories]').inner_text()
    page.evaluate('failAI=false');page.locator('[data-ai]').click();page.wait_for_function("document.querySelector('[data-calories]').textContent.includes('330')")
    page.evaluate('dialog.close();openMenu()');page.wait_for_function("document.querySelector('[data-calories]').textContent.includes('330')")
    page.locator('[data-save]').click();page.wait_for_function('stored.length===1');assert page.evaluate('stored[0].items.length')==2;assert page.evaluate('stored[0].items[0].calories')==60;assert not errors,errors
    print('PASS: local search, zero AI calls, quantity scaling, AI failure retains input, mixed items, draft restoration, single save; no browser JS errors (mock).')
    browser.close()
