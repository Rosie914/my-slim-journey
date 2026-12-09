import assert from 'node:assert/strict';
import {test} from 'node:test';
import {invokeAiWithDeadline} from '../src/ai-request.mjs';
const run=invoke=>invokeAiWithDeadline({functions:{invoke}},'parse-meal-text',{}, {timeoutMs:1000});
test('success=false body maps daily quota without exposing provider text',async()=>{await assert.rejects(run(async()=>({data:{success:false,code:'AI_DAILY_LIMIT',error:'private'}})),e=>e.code==='daily_limit'&&e.message.includes('額度')&&!e.message.includes('private'))});
test('HTTP failures classify authorization, limits and service errors',async()=>{for(const [status,code] of [[401,'authorization'],[429,'rate_limited'],[503,'service_busy']])await assert.rejects(run(async()=>({error:{status,message:'private'}})),e=>e.code===code&&!e.message.includes('private'))});
test('transport exception is sanitized, never automatically retried',async()=>{let count=0;await assert.rejects(run(async()=>{count++;throw Error('private')}),e=>e.code==='network'&&!e.message.includes('private'));assert.equal(count,1)});
