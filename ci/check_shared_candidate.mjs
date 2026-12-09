// Verify the reviewed shared source snapshot; not a production release approval.
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const manifest=JSON.parse(readFileSync(resolve(root,'sync/v25-shared-candidate.json'),'utf8'));
const src=existsSync(resolve(root,'web-source/src'))?resolve(root,'web-source'):root;
let fail=0,count=0;
if(manifest.version!=='25.0-candidate-source'||manifest.releaseApproved!==false||Object.keys(manifest.files??{}).length<9)throw Error('Missing candidate snapshot');
for(const [path,expected] of Object.entries(manifest.files)){
 if(!/^src\/[a-zA-Z0-9_.-]+$/.test(path)||! /^[a-f0-9]{40}$/.test(expected))throw Error('Invalid snapshot entry');
 const b=readFileSync(resolve(src,path));
 const sha=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
 count++;if(sha!==expected){console.error('Shared snapshot mismatch: '+path);fail++;}
}
if(fail)process.exitCode=1;
else console.log('PASS '+count+' shared candidate source hashes. NOT a release approval.');
