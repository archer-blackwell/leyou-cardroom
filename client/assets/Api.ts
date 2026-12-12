import {authorize,platform,sandbox,serviceBase} from './Host';
const wx=platform().api;
const network='网络开小差了，点击重试';
export const origin=serviceBase;
const channel=platform().name==='抖音'?'douyin':platform().name==='QQ'?'qq':'wechat';
const sessionKey='leyou.session';
export async function verifyPlayer(){
  return sandbox?snapshot():request('/session/verify',{channel,code:await authorize()});
}
let token = '';
const preferences=new Map<string,string>();
export function pref(key:string, value?:string):string {
  if(value!==undefined){
    try{wx.setStorageSync(key,value);}catch(e){if(key===sessionKey||key==='leyou.device')throw e;}
    preferences.set(key,value);
  }
  if(!preferences.has(key)){
    try{preferences.set(key,wx.getStorageSync(key)||'');}
    catch(e){if(key===sessionKey||key==='leyou.device')throw e;return '';}
  }
  return preferences.get(key)!;
}
export function request(path:string,data?:any):Promise<any> {
  if(!origin)return Promise.reject(Error('网络开小差了，点击重试'));
  const sent=Date.now();
  return new Promise((resolve,reject)=>wx.request({url:origin+path,method:data?'POST':'GET',data,
    header:{Authorization:'Bearer '+token},
    success:(r:any)=>{
      if(r.statusCode!==200){reject(new Error(readable(r.data?.error)));return;}
      const table=r.data?.table;
      if(table?.serverNow){
        const receivedAt=table.serverReceived??table.serverNow;
        table.clockOffset=((sent-receivedAt)+(Date.now()-table.serverNow))/2;
      }
      resolve(r.data);
    },
    fail:()=>reject(new Error(network))}));
}
function readable(msg:unknown){
  if(typeof msg!=='string'||!msg||/[A-Za-z]{3,}|SQL|[{}]/i.test(msg))return network;
  return msg.replace('本地补给额度已用完','今日补给已领完').replace('模拟礼包','体验礼包').replace('未成年测试账号','青少年账号').replace('当前测试身份','当前账号');
}
export async function connect(){
  if(!origin)throw Error('网络开小差了，点击重试');
  // Recheck platform ownership on every non-sandbox sign-in, including account switches.
  token=sandbox?pref(sessionKey):'';
  if(token){ try {return await snapshot();} catch(e){if((e as Error).message!=='请重新登录') throw e;} }
  token='';
  const login=sandbox?{device:pref('leyou.device')||undefined,channel}:{code:await authorize(),channel};
  token=(await request('/login',login)).token;
  if(sandbox)pref(sessionKey,token);
  return snapshot();
}
export async function logoutSession(){
  if(!sandbox){
    try{await request('/session/logout',{});}catch(e){if((e as Error).message!=='请重新登录')throw e;}
    token='';return;
  }
  // Persist the sandbox account credential before invalidating the current bearer.
  let device;
  try{device=(await request('/session/device',{})).device;}
  catch(e){
    if((e as Error).message!=='请重新登录'||!pref('leyou.device'))throw e;
    token='';pref('leyou.session','');return;
  }
  pref('leyou.device',device);
  try{await request('/session/logout',{});}
  catch(e){
    if((e as Error).message!==network)throw e;
    try{await snapshot();throw Error(network);}catch(check){if((check as Error).message!=='请重新登录')throw check;}
  }
  token='';pref('leyou.session','');
}
export function snapshot(table?:any){
  if(!table||table.phase==='done')return request('/state');
  const flags=(table.seats||[]).map((s:any)=>s.offline?'2':s.trusted?'1':'0').join('');
  return request('/state?room='+encodeURIComponent(table.id)+'&version='+table.version+
    '&presence='+flags+'&phrase='+encodeURIComponent(table.phrase?.seq||'')+'&outfit='+encodeURIComponent(table.outfitKey||''));
}
export function actionKey(){return Date.now().toString(36)+Math.random().toString(36).slice(2);}
export async function act(cmd:any,key=actionKey()){
  try {return await request('/command',{key,cmd});}
  catch(e){if((e as Error).message!==network) throw e; return request('/command',{key,cmd});}
}

export async function uploadPortrait(path:string):Promise<string>{
  const image=wx.createImage();await new Promise<void>((ok,fail)=>{image.onload=()=>ok();image.onerror=()=>fail(Error('无法读取头像'));image.src=path;});
  if(image.width!==image.height)throw Error('请选择方形头像');
  const canvas=wx.createOffscreenCanvas({type:'2d',width:144,height:144});
  canvas.getContext('2d').drawImage(image,0,0,144,144);
  const url=canvas.toDataURL('image/jpeg',.86);return uploadAvatarBytes(url.slice(url.indexOf(',')+1));
}
export function uploadAvatarBytes(encoded:string):Promise<string>{
  if(!origin)return Promise.reject(Error('网络开小差了，点击重试'));
  const data=wx.base64ToArrayBuffer(encoded);
  return new Promise((ok,fail)=>wx.request({url:origin+'/avatar',method:'POST',data,header:{Authorization:'Bearer '+token,'Content-Type':'image/jpeg'},success:(r:any)=>r.statusCode===200?ok(r.data.avatar):fail(Error(readable(r.data?.error))),fail:()=>fail(Error(network))}));
}
