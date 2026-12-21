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
const fontDir='node_modules/@fontsource/noto-sans-tc/';
const fontCss=readFileSync(fontDir+'400.css','utf8').replaceAll('./files/','https://test.invalid/files/');
await page.route('https://test.invalid/files/*', r=>r.fulfill({path:fontDir+'files/'+new URL(r.request().url()).pathname.split('/').pop()}));
await page.addStyleTag({content:fontCss+'html body,html body :is(*,button,input,summary){font-family:"Noto Sans TC",sans-serif!important}'});
import {writeFileSync,mkdirSync} from 'node:fs';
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
await page.addScriptTag({content:'const w=window; const items='+fixture.replace("original note","") +';document.querySelector("#app").innerHTML=demoShell("meals",Diary.renderMealSuite());Diary.initMealSuite(db,"test")'});
const click=s=>page.locator(s).first().click();
await page.addScriptTag({content:'Extras.mountDiaryQuickActions();Extras.mountDiaryNutritionCharts(db,"test")'});

await page.locator('.diary-entry-content').first().waitFor();await snap('day');await click('#diaryCalendarToggle');await snap('month');await click('#diaryCalendarToggle');
await click('[data-add-type=lunch]');await page.locator('[data-result="personal:0"]').first().waitFor();await snap('menu');
await click('[data-result="personal:0"]');await snap('basket');await click('#diaryClose');
await click('.diary-entry-content');await snap('edit');await click('#diaryClose');
await click('.diary-entry-menu summary');await snap('more');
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
await click('#anActivityEditor summary');await page.locator('#anActivityForm').evaluate(el=>el.scrollIntoView());await snap('exercise');
 await page.evaluate(async()=>{
  const records=[{id:1,logged_at:'2026-12-11T04:00:00Z',weight_kg:50,body_fat_pct:21.4},{id:2,logged_at:'2026-12-15T04:00:00Z',weight_kg:54},{id:3,logged_at:'2026-12-15T05:00:00Z',weight_kg:51,body_fat_pct:21.2},{id:4,logged_at:'2026-12-17T00:00:00Z',weight_kg:56}];
  const store={from(){let end='',begin='';const q=new Proxy({lt(k,v){end=v;return q},gte(k,v){begin=v;return q},then(ok){return Promise.resolve({data:records.filter(row=>(!begin||row.logged_at>=begin)&&(!end||row.logged_at<end))}).then(ok)}},{get(t,k){return t[k]||(()=>q)}});return q}};
  document.querySelector('#app').innerHTML=demoShell("weight",Workouts.renderAnalytics('weight'));
  await Workouts.initAnalytics(store,'test','weight',{},{selectedDate:'2026-12-16'});
  await Extras.mountWeightTrends(store,'test',{});
 });

await page.evaluate(()=>scrollTo(0,0));await snap('trend');await click('#anWeightMonth');await snap('calendar');
 await page.evaluate(()=>{
   const {homeStyles,renderHomeNutrition,renderHomeEnergyPlan}=window.reviewDemo;
   const goal={ready:true,calorieTarget:1500,protein:70,fat:50,carbs:190};
   const html=renderHomeNutrition(goal,{calories:520,protein:19,carbs:57,fat:11},'2026-12-19',{drafts:1,eaten:2,planned:1});
   const energy=renderHomeEnergyPlan(goal,{dailySteps:0,activeCalories:120,totalCalories:1340,totalResting:1220,totalActive:120},'2026-12-19',new Map(),new Map());
   document.querySelector('#app').innerHTML=demoShell('home',homeStyles+'<main class="home-dashboard">'+html+energy+'</main>');
   document.querySelector('#homeHealthStatus').textContent='帳號最近同步 2026/12/20 00:30';
   document.querySelector('.home-draft-link').onclick=()=>{window.openedDraft=true};
 });

await page.evaluate(()=>scrollTo(0,0));await snap('home');await page.setViewportSize({width:320,height:650});await snap('home320');await page.setViewportSize({width:390,height:844});
await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await snap('health');
console.log("PASS Sample mobile UI review");
await browser.close();
