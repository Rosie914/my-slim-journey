import assert from 'node:assert/strict';
import {test} from 'node:test';
import {existsSync} from 'node:fs';
const path=existsSync(new URL('../web-source/src/identity-links.mjs',import.meta.url))?'../web-source/src/identity-links.mjs':'../src/identity-links.mjs';
const {classifyLinkFailure,linkCallbackFailure,countOwnedRecords,linkResult}=await import(path);
test('safe conflict, configuration and cancellation states',()=>{
 for(const [code,expected] of [['identity_already_exists','identity_in_use'],['manual_linking_disabled','manual_disabled'],['provider_disabled','provider_disabled'],['access_denied','cancelled'],['raw private error','link_failed']])assert.equal(classifyLinkFailure(code),expected);
});
test('callback does not treat successful token/code as an error',()=>{
 assert.equal(linkCallbackFailure('https://example.com/?error_code=identity_already_exists'),'identity_in_use');
 assert.equal(linkCallbackFailure('https://example.com/#error=access_denied'),'cancelled');
 assert.equal(linkCallbackFailure('https://example.com/?code=abc#error=access_denied'),null);
 assert.equal(linkCallbackFailure('https://example.com/#access_token=fake&error=access_denied'),null);
});
test('owner scoped counts, unknown is not zero, no row bodies',async()=>{
 let reads=0;
 const db={auth:{getUser:async()=>({data:{user:{id:'a'}}})},from:table=>({select:(cols,options)=>{assert.equal(cols,'id');assert.deepEqual(options,{head:true,count:'exact'});return {eq:(column,value)=>{assert.equal(column,'user_id');assert.equal(value,'a');reads++;return {abortSignal:async()=>table==='meals'?{count:12}:{error:{code:'test'}}}}}}})};
 const result=await countOwnedRecords({db,uid:'a',isCurrent:()=>true});
 assert.deepEqual(result,{meals:12,weight_logs:null,activity_logs:null,goal_stages:null});
 assert.equal(reads,4);
 assert.equal(await countOwnedRecords({db,uid:'b',isCurrent:()=>true}),null);
 assert.equal(await countOwnedRecords({db,uid:'a',isCurrent:()=>false}),null);
 assert.equal(reads,4);
});
test('different user is never confirmed',()=>assert.equal(linkResult({id:'b'},{uid:'a',provider:'google',at:10},20),'account_changed'));
