import assert from 'node:assert/strict';
import {test} from 'node:test';
import {webOAuthDestination,webOAuthError} from '../src/web-oauth.mjs';
const project='https://stage.example.com',redirect='https://diet.example.com/';
const good=project+'/auth/v1/authorize?provider=google&redirect_to='+encodeURIComponent(redirect);
test('normal authorization and removing skip redirect',()=>{assert.equal(webOAuthDestination(good+'&skip_http_redirect=true',project,'google',redirect),good);assert.equal(webOAuthDestination(good,project,'google',redirect),good)});
test('reject unexpected destinations and parameters',()=>{for(const u of [good.replace('https:','http:'),good.replace('stage.example.com','stage.example.com.evil'),good.replace('/authorize','/callback'),good+'&provider=google',good+'&redirect_to='+encodeURIComponent(redirect),good.replace('provider=google','provider=apple'),good.replace(encodeURIComponent(redirect),encodeURIComponent('https://evil.example/')),good+'#token'])assert.throws(()=>webOAuthDestination(u,project,'google',redirect))});
test('cancelled callback message and safe URL cleanup',()=>{const r=webOAuthError(redirect+'?error=access_denied&error_description=private&keep=1');assert.match(r.message,/已取消/);assert.equal(r.cleanUrl,'/?keep=1');assert.ok(!r.message.includes('private'))});
test('hash errors, not token or normal callbacks',()=>{assert.equal(webOAuthError(redirect+'#error=server_error&error_description=private').cleanUrl,'/');for(const u of [redirect,redirect+'#ordinary',redirect+'?code=abc',redirect+'#access_token=secret&error=server_error'])assert.equal(webOAuthError(u),null)});
