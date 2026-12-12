Page({
  data:{busy:false,preview:'',notice:''},
  onLoad(){this.request=wx.getEnterOptionsSync()?.referrerInfo?.extraData?.request;},
  async choose(event){
    const path=event.detail.avatarUrl;if(!path||this.data.busy)return;
    this.setData({busy:true,preview:path,notice:''});
    try{
      const canvas=await new Promise(resolve=>wx.createSelectorQuery().select('#portrait').node(r=>resolve(r.node)).exec());
      const image=canvas.createImage();
      await new Promise((ok,fail)=>{image.onload=ok;image.onerror=fail;image.src=path;});
      if(image.width!==image.height)throw Error();
      canvas.width=canvas.height=144;canvas.getContext('2d').drawImage(image,0,0,144,144);
      const jpeg=canvas.toDataURL('image/jpeg',.75).split(',')[1];
      await new Promise((ok,fail)=>wx.navigateBackMiniProgram({extraData:{request:this.request,jpeg},success:ok,fail}));
    }catch{this.setData({notice:'请从乐悠棋牌室打开头像选择，再试一次'});}
    finally{this.setData({busy:false});}
  }
});