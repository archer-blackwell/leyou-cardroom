export async function exchangeCode(input:unknown):Promise<string>{
  const code=(input as {code?:unknown}|null)?.code;
  if(typeof code!=='string'||!code.trim()||code.length>256||/\s/.test(code))
    throw Object.assign(Error('缺少有效的微信登录凭证，请重新登录'),{status:422});
  let response:Response;
  try{
    response=await fetch('http://127.0.0.1:'+Number(process.env.OPS_PORT||14179)+'/internal/wechat/leyou-cardroom',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code}),
      signal:AbortSignal.timeout(10000),redirect:'error'
    });
  }catch{throw Object.assign(Error('微信登录服务暂时不可用'),{status:503});}
  const result=await response.json().catch(()=>null);
  if(!response.ok){
    const message=response.status===429?'登录过于频繁，请稍后重试':
      response.status===503?'微信登录尚未就绪，请联系管理员检查该游戏的微信配置':
      response.status>=500?'微信登录服务暂时不可用':'微信登录凭证已失效，请重新登录';
    throw Object.assign(Error(message),{status:response.status});
  }
  if(typeof result?.openId!=='string'||!result.openId.trim()||result.openId.length>128)
    throw Object.assign(Error('微信登录服务响应无效'),{status:502});
  return result.openId;
}
