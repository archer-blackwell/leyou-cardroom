import {data,el,field,form,permitted,sensitive,submit} from './ui.js';

const samples=['tea-felt','ink-felt','rosewood','walnut','marble','obsidian-jade','jade-obsidian','agate-ink','agate-ink-satin',
  'gold-silver','silver-gold','glass-lotus','glass-lake','paper','silk-paper','ivory','celadon','brocade','velvet','jade','gold'];
function sample(row,control){
  const image=el('span','','skin-sample');image.setAttribute('aria-hidden','true');row.prepend(image);
  const show=()=>{
    const i=samples.indexOf(control.value);
    image.hidden=i<0;
    if(i>=0)image.style.backgroundPosition=(-i%3*81)+'px '+(-Math.floor(i/3)*51)+'px';
  };
  control.addEventListener('change',show);show();
}
export async function materials(root,name,go){
  const {config,slots}=await data('materials'),f=form(root,'skin-editor');
  const head=el('div','','skin-toolbar');
  const status=el('span',config.version?'已发布版本 '+config.version:'当前为默认材质','pill');
  head.append(el('h3','对局材质'),status);f.append(head);
  const list=el('div','','skin-families');f.append(list);
  const families=new Map(),fields=[];
  for(const slot of slots){
    let card=families.get(slot.category);
    if(!card){
      card=el('fieldset','','skin-family');card.append(el('legend',slot.category));
      list.append(card);families.set(slot.category,card);
    }
    const row=el('div','','skin-item');card.append(row);
    const control=field(row,slot.label,slot.group+'.'+slot.key,slot.options,config[slot.group][slot.key]);
    sample(row,control);
    fields.push({slot,control});
  }
  if(!permitted('saveMaterials')){
    for(const {control} of fields)control.disabled=true;
    return;
  }
  const commit=submit(f,'发布材质',async()=>{
    const next=structuredClone(config);
    for(const {slot,control} of fields)next[slot.group][slot.key]=control.value;
    if(await sensitive('saveMaterials',{config:next},'发布对局材质','更新将同步到已开局的牌桌。已装备的商城外观按新的材质映射显示。'))await go(name);
  });
  commit.disabled=true;
  f.onchange=()=>{commit.disabled=fields.every(({slot,control})=>config[slot.group][slot.key]===control.value);};
  head.append(commit);
}
