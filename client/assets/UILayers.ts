import { Layers, Node, NodePool, Tween, UIOpacity, UITransform } from 'cc';

export class UILayers {
  private groups=new Map<string,{node:Node;key:string}>();
  private visible=new Set<string>();
  private effects=new NodePool();
  private fxNodes=new WeakSet<Node>();
  private cards=new NodePool();
  private cardSet=new WeakSet<Node>();
  readonly screen:Node;
  constructor(screen:Node){this.screen=screen;}
  begin(){this.visible.clear();}
  get(name:string){return this.groups.get(name)?.node;}
  section(name:string,key:string,draw:(n:Node)=>void){
    let group=this.groups.get(name);
    if(!group){
      const node=new Node(name);node.layer=Layers.Enum.UI_2D;this.screen.addChild(node);node.addComponent(UITransform);
      group={node,key:'\u0000'};this.groups.set(name,group);
    }
    this.visible.add(name);group.node.setSiblingIndex(this.visible.size-1);
    if(group.key!==key){Tween.stopAllByTarget(group.node);group.node.setPosition(0,0);this.clear(group.node);draw(group.node);group.key=key;}
    return group.node;
  }
  end(){
    for(const [name,g] of Array.from(this.groups.entries()))if(!this.visible.has(name)){
      this.clear(g.node);g.node.removeFromParent();g.node.destroy();this.groups.delete(name);
    }
  }
  acquire(factory:()=>Node){
    const card=this.cards.get()||factory();this.cardSet.add(card);
    card.setScale(1,1,1);card.angle=0;return card;
  }
  acquireEffect(factory:()=>Node){const node=this.effects.get()||factory();this.fxNodes.add(node);node.setScale(1,1,1);return node;}
  releaseEffect(node:Node){this.effects.put(node);}
  private clear(root:Node){
    for(const node of root.children.slice()){
      Tween.stopAllByTarget(node);
      if(this.fxNodes.has(node)){this.releaseEffect(node);continue;}
      if(this.cardSet.has(node)){
        for(const event of [Node.EventType.TOUCH_START,Node.EventType.TOUCH_MOVE,Node.EventType.TOUCH_END,Node.EventType.TOUCH_CANCEL])node.off(event);
        const alpha=node.getComponent(UIOpacity);if(alpha){Tween.stopAllByTarget(alpha);alpha.opacity=255;}
        this.cards.put(node);
      }else{
        this.clear(node);node.removeFromParent();node.destroy();
      }
    }
  }
  dispose(){this.clear(this.screen);this.cards.clear();this.effects.clear();this.groups.clear();}
}
