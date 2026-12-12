import {btn,data,el,field,form,panel,permitted,sensitive,submit} from './ui.js';

export async function venue(root,name,go){
  const cfg=await data('venue'),f=form(root,'stack');
  const catalog=panel(f,'商城货架'),rows=[];
  for(const item of cfg.catalog){
    const card=el('section','','shelf-row');catalog.append(card);
    const title=field(card,item.group+' · 商品名称','name',null,item.name);
    const points=field(card,'积分价','price',null,item.price??'','number');
    points.disabled=item.price===null;points.min=1;
    const coins=field(card,'元宝价','coins',null,item.coinPrice,'number');coins.min=1;
    const enabled=field(card,'销售状态','state',{on:'已上架',off:'已下架'},item.enabled?'on':'off');
    rows.push(()=>({...item,name:title.value,price:points.disabled?null:Number(points.value),coinPrice:Number(coins.value),enabled:enabled.value==='on'}));
  }
  const fortune=panel(f,'茶馆福签'),switches={on:'启用',off:'停用'};
  const active=field(fortune,'每日福签','enabled',switches,cfg.fortune.enabled?'on':'off');
  const skuNames={points:'乐悠积分',coins:'金元宝',...Object.fromEntries(cfg.catalog.map(i=>[i.sku,i.name]))};
  const tiers={'普通':'普通','珍品':'珍品','极品':'极品'},prizes=new Map(),list=el('div');fortune.append(list);
  const add=p=>{
    const row=el('div','','shelf-row');list.append(row);
    const sku=field(row,'奖品','sku',skuNames,p.sku);
    const qty=field(row,'数量','qty',null,p.quantity,'number');qty.min=1;
    const odds=field(row,'概率（%）','weight',null,p.weight/100,'number');odds.min=.01;odds.max=100;odds.step=.01;
    const rarity=field(row,'品质','rarity',tiers,p.rarity);
    row.append(btn('移除',()=>{prizes.delete(row);row.remove();}));
    prizes.set(row,()=>({sku:sku.value,quantity:Number(qty.value),weight:Math.round(Number(odds.value)*100),rarity:rarity.value}));
  };
  cfg.fortune.prizes.forEach(add);fortune.append(btn('添加奖品',()=>add({sku:'points',quantity:1,weight:100,rarity:'普通'})));
  const b=cfg.broadcast,news=panel(f,'全服通告');
  const enabled=field(news,'滚动通告','broadcast',switches,b.enabled?'on':'off');
  const choices=Object.keys(tiers).map(r=>[r,field(news,r+'奖品','announce',{'on':'播报','off':'静默'},b.rarities.includes(r)?'on':'off')]);
  const template=field(news,'文案模板（可用 {玩家}、{奖品}、{数量}）','template',null,b.template);
  const repeats=field(news,'滚动遍数','repeat',{1:'一遍',2:'两遍'},b.repeats);
  const interval=field(news,'两次通告最短间隔（秒）','interval',null,b.intervalSeconds,'number');interval.min=1;
  if(!permitted('saveVenue')){for(const control of f.elements)control.disabled=true;return;}
  submit(f,'发布配置',async()=>{
    const config={version:cfg.version,catalog:rows.map(read=>read()),fortune:{enabled:active.value==='on',prizes:[...prizes.values()].map(read=>read())},
      broadcast:{enabled:enabled.value==='on',rarities:choices.filter(([,control])=>control.value==='on').map(([r])=>r),
        template:template.value,repeats:Number(repeats.value),intervalSeconds:Number(interval.value)}};
    if(await sensitive('saveVenue',{config},'发布茶馆配置','新价格、奖池和通告规则将用于后续操作。'))await go(name);
  });
}
