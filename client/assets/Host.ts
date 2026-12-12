declare const wx:any,tt:any,qq:any;
declare const GameGlobal:{__GAME_SERVICE__?:{mode:string;apiBase:string}};
const service=typeof GameGlobal==='undefined'?undefined:GameGlobal.__GAME_SERVICE__;
export const sandbox=service?.mode==='sandbox';
export const serviceBase=typeof service?.apiBase==='string'&&(
  ['wechat','qq','douyin'].includes(service.mode)&&/^https:\/\/[a-z0-9.-]+(?::\d+)?\/api\/leyou-cardroom$/i.test(service.apiBase)||
  sandbox&&/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(service.apiBase)
)?service.apiBase:'';
export function platform(){
  if(typeof tt!=='undefined')return {api:tt,name:'抖音'};
  if(typeof qq!=='undefined')return {api:qq,name:'QQ'};
  return {api:typeof wx==='undefined'?undefined:wx,name:'微信'};
}
export function touristPreview(){
  const api=platform().api;
  return sandbox&&api.getDeviceInfo?.().platform==='devtools'&&api.getAccountInfoSync?.().miniProgram?.appId==='touristappid';
}
export function authorize(){
  return new Promise<string>((ok,fail)=>platform().api.login({
    success:(r:any)=>typeof r.code==='string'&&r.code?ok(r.code):fail(Error('未取得平台登录凭证，请重试')),
    fail:()=>fail(Error('平台登录未完成，请重试'))
  }));
}
export const termsText='本次开放试玩。金元宝、乐悠积分和场次券仅用于游戏内娱乐。请公平对局，妥善保管账号。试玩礼包不会产生实际扣款。';
export const privacyText='试玩会保存游戏账号、手牌、战绩、资产流水和设置，以便恢复游戏。地区由你手动选择。实名状态由账号服务提供，游戏内无需填写姓名或身份证号。';
