import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editSource,editTotals,portionStep} from '../src/meal-adjust.mjs';
import {binMatches,binPages} from '../src/meal-bin-search.mjs';

test('whole meal applies a fraction of each original serving, not of the last result',()=>{
 const controls=[{count:6,value:'5'},{count:1,value:1},{count:100,value:75}];
 const half=portionStep(controls,.5);
 assert.deepEqual(half,{before:[5,1,75],after:[3,.5,50],same:false});
 const atHalf=controls.map((c,i)=>({...c,value:half.after[i]}));
 assert.equal(portionStep(atHalf,.5).same,true);
 assert.deepEqual(portionStep(atHalf,.75).after,[4.5,.75,75]);
 assert.deepEqual(portionStep(atHalf,1).after,[6,1,100]);
 assert.equal(controls[0].value,'5');
});
test('incomplete rows, hand edits and too small servings prevent partial conversions',()=>{
 const good={count:6,value:3};
 for(const bad of [null,{count:0,value:4},{count:1,value:''},{count:1,value:-1},{count:.001,value:.001},{count:Infinity,value:4}]){
   assert.equal(portionStep([good,bad],.25),null);
 }
 assert.equal(portionStep([good],.75),null);
 assert.equal(portionStep([good,good],0),null);
 assert.equal(portionStep([good,good],1.5),null);
});
test('edit totals distinguish zero, missing, empty and valid decimals independently',()=>{
 const first={calories:0,protein_g:null,carbs_g:2.5,fat_g:0};
 assert.deepEqual(editTotals([first,{calories:'43',protein_g:'2',carbs_g:1.25,fat_g:'0'}]),{calories:43,protein_g:null,carbs_g:3.75,fat_g:0});
 for(const v of [false,null,-1,'','  ',Infinity])assert.equal(editTotals([{calories:v}]).calories,null);
 assert.equal(editTotals([]).calories,null);
});
test('editing state follows future dates and retains original sources',()=>{
 const meal={source:'ai_photo',photo_path:'test/photo.jpg'};
 assert.equal(editSource(meal,false,true,null,[]),'planned');
 assert.equal(editSource(meal,true,false,null,[]),'planned');
 assert.equal(editSource(meal,false,false,null,[]),'ai_photo');
 const planned={source:'planned'};
 assert.equal(editSource(planned,false,false,'ai_text',[]),'ai_text');
 assert.equal(editSource(planned,false,false,null,[{nutrition_source:'ai_estimate'}]),'ai_text');
 assert.equal(editSource(planned,false,false,null,[]),'manual');
 assert.equal(editSource({...meal,source:'planned'},false,false,null,[]),'ai_photo');
});
test('search deleted meals by date, names, meal type and state without sending terms',()=>{
 const rows=[
   {day:'2026-01-09',kind:'早餐',time:'08:15',foods:'拿 鐵、芝麻包',planned:false,has_photo:true},
   {day:'2026-12-20',kind:'晚餐',time:'18:00',foods:'韭菜水餃',planned:true,has_photo:false}
 ];
 for(const term of ['早餐 拿鐵 芝麻包','０１／０９','1/9','1月9日','2026-01-09','有照片 已吃','08:15 包'])assert.deepEqual(binMatches(rows,term,''),[rows[0]]);
 assert.deepEqual(binMatches(rows,'','photo'),[rows[0]]);
 assert.deepEqual(binMatches(rows,'水餃','eaten'),[]);
 assert.deepEqual(binMatches(rows,'晚餐','planned'),[rows[1]]);
});
const entries=Array.from({length:105},(_,i)=>({token:'t'+i}));
test('page lookahead, bounded reads, filtering past 100 and retry without data loss',async()=>{
 const offsets=[];
 let fail=true;
 const pager=binPages(async n=>{offsets.push(n);if(n===20&&fail){fail=false;throw Error('offline')}return entries.slice(n,n+21)},()=>true);
 const more=()=>true,redraw=()=>{};
 await pager.fill(more,redraw);assert.equal(pager.rows.length,20);assert.equal(pager.failed,true);
 await pager.fill(more,redraw);assert.equal(pager.failed,false);
 assert.deepEqual(offsets,[0,20,20,40,60,80,100]);assert.deepEqual(pager.rows,entries);assert.equal(pager.more,false);
 const second=binPages(n=>entries.slice(n,n+21),()=>true);
 await second.fill(more,redraw);assert.equal(second.rows.length,100);assert.equal(second.more,true);
 await second.fill(more,redraw);assert.deepEqual(second.rows,entries);
});
test('a later query uses cached pages and handles a row repeated at the page boundary',async()=>{
 const pages=binPages(n=>n===0?entries.slice(0,21):entries.slice(19,23),()=>true);
 await pages.fill(()=>pages.rows.length<20,()=>{});assert.equal(pages.rows.length,20);
 await pages.fill(()=>pages.rows.length<21,()=>{});assert.deepEqual(pages.rows,entries.slice(0,23));
});
test('closing a search drops late responses and a second fill will not duplicate reads',async()=>{
 let active=true,resolve,requests=0,draws=0;
 const pages=binPages(()=>{requests++;return new Promise(r=>{resolve=r})},()=>active);
 const pending=pages.fill(()=>true,()=>draws++);
 await pages.fill(()=>true,()=>draws++);
 assert.equal(requests,1);assert.equal(pages.loading,true);active=false;
 resolve(entries.slice(0,21));await pending;
 assert.deepEqual(pages.rows,[]);assert.equal(draws,1);assert.equal(pages.loading,false);
});
