// Convert the seeded footprints and encounters into local room coordinates.
// Moving a room moves its content and both ends of every connecting path.
export const routeVersion = 'serapong-12b.1';
const depth={trailhead:1200,yard:800,shelter:800,bunker:400,pump:400,secret:400,lookout:0,basin:0};
const names={yard:'Van trail',shelter:'Canopy walk',bunker:'Ridge path',pump:'Drainage walk',
  secret:'Vine gap',basin:'Spillway track',lookout:'Harbour rise'};
const nearest=(rooms,p)=>rooms.reduce((a,b)=>Math.hypot(p.x-a.x,p.y-a.y)<Math.hypot(p.x-b.x,p.y-b.y)?a:b);
const point=([x,y])=>({x,y});

export function composeRoute(layout){
  const modules=new Map(layout.rooms.map(room=>[room.id,{room,contents:[]}]));
  const add=(object,id=nearest(layout.rooms,object).id)=>{
    const m=modules.get(id);
    m.contents.push({object,x:object.x-m.room.x,y:object.y-m.room.y});
  };
  for(const entry of [...layout.nodes,...layout.hazards,...layout.sites,...layout.breakables])
    add(entry,entry.room);
  for(const group of layout.encounters)for(const foe of group.enemies)add(foe,group.id);
  for(const b of layout.exits)add(b,b.id);
  add(layout.cache,'basin');add(layout.spawn,'trailhead');add(layout.rescue,'trailhead');

  const links=layout.halls.map(h=>({
    from:nearest(layout.rooms,point(h.points[0])).id,
    to:nearest(layout.rooms,point(h.points.at(-1))).id,
    bend:h.bend,width:h.width
  }));
  for(const [id,{room,contents}] of modules){
    const dy=depth[id];
    if(!Number.isFinite(dy))throw Error('Missing room placement: '+id);
    room.y+=dy;room.top+=dy;room.bottom+=dy;
    for(const lobe of room.lobes)lobe.y+=dy;
    for(const {object,x,y} of contents){object.x=room.x+x; object.y=room.y+y;}
  }
  const warp=y=>y+400*([420,780,1120].reduce((n,start,i)=>n+
    Math.min(1,Math.max(0,(y-start)/[360,340,260][i])),0));
  layout.road=layout.road.map(([x,y])=>[x,warp(y)]);
  layout.halls=links.map(({from,to,bend,width})=>{
    const a=modules.get(from).room,b=modules.get(to).room;
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
    const long=Math.abs(dy)>500;
    const offset=long?Math.sign(bend||dx||1)*(54+Math.abs(bend)*.55):bend;
    const at=(t,d)=>[a.x+t*dx-dy*d/length,a.y+t*dy+dx*d/length];
    const points=[at(0,0),at(.33,offset),at(.66,-offset*.55),at(1,0)];
    const id=from+'-'+to;
    if(long){
      const [x,y]=points[1];
      layout.nodes.push({id:'find-'+id,x,y,material:to==='pump'||to==='lookout'?'shell':'fibre',weight:1,quantity:1});
      if(to==='pump'||to==='bunker'){
        const [x,y]=points[2];
        layout.breakables.push({id:'crate-'+id,x,y,kind:'crate',radius:12,hp:1,maxHp:1,broken:false,collected:false});
      }
    }
    return {id,from,to,name:from==='yard'&&to==='shelter'?'Crossing':names[to],
      points,width:long?86:width,x:a.x+dx/2,y:a.y+dy/2,w:Math.abs(dx),h:Math.abs(dy),bend:offset};
  });
}

export function trailName(layout,p){
  let best=Infinity,label='Old Footpath';
  for(const hall of layout.halls)for(let i=1;i<hall.points.length;i++){
    const [x,y]=hall.points[i-1],[u,v]=hall.points[i];
    const dx=u-x,dy=v-y;
    const t=Math.min(1,Math.max(0,((p.x-x)*dx+(p.y-y)*dy)/(dx*dx+dy*dy)));
    const d=Math.hypot(x+dx*t-p.x,y+dy*t-p.y);
    if(d<best&&d<hall.width/2+12){best=d;label=hall.name;}
  }
  return label;
}
