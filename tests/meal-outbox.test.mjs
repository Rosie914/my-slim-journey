import test from 'node:test';
import assert from 'node:assert/strict';
import {readOutbox,mealPrefix,syncOutbox} from '../src/meal-outbox.mjs';

function setup(){
  const values=new Map(), calls=[];
  const storage={
    get length(){return values.size;}, key:i=>[...values.keys()][i],
    getItem:k=>values.get(k)??null, removeItem:k=>values.delete(k)
  };
  function add(id,lunch=false,owner='alice'){
    const meals=[{eaten_at:'2026-12-22T08:00:00Z',items:[{food_name:'Test'}]}];
    if(lunch)meals.push({...meals[0],eaten_at:'2026-12-23T04:00:00Z',source:'planned',meal_type:'lunch'});
    values.set(mealPrefix(owner)+id,JSON.stringify({owner,id,meals,lunchId:lunch?'packed-1':null,createdAt:values.size}));
  }
  const db={
    auth:{getUser:async()=>({data:{user:{id:'alice'}}})},
    rpc:async(name,body)=>{calls.push({name,body});return {data:{ok:true}};}
  };
  return {add,values,calls,db,storage,run:()=>syncOutbox(db,storage,'alice',null)};
}

test('a save arriving during upload drains without another focus event',async()=>{
  const x=setup();x.add('a');
  const send=x.db.rpc;
  x.db.rpc=async(...args)=>{if(!x.calls.length)x.add('b');return send(...args);};
  const first=x.run();
  assert.equal(first,x.run());
  assert.equal((await first).saved.length,2);
  assert.deepEqual(x.calls.map(r=>r.body.p_request_id),['a','b']);
  assert.equal(x.storage.length,0);
});
test('unconfirmed lunch retries with both original IDs and payload',async()=>{
  const x=setup();x.add('a',true);
  const send=x.db.rpc;
  x.db.rpc=async(...args)=>{await send(...args);return {data:{ok:false}};};
  assert.ok((await x.run()).issue);
  assert.equal(x.storage.length,1);
  x.db.rpc=send;
  assert.equal((await x.run()).saved.length,1);
  assert.deepEqual(x.calls[0],x.calls[1]);
  assert.equal(x.calls[0].name,'msj_save_packed_lunch');
  assert.equal(x.calls[0].body.p_lunch_id,'packed-1');
});
test('partial failure leaves only unconfirmed jobs, in original order',async()=>{
  const x=setup();x.add('a');x.add('b');x.add('c');
  const send=x.db.rpc;
  x.db.rpc=(...args)=>{if(x.calls.length)throw Error('offline');return send(...args);};
  const result=await x.run();
  assert.ok(result.issue);
  assert.deepEqual(result.saved.map(j=>j.id),['a']);
  assert.deepEqual(readOutbox(x.storage,'alice').jobs.map(j=>j.id),['b','c']);
});
test('a different signed-in account never transmits pending meals',async()=>{
  const x=setup();x.add('a');x.add('b',false,'other');
  x.db.auth.getUser=async()=>({data:{user:{id:'other'}}});
  assert.ok((await x.run()).issue);
  assert.equal(x.calls.length,0);
  assert.equal(x.storage.length,2);
});
test('unreadable data remains on-device and does not block other valid meals',async()=>{
  const x=setup();x.add('a');x.add('b',false,'other');
  x.values.set(mealPrefix('alice')+'bad','{');
  assert.equal(readOutbox(x.storage,'alice').unreadable,1);
  await x.run();
  assert.equal(x.calls.length,1);
  assert.equal(x.storage.length,2);
});
test('an acknowledgement cannot remove a replaced snapshot',async()=>{
  const x=setup();x.add('a');
  const send=x.db.rpc;
  x.db.rpc=async(...args)=>{x.add('a',true);return send(...args);};
  assert.ok((await x.run()).issue);
  assert.equal(readOutbox(x.storage,'alice').jobs[0].lunchId,'packed-1');
});
