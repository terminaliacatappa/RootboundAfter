export const bouts=[
  ['Pandan','Slip behind the blade sweep.',['pandan']],
  ['Pitcher','Sidestep the drain. A hit heals Pitcher.',['pitcher']],
  ['Nest fern','Move between the three spore paths.',['fern']],
  ['Mimosa','Step outside the thorn ring.',['mimosa']],
  ['Thorn & Blade','Dodge the ring and the sweep.',['mimosa','pandan']],
  ['Drain & Spore','Close the gap before the next volley.',['pitcher','fern']],
  ['All four','Watch for overlapping attacks.',['pandan','fern','pitcher','mimosa']]
];
export function warning(g,t){
  const progress=1-t.remainingTicks/t.totalTicks;
  const active=t.remainingTicks===0;
  if(active&&t.shape==='fan')return;
  g.save();
  g.translate(t.originX,t.originY);
  const ink=active?'#ff4627':'#b91e36';
  g.fillStyle=ink;
  g.lineCap='round';
  if(t.shape==='strike'||t.shape==='fan'){
    const width=t.width??2*t.projectileRadius;
    for(const ray of t.rays??[t]){
      g.beginPath();g.moveTo(0,0);g.lineTo(ray.dirX*t.range,ray.dirY*t.range);
      g.globalAlpha=.85;g.lineWidth=width+3;g.strokeStyle='#ffe7a5';g.stroke();
      g.globalAlpha=.85;g.lineWidth=width;g.strokeStyle=ink;g.stroke();
      g.strokeStyle='#fff8cb';g.lineWidth=2;
      g.setLineDash([4,5]);g.lineDashOffset=-progress*36;g.stroke();g.setLineDash([]);
    }
  }else{
    g.beginPath();
    if(t.shape==='circle')g.arc(t.targetX-t.originX,t.targetY-t.originY,t.radius,0,2*Math.PI);
    else {g.moveTo(0,0);g.arc(0,0,t.range,t.startAngle,t.endAngle);g.closePath()}
    g.globalAlpha=.38+.44*progress;g.fill();g.globalAlpha=1;
    g.strokeStyle='#832234';g.lineWidth=4;g.stroke();g.strokeStyle='#ffefbe';g.lineWidth=2;g.stroke();
  }
  g.restore();
}

export function burst(g,event,age){
  const healing=event.type==='heal';
  g.save();g.translate(event.x,event.y);
  if(!healing&&age<14){
    g.fillStyle='#ffe58c';
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4+.25;
      const radius=9+age*1.8;
      g.fillRect(Math.round(radius*Math.cos(angle)),Math.round(radius*Math.sin(angle))-10,4,4);
    }
  }
  g.font='bold 18px monospace';g.lineWidth=3;g.strokeStyle='#401e20';
  g.fillStyle=healing?'#8affaf':event.targetId==='hero'?'#ff9280':'#fff2a1';
  const label=(healing?'+':'-')+event.amount;
  g.strokeText(label,-10,-49-age);g.fillText(label,-10,-49-age);
  g.restore();
}
