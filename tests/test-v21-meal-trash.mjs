import assert from 'node:assert/strict';
import * as api from '../src/meal-trash.mjs';
export function testMealTrash(assert,api){
 const {trashPrefix,listMealTrash,readTrashEntry,prepareMealTrash,confirmMealTrash,removeMealTrash,queueTrashRestore}=api;
 const A='28000000-0000-4000-8000-000000000001',B='28000000-0000-4000-8000-000000000002',id=n=>'28000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const map=new Map();let fail=false;const store={get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>{if(fail)throw Error('quota');map.set(k,v)},removeItem:k=>map.delete(k)};
 const payload={meal_type:'breakfast',source:'planned',eaten_at:'2026-12-09T04:00:00Z',notes:'test',photo_path:null,items:[{food_name:'測試食物',quantity:'1份',calories:100,protein_g:null}]};
 const req={originalId:id(10),restoreId:id(110),payload,hadPhoto:true,createdAt:1};
 assert.deepEqual(listMealTrash(store,A),[]);assert.throws(()=>trashPrefix('guest'));fail=true;assert.throws(()=>prepareMealTrash(store,A,req));fail=false;assert.equal(store.length,0);
 assert.equal(prepareMealTrash(store,A,req).state,'pending');assert.deepEqual(listMealTrash(store,B),[]);assert.throws(()=>prepareMealTrash(store,A,req));assert.throws(()=>queueTrashRestore(store,A,req.originalId,()=>{}));assert.throws(()=>confirmMealTrash(store,A,req.originalId,id(111)));
 confirmMealTrash(store,A,req.originalId,req.restoreId);assert.equal(readTrashEntry(store,A,req.originalId).state,'confirmed');
 assert.throws(()=>queueTrashRestore(store,A,req.originalId,()=>{throw Error('outbox full')}));assert.equal(listMealTrash(store,A).length,1);
 let queued;queueTrashRestore(store,A,req.originalId,(key,rows)=>{queued={key,rows}});assert.deepEqual(queued,{key:req.restoreId,rows:[payload]});assert.equal(listMealTrash(store,A).length,0);
 assert.throws(()=>queueTrashRestore(store,A,req.originalId,()=>{}));assert.throws(()=>prepareMealTrash(store,A,{...req,payload:{...payload,photo_path:'x'}}));
 for(let i=0;i<20;i++)prepareMealTrash(store,A,{...req,originalId:id(200+i),restoreId:id(300+i),createdAt:i});
 assert.equal(listMealTrash(store,A).length,20);assert.equal(listMealTrash(store,A)[0].createdAt,19);assert.throws(()=>prepareMealTrash(store,A,req));
 prepareMealTrash(store,B,req);assert.equal(listMealTrash(store,B).length,1);assert.throws(()=>removeMealTrash(store,A,id(200),id(301)));assert.equal(removeMealTrash(store,A,id(200),id(300)),true);
 assert.equal(listMealTrash(store,A).length,19);assert.equal(listMealTrash(store,B).length,1);
 map.set(trashPrefix(A)+id(201),'broken');assert.throws(()=>listMealTrash(store,A));assert.equal(map.get(trashPrefix(A)+id(201)),'broken');
}
testMealTrash(assert,api);
console.log('PASS persistent meal trash: pre-delete backup, pending/confirmed, isolation and restore queue');
