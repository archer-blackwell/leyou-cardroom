import {Node,ResolutionPolicy,UITransform,Widget,view} from 'cc';

export function design(info:any){
  const ratio=(info.windowWidth||960)/(info.windowHeight||540);
  view.setDesignResolutionSize(960,Math.max(540,850/ratio),ResolutionPolicy.FIXED_HEIGHT);
}
export function safeRoot(root:Node){
  const box=root.addComponent(UITransform);box.setAnchorPoint(0,1);
  const widget=root.addComponent(Widget);
  widget.isAlignTop=widget.isAlignBottom=widget.isAlignLeft=widget.isAlignRight=true;
  widget.alignMode=Widget.AlignMode.ON_WINDOW_RESIZE;
  return widget;
}
export function fit(root:Node,info:any,capsule:any){
  const {width,height}=view.getVisibleSize(),scale=width/(info.windowWidth||width),bounds=info.safeArea;
  const edge=Math.max(8,(bounds?.left||0)*scale+4,(info.windowWidth-(bounds?.right||info.windowWidth))*scale+4,(width-1260)/2);
  const widget=root.getComponent(Widget)!;
  widget.left=widget.right=edge;widget.top=widget.bottom=0;widget.updateAlignment();
  return {width:width-2*edge,edge,height,scale,top:Math.max(10,(bounds?.top||0)*scale+5,(capsule?.bottom||0)*scale+5),
    bottom:Math.max(7,(info.windowHeight-(bounds?.bottom||info.windowHeight))*scale+3)};
}
