// Input latching. One press yields one attack, dodge or skill edge.
export function createControls() {
  const keys = new Set();
  let pointer = null, u = 0, v = 0;
  let attackHeld = false, attackPressed = false, dodgePressed = false, skillPressed = false;
  let switchToId = null;
  return {
    keys,
    get pointer() { return pointer; },
    get move() { return {u, v}; },
    setPointer(p) { pointer = p; if (!p) { u = v = 0; } },
    setStick(nu, nv) { u = nu; v = nv; },
    keyDown(code) { keys.add(code); },
    keyUp(code) {
      keys.delete(code);
      if (code === 'Space') attackHeld = false;
    },
    pressAttack() { if (!attackHeld) attackPressed = true; attackHeld = true; },
    releaseAttack() { attackHeld = false; },
    pressDodge() { dodgePressed = true; },
    pressSkill() { skillPressed = true; },
    queueSwitch(id) { switchToId = id; },
    consume() {
      const out = {attackPressed, attackHeld, dodgePressed, skillPressed, switchToId, u, v, pointer: !!pointer, keys};
      attackPressed = false; dodgePressed = false; skillPressed = false; switchToId = null;
      return out;
    },
    reset() {
      keys.clear(); pointer = null; u = v = 0;
      attackHeld = false; attackPressed = false; dodgePressed = false; skillPressed = false; switchToId = null;
    },
  };
}
