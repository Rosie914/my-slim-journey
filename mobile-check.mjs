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
page.setDefaultTimeout(3500);
await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div>'}));
await page.goto('https://test.invalid');
await page.addStyleTag({content:css});
await page.addScriptTag({content:bundle[0].output[0].code});
const fixture=readFileSync('verify-meal.mjs','utf8').split('const items=')[1].split('const q=s=>')[0];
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
await browser.close();
console.log('PASS Chromium mobile checks');
