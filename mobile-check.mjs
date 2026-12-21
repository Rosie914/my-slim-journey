import {build} from 'vite';
import chromium from '@sparticuz/chromium';
import {chromium as driver} from 'playwright-core';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const bundle=await build({configFile:false,build:{write:false,minify:false,lib:{entry:'src/meal-suite.js',formats:['iife'],name:'Diary'}}});
const css=[...readFileSync('src/main.js','utf8').matchAll(/^import ["]\.\/(.*?\.css)"/gm)].map(m=>readFileSync("src/"+m[1],'utf8')).join('\n');
const browser=await driver.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
const page=await browser.newPage({isMobile:true,hasTouch:true,timezoneId:'Asia/Taipei'});
page.on('pageerror',e=>console.log('JS ERROR ',e.message));
page.setDefaultTimeout(5000);
await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div>'}));
await page.goto('https://test.invalid');
await page.addStyleTag({content:css});
await page.addScriptTag({content:bundle[0].output[0].code});
const fixture=readFileSync('verify-meal.mjs','utf8').split('const items=')[1].split('const q=s=>')[0];
const fontDir='node_modules/@fontsource/noto-sans-tc/';
const fontCss=readFileSync(fontDir+'400.css','utf8').replaceAll('./files/','https://test.invalid/files/');
await page.route('https://test.invalid/files/*', r=>r.fulfill({path:fontDir+'files/'+new URL(r.request().url()).pathname.split('/').pop()}));
await page.addStyleTag({content:fontCss+'html body,html body :is(*,button,input,summary){font-family:"Noto Sans TC",sans-serif!important}'});
import {writeFileSync,mkdirSync} from 'node:fs';
{
mkdirSync('public',{recursive:true});
const snap=async label=>{
 await page.waitForTimeout(200);
 const coords=await page.evaluate(()=>{let p=[...document.querySelectorAll(document.querySelector('dialog[open]')?'dialog[open] :is(button,summary,input)':'button,summary,input')].filter(el=>el.clientWidth&&el.getBoundingClientRect().top<innerHeight);return p.map(el=>[el.id||el.className||el.textContent.trim().slice(0,13),el.offsetWidth,el.offsetHeight]).slice(0,52)});
 writeFileSync('public/look-'+label+'.json',JSON.stringify(coords));
 writeFileSync('public/look-'+label+'.txt',(await page.screenshot({type:'jpeg',quality:80})).toString('base64'))
};
await page.setViewportSize({width:390,height:844});
const qaEntry=await build({configFile:false,build:{write:false,minify:false,lib:{entry:'qa-extra.mjs',formats:['iife'],name:'Extras'}}});
await page.addScriptTag({content:qaEntry[0].output[0].code});
const main=readFileSync('src/main.js','utf8');
const part=(a,b)=>main.slice(main.indexOf(a),main.indexOf(b,main.indexOf(a)));
const render=main.match(/function escapeHTML\(value\) \{[\s\S]*?\n\}/)[0]+'\n'+part('const homeStyles =','function stagePace')+part('function homeActivityTarget','function renderHomeWeight');
await page.addScriptTag({content:'const {healthPanel}=Extras; const profile={}; '+render+';window.reviewDemo={homeStyles,renderHomeNutrition,renderHomeEnergyPlan};'});

await page.addScriptTag({content:'(()=>{ const dayCaption=Extras.dayCaption,currentUser={email:"Sample"},homeDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei"});let currentTab="meals",overviewDate=null;'+part('const sectionTitles =','async function showApp()').replaceAll('import.meta.env.VITE_SUPABASE_URL','null')+'; window.demoShell=(tab,content)=>{currentTab=tab;return renderAppShell(content)};})();'});
await page.addScriptTag({content:'const w=window; const items='+fixture.replace("original note","") +';document.querySelector("#app").innerHTML=demoShell("meals",Diary.renderMealSuite());Diary.initMealSuite(db,"test",{goal:{ready:true,calorieTarget:1500,protein:70,fat:50,carbs:190}})'});
const click=s=>page.locator(s).first().click();
await page.addScriptTag({content:'Extras.mountDiaryQuickActions();Extras.mountDiaryNutritionCharts(db,"test",{goal:{ready:true,calorieTarget:1500,protein:70,fat:50,carbs:190}})'});

await page.locator('.diary-entry-content').first().waitFor();await snap('day');
assert.equal(await page.locator('.diary-calorie-summary .diary-energy').count(),1);
assert.equal(await page.locator('.diary-macro-list .diary-macro-meter').count(),3);
await click('#diaryPrevious');await page.locator('.diary-entry-content').first().waitFor();await snap('past-day');await click('#diaryToday');await click('#diaryCalendarToggle');await snap('month');await click('#diaryCalendarToggle');
await click('[data-add-type=lunch]');await page.locator('[data-result="personal:0"]').first().waitFor();await snap('menu');
await click('[data-result="personal:0"]');await snap('basket');await click('#diaryClose');
await click('.diary-entry-content');await snap('edit');await click('#diaryClose');
await click('.diary-entry-menu summary');await snap('more');await page.setViewportSize({width:320,height:640});await snap('small-more');await page.setViewportSize({width:390,height:844});
const workoutBundle=await build({configFile:false,build:{write:false,minify:false,lib:{entry:'src/analytics.js',formats:['iife'],name:'Workouts'}}});
await page.addScriptTag({content:workoutBundle[0].output[0].code});
for(const asset of workoutBundle[0].output)if(asset.fileName.endsWith('.css'))await page.addStyleTag({content:asset.source});
 await page.evaluate(async()=>{
   localStorage.clear();window.saves=[];window.warnings=0;
   const root=document.getElementById('app');root.innerHTML=demoShell("activity",Workouts.renderAnalytics('activity'));
   const fakeDB={from(name){let payload;const q=new Proxy({insert(data){payload=data;return q},then(ok){
     if(payload){window.saves.push(payload);return Promise.resolve({data:{id:1}}).then(ok)}
     return Promise.resolve({data:name==='activity_logs'?[{id:2,activity_type:'健走',duration_minutes:20,logged_at:'2026-12-15T04:00:00Z'}]:[]}).then(ok)
   }},{get(t,k){return t[k]||(()=>q)}});return q}};
   window.confirm=()=>{window.warnings++;return false};
   await Workouts.initAnalytics(fakeDB,'ab456712-1111-4444-8888-123456789012','activity',{},{selectedDate:'2026-12-15'});
 });

await page.evaluate(()=>scrollTo(0,0));await snap('activity');
await click('#anActivityEditor summary');await page.locator('#anActivityForm').evaluate(el=>el.scrollIntoView());await page.evaluate(()=>scrollTo(0,0));await snap('exercise');
 await page.evaluate(async()=>{
  const records=[{id:1,logged_at:'2026-12-11T04:00:00Z',weight_kg:50,body_fat_pct:21.4},{id:2,logged_at:'2026-12-15T04:00:00Z',weight_kg:54},{id:3,logged_at:'2026-12-15T05:00:00Z',weight_kg:51,body_fat_pct:21.2},{id:4,logged_at:'2026-12-17T00:00:00Z',weight_kg:56}];
  const store={from(){let end='',begin='';const q=new Proxy({lt(k,v){end=v;return q},gte(k,v){begin=v;return q},then(ok){return Promise.resolve({data:records.filter(row=>(!begin||row.logged_at>=begin)&&(!end||row.logged_at<end))}).then(ok)}},{get(t,k){return t[k]||(()=>q)}});return q}};
  document.querySelector('#app').innerHTML=demoShell("weight",Workouts.renderAnalytics('weight'));
  await Workouts.initAnalytics(store,'test','weight',{},{selectedDate:'2026-12-16'});
  await Extras.mountWeightTrends(store,'test',{});
 });

await page.evaluate(()=>scrollTo(0,0));await snap('trend');await page.setViewportSize({width:320,height:640});await snap("small-trend");await page.setViewportSize({width:390,height:844});await click('#anWeightMonth');await snap('calendar');
 await page.evaluate(()=>{
   const {homeStyles,renderHomeNutrition,renderHomeEnergyPlan}=window.reviewDemo;
   const goal={ready:true,calorieTarget:1500,protein:70,fat:50,carbs:190};
   const html=renderHomeNutrition(goal,{calories:520,protein:19,carbs:57,fat:11},new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei"}).format(new Date()),{drafts:1,eaten:2,planned:1});
   const energy=renderHomeEnergyPlan(goal,{dailySteps:0,activeCalories:120,totalCalories:1340,totalResting:1220,totalActive:120},new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Taipei"}).format(new Date()),new Map(),new Map());
   document.querySelector('#app').innerHTML=demoShell('home',homeStyles+'<main class="home-dashboard">'+html+energy+'</main>');
   document.querySelector('#homeHealthStatus').textContent='帳號最近同步 2026/12/20 00:30';
   document.querySelector('.home-draft-link').onclick=()=>{window.openedDraft=true};
 });

await page.evaluate(()=>scrollTo(0,0));await snap('home');await page.setViewportSize({width:320,height:650});await snap('home320');await page.setViewportSize({width:390,height:844});
await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await snap('health');
console.log("PASS Sample mobile UI review");


const toolbarFit=async(label,extra='')=>{
 const bad=await page.evaluate(extra=>{
   const choices=['.date-toolbar button','.date-trigger','#diaryAdd','.meal-shortcuts button','.diary-eaten-toggle','.diary-entry-menu summary','.diary-entry-menu button',extra].filter(Boolean).join(',');
   const issues=[...document.querySelectorAll(choices)].flatMap(el=>{
     const {left,right,height,width}=el.getBoundingClientRect();
     if(!width||!height)return [];
     return left<-1||right>innerWidth+1||height<43.95||width<43.95||el.scrollWidth>el.clientWidth+1?[[el.id||el.outerHTML.slice(0,68),width,height,el.scrollWidth]]:[];
   });
   if(document.documentElement.scrollWidth>innerWidth+1)issues.push(['overflow',document.documentElement.scrollWidth]);
   return issues;
 },extra);
 if(bad.length)console.log('FIT FAIL',label,JSON.stringify(bad));assert.deepEqual(bad,[]);
};
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?640:844});
 await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();const host=document.querySelector('#app');host.innerHTML=Diary.renderMealSuite();Diary.initMealSuite(db,'test',{selectedDate:'2026-12-31'});Extras.mountDiaryQuickActions();Extras.mountDiaryNutritionCharts(db,'test')});
 const selected=()=>page.locator('#mealDiary').getAttribute('data-msj-selected-date');
 await page.locator('#diaryRefresh:enabled').waitFor();assert.equal(await page.locator('.diary-eaten-toggle').count(),0);
 await toolbarFit('diary-day');assert.equal(await page.locator('#diaryCalendarGrid').isVisible(),false);
 await click('#diaryNext');assert.equal(await selected(),'2027-01-01');
 await click('#diaryPrevious');assert.equal(await selected(),'2026-12-31');
 await click('#diaryCalendarToggle');await click('#diaryNext');
 assert.equal(await selected(),'2026-12-31');
 assert.equal(await page.locator('#diaryNext').getAttribute('aria-label'),'下一個月');
 await toolbarFit('diary-month','#diaryModes button');
 await click('#diaryCalendarGrid [data-date="2027-01-02"]');assert.equal(await selected(),'2027-01-02');
 assert.equal(await page.locator('#diaryNext').getAttribute('aria-label'),'後一天');
 await click('#diaryToday');
 const today=await selected();
 await page.evaluate(()=>{
   const target=document.querySelector('.diary-overview');
   const swipe=(type,x,y)=>{const t=new Touch({identifier:4,target,clientX:x,clientY:y});target.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==='touchend'?[]:[t],changedTouches:[t]}));};
   swipe('touchstart',55,180);swipe('touchmove',120,181);swipe('touchend',234,180);
 });
 assert.equal(await selected(),new Date(Date.parse(today)-86400000).toISOString().slice(0,10));
 await click('#diaryNext');assert.equal(await selected(),today);
 await page.evaluate(()=>{
   const target=document.querySelector('.diary-overview');
   const swipe=(type,x,y)=>{const t=new Touch({identifier:5,target,clientX:x,clientY:y});target.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==='touchend'?[]:[t],changedTouches:[t]}));};
   swipe('touchstart',55,180);swipe('touchmove',60,206);swipe('touchend',230,212);
 });
 assert.equal(await selected(),today);
 await click('.diary-entry-menu summary');await toolbarFit('diary-more');await page.keyboard.press('Escape');
 assert.equal(await page.locator('.diary-entry-menu[open]').count(),0);
 await click('.diary-entry-menu summary');await click('#diarySummaryTitle');
 assert.equal(await page.locator('.diary-entry-menu[open]').count(),0);
 await click('#diaryAdd');await click('[data-result="personal:0"]');
 await toolbarFit('portions','#diaryDialog .meal-step button,#diaryDialog [data-save],#diaryDialog .meal-tools button,#diaryClose,.meal-presets button');
 await click('#diaryClose');
 for(const tab of ['weight','activity']){
  const id=tab==='weight'?'#anWeight':'#anActivity';
  await page.evaluate(async tab=>{const host=document.querySelector('#app');host.innerHTML=Workouts.renderAnalytics(tab);await Workouts.initAnalytics(db,'test',tab,{},{selectedDate:'2026-12-31'})},tab);
  await toolbarFit('toolbar-'+tab);
  const stamp=()=>page.locator(id+'Form [name=logged_at]').inputValue();
  const mass=page.locator('[name=weight_kg]'),fat=page.locator('[name=body_fat_pct]');
  if(tab==='weight'){await mass.fill('51.2');await fat.fill('20.3');}
  await click(id+'Next');assert.equal(await stamp(),'2027-01-01');
  assert.equal(await page.locator(id+'Calendar').isVisible(),false);
  if(tab==='weight')assert.equal(await mass.inputValue(),'');
  await click(id+'Previous');assert.equal(await stamp(),'2026-12-31');
  if(tab==='weight'){assert.equal(await mass.inputValue(),'51.2');assert.equal(await fat.inputValue(),'20.3');}
  await click(id+'Month');await click(id+'Next');
  assert.equal(await stamp(),'2026-12-31');await toolbarFit('calendar-'+tab);
  await click(id+'Calendar [data-date="2027-01-02"]');assert.equal(await stamp(),'2027-01-02');
  assert.equal(await page.locator(id+'Calendar').isVisible(),false);
  await click(id+'Today');assert.equal(await page.locator(id+'Today').isVisible(),false);
 }
}
console.log('PASS mobile day / month navigation, cross year and form isolation, targets, menu Escape & outside dismissal 320/390/430px');

await page.evaluate(()=>{localStorage.clear();sessionStorage.clear()});
}
await page.goto('https://test.invalid');
await page.addStyleTag({content:css});
await page.addScriptTag({content:bundle[0].output[0].code});

await page.addScriptTag({content:'const w=window; const items='+fixture+';document.querySelector("#app").innerHTML=Diary.renderMealSuite();Diary.initMealSuite(db,"test")'});
const click=s=>page.locator(s).first().click();
const check=async(label)=>{
 const data=await page.evaluate(()=>{
  const d=document.querySelector('#diaryDialog'),pos=e=>{if(!e)return [];const {x,y,width,height}=e.getBoundingClientRect();return [x,y,width,height].map(Math.round)};
  return {overflow:d.scrollWidth-d.clientWidth,box:pos(d),controls:['.meal-tools','[data-result]','[data-amount]','[data-macros]','[data-save]'].map(s=>pos(d.querySelector(s))),outside:[...d.querySelectorAll('button,input:not([type=file]),textarea,summary')].filter(e=>e.clientWidth>0&&(e.getBoundingClientRect().right>d.getBoundingClientRect().right+1||e.getBoundingClientRect().left<d.getBoundingClientRect().left-1)).map(e=>e.outerHTML.slice(0,50))};
 });
 console.log('LAYOUT',label,JSON.stringify(data));
 if(data.overflow>1||data.outside.length)process.exitCode=1;
};
const qaEntry=await build({configFile:false,build:{write:false,minify:false,lib:{entry:'qa-extra.mjs',formats:['iife'],name:'Extras'}}});
await page.addScriptTag({content:qaEntry[0].output[0].code});
await page.addScriptTag({content:'Extras.mountDiaryQuickActions();Extras.mountDiaryNutritionCharts(db,"test")'});
const diaryCheck=async label=>{
  const info=await page.evaluate(()=>{
    const host=document.querySelector('#mealDiary');
    return {overflow:host.scrollWidth-host.clientWidth,screen:document.documentElement.scrollWidth-innerWidth,
      clipped:[...host.querySelectorAll('button,summary')].filter(b=>b.clientWidth>0&&b.getBoundingClientRect().right>innerWidth+1).map(b=>b.outerHTML.slice(0,60))};
  });console.log('DIARY',label,JSON.stringify(info));assert.equal(info.overflow,0);assert.equal(info.screen,0);assert.equal(info.clipped.length,0);
};
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?640:844});
 await diaryCheck(width+'-day');
 await click('.diary-eaten-toggle');
 await page.locator('.diary-eaten-toggle[aria-pressed=false]').waitFor();
 await click('.diary-entry-menu summary');await diaryCheck(width+'-menu');
 await click('[data-meal-action=delete]');await click('[data-undo-meal]');
 await page.locator('.diary-eaten-toggle[aria-pressed=false]').waitFor();await click('.diary-eaten-toggle');
 await page.locator('.diary-eaten-toggle[aria-pressed=true]').waitFor();
 await click('.diary-entry-menu summary');await click('[data-meal-action=delete]');await click('#diaryBin');await page.locator('[data-restore]').waitFor();
 await check(width+'-bin');await click('[data-restore]');await page.locator('.diary-eaten-toggle').waitFor();
}
console.log("PASS mobile step-through status, archive, quick undo, tray restore");

for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await click('.diary-entry-content');await click('[data-add-item]');
 await page.locator('.edit-picker [data-result="edit:0"]').waitFor();await check(width+'-edit-picks');
 await page.locator('.edit-picker input').fill('無糖拿鐵 半杯');
 await click('.edit-picker [data-result]');
 const last='.meal-edit [data-items]>.ms-item:last-child ';
 assert.equal(await page.locator(last+'[data-n=calories]').inputValue(),'70');await check(width+'-edit-add');
 await click('.meal-edit [type=submit]');await page.locator('dialog').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>window.saved.p_meal.items.length),4);
}
console.log('PASS mobile edit lookup');
await page.addScriptTag({content:'meal.eaten_at=new Date(Date.now()-86400000*2).toISOString()'});
page.on('dialog',dlg=>dlg.accept());
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await click('#diaryAdd');await click('[data-meal=breakfast]');await page.locator('[data-breakfast]').waitFor();
 await check(width+'-breakfast');await click('[data-breakfast]');
 assert.equal(await page.locator('[data-calories]').innerText(),'569 kcal');
 await click('[data-meal=dinner]');await click('[data-prep-toggle]');await check(width+'-split');
 await page.locator('[data-share-pot]').nth(1).click();assert.equal(await page.locator('[data-calories]').innerText(),'283 kcal');
 await click('.prep-presets button:nth-child(2)');await check(width+'-unequal');
 await click('.prep-rows>div:last-child button:last-child');
 assert.equal(await page.locator('.prep-rows>div:last-child b').innerText(),'1.5 份');
 await click('[data-save]');await page.locator('dialog').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>window.saved.p_meals[1].items.length),2);
 assert.equal(await page.evaluate(()=>window.saved.p_meals[1].items[0].calories),100);
}
await page.addScriptTag({content:'meal.eaten_at=new Date().toISOString()'});
console.log('PASS mobile breakfast, private drink, shared pot, unequal shares, 1.5 lunch');
for (const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await click('.diary-entry-menu summary');await click('[data-meal-action=copy]');await click('[data-lunch]');
 await check(width+'-copy');
 await click('[data-adjust]');await click('[data-preset="0.5"]');
 await check(width+'-scale');
 await page.locator('[data-pick]').nth(1).click();
 assert.match(await page.locator('[data-totals]').innerText(),/279 kcal/);
 await page.locator('[data-adjust]').nth(2).click();
 await check(width+'-expanded');
 await page.locator('[data-scale] .meal-precise').last().click();
 await check(width+'-units');
 await click('.meal-repeat [type=submit]');await page.locator('dialog').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>window.saved.p_meals[0].source),'planned');
 await click('#diaryToday');await click('.diary-entry-content');await click('.meal-when summary');await check(width+'-reschedule');await click('#diaryClose');
}
console.log('PASS mobile copy and reschedule');
for (const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await click('#diaryAdd');await page.locator('[data-result="personal:0"]').waitFor();await check(width+'-open');
 await click('[data-result="personal:0"]');await click('[data-preset="0.5"]');await check(width+'-half');await click('[data-remove-smart]');await click('[data-undo-remove]');
 await page.locator('[data-amount]').fill('8');assert.equal(await page.locator('[data-calories]').innerText(),'400 kcal');
 await click('[data-save]');await page.locator('dialog').waitFor({state:'hidden'});
}
await click('#diaryAdd');await click('[data-manual]');await check('manual');await page.locator('[data-n="food_name"]').first().fill('烤地瓜');await click('.meal-inline button');
assert.equal(await page.locator('[data-amount]').isVisible(),false);
await click('[data-preset="0.5"]');assert.equal(await page.locator('[data-calories]').innerText(),'64.5 kcal');
await click('.meal-precise');await page.locator('[data-amount]').fill('100');assert.equal(await page.locator('[data-calories]').innerText(),'86 kcal');
await click('#diaryClose');
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await click('[data-add-type=breakfast]');await click('[data-result="personal:0"]');await click('[data-meal=lunch]');await click('[data-offline]');await click('#diaryClose');
 await click('#diaryDrafts');await check(width+'-drafts');
 await click('[data-resume-draft$=":breakfast"]');assert.equal(await page.locator('[data-meal=lunch]').getAttribute('aria-pressed'),'true');
 await click('#diaryClose');await click('#diaryDrafts');await click('[data-discard-draft]');
 await page.evaluate(()=>{if(document.querySelector('dialog').open)document.querySelector('#diaryClose').click()});
}
console.log('PASS draft recovery, explicit removal and navigation');
await page.addScriptTag({content:'meal.meal_type="lunch";meal.eaten_at=new Date(Date.now()-86400000*2).toISOString();meal.source="manual";archived=false;sessionStorage.clear();localStorage.clear();'});
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await click('[data-add-type=lunch]');
 await page.locator('[data-breakfast]').first().waitFor();
 assert.match(await page.locator('[data-breakfast-ideas]').innerText(),/午餐常搭配/);
 await click('[data-meal=dinner]'); assert(await page.locator('[data-breakfast-ideas]').isHidden());
 await click('[data-meal=lunch]');await click('[data-breakfast]');
 await click('[data-combo-save]');await page.waitForFunction(()=>document.querySelector('[data-combo-name]').value.length>0);
 await page.locator('[data-combo-name]').fill('上班便當'+width);
 await check(width+'-save-combo');await click('[data-keep]');
 assert.match(await page.locator('[data-keep-message]').innerText(),/已存到/);
 await click('#diaryClose');await page.evaluate(()=>sessionStorage.clear());
 await click('[data-add-type=dinner]');await page.locator('#msSmartQuery').fill('拿鐵');
 await page.locator('[data-saved-meals] [data-combo]').first().waitFor();await check(width+'-combo-match');
 if(width===430){
  assert.equal(await page.locator('[data-saved-meals] [data-combo]:visible').count(),2);
  await click('[data-expand-combos]');await check('expanded-combos');
  assert.equal(await page.locator('[data-saved-meals] [data-combo]:visible').count(),3);
  await page.locator('[data-saved-meals] [data-combo]').last().click();
 }else await click('[data-saved-meals] [data-combo]');
 assert.equal(await page.locator('[data-smart-items] .ms-smart-item').count(),3);
 assert.equal(await page.locator('#msSmartQuery').inputValue(),'');
 await click('#diaryClose');await page.evaluate(()=>sessionStorage.clear());
}
console.log('PASS saved combo name, meal switch, lookup by ingredient and add');
await page.evaluate(()=>{
 window.uploads=[];window.aiCalls=0;window.photoIndex=0;window.interrupt=false;
 db.storage={from:()=>({upload:async(path,file)=>{window.uploads.push(file.size);return {}},remove:async()=>({})})};
 db.functions.invoke=async(feature,args)=>{
  if(feature==='analyze-food'){
    window.aiCalls++;
    if(window.interrupt&&window.aiCalls===2)return {error:{status:500}};
    const sample={...items[window.photoIndex++],nutrition_source:'ai_estimate'};
    return {data:{success:true,analysis:{items:[sample]}}};
  }
  const sample={...items[0],food_name:'高麗菜水餃',quantity:'3 顆',calories:150,protein_g:6,carbs_g:18,fat_g:6,nutrition_source:'ai_estimate'};
  if(feature==='parse-meal-text')return {data:{success:true,items:[sample]}};
  if(feature==='correct-meal-items')return {data:{success:true,operations:[{op:'update',index:1,item:sample}]}};
  throw Error(feature);
 };
});
const addPhotos=async colors=>{
 await page.evaluate(async colors=>{
  const transfer=new DataTransfer(),c=document.createElement('canvas');c.width=40;c.height=35;
  for(const color of colors){
    const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,40,35);
    const blob=await new Promise(r=>c.toBlob(r,'image/png'));
    transfer.items.add(new File([blob],color+'.png',{type:'image/png'}));
  }
  const input=document.querySelector('#msSmartPhoto');input.files=transfer.files;
  input.dispatchEvent(new Event('change',{bubbles:true}));
 },colors);
 await page.waitForFunction(()=>!document.querySelector('#msSmartPhoto').disabled);
};
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await page.evaluate(w=>{sessionStorage.clear();window.photoIndex=0;window.aiCalls=0;window.uploads=[];window.saved=null;window.interrupt=w===320;},width);
 await click('[data-add-type=lunch]');
 await addPhotos(['red','red','blue']);assert.equal(await page.locator('[data-drop-file]').count(),2);
 await click('[data-drop-file="1"]');await addPhotos(['green']);assert.equal(await page.locator('[data-drop-file]').count(),2);
 assert.equal(await page.evaluate(()=>window.aiCalls),0);await check(width+'-photos');
 await click('[data-photo-analyze]');
 await page.waitForFunction(()=>!document.querySelector('#msSmartPhoto').disabled);
 if(width===320){
  assert.equal(await page.locator('[data-cover]').count(),1);
  await click('[data-photo-analyze]');await page.waitForFunction(()=>!document.querySelector('#msSmartPhoto').disabled);
 }
 assert.equal(await page.evaluate(()=>window.aiCalls),width===320?3:2);
 assert.equal(await page.locator('[data-cover]').count(),2);
 await click('[data-cover="1"]');assert.equal(await page.locator('[data-cover="1"]').getAttribute('aria-pressed'),'true');
 if(width!==390)await click('[data-no-cover]');
 await check(width+'-covers');
 assert.equal(await page.locator('[data-calories]').innerText(),'440 kcal');
 await click('[data-fix-item]');
 await page.locator('.meal-review-popup input').fill('只吃三顆');
 await click('.meal-review-popup [type=submit]');await page.locator('.meal-review-popup .change-list').waitFor();
 const proposed=await page.locator('.change-list').innerText();assert.match(proposed,/300 kcal/);assert.match(proposed,/150 kcal/);
 assert.equal(await page.evaluate(()=>{const p=document.querySelector('.meal-review-popup');return p.scrollWidth-p.clientWidth}),0);
 await click('.meal-review-popup [type=button]');
 await page.waitForFunction(()=>!document.querySelector('#msSmartPhoto').disabled);
 assert.equal(await page.locator('[data-calories]').innerText(),'440 kcal');
 await click('[data-correction-panel] summary');await page.locator('[data-correction]').fill('只吃三顆水餃');
 await click('[data-correct]');await page.locator('.change-list').waitFor();
 await click('.meal-review-popup [type=submit]');await page.locator('[data-undo-correct]').waitFor();
 assert.equal(await page.locator('[data-calories]').innerText(),'290 kcal');
 await click('[data-undo-correct]');assert.equal(await page.locator('[data-calories]').innerText(),'440 kcal');
 await click('[data-fix-item]');await page.locator('.meal-review-popup input').fill('水餃三顆');await click('.meal-review-popup [type=submit]');
 await page.locator('.change-list').waitFor();await click('.meal-review-popup [type=submit]');await page.locator('[data-undo-correct]').waitFor();
 assert.equal(await page.locator('[data-calories]').innerText(),'290 kcal');
 await click('[data-save]');await page.locator('#diaryDialog').waitFor({state:'hidden'});
 await page.waitForFunction(()=>!!window.saved?.p_meals);
 assert.equal(await page.evaluate(()=>window.uploads.length),width===390?1:0);
 assert.equal(await page.evaluate(()=>!!window.saved.p_meals[0].photo_path),width===390);
}
console.log('PASS photos, duplicates, partial retry, opt-out, single and full correction, cancel and undo');

for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await page.evaluate(()=>{meal.meal_type='lunch';meal.source='manual';meal.eaten_at=new Date(Date.now()-2*86400000).toISOString();});
 await click('#diaryHistory');
 await page.locator('.recall-controls [type=search]').fill('水餃 拿鐵');
 await page.locator('[data-reuse]').first().waitFor();
 await page.locator('[data-kind]').selectOption('breakfast');
 assert.equal(await page.locator('[data-reuse]').count(),0);
 await page.locator('[data-kind]').selectOption('lunch');
 await page.locator('[data-state]').selectOption('planned');
 assert.equal(await page.locator('[data-visit]').count(),0);
 await page.locator('[data-state]').selectOption('actual');
 await page.locator('[data-range]').selectOption('month');await check(width+'-month-filter');
 await page.locator('[data-range]').selectOption('recent');
 await click('[data-reuse]');await page.locator('[data-destination]').waitFor();
 assert.equal(await page.locator('[data-pick]').count(),3);
 assert.equal(await page.locator('[data-destination]').inputValue(),await page.locator('#mealDiary').getAttribute('data-msj-selected-date'));
 await click('#diaryClose');await click('#diaryHistory');await click('[data-visit]');
 await page.locator('.recall-highlight').waitFor();
 assert.equal(await page.locator('#mealDiary').getAttribute('data-msj-selected-date'),await page.evaluate(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(meal.eaten_at))));
 await diaryCheck(width+'-history');
 await click('#diaryToday');
}
await page.evaluate(()=>{
 window.baseFrom=db.from;window.failLoad=true;
 db.from=t=>{
   if(!window.failLoad||t!=='meals')return window.baseFrom(t);
   const q=new Proxy({then(ok){return Promise.resolve({error:new Error('fixture offline')}).then(ok)}},{get(t,k){return t[k]||(()=>q)}});return q;
 };
});
await click('#diaryRefresh');await page.waitForFunction(()=>document.querySelector('#diaryReadAt').textContent.includes('更新失敗'));
assert.equal(await page.locator('.diary-entry-content').count(),1);
await page.evaluate(()=>{window.failLoad=false;meal.meal_items[0].food_name='跨裝置同步午餐';window.dispatchEvent(new Event('online'));});
await page.waitForFunction(()=>document.querySelector('#diaryMeals').textContent.includes('跨裝置同步午餐'));
await click('#diaryAdd');await page.locator('#msSmartQuery').fill('尚未儲存的三明治');
await page.evaluate(()=>{meal.meal_items[0].food_name='裝置二';window.dispatchEvent(new Event('online'));});
assert.equal(await page.locator('#msSmartQuery').inputValue(),'尚未儲存的三明治');
assert.match(await page.locator('#diaryMeals').innerText(),/跨裝置同步午餐/);
await click('#diaryClose');await click('#diaryRefresh');
await page.waitForFunction(()=>document.querySelector('#diaryMeals').textContent.includes('裝置二'));
await page.evaluate(()=>{meal.meal_items[0].food_name='水餃';db.from=window.baseFrom;});
console.log('PASS mobile history, multi-term search, selected-day reuse, visit, failed refresh, recovery and preserved editor');

for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?640:844});
 await page.evaluate(()=>{
   sessionStorage.clear();localStorage.clear();
   const now=new Date().toISOString();
   const row={id:'a',user_id:'test',source:'manual',meal_type:'breakfast',eaten_at:now,
     meal_items:[{food_name:'原味饅頭',calories:135,protein_g:5.2,quantity:'半顆',nutrition_source:'manual'}],notes:'note',photo_path:null};
   window.groupRows=[row,{...row,id:'b',source:'planned',meal_type:'lunch',meal_items:[{food_name:'鮮奶拿鐵',quantity:'1 杯',calories:180,protein_g:9,nutrition_source:'manual'}]}];
   const records=['上班早餐','午餐餐盒','很長的一組名稱測試文字自動換行又不遮住按鈕試試看'].map((name,index)=>({id:'m'+index,name,items:row.meal_items,deleted:false,pending:true}));
   localStorage.setItem('msj:combo-state:v1:test',JSON.stringify({records}));
   window.monthDB={...db,from(table){
     let patch=null;const where={};
     const p=new Proxy({update(v){patch=v;return p;},eq(k,v){where[k]=v;return p;},then(ok){
       if(patch){
         const match=groupRows.find(r=>Object.entries(where).every(([k,v])=>r[k]===v));
         return Promise.resolve({data:match?structuredClone(Object.assign(match,patch)):null}).then(ok);
       }
       return Promise.resolve({data:table==='meals'?structuredClone(groupRows):[]}).then(ok);
     }},{get(t,k){return t[k]||(()=>p)}});
     return p;
   }};
   document.querySelector('#app').innerHTML=Diary.renderMealSuite();
   Diary.initMealSuite(monthDB,'test');
   Extras.mountDiaryQuickActions();Extras.mountDiaryNutritionCharts(monthDB,'test');
 });
 await click('#diaryCalendarToggle');
 const selectedDay='.diary-day[aria-pressed=true]';
 await page.locator(selectedDay+' .diary-date-dot.actual').waitFor();
 assert.equal(await page.locator(selectedDay+' .planned').count(),1);
 await click('#diaryModes [data-mode=calories]');
 assert.equal(await page.locator(selectedDay+' small').textContent(),'135');
 assert.match(await page.locator('#diaryLegend').textContent(),/平均 135 kcal/);
 await diaryCheck(width+'-calories');
 await click('#diaryModes [data-mode=protein_g]');
 assert.equal(await page.locator(selectedDay+' small').textContent(),'5');
 await click('#diaryBatch');await click('[data-select-all]');
 await page.locator('[data-status-pick]').selectOption('actual');
 assert.match(await page.locator('[data-apply-batch]').innerText(),/1 筆/);
 await page.locator('[data-type-pick]').selectOption('dinner');
 assert.match(await page.locator('[data-apply-batch]').innerText(),/2 筆/);
 await check(width+'-batch');
 await click('[data-apply-batch]');await page.locator('#diaryBatchUndo').waitFor();
 assert.deepEqual(await page.evaluate(()=>groupRows.map(x=>[x.meal_type,x.source])),[['dinner','manual'],['dinner','manual']]);
 await page.waitForFunction(()=>document.querySelector('.diary-day[aria-pressed=true] small')?.textContent==='14');
 await diaryCheck(width+'-batch-done');
 await click('#diaryBatchUndo');await page.locator('#diaryBatchUndo').waitFor({state:'hidden'});
 assert.deepEqual(await page.evaluate(()=>groupRows.map(x=>[x.meal_type,x.source,x.notes])),[['breakfast','manual','note'],['lunch','planned','note']]);
 await click('#diaryBatch');await click('[data-select-all]');
 await page.locator('[data-type-pick]').selectOption('snack');
 await page.evaluate(()=>{groupRows[1].meal_type='other'});
 await click('[data-apply-batch]');
 await page.waitForFunction(()=>document.querySelector('#diaryMessage').textContent.includes('已略過'));
 await click('#diaryBatchUndo');await page.locator('#diaryBatchUndo').waitFor({state:'hidden'});
 assert.deepEqual(await page.evaluate(()=>groupRows.map(x=>x.meal_type)),['breakfast','other']);
 await click('#diaryAdd');await click('[data-manage-combos]');
 await click('[data-entry="0"] summary');
 await click('[data-entry="0"] [data-pin-combo]');
 assert.match(await page.locator('[data-saved-meals] [data-combo]').first().textContent(),/★ 上班早餐/);
 await click('[data-entry="0"] summary');
 await page.locator('[data-entry="0"] input').fill('午餐餐盒');
 await click('[data-entry="0"] [data-rename-combo]');
 assert.match(await page.locator('[data-entry="0"] [role=status]').innerText(),/同名/);
 await page.locator('[data-entry="0"] input').fill('半顆饅頭');
 await check(width+'-combo-edit');await click('[data-entry="0"] [data-rename-combo]');
 assert.match(await page.locator('[data-saved-meals] [data-combo]').first().textContent(),/半顆饅頭/);
 await click('[data-entry="0"] summary');await click('[data-combo-delete="0"]');
 await click('[data-restore-combo]');
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('msj:combo-state:v1:test')).records);
 assert.equal(saved.filter(r=>r.id==='m0'&&r.deleted).length,1);
 assert.equal(saved.filter(r=>r.id!=='m0'&&r.name==='半顆饅頭'&&r.items[0].quantity==='半顆').length,1);
 await check(width+'-combo-restored');
 await click('#diaryClose');
}
console.log('PASS calendar metrics, mixed days, conditional batch changes, conflict undo, combo pins, rename and recovery on 3 phones');

const workoutBundle=await build({configFile:false,build:{write:false,minify:false,lib:{entry:'src/analytics.js',formats:['iife'],name:'Workouts'}}});
await page.addScriptTag({content:workoutBundle[0].output[0].code});
for(const asset of workoutBundle[0].output)if(asset.fileName.endsWith('.css'))await page.addStyleTag({content:asset.source});
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await page.evaluate(async()=>{
   localStorage.clear();window.saves=[];window.warnings=0;
   const root=document.getElementById('app');root.innerHTML=Workouts.renderAnalytics('activity');
   const fakeDB={from(name){let payload;const q=new Proxy({insert(data){payload=data;return q},then(ok){
     if(payload){window.saves.push(payload);return Promise.resolve({data:{id:1}}).then(ok)}
     return Promise.resolve({data:name==='activity_logs'?[{id:2,activity_type:'健走',duration_minutes:20,logged_at:'2026-12-15T04:00:00Z'}]:[]}).then(ok)
   }},{get(t,k){return t[k]||(()=>q)}});return q}};
   window.confirm=()=>{window.warnings++;return false};
   await Workouts.initAnalytics(fakeDB,'ab456712-1111-4444-8888-123456789012','activity',{},{selectedDate:'2026-12-15'});
 });
 await page.locator('[data-quick-workout]').filter({hasText:'快走'}).first().click();
 await click('[data-duration-toggle]');await page.locator('[data-minutes="20"]').waitFor();
 const clip=await page.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('#anActivityForm button,#anActivityForm input,#anActivityForm summary')].filter(b=>b.clientWidth>0&&b.getBoundingClientRect().right>innerWidth+1).map(b=>b.outerHTML.slice(0,80))]);
 console.log('SPORTS',width,JSON.stringify(clip));assert.deepEqual(clip,[0]);
 await click('[data-minutes="20"]');await click('#anSaveWorkoutFavorite');await page.locator('[data-manage-favorites]').waitFor();
 assert.equal(await page.locator('#anActivityForm [name=duration_minutes]').inputValue(),'20');
 assert.equal(await page.locator('#anActivityForm [name=calories_burned]').inputValue(),'');
 await click('#anActivityForm [type=submit]');await page.waitForFunction(()=>window.warnings===1);
 assert.equal(await page.evaluate(()=>window.saves.length),0);
 await page.evaluate(()=>window.confirm=()=>true);
 await click('#anActivityForm [type=submit]');await page.waitForFunction(()=>window.saves.length===1);
 assert.equal(await page.evaluate(()=>window.saves[0].duration_minutes),20);
 assert.equal(await page.evaluate(()=>window.saves[0].calories_burned),null);
 assert.match(await page.evaluate(()=>window.saves[0].logged_at),/^2026-12-15/);
}
console.log('PASS mobile workouts, minutes, favorite, duplicate warning, cancel and explicit save');

const main=readFileSync('src/main.js','utf8');
const part=(a,b)=>main.slice(main.indexOf(a),main.indexOf(b,main.indexOf(a)));
const render=main.match(/function escapeHTML\(value\) \{[\s\S]*?\n\}/)[0]+'\n'+part('const homeStyles =','function stagePace')+part('function homeActivityTarget','function renderHomeWeight');
await page.addScriptTag({content:'const {healthPanel}=Extras; const profile={}; '+render+';window.reviewDemo={homeStyles,renderHomeNutrition,renderHomeEnergyPlan};'});
const reviewCheck=async (width,label)=>{
 const info=await page.evaluate(()=>{
   const host=document.querySelector('#app');
   return {overflow:host.scrollWidth-host.clientWidth,outside:[...host.querySelectorAll('.period-food button,.journey-sync button,summary,.home-draft-link')].filter(el=>el.clientWidth>0&&el.getBoundingClientRect().right>innerWidth+1).map(e=>e.tagName)};
 });
 console.log('LAYOUT',width+'-'+label,JSON.stringify(info));if(info.overflow>1||info.outside.length)process.exitCode=1;
};
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await page.evaluate(()=>{
   const {homeStyles,renderHomeNutrition,renderHomeEnergyPlan}=window.reviewDemo;
   const goal={ready:true,calorieTarget:1500,protein:70,fat:50,carbs:190};
   const html=renderHomeNutrition(goal,{calories:520,protein:19,carbs:57,fat:11},'2026-12-19',{drafts:1,eaten:2,planned:1});
   const energy=renderHomeEnergyPlan(goal,{dailySteps:0,activeCalories:120,totalCalories:1340,totalResting:1220,totalActive:120},'2026-12-19',new Map(),new Map());
   document.querySelector('#app').innerHTML=homeStyles+'<main class="home-dashboard">'+html+energy+'</main>';
   document.querySelector('#homeHealthStatus').textContent='帳號最近同步 2026/12/20 00:30';
   document.querySelector('.home-draft-link').onclick=()=>{window.openedDraft=true};
 });
 await click('.home-draft-link');assert.equal(await page.evaluate(()=>window.openedDraft),true);
 await click('.journey-sync summary');await page.locator('#homeHealthShortcut').waitFor();await reviewCheck(width,'health');
 await page.evaluate(async()=>{
   document.querySelector('#app').innerHTML='<section class="card"><label>期間<input id="anWeekStart" type="date"></label><button data-report-mode="month">月報</button><div id="anReport"></div></section>';
   await Extras.renderReportInsights(db,'test',{},null,date=>{window.routeDay=date;});
   await document.querySelector('#anReportBack').onclick();
 });
 await click('.period-food summary');await reviewCheck(width,'week');
 const day=await page.locator('[data-review-date]').first().getAttribute('data-review-date');
 await click('[data-review-date]');assert.equal(await page.evaluate(()=>window.routeDay),day);
 await click('[data-report-mode=month]');await click('.period-food summary');await reviewCheck(width,'month');
}
console.log('PASS mobile home, draft link, Apple status, weekly and monthly drilldown');
await page.addScriptTag({content:"const {weekSummary,goalProgress,trendLineChart}=Extras;"+part("function selectChartPoint","// Bound initial reads")+part('function renderHomeWeight','function renderHome(meals')});
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await page.evaluate(()=>{
  const weight=new Map([['2026-12-15',51],['2026-12-11',50]]),fat=new Map([['2026-12-15',21]]);
  document.querySelector('#app').innerHTML=homeStyles+'<main class="home-dashboard">'+renderHomeWeight(null,51,52,weight,'2026-12-16')+renderHomeBodyFat(fat,'2026-12-16',23)+'</main>';
 });
 assert.match(await page.locator('.home-weight summary').innerText(),/50.5 kg/);
 await click('.home-weight summary');await page.locator('.home-weight svg').waitFor();
 await click('.msj-home-fat summary');await reviewCheck(width,'home-measure');
 await page.evaluate(async()=>{
  const records=[{id:1,logged_at:'2026-12-11T04:00:00Z',weight_kg:50,body_fat_pct:21.4},{id:2,logged_at:'2026-12-15T04:00:00Z',weight_kg:54},{id:3,logged_at:'2026-12-15T05:00:00Z',weight_kg:51,body_fat_pct:21.2},{id:4,logged_at:'2026-12-17T00:00:00Z',weight_kg:56}];
  const store={from(){let end='',begin='';const q=new Proxy({lt(k,v){end=v;return q},gte(k,v){begin=v;return q},then(ok){return Promise.resolve({data:records.filter(row=>(!begin||row.logged_at>=begin)&&(!end||row.logged_at<end))}).then(ok)}},{get(t,k){return t[k]||(()=>q)}});return q}};
  document.querySelector('#app').innerHTML=Workouts.renderAnalytics('weight');
  await Workouts.initAnalytics(store,'test','weight',{},{selectedDate:'2026-12-16'});
  await Extras.mountWeightTrends(store,'test',{});
 });
 await click('[data-period="7"]');await reviewCheck(width,'dated-trends');
 assert.match(await page.locator('[data-as-of]').innerText(),/2026\/12\/16/);
 assert.match(await page.locator('.trend-values').first().innerText(),/50.5 kg/);
 await click('[data-step="-1"]');assert.match(await page.locator('.msj-trend-selected').first().innerText(),/12\/11/);
 await click('[data-step="1"]');assert.match(await page.locator('.msj-trend-selected').first().innerText(),/12\/15/);
 await click('#anWeightMonth');await click('#anWeightCalendar [data-date="2026-12-11"]');
 await page.waitForFunction(()=>document.querySelector('[data-as-of]').textContent.includes('12/11'));
 assert.equal(await page.locator('#msjWeightTrendPanel .msj-trend-section:first-child [data-chart-point]').count(),1);
 await click('[data-period="90"]');
 assert.match(await page.locator('.trend-values').first().innerText(),/50.0 kg/);
}
console.log('PASS selected-day trends, latest daily value, arrows, 7-day and 90-day windows, home details');

for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await page.evaluate(async()=>{
   document.getElementById('app').innerHTML='<section class="card"><div id="anCoach"></div></section>';
   window.coachDay=null;
   await Extras.renderCoachGuidance(db,'test',{},null,d=>{window.coachDay=d});
 });
 await click('#anCoach .meal-patterns:not(.ai-food-preview) summary');
 await page.locator('[data-coach-day]').first().waitFor();
 const expected=await page.locator('[data-coach-day]').first().getAttribute('data-coach-day');
 await click('[data-coach-day]');assert.equal(await page.evaluate(()=>window.coachDay),expected);
 await click('.ai-food-preview summary');
 const payload=await page.locator('.ai-food-preview').innerText();
 assert.match(payload,/水餃/);assert.doesNotMatch(payload,/original note|abc\.jpg/);
 const checkPanels=()=>page.evaluate(()=>[...document.querySelectorAll('.meal-patterns')].map(p=>p.scrollWidth-p.clientWidth));
 assert.deepEqual(await checkPanels(),[0,0]);
 await page.evaluate(async()=>{
   const sample=structuredClone(meal),middle=new Date(Date.now()-4*86400000);
   sample.eaten_at=middle.toISOString();
   const reportDb={from(name){const q=new Proxy({then(ok){return Promise.resolve({data:name==='meals'?[sample]:[]}).then(ok)}},{get(t,k){return t[k]||(()=>q)}});return q}};
   document.getElementById('app').innerHTML='<section class="card"><label>期間<input id="anWeekStart" type="date"></label><button data-report-mode="month">月報</button><div id="anReport"></div></section>';
   await Extras.renderReportInsights(reportDb,'test',{},null,()=>{});
   const picker=document.querySelector('#anWeekStart');
   picker.value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(middle);await picker.onchange();
 });
 await click('#anReport .meal-patterns summary');
 assert.match(await page.locator('.recall-metrics').innerText(),/569 kcal/);
 assert.deepEqual(await checkPanels(),[0]);
}
console.log('PASS Coach meal sample, missing-day navigation and meal-type report at all widths');

const mealRoute=part('    goMeal: async (type=','    goActivity: async date =>');
assert(mealRoute.includes('canOpenHomeMeal'));
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?640:844});
 await page.evaluate(route=>{
   localStorage.clear();sessionStorage.clear();
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const offset=n=>new Date(Date.parse(today)+86400000*n).toISOString().slice(0,10);
   const chosen=offset(-2);
   const item=(food_name,quantity,calories)=>({food_name,quantity,calories,protein_g:5,carbs_g:6,fat_g:3,nutrition_source:'manual',confidence:'medium'});
   const mealAt=(id,d,type,foods,planned=false)=>({id,meal_type:type,eaten_at:offset(d)+'T04:00:00Z',source:planned?'planned':'manual',meal_items:foods,notes:null});
   const latte=item('拿鐵','半杯',73),rice=item('白飯','半碗',122);
   const entries=[
     mealAt('a',-2,'dinner',[rice]),
     mealAt('b',-3,'breakfast',[latte,item('吐司','1 片',110)]),
     mealAt('c',-3,'lunch',[item('水餃','6 顆',300)],true),
     mealAt('d',-3,'dinner',[rice]),
     mealAt('e',-4,'breakfast',[{...latte,quantity:'1 杯',calories:146},item('饅頭','1 個',150)])];
   window.flow={chosen,offset,entries,calls:[],fail:false};
   const store={...db,from(table){
     let rows=table==='meals'?entries.slice():[],destRead=false;
     const p=new Proxy({select(fields){destRead=fields==='meal_type,meal_items(food_name)';return p;},
       gte(k,v){rows=rows.filter(r=>Date.parse(r[k])>=Date.parse(v));return p;},
       lt(k,v){rows=rows.filter(r=>Date.parse(r[k])<Date.parse(v));return p;},
       neq(k,v){rows=rows.filter(r=>r[k]!==v);return p;},
       then(ok){return Promise.resolve(flow.fail&&destRead?{error:{message:'mock failure'}}:{data:structuredClone(rows)}).then(ok);}
     },{get(t,k){return t[k]||(()=>p)}});return p;
   },rpc:async(name,args)=>{flow.calls.push({name,args});return {data:{ok:true}}}};
   const app=document.querySelector('#app');
   const displayed=entries.slice(0,1);
   const {homeStyles,renderHomeNutrition}=window.reviewDemo;
   const goal={ready:true,calorieTarget:1600,protein:70,fat:50,carbs:200};
   app.innerHTML=homeStyles+'<main class="home-dashboard">'+renderHomeNutrition(goal,{calories:122,protein:5,carbs:6,fat:3},chosen,
     {slots:Extras.missingMeals(displayed,chosen),eaten:1,planned:0,drafts:0})+'</main>';
   const navigation=new Function('Extras','Diary','app','store','chosen',
     'const {homeQuickMealType,canOpenHomeMeal}=Extras;const renderIsCurrent=()=>true,renderUserId="test",currentUser={id:"test"},saveCurrentTab=()=>{},overviewDate=chosen;let diarySelection,mealDeepLink,currentTab="home";'+
     'async function showApp(){app.innerHTML=Diary.renderMealSuite();Diary.initMealSuite(store,"test",{selectedDate:diarySelection});Extras.mountDiaryQuickActions();Extras.mountDiaryNutritionCharts(store,"test");} return ({'+route+'});');
   Extras.mountDailyQuickActions({db:store,uid:'test',selectedDate:chosen,...navigation(Extras,Diary,app,store,chosen)});
 },mealRoute);
 await reviewCheck(width,'home-slots');
 assert.deepEqual(await page.locator('[data-quick-meal-type]').evaluateAll(nodes=>nodes.map(n=>n.dataset.quickMealType)),['breakfast','lunch']);
 await click('[data-quick-meal-type=breakfast]');await page.locator('[data-food-view]').waitFor();
 assert.equal(await page.locator('#mealDiary').getAttribute('data-msj-selected-date'),await page.evaluate(()=>flow.chosen));
 assert.equal(await page.locator('[data-meal=breakfast]').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('[data-time]').inputValue(),'08:00');
 await click('[data-food-view]');assert.match(await page.locator('[data-breakfast-ideas]').innerText(),/半杯/);
 await check(width+'-frequent');await click('[data-breakfast]');
 assert.equal(await page.locator('[data-calories]').innerText(),'73 kcal');
 await click('[data-meal=lunch]');assert.equal(await page.locator('[data-time]').inputValue(),'12:00');
 await click('.meal-when summary');await page.locator('[data-time]').fill('12:35');await click('[data-meal=breakfast]');
 assert.equal(await page.locator('[data-time]').inputValue(),'12:35');
 await click('#diaryClose');await page.evaluate(()=>sessionStorage.clear());
 await diaryCheck(width+'-gaps');
 assert.deepEqual(await page.locator('#diaryMeals .diary-slots [data-add-type]').evaluateAll(nodes=>nodes.map(n=>n.dataset.addType)),['breakfast','lunch']);
 await click('[data-add-type=lunch]');assert.equal(await page.locator('[data-time]').inputValue(),'12:00');
 await click('#diaryClose');
 await click('[data-msj-quick=yesterday]');
 await page.locator('[data-overlap]').waitFor();
 assert.equal(await page.locator('[data-pick]:checked').count(),3);
 assert.equal(await page.locator('[data-overlap] [data-pick]').isChecked(),false);
 assert.equal(await page.locator('[data-destination]').inputValue(),await page.evaluate(()=>flow.chosen));
 assert.match(await page.locator('[data-day-duplicates]').innerText(),/已略過 1/);
 await check(width+'-whole-day');
 await click('[data-whole]');assert.equal(await page.locator('[data-pick]:checked').count(),4);
 await click('[data-whole]');assert.equal(await page.locator('[data-pick]:checked').count(),0);
 assert.equal(await page.locator('.meal-repeat [type=submit]').isDisabled(),true);
 await click('[data-back="7"]');await page.locator('[data-day-message]').filter({hasText:'沒有可複製'}).waitFor();
 assert.equal(await page.locator('.meal-repeat').count(),0);
 await page.evaluate(()=>flow.fail=true);
 await click('[data-back="1"]');await page.locator('[data-dest-retry]').waitFor();
 assert.equal(await page.locator('.meal-repeat [type=submit]').isDisabled(),true);
 await page.evaluate(()=>flow.fail=false);await click('[data-dest-retry]');await page.locator('[data-overlap]').waitFor();
 await page.locator('[data-destination]').fill(await page.evaluate(()=>flow.offset(-3)));
 await page.locator('[data-day-duplicates]').filter({hasText:'不同的日期'}).waitFor();
 assert.equal(await page.locator('.meal-repeat [type=submit]').isDisabled(),true);
 await page.locator('[data-destination]').fill(await page.evaluate(()=>flow.offset(2)));
 await page.locator('[data-future]').waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('[data-pick]:checked').length===4);
 assert.equal(await page.locator('[data-copy-status]').isVisible(),false);
 await page.locator('[data-destination]').fill(await page.evaluate(()=>flow.chosen));
 await page.locator('[data-overlap]').waitFor();
 assert.equal(await page.evaluate(()=>flow.calls.length),0);
 await click('.meal-repeat [type=submit]');await page.locator('#diaryDialog').waitFor({state:'hidden'});
 const copies=await page.evaluate(()=>flow.calls);
 assert.equal(copies.length,1);
 assert.deepEqual(copies[0].args.p_meals.map(m=>[m.meal_type,m.source,m.items.length]),[['breakfast','manual',2],['lunch','planned',1]]);
 assert.equal(copies[0].args.p_meals[0].items[0].quantity,'半杯');
 assert.equal(copies[0].args.p_meals[0].items[0].calories,73);
}
console.log('PASS home-to-diary meal gaps, personal portions, clocks, mixed day copies, conflicts, retry and future date at 320/390/430px');

const statsLayout=async (width,label)=>{
 const data=await page.evaluate(()=>{
   const root=document.querySelector('#app');
   const clipped=[...root.querySelectorAll('.food-sources button,.food-sources select,.sync-week button,.trend-moving button,.msj-period-card button,.msj-period-card select,.msj-period-card input,.trend-prior')].filter(e=>{
     const box=e.getBoundingClientRect();return box.width&&(box.left<-1||box.right>innerWidth+1||e.scrollWidth>e.clientWidth+2);
   }).map(e=>[e.outerHTML.slice(0,64),e.clientWidth,e.scrollWidth]);
   return {app:root.scrollWidth-root.clientWidth,page:document.documentElement.scrollWidth-innerWidth,clipped};
 });
 console.log('REVIEW',width,label,JSON.stringify(data));
 assert.equal(data.app,0);assert.equal(data.page,0);assert.deepEqual(data.clipped,[]);
};
const healthRoute=part("  for(const button of app.querySelectorAll('.journey-sync [data-health-day]'))","  const homeHealthRefresh");
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?640:844});
 await page.evaluate(async route=>{
   localStorage.clear();sessionStorage.clear();
   const app=document.getElementById('app');
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const date=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
   const meals=[-8,-4,-2,-1].map(n=>({id:'m'+n,meal_type:'breakfast',source:'manual',eaten_at:date(n)+'T01:00:00Z',
     meal_items:[{food_name:'饅頭',quantity:'半顆',calories:120,protein_g:4,fat_g:3,carbs_g:24,sodium_mg:100},
       {food_name:'無糖拿鐵和牛奶搭配名稱很長的測試食物',quantity:'半杯',calories:75,protein_g:6,fat_g:n===-1?null:3,carbs_g:6,sodium_mg:0}]}));
   meals.push({...meals[3],id:'future',source:'planned',meal_items:[{food_name:'未吃的食物',calories:800,protein_g:100}]});
   const logs=Array.from({length:16},(_,i)=>({id:'log'+i,weight_kg:50+i/10,body_fat_pct:20+i/10,logged_at:date(i-16)+'T04:00:00Z'}));
   const store={...db,from(name){
     let rows=name==='meals'?meals:name==='weight_logs'?logs:name==='health_sync_tokens'?[{last_used_at:date(-1)+'T07:00Z',last_sync_at:date(-2)+'T04:00Z',last_sync_error:'private message'}]:[];
     const p=new Proxy({gte(k,v){rows=rows.filter(r=>Date.parse(r[k])>=Date.parse(v));return p;},
       lt(k,v){rows=rows.filter(r=>Date.parse(r[k])<Date.parse(v));return p;},
       then(ok){return Promise.resolve({data:structuredClone(rows)}).then(ok);}},
       {get(t,k){return t[k]||(()=>p)}});return p;
   }};
   window.stats={date,store};
   const active={dailySteps:0,activeCalories:250,totalResting:1200,totalActive:250,totalCalories:1450};
   const meta={...active,days:new Map([[date(-1),active],[date(-2),{dailySteps:1200}]])};
   app.innerHTML=homeStyles+'<main class="home-dashboard">'+reviewDemo.renderHomeEnergyPlan({ready:true,calorieTarget:1550},meta,date(-1),new Map([[date(-1),50]]),new Map([[date(-1),21.2]]))+'</main>';
   await Extras.refreshSyncStamp(store,'test',document.getElementById('homeHealthStatus'));
   (new Function('app','renderIsCurrent','selectHomeDay',route))(app,()=>true,(d,opts)=>{stats.healthJump=[d,opts.keepHealth];});
 },healthRoute);
 await click('.journey-sync summary');
 assert.match(await page.locator('#homeHealthStatus').innerText(),/同步未完成/);
 assert.doesNotMatch(await page.locator('.journey-sync').innerText(),/private message/);
 assert.equal(await page.locator('[data-health-day]').count(),7);
 assert.match(await page.locator('[data-health-day]').nth(5).innerText(),/1\/4/);
 assert.match(await page.locator('[data-health-day]').last().innerText(),/4\/4/);
 await statsLayout(width,'health');
 await page.locator('[data-health-day]').nth(5).click();
 assert.deepEqual(await page.evaluate(()=>stats.healthJump),await page.evaluate(()=>[stats.date(-2),true]));
 await page.evaluate(()=>{
   document.getElementById('app').innerHTML=Diary.renderMealSuite();
   Diary.initMealSuite(stats.store,'test',{selectedDate:stats.date(-1)});
   Extras.mountDiaryNutritionCharts(stats.store,'test');
 });
 await click('.food-sources summary');
 await page.locator('[data-source-metric]').selectOption('protein_g');
 assert.equal(await page.locator('[data-food-sources] button').count(),2);
 assert.match(await page.locator('[data-food-sources] button').first().innerText(),/60%/);
 assert.doesNotMatch(await page.locator('[data-food-sources]').innerText(),/未吃的食物/);
 await page.locator('[data-source-metric]').selectOption('fat_g');
 assert.match(await page.locator('[data-food-sources]').innerText(),/已知小計 3 g/);
 assert.doesNotMatch(await page.locator('[data-food-sources]').innerText(),/%/);
 await statsLayout(width,'nutrition');
 await click('[data-food-sources] button');await page.locator('.meal-edit').waitFor();
 await click('#diaryClose');
 await page.evaluate(async()=>{
   document.querySelector('#app').innerHTML=Workouts.renderAnalytics('reports');
   await Extras.renderReportInsights(stats.store,'test',{},null,day=>{stats.opened=day});
 });
 assert.equal(await page.locator('[data-report-day]').count(),7);
 assert.equal(await page.locator('#anWeekStart').inputValue(),await page.evaluate(()=>stats.date(-1)));
 await click('.period-food summary');await click('[data-filter-gaps]');
 assert.equal(await page.locator('[data-review-date]:visible').count(),5);
 await page.locator('#anReportMetric').selectOption('protein');
 assert.match(await page.locator('[data-report-day]').last().innerText(),/10 g/);
 await statsLayout(width,'report');
 await page.locator('[data-report-day]').last().click();
 assert.equal(await page.evaluate(()=>stats.opened),await page.evaluate(()=>stats.date(-1)));
 await click('#anReportBack');await page.locator('[data-report-day]').first().waitFor();
 assert.equal(await page.locator('#anReportMetric').inputValue(),'protein');
 assert.equal(await page.locator('#anWeekStart').inputValue(),await page.evaluate(()=>stats.date(-8)));
 await click('#anReportForward');await page.locator('[data-report-day]').first().waitFor();
 await click('[data-report-mode=week]');await page.locator('.msj-period-results').waitFor();
 await click('[data-report-mode=month]');await page.locator('.msj-period-results').waitFor();
 await statsLayout(width,'month');
 await page.evaluate(async()=>{
   document.querySelector('#app').innerHTML=Workouts.renderAnalytics('weight');
   await Workouts.initAnalytics(stats.store,'test','weight',{},{selectedDate:stats.date(-1)});
   await Extras.mountWeightTrends(stats.store,'test',{},data=>Extras.renderWeightInsights(stats.store,'test',{},data));
 });
 await click('[data-period="7"]');await click('[data-step="-1"]');
 const firstPoint=await page.locator('.msj-trend-selected').first().innerText();
 await click('[data-moving]');
 assert.equal(await page.locator('[data-moving-line]').count(),2);
 assert.equal(await page.locator('.msj-trend-selected').first().innerText(),firstPoint);
 assert.match(await page.locator('.trend-prior').first().innerText(),/\+0.7 kg/);
 assert.match(await page.locator('.trend-prior').last().innerText(),/個百分點/);
 await statsLayout(width,'trends');
 await click('#anWeightMonth');const dateBefore=await page.evaluate(()=>stats.date(-3));
 if(await page.locator('#anWeightCalendar [data-date="'+dateBefore+'"]').count()){
   await click('#anWeightCalendar [data-date="'+dateBefore+'"]');
   await page.waitForFunction(d=>document.querySelector('#insightWeight h3')?.textContent.includes(d.slice(5).replace('-','/')),dateBefore);
   assert.equal(await page.locator('#insightWeight').count(),1);
 }
}
console.log('PASS nutrition shares & edit, Health week & failed retry status, rolling reports, selected-date averages and moving trends at 320/390/430px');


const phoneFit=async (sel,width,label)=>{
 const bad=await page.evaluate(sel=>[...document.querySelectorAll(sel)].filter(e=>{
   const b=e.getBoundingClientRect();return b.width>0&&(b.x< -1||b.right>innerWidth+1||e.scrollWidth>e.clientWidth+2);
 }).map(e=>[e.outerHTML.slice(0,65),e.clientWidth,e.scrollWidth]),sel);
 console.log('SMART',width,label,JSON.stringify(bad));assert.deepEqual(bad,[]);
};
for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?640:844});
 await page.evaluate(()=>{
   sessionStorage.clear();localStorage.clear();
   window.confirm=()=>true;window.aiCalls=0;window.saved=null;
   const old={...items[0],nutrition_source:'manual',food_name:'水餃',quantity:'6 顆',calories:300,protein_g:12,carbs_g:36,fat_g:12};
   const prior={id:'history',meal_type:'breakfast',eaten_at:stats.date(-1)+'T03:00:00Z',source:'manual',meal_items:[old]};
   const fixture={...db,functions:{invoke:async feature=>{
     if(feature!=='analyze-food')throw Error('Unexpected call: '+feature);
     window.aiCalls++;
     return {data:{success:true,analysis:{items:[{...old,nutrition_source:'ai_estimate',confidence:'low',calories:360}]}}};
   }},from(name){
     let history=false;
     const q=new Proxy({select(columns){history=columns?.includes('!inner');return q;},then(ok){
       const result={data:name==='meals'&&history?[structuredClone(prior)]:[]};
       if(name==='meals'&&history)return new Promise(resolve=>{window.readyHistory=()=>resolve(result)}).then(ok);
       return Promise.resolve(result).then(ok);
     }},{get(t,k){return t[k]||(()=>q)}});return q;
   }};
   window.readyHistory=null;
   document.getElementById('app').innerHTML=Diary.renderMealSuite();
   Diary.initMealSuite(fixture,'test',{selectedDate:stats.date(0)});
 });
 await click('[data-add-type=lunch]');
 await addPhotos(['red','green']);
 await click('[data-photo-analyze]');await page.waitForFunction(()=>!document.querySelector('#msSmartPhoto').disabled);
 await page.locator('[data-repeat-note]').waitFor();
 assert.equal(await page.locator('[data-calories]').innerText(),'720 kcal');
 assert.equal(await page.locator('[data-food-compare]:visible').count(),0);
 await page.evaluate(()=>window.readyHistory());
 await page.locator('[data-food-compare] summary').first().waitFor();
 await click('[data-preset="0.5"]');
 await click('[data-food-compare] summary');
 const compare=await page.locator('[data-food-compare]').first().innerText();
 assert.match(compare,/180 kcal/);assert.match(compare,/150 kcal/);
 assert.equal(await page.locator('[data-calories]').innerText(),'540 kcal');
 await check(width+'-personal-compare');
 await phoneFit('[data-food-compare] summary,[data-use-reference],[data-repeat-note]',width,'compare');
 await click('[data-use-reference]');
 assert.equal(await page.locator('[data-calories]').innerText(),'510 kcal');
 assert.equal(await page.locator('[data-amount]').first().inputValue(),'3');
 await click('[data-undo-correct]');
 assert.equal(await page.locator('[data-calories]').innerText(),'540 kcal');
 assert.equal(await page.locator('[data-amount]').first().inputValue(),'3');
 await click('[data-prep-toggle]');assert.equal(await page.locator('[data-food-compare]:visible').count(),0);
 await click('[data-prep-toggle]');await click('[data-remove-smart]');
 assert.equal(await page.locator('[data-repeat-note]').isVisible(),false);
 assert.equal(await page.evaluate(()=>window.aiCalls),2);
 await click('#diaryClose');
 await page.evaluate(async()=>{
   const root=document.getElementById('app');root.innerHTML='<section class="card an-coach"><div id="anCoach"></div></section>';
   const rows=[-5,-4,-3,-2,-1].map(n=>({id:'m'+n,meal_type:'breakfast',source:'manual',eaten_at:stats.date(n)+'T02:00:00Z',meal_items:[
    {food_name:'水餃',calories:300,protein_g:n===-1?null:12,carbs_g:36,fat_g:12},
    {food_name:'無糖拿鐵和牛奶搭配名稱很長的測試食物',calories:140,protein_g:15,carbs_g:10,fat_g:5}
   ]}));
   rows.push({...rows[0],id:'planned',source:'planned',meal_items:[{food_name:'不可出現',calories:2500,protein_g:100}]});
   const fake={from(name){
     const q=new Proxy({then(ok){return Promise.resolve({data:name==='meals'?structuredClone(rows):[]}).then(ok)}},{get(t,k){return t[k]||(()=>q)}});return q;
   }};
   window.openedDay=null;await Extras.renderCoachGuidance(fake,'test',{},null,d=>window.openedDay=d);
 });
 assert.match(await page.locator('#anCoach').innerText(),/日均熱量 · 5 天/);
 assert.match(await page.locator('#anCoach').innerText(),/日均蛋白質 · 4 天/);
 await click('.coach-sources summary');
 assert.match(await page.locator('.coach-sources').innerText(),/60 g/);
 assert.doesNotMatch(await page.locator('.coach-sources').innerText(),/不可出現/);
 await click('[data-coach-rows=protein] [data-source-day]');
 assert.equal(await page.evaluate(()=>openedDay===stats.date(-2)),true);
 await click('[data-coach-metric=calories]');
 assert.match(await page.locator('.coach-sources').innerText(),/1,500 kcal/);
 await click('[data-coach-rows=calories] [data-source-day]');
 assert.equal(await page.evaluate(()=>openedDay===stats.date(-1)),true);
 await phoneFit('.coach-sources,.coach-sources button,.coach-sources b',width,'coach');
 await page.evaluate(async()=>{
   const root=document.getElementById('app');root.innerHTML=Workouts.renderAnalytics('activity');
   window.writes=[];window.finish=null;window.confirm=()=>true;
   const selected='2026-12-15';
   const record={id:'workout',activity_type:'飛輪',logged_at:'2026-12-14T08:00:00Z',duration_minutes:35,steps:500,calories_burned:170,notes:'不可複製'};
   const logs=[{...record,id:'next',activity_type:'跑步',logged_at:'2026-12-16T08:00:00Z'},record,{...record,id:'sum',activity_type:'Apple 健康每日摘要',logged_at:'2026-12-15T02:00:00Z'}];
   const fake={from(name){
     let payload;
     const q=new Proxy({insert(value){payload=value;return q;},then(ok){
       if(payload){window.writes.push(payload);return new Promise(resolve=>{window.finish=()=>resolve({data:{id:'ok'}})}).then(ok)}
       const data=name==='activity_logs'?logs:name==='health_sync_tokens'?[{last_used_at:'2026-12-15T08:30Z',last_sync_error:'PRIVATE',last_sync_at:'2026-12-14T10:00Z'}]:[];
       return Promise.resolve({data:structuredClone(data)}).then(ok);
     }},{get(t,k){return t[k]||(()=>q)}});return q;
   }};
   await Workouts.initAnalytics(fake,'ab456712-1111-4444-8888-123456789012','activity',{},{selectedDate:selected});
 });
 assert.match(await page.locator('#anActivitySyncStatus').innerText(),/未完成/);
 assert.doesNotMatch(await page.locator('#anActivitySyncStatus').innerText(),/PRIVATE/);
 const field=name=>page.locator('#anActivityForm [name='+name+']');
 const selectDay=async d=>{if(!await page.locator('#anActivityCalendar').isVisible())await click('#anActivityMonth');await click('#anActivityCalendar [data-date="2026-12-'+d+'"]')};
 await click('[data-last-workout]');
 assert.equal(await field('activity_type').inputValue(),'飛輪');
 for(const k of ['notes','steps','calories_burned'])assert.equal(await field(k).inputValue(),'');
 await click('[data-duration-step="5"]');await click('[data-duration-step="5"]');await click('[data-duration-step="-5"]');
 assert.equal(await field('duration_minutes').inputValue(),'40');
 await click('.workout-details summary');await field('notes').fill('暫存');await field('steps').fill('345');
 await phoneFit('#anActivityForm button,#anActivityForm input,#anActivityForm summary,[data-last-workout]',width,'workout');
 await selectDay(14);
 assert.equal(await field('activity_type').inputValue(),'');
 await field('activity_type').fill('散步');
 await click('.an-edit-activity');assert.equal(await field('notes').inputValue(),'不可複製');
 await click('#anActivityCancel');assert.equal(await field('activity_type').inputValue(),'散步');
 await selectDay(15);
 assert.equal(await field('notes').inputValue(),'暫存');
 assert.equal(await field('duration_minutes').inputValue(),'40');
 await click('#anActivityMonth');await click('#anActivityNext');assert.equal(await field('activity_type').inputValue(),'飛輪');
 await click('#anActivityPrevious');await selectDay(15);assert.equal(await field('steps').inputValue(),'345');
 await page.evaluate(()=>{
   const f=document.querySelector('#anActivityForm');
   f.requestSubmit();f.requestSubmit();document.querySelector('#anActivityNext').click();
 });
 await page.waitForFunction(()=>!!window.finish);
 assert.equal(await page.locator('#anActivityForm').getAttribute('aria-busy'),'true');
 assert.equal(await field('logged_at').inputValue(),'2026-12-15');
 const saved=await page.evaluate(()=>window.writes);
 assert.equal(saved.length,1);assert.equal(saved[0].duration_minutes,40);assert.equal(saved[0].steps,345);assert.equal(saved[0].calories_burned,null);
 await page.evaluate(()=>window.finish());await page.waitForFunction(()=>!document.querySelector('#anActivityForm').inert);
 await selectDay(14);assert.equal(await field('activity_type').inputValue(),'散步');
 await selectDay(15);assert.equal(await field('activity_type').inputValue(),'');
}
console.log('PASS late AI history, matching and undo, Coach contribution days, workout draft boundaries and delayed double submit 320/390/430px');


for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?640:844});
 await page.evaluate(()=>{
   localStorage.clear();sessionStorage.clear();window.confirm=()=>true;
   const date=stats.date, food=[
     {food_name:'水餃',quantity:'6 顆',calories:300,protein_g:12,carbs_g:36,fat_g:12,nutrition_source:'ai_estimate',confidence:'low'},
     {food_name:'無糖拿鐵',quantity:'1 杯',calories:140,protein_g:7,carbs_g:11,fat_g:7,nutrition_source:'manual',confidence:'medium'},
     {food_name:'地瓜',quantity:'150 g',calories:129,protein_g:2.4,carbs_g:30.15,fat_g:null,nutrition_source:'food_database',confidence:'high'}
   ];
   const row={id:'edit1',source:'ai_photo',photo_path:'test/original.jpg',meal_type:'breakfast',eaten_at:date(0)+'T00:13:14.000Z',notes:'  原本備註  ',meal_items:food};
   const deleted=Array.from({length:47},(_,i)=>({token:'t'+i,meal_type:i===42?'lunch':'breakfast',foods:i===42?'芝麻包、無糖拿鐵':'烤地瓜'+i,eaten_at:date(-3)+'T08:00:00Z',planned:i===42,has_photo:i===42}));
   window.fix={row,deleted,writes:[],offsets:[],restores:[],failPage:true};
   const store={...db,from(name){const q=new Proxy({then(ok){return Promise.resolve({data:name==='meals'?[structuredClone(row)]:[]}).then(ok)}},{get(t,k){return t[k]||(()=>q)}});return q},
     rpc:async(name,args)=>{
       if(name==='update_meal_with_items'){fix.writes.push(args.p_meal);await new Promise(r=>setTimeout(r,50));return {data:{ok:true}}}
       if(name==='msj_bin_list'){
         const n=args.p_offset;fix.offsets.push(n);
         if(n===20&&fix.failPage){fix.failPage=false;return {error:true}};
         return {data:deleted.slice(n,n+21)};
       }
       if(name==='msj_bin_move'){
         if(args.p_action!=='restore')throw Error('Unexpected delete');
         const match=deleted.find(r=>r.token===args.p_id);
         fix.restores.push(args.p_id);
         return {data:{...match,id:'recover1'}};
       }
       return {data:[]};
     }};
   document.getElementById('app').innerHTML=Diary.renderMealSuite();
   Diary.initMealSuite(store,'test',{selectedDate:date(0)});
 });
 const sel='.meal-edit ',amount=page.locator(sel+'[data-amount]');
 const total=()=>page.locator('[data-edit-kcal]').innerText();
 const chosen=key=>page.locator('[data-whole-factor="'+key+'"]').getAttribute('aria-pressed');
 await click('.diary-entry-content');
 assert.equal(await total(),'569 kcal');assert.equal(await chosen(1),'true');
 assert.match(await page.locator('[data-edit-macros]').innerText(),/脂肪 —/);
 await check(width+'-edit-overview');
 await phoneFit('.meal-edit [data-whole],.meal-edit .meal-switch,.meal-edit [data-edit-footer],.meal-edit [data-clock],.meal-edit [data-edit-type]',width,'edit');
 await click('[data-whole-factor="0.5"]');
 assert.equal(await total(),'284.5 kcal');assert.equal(await amount.first().inputValue(),'3');
 await click('[data-whole-factor="0.75"]');assert.equal(await total(),'426.8 kcal');
 assert.equal(await amount.nth(1).inputValue(),'0.75');
 await click('[data-back-portion]');assert.equal(await chosen(.5),'true');
 await amount.first().fill('5');assert.equal(await total(),'384.5 kcal');
 await click('[data-whole-factor="0.25"]');await click('[data-back-portion]');
 assert.equal(await amount.first().inputValue(),'5');assert.equal(await amount.nth(1).inputValue(),'0.5');
 await click('.meal-edit .ms-remove');assert.equal(await total(),'134.5 kcal');
 await click('.meal-edit .ms-remove');assert.equal(await total(),'64.5 kcal');
 assert.equal(await page.locator('[data-whole]').isVisible(),false);
 await click('.meal-edit .edit-undo');await click('.meal-edit .edit-undo');assert.equal(await total(),'384.5 kcal');
 await click('[data-edit-type=lunch]');await click('[data-edit-eaten=no]');
 assert.match(await page.locator('[data-edit-count]').innerText(),/未吃/);
 await click('.meal-edit .meal-when summary');
 await click('[data-edit-day="1"]');assert.equal(await page.locator('[data-edit-eaten=yes]').isDisabled(),true);
 await click('[data-edit-day="0"]');assert.equal(await page.locator('[data-edit-eaten=no]').getAttribute('aria-pressed'),'true');
 await click('[data-edit-eaten=yes]');await click('[data-edit-day="-1"]');
 await check(width+'-edit-calendar');
 await phoneFit('.edit-when-fields input,[data-edit-day],.meal-edit .meal-when summary',width,'edit-date');
 await page.evaluate(()=>{const f=document.querySelector('.meal-edit');f.requestSubmit();f.requestSubmit();});
 await page.locator('#diaryDialog').waitFor({state:'hidden'});
 const writes=await page.evaluate(()=>window.fix.writes);
 assert.equal(writes.length,1);
 const changed=writes[0];
 assert.deepEqual([changed.source,changed.meal_type,changed.photo_path,changed.notes],['ai_photo','lunch','test/original.jpg','  原本備註  ']);
 assert.equal(changed.eaten_at,await page.evaluate(()=>stats.date(-1)+'T00:13:00.000Z'));
 assert.deepEqual(changed.items.map(f=>[f.quantity,f.calories,f.nutrition_source]),[['5 顆',250,'ai_estimate'],['0.5 杯',70,'manual'],['75 g',64.5,'food_database']]);
 assert.equal(changed.items[0].confidence,'low');
 await page.waitForFunction(()=>document.querySelector('#mealDiary').dataset.msjSelectedDate===stats.date(-1));
 await click('.diary-entry-content');
 await click('.meal-edit [data-items]>.ms-item:first-child>details>summary');
 await page.locator('.meal-edit [data-n=calories]').first().fill('320');
 assert.equal(await total(),'589 kcal');
 assert.equal(await page.locator('[data-whole]').isVisible(),false);
 await click('[data-edit-eaten=no]');await click('.meal-edit [type=submit]');
 await page.locator('#diaryDialog').waitFor({state:'hidden'});
 assert.deepEqual(await page.evaluate(()=>{const last=fix.writes.at(-1);return [last.source,last.items[0].calories,last.items[0].nutrition_source]}),['planned',320,'manual']);
 await click('#diaryBin');
 const search=page.locator('.bin-filter input');
 await search.waitFor();
 assert.equal(await page.locator('[data-restore]').count(),20);
 await search.fill('芝麻 拿鐵 午餐');
 await page.waitForFunction(()=>document.querySelector('[data-bin-next]').textContent==='重試');
 await click('[data-bin-next]');await page.locator('[data-restore="t42"]').waitFor();
 assert.deepEqual(await page.evaluate(()=>fix.offsets),[0,20,20,40]);
 await page.locator('.bin-filter select').selectOption('eaten');
 assert.equal(await page.locator('[data-restore]').count(),0);
 await page.locator('.bin-filter select').selectOption('photo');
 assert.equal(await page.locator('[data-restore]').count(),1);
 await check(width+'-bin-filter');
 await phoneFit('.bin-filter input,.bin-filter select,[data-bin-rows] article,[data-restore]',width,'deleted');
 await click('[data-restore="t42"]');
 await page.waitForFunction(()=>document.querySelector('#mealDiary').dataset.msjSelectedDate===stats.date(-3));
 assert.deepEqual(await page.evaluate(()=>fix.restores),['t42']);
}
console.log('PASS full meal scaling, selective changes, date and state edits, AI attribution, multi-page bin search and restore on 3 phone widths');


for(const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?640:844});
 await page.evaluate(()=>{
   localStorage.clear();sessionStorage.clear();
   const date=stats.date;
   const food=(food_name,quantity,calories)=>({id:'hidden',owner:'private',food_name,quantity,calories,protein_g:8,carbs_g:20,fat_g:4,nutrition_source:'manual',confidence:'medium'});
   const d={...food('水餃','6 顆',300),nutrition_source:'ai_estimate',confidence:'low'};
   const drink=food('無糖拿鐵','1 杯',140), rice=food('白飯','半碗',110), tofu=food('豆腐','1 份',120);
   const dinner={id:'a',meal_type:'dinner',source:'ai_photo',notes:'原註記',photo_path:'private.jpg',eaten_at:date(-2)+'T11:10:00Z',meal_items:[d,drink,rice,{...d,food_name:'水 餃'}]};
   const rows=[dinner,
    {id:'b',meal_type:'lunch',source:'planned',eaten_at:date(-1)+'T04:00:00Z',meal_items:[rice]},
    {id:'c',meal_type:'lunch',source:'manual',eaten_at:date(-2)+'T04:00:00Z',meal_items:[tofu,d]},
    {id:'d',meal_type:'dinner',source:'planned',eaten_at:date(-2)+'T11:02:00Z',meal_items:[food('不應帶入的菜','1 份',900)]}
   ];
   const test=window.packTest={rows,writes:[],prompts:[],conflict:false,fail:true};
   window.confirm=text=>{test.prompts.push(text);return false;};
   const fake={...db,from(table){
     let result=table==='meals'?rows.slice():[],columns='';
     const q=new Proxy({
       select(c){columns=c;return q;},
       gte(k,v){result=result.filter(r=>Date.parse(r[k])>=Date.parse(v));return q;},
       lt(k,v){result=result.filter(r=>Date.parse(r[k])<Date.parse(v));return q;},
       neq(k,v){result=result.filter(r=>r[k]!==v);return q;},
       eq(k,v){if(k==='meal_type')result=result.filter(r=>r[k]===v);return q;},
       then(ok){
         if(table==='meals'&&columns==='meal_type,meal_items(food_name)'&&test.fail){test.fail=false;return Promise.resolve({error:true}).then(ok);}
         if(table==='meals'&&columns==='id,meal_type,meal_items(food_name)'&&test.conflict)result=result.concat([{id:'new',meal_type:'lunch',meal_items:[d]}]);
         return Promise.resolve({data:structuredClone(result)}).then(ok);
       }
     },{get(t,k){return t[k]||(()=>q)}});return q;
   },rpc:async(name,args)=>{
     if(name==='save_meal_once'){
       test.writes.push(structuredClone(args.p_meals));
       await new Promise(r=>setTimeout(r,50));
       return {data:{ok:true}};
     }
     throw Error('Unexpected write '+name);
   }};
   window.lunchStore=fake;
   document.getElementById('app').innerHTML=Diary.renderMealSuite();
   Diary.initMealSuite(fake,'test',{selectedDate:date(-2)});
 });
 const source='[data-record="a"] ',pick='.carry-choices [data-pick]',save='.carry-choices [type=submit]';
 await click(source+'.diary-entry-menu summary');
 assert.equal(await page.locator('[data-meal-action=pack]').count(),1);
 await click(source+'[data-meal-action=copy]');await click('[data-lunch]');
 assert.equal(await page.locator('[data-destination]').inputValue(),await page.evaluate(()=>stats.date(-1)));
 assert.equal(await page.locator('[data-eaten-choice=no]').getAttribute('aria-pressed'),'true');
 await click('#diaryClose');
 await click(source+'.diary-entry-menu summary');await click(source+'[data-meal-action=pack]');
 await page.locator('[data-dest-retry]').waitFor();assert.equal(await page.locator(save).isDisabled(),true);
 await click('[data-dest-retry]');
 await page.waitForFunction(()=>!document.querySelector('.carry-choices [type=submit]').disabled);
 assert.equal(await page.locator('[data-copy-status]').inputValue(),'planned');
 assert.equal(await page.locator(pick+':checked').count(),2);
 assert.equal(await page.locator('[data-overlap]').count(),2);
 await page.locator(pick).nth(1).click();
 await click('[data-copy-ratio="0.5"]');
 assert.match(await page.locator('[data-totals]').innerText(),/150 kcal/);
 await click('[data-copy-ratio="1.5"]');assert.match(await page.locator('[data-totals]').innerText(),/450 kcal/);
 await click('[data-copy-reset]');assert.match(await page.locator('[data-totals]').innerText(),/150 kcal/);
 await click('[data-adjust]');await check(width+'-dinner-box');
 await phoneFit('.carry-amount,.carry-amount button,.carry-choices [data-adjust],.carry-choices [type=submit],.carry-choices [data-copy-status]',width,'dinner-box');
 await page.evaluate(()=>packTest.conflict=true);await click(save);
 await page.waitForFunction(()=>packTest.prompts.length===1);
 assert.equal(await page.evaluate(()=>packTest.writes.length),0);
 await page.evaluate(()=>{packTest.conflict=false;const f=document.querySelector('.carry-choices form');f.requestSubmit();f.requestSubmit();});
 await page.waitForFunction(()=>document.querySelector('#mealDiary').dataset.msjSelectedDate===stats.date(-1));
 const result=await page.evaluate(()=>packTest.writes);
 assert.equal(result.length,1);
 const box=result[0][0];assert.deepEqual([box.meal_type,box.source,box.eaten_at,box.notes],['lunch','planned',await page.evaluate(()=>stats.date(-1)+'T04:00:00.000Z'),null]);
 assert.equal(box.items.length,1);assert.equal(box.items[0].quantity,'3 顆');assert.equal(box.items[0].calories,150);
 assert.equal(box.items[0].confidence,'low');assert.ok(!('photo_path' in box));assert.ok(!('id' in box.items[0]));
 assert.equal(await page.evaluate(()=>packTest.rows[0].meal_items[0].calories),300);
 await click('[data-add-type=lunch]');await page.locator('[data-last-dinner]').waitFor();
 assert.doesNotMatch(await page.locator('[data-last-dinner]').innerText(),/不應帶入/);
 await click('[data-eaten-choice=no]');await click('.meal-state-bar summary');await page.locator('[data-time]').fill('13:05');await click('.meal-state-bar summary');
 await click('[data-last-dinner]');
 assert.equal(await page.locator(pick).count(),4);
 await click('#diaryClose');
 assert.equal(await page.locator('[data-time]').inputValue(),'13:05');assert.equal(await page.locator('[data-eaten-choice=no]').getAttribute('aria-pressed'),'true');
 await click('[data-last-dinner]');
 await click('[data-copy-ratio="0.5"]');await check(width+'-from-dinner');
 await phoneFit('[data-carry-back],.carry-choices [data-totals],.carry-amount button,.carry-choices [type=submit]',width,'from-dinner');
 assert.equal(await page.locator('.carry-choices [data-copy-status]').isVisible(),false);
 await click(save);
 assert.equal(await page.locator('[data-calories]').innerText(),'220 kcal');
 assert.equal(await page.locator('[data-smart-items] .ms-smart-item').count(),2);
 assert.equal(await page.locator('[data-last-dinner]').isVisible(),false);
 await click('[data-yesterday]');await page.locator(pick).first().waitFor();
 assert.equal(await page.locator(pick+':checked').count(),1);
 await click('[data-carry-back]');assert.equal(await page.locator('[data-calories]').innerText(),'220 kcal');
 await click('[data-yesterday]');await click(save);
 assert.equal(await page.locator('[data-calories]').innerText(),'340 kcal');
 assert.equal(await page.evaluate(()=>packTest.writes.length),1);
 await click('[data-save]');await page.waitForFunction(()=>packTest.writes.length===2);
 const brought=await page.evaluate(()=>packTest.writes[1][0]);
 assert.deepEqual([brought.meal_type,brought.source,brought.eaten_at,brought.items.length],['lunch','planned',await page.evaluate(()=>stats.date(-1)+'T05:05:00.000Z'),3]);
 assert.deepEqual(brought.items.map(x=>x.calories),[150,70,120]);
 assert.equal(await page.evaluate(()=>packTest.prompts.length),1);
 await page.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('msj:meal-outbox:')));
}
console.log('PASS prior dinner picker, next lunch shortcut, multi-item portions and undo, planned dishes, conflicts, retry, draft preservation and duplicate save guard 320/390/430px');

await browser.close();
console.log('PASS Chromium mobile checks');
