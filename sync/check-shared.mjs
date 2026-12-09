import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const manifest=JSON.parse(readFileSync(resolve(repo,'sync/v21-shared-ui.json'),'utf8'));
const prefix=process.argv[2]==='native'?'web-source/':process.argv[2]==='web'?'':null;
if(prefix===null)throw Error('Use web or native');
let bad=0,count=0;
for(const [name,expected] of Object.entries(manifest.files)){
 if(!/^src\/[a-zA-Z0-9_.-]+$/.test(name)||!(/^[0-9a-f]{40}$/).test(expected))throw Error('Invalid parity manifest');
 const file=readFileSync(resolve(repo,prefix+name));
 const hash=createHash('sha1').update('blob '+file.length+'\0').update(file).digest('hex');
 count++;if(hash!==expected){bad++;console.error('DRIFT '+name);}
}
if(bad||!count){process.exitCode=1;}else console.log('PASS '+count+' shared file hashes');
