import {design} from './Landscape';
import { _decorator, Canvas, Component, director, Director, Label, Layers, Node, Sprite, UITransform, view } from 'cc';
import { Surface, green, paper } from './Surface';
import { platform } from './Host';

@_decorator.ccclass('TeaPreload')
class TeaPreload extends Component {
  private track?:Node;
  private width=1;
  private target=0;
  private progress=0;
  private switching=false;
  private ready=false;
  start(){
    const host=platform().api;
    design(host.getWindowInfo?.()||{});
    const {width:w,height:h}=view.getVisibleSize(),root=new Node('开席');
    this.node.addChild(root);root.setPosition(-w/2,h/2);
    const u=new Surface(root);
    u.box('宣纸',0,0,w,h,paper,'',0);
    const backdrop=u.box('远山',0,0,w,h,paper,'',0);
    const picture=new Node('茶亭');picture.layer=Layers.Enum.UI_2D;backdrop.addChild(picture);
    const image=picture.addComponent(Sprite);image.sizeMode=Sprite.SizeMode.CUSTOM;
    Surface.art('landing').then(f=>{if(picture.isValid){image.spriteFrame=f;const scale=Math.max(w/f.rect.width,h/f.rect.height);picture.getComponent(UITransform)!.setContentSize(scale*f.rect.width,scale*f.rect.height);}}).catch(()=>{});
    const brand=u.label('乐悠棋牌室',w*.31,h*.21,w*.38,w*.08,30);
    Surface.art('wordmark').then(()=>{
      if(!brand.isValid)return;
      u.image('wordmark',w*.31,h*.21,w*.38,w*.38/6.15);
      brand.getComponent(Label)!.enabled=false;
    }).catch(()=>{});
    this.width=w*.64;u.box('进度',w*.18,h*.88,this.width,5,'#DFD2B7','',2);
    this.track=u.box('准备中',w*.18,h*.88,this.width,5,green,'',2);
    this.track.setScale(0,1,1);this.track.setPosition(w*.18,-h*.88-2.5);
    let art=0,scene=0;
    const progress=()=>{this.target=(art+scene)/2;};
    const preload=()=>Promise.all([
      u.prepare(n=>{art=n;progress();}),
      new Promise<void>((ok,fail)=>director.preloadScene('Table',(n,total)=>{scene=n/Math.max(1,total);progress();},e=>{if(e)fail(e);else ok();}))
    ]).then(()=>{this.target=1;this.ready=true;}).catch(()=>{
      const retry=u.button('画面还没准备好，点击重试',24,h*.79,w-48,48,()=>{retry.destroy();preload();});
    });
    preload();
  }
  update(dt:number){
    if(!this.track||this.switching)return;
    this.progress=Math.min(this.target,this.progress+Math.max(.005,dt*2.7));
    this.track.setScale(this.progress,1,1);
    this.track.setPosition(view.getVisibleSize().width*.18+this.width*this.progress/2,this.track.position.y);
    if(this.ready&&this.progress>=1){this.switching=true;director.loadScene('Table');}
  }
}
director.on(Director.EVENT_AFTER_SCENE_LAUNCH,()=>{
  const scene=director.getScene();
  if(scene?.name==='Preload')scene.getComponentInChildren(Canvas)?.node.addComponent(TeaPreload);
});
