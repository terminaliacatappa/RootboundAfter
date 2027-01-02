import {W,H} from './world.mjs';

// Retain the seeded paint instructions, not a world-sized backing canvas.
// A one-tile apron loads progressively while the visible tiles stay pinned.
const SIDE=192;
const tile=v=>Math.floor(v/SIDE);
const key=(x,y)=>y*100+x;
export function createScenery(){
  const commands=new Map(), cache=new Map();
  let loaded=0,evicted=0;
  const painter={
    fillStyle:'',
    fillRect(x,y,w,h){
      for(let j=tile(y);j<=tile(y+h-1);j++)for(let i=tile(x);i<=tile(x+w-1);i++){
        const k=key(i,j);
        if(!commands.has(k))commands.set(k,[]);
        commands.get(k).push(this.fillStyle,x-i*SIDE,y-j*SIDE,w,h);
      }
    }
  };
  function load(i,j,render){
    const k=key(i,j);
    const canvas=document.createElement('canvas');
    canvas.width=Math.min(SIDE,W-i*SIDE);canvas.height=Math.min(SIDE,H-j*SIDE);
    const ctx=canvas.getContext('2d',{alpha:false});
    render(ctx,i*SIDE,j*SIDE,canvas.width,canvas.height);
    const list=commands.get(k)||[];
    for(let n=0;n<list.length;n+=5){
      ctx.fillStyle=list[n];ctx.fillRect(list[n+1],list[n+2],list[n+3],list[n+4]);
    }
    cache.set(k,canvas);
    loaded++;
    return canvas;
  }
  function finish(render,items){
    const index=new Map();
    for(const item of items){
      const left=item.x-item.tile.width/2,top=item.y-item.foot;
      for(let j=tile(top);j<=tile(top+item.tile.height);j++)
        for(let i=tile(left);i<=tile(left+item.tile.width);i++){
          const k=key(i,j);
          if(!index.has(k))index.set(k,[]);
          index.get(k).push(item);
        }
    }
    return {
      stats:()=>({loaded,evicted,resident:cache.size,total:Math.ceil(W/SIDE)*Math.ceil(H/SIDE)}),
      draw(g,x,y,w,h){
        const a=tile(x),b=tile(y),c=tile(x+w-1),d=tile(y+h-1);
        const visible=new Set();
        for(let j=b;j<=d;j++)for(let i=a;i<=c;i++){
          const k=key(i,j);
          const canvas=cache.get(k)||load(i,j,render);
          g.drawImage(canvas,i*SIDE-x,j*SIDE-y);
          for(const item of index.get(k)||[])visible.add(item);
        }
        for(const [k,canvas] of cache){
          const i=k%100,j=Math.floor(k/100);
          if(i<a-1||i>c+1||j<b-1||j>d+1){
            canvas.width=canvas.height=0;cache.delete(k);evicted++;
          }
        }
        // Closest edge first. Newly exposed terrain has a full tile of lead time.
        let next,dist=Infinity;
        for(let j=Math.max(0,b-1);j<=d+1&&j*SIDE<H;j++)
          for(let i=Math.max(0,a-1);i<=c+1&&i*SIDE<W;i++){
            if(cache.has(key(i,j)))continue;
            const gap=Math.max(0,x-(i+1)*SIDE,i*SIDE-x-w,y-(j+1)*SIDE,j*SIDE-y-h);
            if(gap<dist){next=[i,j];dist=gap;}
          }
        if(next)load(...next,render);
        return [...visible].sort((a,b)=>a.y-b.y);
      }
    };
  }
  return {painter,finish};
}
