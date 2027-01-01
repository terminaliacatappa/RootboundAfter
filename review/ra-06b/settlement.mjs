// Read only the durable evidence of progress. Unequipping an item or taking a
// resident out on the trail should never make the settlement shrink.
export function settlementDetails(save){
  const units=Object.entries(save?.units??{});
  const residents=units.filter(([id])=>id!=='hero').length;
  const items=new Set(units.flatMap(([,u])=>u?.items??[]));
  const equipment=['claw','bark','vest','charm'].some(id=>items.has(id));
  const textiles=['scarf','flower','bandana'].some(id=>items.has(id));
  return {
    garden:Number(residents>=1)+Number(residents>=3)+Number(residents>=6),
    workshop:Number(equipment)+2*Number(textiles)
  };
}
