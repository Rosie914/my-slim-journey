import test from 'node:test';
import assert from 'node:assert/strict';
import {monthDays,monthCaption,dateMark,makeBatch,reverseBatch,applyBatch} from '../src/diary-tools.mjs';
import {mergeCombos,rankCombos,uploadCombo} from '../src/combo-manager.mjs';

const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const today='2026-12-20';
const meal={id:'a',eaten_at:'2026-12-18T16:30:00Z',meal_type:'breakfast',source:'manual',
  user_id:'tester',notes:'note',photo_path:'pic',meal_items:[{calories:100,protein_g:'3.5'}]};
const planned={...meal,source:'planned',id:'b'};

test('Taipei day boundaries and mixed days count only consumed food',()=>{
  const days=monthDays([meal,planned,{...meal,eaten_at:'2026-12-20T16:00:00Z'},
    {...planned,eaten_at:'2026-12-20T16:00:00Z'}],today,fmt);
  assert.deepEqual([...days.keys()],['2026-12-19','2026-12-21']);
  const d=days.get('2026-12-19');
  assert.deepEqual(d,{actual:1,planned:1,protein_g:3.5,calories:100});
  assert.match(dateMark(d,'records').html,/actual.*planned/);
  assert.match(dateMark(d,'calories').text,/已吃 1 筆，未吃 1 筆，100 kcal/);
  assert.doesNotMatch(dateMark(days.get('2026-12-21'),'calories').html,/small/);
  assert.match(monthCaption(days,'records'),/已吃 1 天.*未吃 2 筆/);
});

test('missing data excluded separately for each metric, measured zero included',()=>{
  const days=monthDays([meal,{...meal,meal_items:[{calories:'',protein_g:4.5}]},
    {...meal,eaten_at:'2026-12-20T01:00:00Z',meal_items:[{calories:0,protein_g:null}]}],today,fmt);
  assert.match(monthCaption(days,'calories'),/1 天平均 0 kcal.*資料不全/);
  assert.match(monthCaption(days,'protein_g'),/1 天平均 8 g.*資料不全/);
  assert.match(dateMark(days.get('2026-12-19'),'calories').html,/—/);
  assert.match(monthCaption(monthDays([{...meal,meal_items:[]}],today,fmt),'calories'),/沒有完整數值/);
});

test('batch skips unchanged meals, preserves sources and never marks future meals as eaten',()=>{
  const sources=new Map([['b','ai_text']]);
  assert.deepEqual(makeBatch([planned],'actual','',false,sources),[]);
  const forward=makeBatch([meal,planned],'actual','',true,sources);
  assert.equal(forward.length,1);
  assert.equal(forward[0].after.source,'ai_text');
  assert.equal(makeBatch([planned],'actual','',true,new Map())[0].after.source,'ai_photo');
  assert.equal(reverseBatch(forward)[0].after.source,'planned');
  assert.equal(makeBatch([planned],'actual','dinner',false,sources)[0].after.source,'planned');
  assert.deepEqual(reverseBatch(reverseBatch(forward)),forward);
});

function mock(rows){
  return {from(table){
    assert.equal(table,'meals');
    const where={};
    return {update(p){this.patch=p;return this;},eq(k,v){where[k]=v;return this;},select(){return this;},
      maybeSingle(){
        assert.deepEqual(Object.keys(where).sort(),['eaten_at','id','meal_type','source','user_id']);
        assert.ok(Object.keys(this.patch).every(k=>['source','meal_type'].includes(k)));
        const row=rows.find(r=>Object.keys(where).every(k=>r[k]===where[k]));
        if(row?.id==='timeout')throw Error();
        return {data:row?Object.assign(row,this.patch):null};
      }};
  }};
}

test('partial writes and undo never overwrite moved, changed or foreign rows',async()=>{
  const input=[meal,planned,{...meal,id:'timeout'},{...meal,id:'moved'},{...meal,id:'foreign'}];
  const saved=structuredClone(input);
  saved[1].source='ai_photo';saved[3].eaten_at='2026-12-21T10:00:00Z';saved[4].user_id='other';
  const edits=makeBatch(input,'planned','lunch',true,new Map());
  const {done,conflicts,retry}=await applyBatch(mock(saved),'tester',edits);
  assert.deepEqual([done.length,conflicts.length,retry.length],[1,3,1]);
  assert.deepEqual(saved[0],{...meal,source:'planned',meal_type:'lunch'});
  const undo=reverseBatch(done);
  assert.equal((await applyBatch(mock(saved),'tester',undo)).done.length,1);
  assert.deepEqual(saved[0],meal);
  assert.equal((await applyBatch(mock(saved),'tester',undo)).conflicts.length,1);
  assert.equal((await applyBatch(mock(saved),'tester',edits,()=>false)).retry.length,5);
});

test('pinned order keeps original indices and leaves equal ranks stable',()=>{
  const rows=['a','b','c'].map((id,index)=>({combo:{id},index}));
  assert.deepEqual(rankCombos(rows,['c']).map(r=>r.index),[2,0,1]);
  assert.deepEqual(rows.map(r=>r.index),[0,1,2]);
});

const rename={id:'a',name:'breakfast',items:meal.meal_items,deleted:false,pending:true,renameFrom:'old'};
test('cloud rename scopes name-only update to the previous version, never restores tombstones',async()=>{
  const where={};
  await uploadCombo({from(){return {upsert(p,opt){assert.equal(opt.ignoreDuplicates,true);return {};},
    update(p){assert.deepEqual(p,{name:'breakfast'});return this;},eq(k,v){where[k]=v;return this;}};}},'tester',rename);
  assert.deepEqual(where,{id:'a',user_id:'tester',deleted:false,name:'old'});
  const removed={id:'a',name:'',deleted:true};
  const result=mergeCombos([removed],[rename],[rename],()=>true);
  assert.equal(result.conflict,true);
  assert.deepEqual(result.records,[{...removed,pending:false}]);
});

test('remote rename wins a conflict, later unsent local edits remain pending',()=>{
  const remote={id:'a',name:'new',deleted:false,items:meal.meal_items};
  assert.equal(mergeCombos([remote],[rename],[rename],()=>true).records[0].name,'new');
  const next={...rename,name:'later'};
  assert.deepEqual(mergeCombos([remote],[rename],[next],()=>true).records,[next]);
  const ack=mergeCombos([{...remote,name:rename.name}],[rename],[rename],()=>true);
  assert.equal(ack.conflict,false);
  assert.equal(ack.records[0].pending,false);
  assert.equal(ack.records[0].renameFrom,undefined);
});
