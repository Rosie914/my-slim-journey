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
for (const width of [320,390,430]){
 await page.setViewportSize({width,height:width===320?620:844});
 await click('#diaryAdd');await page.locator('[data-result="personal:0"]').waitFor();await check(width+'-open');
 await click('[data-result="personal:0"]');await click('[data-preset="0.5"]');await check(width+'-half');
 await page.locator('[data-amount]').fill('8');assert.equal(await page.locator('[data-calories]').innerText(),'400 kcal');
 await click('[data-save]');await page.locator('dialog').waitFor({state:'hidden'});
}
await click('#diaryAdd');await click('[data-manual]');await check('manual');await page.locator('[data-n="food_name"]').first().fill('烤地瓜');await click('.meal-inline button');
await page.locator('[data-amount]').fill('100');assert.equal(await page.locator('[data-calories]').innerText(),'86 kcal');
await browser.close();
console.log('PASS Chromium mobile checks');
