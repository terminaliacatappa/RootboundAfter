// Rootbound After - RA-02 individual Focus calculation.
// Pure, dependency-free. Computes one character's next Focus value only.

export const FOCUS_MIN = 0;
export const FOCUS_MAX = 5;
const SKILL_COST_MIN = 1;
const SKILL_COST_MAX = 3;

function isStrictInteger(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function nextFocus(current, action, cost = 0) {
  if (!isStrictInteger(current) || current < FOCUS_MIN || current > FOCUS_MAX) {
    throw new RangeError('Invalid current Focus');
  }
  if (!isStrictInteger(cost)) {
    throw new RangeError('Invalid Focus cost');
  }

  if (action === 'strike' || action === 'guard') {
    if (cost !== 0) throw new RangeError(`${action} must have a cost of 0`);
    return Math.min(current + 1, FOCUS_MAX);
  }
  if (action === 'item') {
    if (cost !== 0) throw new RangeError('item must have a cost of 0');
    return current;
  }
  if (action === 'skill') {
    if (cost < SKILL_COST_MIN || cost > SKILL_COST_MAX) {
      throw new RangeError(`Skill cost must be ${SKILL_COST_MIN}-${SKILL_COST_MAX}: ${cost}`);
    }
    if (cost > current) {
      throw new RangeError(`Insufficient Focus: need ${cost}, have ${current}`);
    }
    return current - cost;
  }
  throw new RangeError('Unknown action');
}
