// Keep software skinning and triangle rasterization off the input thread.
importScripts('../model.js');
let rig,surface;
self.onmessage=({data})=>{
 if(data.buffer){
   surface=new OffscreenCanvas(120,120);
   rig=Freddie(surface,data.buffer);
   rig.update(data.design);
   data=data.initial;
 }
 rig.draw(data);
 const bitmap=surface.transferToImageBitmap();
 self.postMessage({bitmap,pose:rig.pose},[bitmap]);
};
