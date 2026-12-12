type FinishMap=Record<string,string>;
interface Materials {version:number;table:FinishMap;face:FinishMap;skins:FinishMap}
let current:Materials|undefined;

// State snapshots replace the complete published palette, including after reconnect.
export function applyMaterials(value?:Materials){current=value;}
export function materialRevision(){return current?.version??0;}
export function tableCloth(tile:boolean){
  return current?.table?.[tile?'mahjong':'poker']==='ink-felt'?'table-ink':'table-tea';
}
export function cardBase(tile:boolean){
  return tile?(current?.face?.mahjong==='celadon'?'celadon':'ivory'):
    (current?.face?.poker==='silk-paper'?'silk-paper':'paper');
}
export function cardBack(sku?:string|boolean){
  if(sku!==true&&sku!=='back'&&sku!=='royal-back')return 'default';
  const back=sku===true?'back':sku,material=current?.skins?.[back];
  return material==='velvet'||material==='brocade'?material:back==='royal-back'?'velvet':'brocade';
}
export function playFinish(sku?:string){
  return sku==='play-effect'?(current?.skins?.[sku]==='gold'?'gold':'jade'):'';
}
export function showroomBoard(sku:string){
  const name=current?.skins?.[sku]??(sku==='wood-board'?'walnut':'marble');
  return name==='rosewood'?'hongmu':name==='marble'?'marble':'walnut';
}
