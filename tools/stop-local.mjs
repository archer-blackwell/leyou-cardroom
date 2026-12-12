import {readFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
const port=Number(process.argv[2]||process.env.LEYOU_LOCAL_PORT||4178);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('端口无效');
const key=await readFile('.local/control-'+port+'.key','utf8');
const response=await fetch('http://127.0.0.1:'+port+'/local-stop',{method:'POST',headers:{Authorization:'Bearer '+key}});
if(response.status!==202)throw Error('服务未接受停机请求');
const {run}=await response.json(),file='.local/stopped-'+port+'.json';
const end=Date.now()+90000;
while(Date.now()<end){
  let receipt;
  try{receipt=JSON.parse(await readFile(file,'utf8'));}catch{}
  if(receipt?.run===run){console.log('牌桌请求已结束，资料库已安全关闭');process.exit(0);}
  await sleep(150);
}
throw Error('未收到资料库关闭回执，请检查服务日志');