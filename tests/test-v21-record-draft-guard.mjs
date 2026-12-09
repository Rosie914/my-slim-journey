import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hasRecordDraft,allowRecordReplace} from '../src/record-draft-guard.mjs';
const make=(values={},editId='')=>({dataset:{editId},elements:{duration_minutes:{value:'30',defaultValue:'30'},...Object.fromEntries(Object.entries(values).map(([k,v])=>[k,typeof v==='object'?v:{value:v}]))}});
const cases=[
 ['blank weight','weight',{},false],['blank activity','activity',{},false],
 ['weight','weight',{weight_kg:'50.5'},true],['body fat only','weight',{body_fat_pct:'20'},true],
 ['notes only','weight',{notes:'morning'},true],['workout name','activity',{activity_type:'飛輪'},true],
 ['duration only','activity',{duration_minutes:{value:'45',defaultValue:'30'}},true],
 ['hidden input reflects defaultValue','activity',{duration_minutes:{value:'45',defaultValue:'45'}},true],
 ['calories only','activity',{calories_burned:'0'},true],['steps only','activity',{steps:'2000'},true],
 ['activity notes','activity',{notes:'easy'},true],['whitespace only','activity',{notes:'  '},false],
 ['incomplete number','weight',{weight_kg:{value:'',validity:{badInput:true}}},true],
 ['readonly date','activity',{logged_at:'2026-12-09'},false],['default duration','activity',{duration_minutes:{value:'30',defaultValue:'30'}},false]
];
for(const [label,kind,values,expected] of cases)test(label,()=>assert.equal(hasRecordDraft(make(values),kind),expected));
for(const kind of ['weight','activity']){
 test(`${kind}: editing existing`,()=>assert.equal(hasRecordDraft(make({},'123'),kind),true));
 test(`${kind}: reject keeps draft`,()=>{const f=make({notes:'draft'}),before=JSON.stringify(f);let calls=0;assert.equal(allowRecordReplace(f,kind,()=>{calls++;return false},'message'),false);assert.equal(calls,1);assert.equal(JSON.stringify(f),before)});
 test(`${kind}: accept once`,()=>{let calls=0;assert.equal(allowRecordReplace(make({notes:'draft'}),kind,m=>{assert.equal(m,'message');calls++;return true},'message'),true);assert.equal(calls,1)});
 test(`${kind}: blank never prompts`,()=>assert.equal(allowRecordReplace(make(),kind,()=>{throw Error('unexpected prompt')},'message'),true));
}
test('missing confirmation fails closed',()=>assert.equal(allowRecordReplace(make({notes:'draft'}),'weight',null,'message'),false));
test('unknown kind rejected',()=>assert.throws(()=>hasRecordDraft(make(),'unknown')));
