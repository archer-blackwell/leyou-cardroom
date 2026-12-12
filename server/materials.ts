import type {Transaction} from '@electric-sql/pglite';

const boards={rosewood:'花梨红木',walnut:'沉香木纹',marble:'云纹大理石'};
const felt={'tea-felt':'茶青绒面','ink-felt':'墨青绒面'};
const backs={brocade:'织锦',velvet:'丝绒'};
const families=['扑克','麻将','五子棋','象棋','跳棋','商城外观'] as const;
type Category=(typeof families)[number];
type Group='table'|'board'|'piece'|'ink'|'face'|'skins';
interface Slot {category:Category;label:string;group:Group;key:string;options:Record<string,string>;initial:string}

export type Materials={version:number}&Record<Group,Record<string,string>>;
export const materialSlots:Slot[]=[
  {category:'扑克',label:'桌面',group:'table',key:'poker',options:felt,initial:'tea-felt'},
  {category:'扑克',label:'牌面底材',group:'face',key:'poker',options:{paper:'暖宣纸','silk-paper':'绢纹宣纸'},initial:'paper'},
  {category:'麻将',label:'桌面',group:'table',key:'mahjong',options:felt,initial:'tea-felt'},
  {category:'麻将',label:'牌身底材',group:'face',key:'mahjong',options:{ivory:'象牙玉',celadon:'青瓷玉'},initial:'ivory'},
  {category:'五子棋',label:'棋盘',group:'board',key:'gomoku',options:boards,initial:'rosewood'},
  {category:'五子棋',label:'执子配色',group:'piece',key:'gomoku',options:{'obsidian-jade':'先手黑曜 · 后手白玉','jade-obsidian':'先手白玉 · 后手黑曜'},initial:'obsidian-jade'},
  {category:'象棋',label:'棋盘',group:'board',key:'xiangqi',options:boards,initial:'rosewood'},
  {category:'象棋',label:'玛瑙与墨玉',group:'piece',key:'xiangqi',options:{'agate-ink':'镜面抛光','agate-ink-satin':'柔光磨砂'},initial:'agate-ink'},
  {category:'象棋',label:'浮雕铭文',group:'ink',key:'xiangqi',options:{'gold-silver':'红鎏金 · 黑镶银','silver-gold':'红镶银 · 黑鎏金'},initial:'gold-silver'},
  {category:'跳棋',label:'棋盘',group:'board',key:'checkers',options:boards,initial:'rosewood'},
  {category:'跳棋',label:'琉璃珠配色',group:'piece',key:'checkers',options:{'glass-lotus':'琥珀 · 孔雀绿','glass-lake':'紫晶 · 湖蓝'},initial:'glass-lotus'},
  {category:'商城外观',label:'沉香木棋盘',group:'skins',key:'wood-board',options:boards,initial:'walnut'},
  {category:'商城外观',label:'云石棋盘',group:'skins',key:'marble-board',options:boards,initial:'marble'},
  {category:'商城外观',label:'竹影牌背',group:'skins',key:'back',options:backs,initial:'brocade'},
  {category:'商城外观',label:'至尊木纹牌背',group:'skins',key:'royal-back',options:backs,initial:'velvet'},
  {category:'商城外观',label:'青竹出牌特效',group:'skins',key:'play-effect',options:{jade:'温玉流光',gold:'鎏金流光'},initial:'jade'}
];
function base():Materials {
  const v:Materials={version:0,table:{},board:{},piece:{},ink:{},face:{},skins:{}};
  for(const s of materialSlots)v[s.group][s.key]=s.initial;
  return v;
}
function record(v:unknown):v is Record<string,unknown>{
  return v!==null&&typeof v==='object'&&!Array.isArray(v);
}
export async function readMaterials(tx:Transaction){
  const {rows:[r]}=await tx.query<{version:number;body:Materials}>('SELECT version,body FROM material_config WHERE id=1');
  const config=base();
  if(r){
    config.version=r.version;
    for(const s of materialSlots){
      const value=r.body[s.group]?.[s.key];
      if(typeof value==='string'&&Object.hasOwn(s.options,value))config[s.group][s.key]=value;
    }
  }
  return config;
}
export async function saveMaterials(tx:Transaction,input:unknown){
  const config=base();
  if(!record(input)||Object.keys(input).some(k=>!Object.hasOwn(config,k)))throw Error('材质配置格式无效');
  const version=input.version;
  if(typeof version!=='number'||!Number.isSafeInteger(version)||version<0||version>=2147483647)throw Error('材质版本无效');
  for(const slot of materialSlots){
    const group=input[slot.group];
    if(!record(group)||Object.keys(group).length!==Object.keys(config[slot.group]).length)throw Error('材质配置项不完整');
    const value=group[slot.key];
    if(typeof value!=='string'||!Object.hasOwn(slot.options,value))throw Error('请选择资源库中的材质');
    config[slot.group][slot.key]=value;
  }
  const {version:_,...body}=config;
  const result=version===0
    ?await tx.query('INSERT INTO material_config VALUES(1,1,$1) ON CONFLICT DO NOTHING RETURNING version',[JSON.stringify(body)])
    :await tx.query('UPDATE material_config SET version=version+1,body=$1 WHERE id=1 AND version=$2 RETURNING version',[JSON.stringify(body),version]);
  if(!result.rows.length)throw Error('材质已被更新，请刷新后再发布');
}
