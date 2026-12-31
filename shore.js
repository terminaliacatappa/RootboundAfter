// Coastal planting, drawn once into the park's native 500 px background.
// NParks Flora & Fauna Web records 5242, 2431 and 1431.
window.plantShore = function plantShore(c) {
  // Batch individual pixels into one upload, including the tree beneath.
  const frame=c.getImageData(0,0,500,500), data=frame.data;
  const colors=new Map();
  let seed = 50723;
  const rand = n => ((seed = seed * 16807 % 2147483647) % n);
  const dot = (x,y,color,w=1,h=1) => {
    x=Math.round(x); y=Math.round(y);
    if (!colors.has(color)) colors.set(color,parseInt(color.slice(1),16));
    const rgb=colors.get(color);
    for(let j=Math.max(y,0);j<y+h&&j<500;j++) {
      for(let i=Math.max(x,0);i<x+w&&i<500;i++) {
        const k=4*(500*j+i);
        data[k]=rgb>>16;
        data[k+1]=(rgb>>8)&255;
        data[k+2]=rgb&255;
        data[k+3]=255;
      }
    }
  };
  function line(x,y,X,Y,color,w=1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(X-x),Math.abs(Y-y))));
    for(let i=0;i<=n;i++) dot(x+(X-x)*i/n,y+(Y-y)*i/n,color,w,w);
  }
  const ink='#0e3525';
  const greens = ['#092e24','#13452b','#22572c','#346631','#498433','#699936','#97b83e','#c3d45c','#e0e880'];
  // Pandanus tectorius. Banded trunk on prop roots, long folded leaf blades,
  // a single pendant multiple fruit made up of orange drupes.
  function pandan(x,y,s) {
    for(let i=0;i<24;i++) dot(x+rand(48)-29,y+rand(7)-4,'#163f29',10+rand(14));
    for(const dx of [-20,12,4,-12,22,-4]) {
      const X=x+dx*s,Y=y-rand(8),joint=X-dx*.28;
      for(const [d,col,width] of [[-2,ink,5],[-1,'#664638',3],[0,'#ae7544',1],[1,'#f3bd62',1]]) {
        line(x+d,y-31*s,joint+d,y-16*s,col,width);
        line(joint+d,y-16*s,X+d,Y,col,width);
      }
      dot(joint-1,y-15*s,'#56342b',4);
    }
    for(let i=0;i<38*s;i++) {
      const X=x-4+Math.floor(i/7),Y=y-18*s-i;
      dot(X,Y,ink,11); dot(X+2,Y,i%4?'#785239':'#3e3330',8);
      dot(X+7,Y,i%4?'#be8848':'#664535',2);
    }
    function blade(dx,dy,bow,w,light) {
      const length=Math.ceil((Math.abs(dx)+Math.abs(dy)+bow)*s*1.5);
      for(let j=0;j<=length;j++) {
        const t=j/length, X=x+4+s*dx*t, Y=y+s*(-52+dy*t-4*bow*t*(1-t));
        const angle=Math.atan2(dy+4*bow*(2*t-1),dx);
        const r=Math.max(0,Math.round(w*s*(1-t*t)));
        const b=Math.min(6,light+Math.floor(3*Math.sin(t*Math.PI))-(t<.2?1:0));
        for(let k=-r;k<=r;k++) {
          const f=dx<0?-k:k;
          const col=Math.abs(k)===r?ink:greens[Math.max(0,b+(f===1?2:f>0?1:-1))];
          dot(X-k*Math.sin(angle),Y+k*Math.cos(angle),col);
        }
        if(j%8===1&&r>1) dot(X-(r+1)*Math.sin(angle),Y+(r+1)*Math.cos(angle),greens[b]);
      }
    }
    for(const [dx,dy,b] of [[-34,-22,7],[17,-35,4],[-8,-35,2],[37,-18,9],[-43,5,14],[43,3,14],[-34,26,17],[37,26,20],[-24,32,15],[20,32,18]]) blade(dx,dy,b,3,rand(2)+1);
    const fx=x+16*s,fy=y-29*s;
    line(x+6,y-51*s,fx,fy,ink,3);
    for(let j=0;j<5;j++) for(let i=0;i<4;i++) {
      if((i===0||i===3)&&(j===0||j===4)) continue;
      const X=fx+i*3-6+j%2,Y=fy+j*3-6;
      dot(X-1,Y-1,'#442120',5,5); dot(X,Y,'#ae3319',3,3);
      dot(X,Y,j<3?'#f5901e':'#e55718',3,2);dot(X+1,Y,'#ffe05b');
    }
    for(const [dx,dy,b] of [[-40,16,17],[39,14,20],[-28,30,13],[31,22,17],[-13,28,7],[6,23,5]]) blade(dx,dy,b,3,rand(2)+2);
  }
  // Scaevola taccada. Clusters of broad, fleshy, obovate leaves.
  function lettuce(x,y,r) {
    const shoots=[];
    for(let j=0;j<r;j++) {
      const dx=rand(2*r)-r;
      shoots.push([x+dx,y-rand(r)-Math.sqrt(r*r-dx*dx)*.65]);
      line(x,y,x+dx,y-r*.7,'#0e3023',3);
    }
    shoots.sort((a,b)=>a[1]-b[1]);
    for(const [X,Y] of shoots) {
      for(let i=0;i<7;i++) {
        const a=i*.9+rand(4)*.13,dx=Math.cos(a),dy=Math.sin(a);
        const l=8+rand(7), light=Math.min(6,rand(3)+2+(dy<0?2:0));
        for(let k=0;k<=l;k+=.5) {
          const t=k/l,w=Math.round(l*.29*Math.sqrt(1-(2*t*t-1)**2));
          for(let h=-w;h<=w;h++) {
            const b=light+(h===0?1:h<0?0:-1)-(t<.4?1:0)+(t>.79?1:0);
            dot(X+k*dx-h*dy,Y+k*dy+h*dx,Math.abs(h)===w?ink:greens[b]);
          }
        }
      }
      if(rand(3)===0) {
        for(let i=0;i<5;i++) {
          const a=i*.69+.2;
          line(X,Y,X+4*Math.cos(a),Y+4*Math.sin(a),'#fffde2');
        }
        dot(X,Y,'#ffc954',2);
      } else if(rand(5)===0) {
        for(const d of [0,3]) {
          dot(X+d,Y+d/2,'#b8c785',3,3); dot(X+d,Y+d/2,'#fffde2',2,2);
        }
      }
    }
  }
  // Ipomoea pes-caprae. Separate runners rooting at nodes, deeply notched
  // leaves, and magenta throats set back from the pink corolla rim.
  function vine(x,y,dir,n) {
    const flowers=[];
    for(let i=0;i<n;i++) {
      const X=x+dir*(6+rand(5)),Y=y+rand(9)-4;
      line(x,y,X,Y,ink,2); line(x,y,X,Y,'#a1a43c');
      x=X; y=Y;
      const side=i%2?1:-1;
      const u=x+rand(7)-3,v=y+side*(3+rand(5));
      line(x,y,u,v,'#3c6e30',2);
      const tone=2+rand(3);
      for(let j=0;j<9;j++) {
        const w=[1,3,4,5,5,5,5,4,3][j];
        for(let h=-w;h<=w;h++) {
          if(j>5&&Math.abs(h)<j-5) continue;
          const edge=Math.abs(h)===w||j===8;
          dot(u+h+j*.3,v+side*j,edge?ink:greens[tone+(h===0||h===w-1?2:h<0?1:0)]);
        }
      }
      if(i%4===1||rand(8)===1) flowers.push([x,y-7]);
    }
    for(const [X,Y] of flowers) {
      line(X,Y,X-1,Y+6,'#893654',3);
      for(let j=-4;j<=4;j++) for(let h=-5;h<=5;h++) {
        const r=h*h+j*j*1.35;
        if(r>26) continue;
        dot(X+h,Y+j,r>19?'#ffb5d3':r<4?'#661546':r<10?'#bb297b':(h===0||Math.abs(h)===Math.abs(j))?'#ff99d1':'#f360b3');
      }
      dot(X,Y+1,'#ffe29e');
    }
  }

  lettuce(8,220,17);lettuce(487,233,21);
  vine(-9,279,1,4); vine(509,305,-1,3);
  lettuce(-3,344,16);lettuce(505,360,17);
  pandan(484,398,.78);
  lettuce(17,418,29); lettuce(489,445,32);
  lettuce(380,488,19); lettuce(426,480,33);
  pandan(53,465,1);
  lettuce(10,502,28); lettuce(482,510,42);
  vine(156,481,-1,12); vine(86,495,1,9);
  vine(431,503,-1,11); vine(510,255,-1,5);
  // Cascades of small heart-shaped foliage drape over the old stone.
  function cascade(x,y,w) {
    for(let a=0;a<w;a+=2) {
      let u=x+a;
      const length=rand(7)+2+Math.round(6*Math.sin(a*.24));
      for(let j=0;j<length;j++) {
        const v=y+j*2+rand(2);
        const b=Math.max(1,3+rand(3)-Math.floor(j/4));
        u+=rand(3)-1;
        dot(u-1,v,ink,5,4); dot(u,v+3,ink,3,2);
        dot(u,v,greens[b],3,3);dot(u+1,v+3,greens[b-1]);
        dot(u+1,v,greens[b+2],2);
      }
    }
  }
  cascade(0,97,48);cascade(71,103,17);cascade(104,106,23);
  cascade(92,428,13);cascade(126,446,14);
  c.putImageData(frame,0,0);
};
