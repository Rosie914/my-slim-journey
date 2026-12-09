import assert from 'node:assert/strict';
import {localDeletionCategory,localDeletionInventory,createLocalDeletionCandidate,deletionStatusText} from '../src/local-deletion.mjs';
export async function testLocalDeletion(assert,api){
 const {localDeletionCategory:category,localDeletionInventory:inventory,createLocalDeletionCandidate:create,deletionStatusText:status}=api;
 const A='26000000-0000-4000-8000-000000000001',B='26000000-0000-4000-8000-000000000002',J='26000000-0000-4000-8000-000000000011';
 const exact=['msj:meal-combos:v1:','msj:combo-state:v1:','msj:combo-cloud:v1:','msj-meal-draft-v2:','msj:ai-diagnostics:v1:','msj-ai-issues-v1:','msj:ai-quality:v1:','msj:workout-favorites:v1:'];
 const prefix=['msj:meal-draft:v1:','msj:offline-meal:v1:','msj:meal-outbox:v1:','msj:ai-local:','msj:health-preview:v91:','msj:health-cloud:v92:','msj:health-cloud:v100:','msj:health-later:','msj:meal-trash:v1:'];
 const forUser=u=>[...exact.map(p=>p+u),...prefix.map(p=>p+u+':fixture')];
 const a=forUser(A),b=forUser(B),shared=['msj-current-tab','sb-project-auth-token','unrecognized:'+A,'msj:meal-outbox:v1:'+A+'extra:fixture','msj-meal-draft-v2:'+A+'extra'];
 let errorKey=null,guest=true,verified=true,stop=true,verificationUid=A,verificationJob=J,ignoreRemoval=false;
 function store(initial){const data=new Map(initial.map(k=>[k,'fixture']));return {get length(){return data.size},key:i=>[...data.keys()][i]??null,removeItem:k=>{if(k===errorKey)throw Error('mock storage failure');if(!ignoreRemoval)data.delete(k)},list:()=>[...data.keys()]};}
 const local=store([...a,...b,...shared]),session=store(a.slice(8));const stores=[local,session];
 for(const k of a)assert.ok(category(k,A));
 for(const k of [...b,...shared])assert.equal(category(k,A),null);
 assert.equal(category(a[0],'not-a-uuid'),null);
 assert.equal(category('msj:meal-outbox:v1:'+A+':',A),null);
 assert.deepEqual(inventory(A,stores),{drafts:5,pendingWrites:2,combinations:3,diagnostics:5,healthPreferences:8,workoutFavorites:1,mealTrash:2});
 const config={mode:'offline_mock',stores,verifyCompletion:async()=>({uid:verificationUid,jobId:verificationJob,status:verified?'verified':'pending',cloudDeleted:verified}),quiesce:async()=>stop,confirmGuest:async()=>guest};
 assert.throws(()=>create({...config,mode:'live'}));
 const c=create(config),request={uid:A,jobId:J,receipt:'synthetic-receipt'};
 const before=local.list();
 verified=false;await assert.rejects(()=>c.finish(request));verified=true;
 verificationUid=B;await assert.rejects(()=>c.finish(request));verificationUid=A;
 verificationJob=B;await assert.rejects(()=>c.finish(request));verificationJob=J;
 stop=false;await assert.rejects(()=>c.finish(request));stop=true;
 guest=false;await assert.rejects(()=>c.finish(request));guest=true;
 assert.deepEqual(local.list(),before);
 errorKey=a[2];await assert.rejects(()=>c.finish(request));errorKey=null;
 assert.ok(local.list().includes(a[2]));
 assert.ok(b.every(k=>local.list().includes(k)));
 ignoreRemoval=true;await assert.rejects(()=>c.finish(request));ignoreRemoval=false;
 assert.deepEqual(await c.finish(request),{cloudDeleted:true,localKnownKeysCleared:true});
 assert.deepEqual(local.list(),[...b,...shared]);assert.deepEqual(session.list(),[]);
 assert.deepEqual(await c.finish(request),{cloudDeleted:true,localKnownKeysCleared:true});
 assert.ok(status('pending').includes('尚未'));assert.ok(status('local_failed').includes('重試'));assert.ok(status('known_local_cleared').includes('其他裝置'));assert.ok(status('unknown').includes('無法確認'));
}
await testLocalDeletion(assert,{localDeletionCategory,localDeletionInventory,createLocalDeletionCandidate,deletionStatusText});
console.log('PASS scoped device inventory and offline completion cleanup');
