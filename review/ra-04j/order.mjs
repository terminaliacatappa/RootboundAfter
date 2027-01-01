// Presentation-only turn preview. Reads committed nextAt values.
// Does not advance the authoritative queue.

export function previewOrder(combatants, count = 7) {
  const list = (combatants ?? [])
    .filter((unit) => unit && unit.hp > 0)
    .map((unit) => ({ unit, t: unit.nextAt }));
  const queue = [];
  while (list.length && queue.length < count) {
    list.sort((a, b) => a.t - b.t || b.unit.speed - a.unit.speed || a.unit.slot - b.unit.slot);
    queue.push(list[0].unit);
    list[0].t += 100 / list[0].unit.speed;
  }
  return queue;
}
