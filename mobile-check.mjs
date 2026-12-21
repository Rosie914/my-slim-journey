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
await page.addScriptTag({content:'const w=window; const items='+fixture.replace("original note","") +';document.querySelector("#app").innerHTML=demoShell("meals",Diary.renderMealSuite());Diary.initMealSuite(db,"test",{goal:{ready:true,calorieTarget:1500,protein:70,fat:50,carbs:190}})'});
const click=s=>page.locator(s).first().click();
const workoutBundle=await build({configFile:false,build:{write:false,minify:false,lib:{entry:'src/analytics.js',formats:['iife'],name:'Workouts'}}});
await page.addScriptTag({content:workoutBundle[0].output[0].code});
for(const asset of workoutBundle[0].output)if(asset.fileName.endsWith('.css'))await page.addStyleTag({content:asset.source});
await page.addScriptTag({content:"const {weekSummary,goalProgress,trendLineChart}=Extras;"+part("function selectChartPoint","// Bound initial reads")+part('function renderHomeWeight','function renderHome(meals')});
await page.evaluate(()=>{
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei'}).format(new Date());
 const date=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
 const weights=Array.from({length:60},(_,i)=>({id:'log'+i,weight_kg:53+.65*Math.sin(i*.8)+i/30,body_fat_pct:22+.45*Math.sin(i*1.4)+i/24,logged_at:date(-i)+'T04:00:00Z'}));
 const meals=weights.map((_,i)=>({id:'m'+i,meal_type:'breakfast',source:'manual',eaten_at:date(-i)+'T00:00:00Z',
  meal_items:[{food_name:'測試餐點',quantity:'1 份',calories:440+i*10,protein_g:15,fat_g:10,carbs_g:45}]}));
 const acts=weights.map((_,i)=>({id:'a'+i,activity_type:'健走',duration_minutes:18+i,steps:4000+(i%10)*260,logged_at:date(-i)+'T05:00:00Z'}));
 const store={...db,from(name){
  let rows=name==='meals'?meals:name==='weight_logs'?weights:name==='activity_logs'?acts:[];
  const p=new Proxy({gte(k,v){rows=rows.filter(r=>r[k]>=v);return p;},lt(k,v){rows=rows.filter(r=>r[k]<v);return p;},then(ok){return Promise.resolve({data:structuredClone(rows)}).then(ok)}},{get(t,k){return t[k]||(()=>p)}});return p;
 }};
 const area=document.querySelector('#app');
 window.testViews={
 home(uid='qa'){
   const goal={ready:true,calorieTarget:1500,protein:70,fat:50,carbs:190};
   const html=renderHomeNutrition(goal,{calories:520,protein:19,carbs:57,fat:11},today,{drafts:1,eaten:2,planned:1,slots:[]});
   const energy=renderHomeEnergyPlan(goal,{dailySteps:0,activeCalories:120,totalCalories:1340,totalResting:1220,totalActive:120},today,new Map(),new Map());
   const week='<section class="card home-coach msj-tap-card"><h2>本週赤字概況</h2></section>';
   area.innerHTML=demoShell('home',homeStyles+'<main class="home-dashboard">'+html+energy+week+renderHomeWeight(null,53,55,new Map([[today,53]]),today)+renderHomeBodyFat(new Map([[today,22]]),today,23)+'</main>');
   Extras.mountDailyQuickActions({db:store,uid,selectedDate:today,goMeal:()=>window.hitMeal=true});
   if(Extras.mountHomeLayout)Extras.mountHomeLayout(area,uid);
   scrollTo(0,0);
 },
 async trends(){
   area.innerHTML=demoShell("weight",Workouts.renderAnalytics('weight'));
   await Workouts.initAnalytics(store,'test','weight',{},{selectedDate:today});
   await Extras.mountWeightTrends(store,'test',{});
   document.querySelector('#msjWeightTrendPanel').scrollIntoView({block:'start'});
 },
 async reports(){
   area.innerHTML=demoShell("reports",Workouts.renderAnalytics('reports'));
   await Extras.renderReportInsights(store,'test',{},null,d=>window.chosen=d);
   scrollTo(0,0);
 }
 };
 testViews.home();
});
await snap('dashboard');
await page.evaluate(()=>testViews.trends());await snap('lines');
await page.evaluate(()=>testViews.reports());await snap('reports');
await page.locator('.report-metric-picker').evaluate(el=>el.scrollIntoView({block:'start'}));await snap('metrics');
await browser.close();
