import {readFile} from 'node:fs/promises';
const key=await readFile(new URL('../.local/report.key',import.meta.url),'utf8');
const res=await fetch('http://127.0.0.1:4178/local-report',{headers:{Authorization:'Bearer '+key}});
if(!res.ok)throw Error('本地对账服务不可用');
console.log(JSON.stringify(await res.json(),null,2));
