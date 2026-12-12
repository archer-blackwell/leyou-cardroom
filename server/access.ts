export type AgeProfile='adult'|'teen'|'child'|'unverified';

export function localProfile():AgeProfile{
  const name=process.env.LEYOU_TEST_PROFILE??'adult';
  if(!['adult','teen','child','unverified'].includes(name))throw Error('本地测试身份配置无效');
  return name as AgeProfile;
}

export function checkAccess(profile:AgeProfile,kind:string,now=new Date(),holidays=(process.env.LEYOU_TEST_HOLIDAYS??'').split(','),localTrial=false){
  if(profile==='unverified'){
    if(localTrial||['profile','equip','audio','cancel','leave','away','signin','makeup','dismiss','lossWaiver'].includes(kind))return;
    throw Error('请先完成实名认证');
  }
  const playing=['match','practice','regional','host','join','move','trustee','phrase'].includes(kind);
  if(!playing&&kind!=='gift')return;
  if(profile==='adult')return;
  if(kind==='gift'&&profile==='child')throw Error('该年龄段不可领取模拟付费礼包');
  const local=new Date(now.getTime()+8*3600000),weekday=local.getUTCDay();
  const open=local.getUTCHours()===20&&([5,6,0].includes(weekday)||holidays.includes(local.toISOString().slice(0,10)));
  if(!open)throw Error('当前不在未成年测试账号的可游玩时段');
}
