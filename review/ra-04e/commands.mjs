// Rootbound After - RA-04E camp economy commands.
// Each command writes only through the approved commitCampChange() path.
// No localStorage, no independent save, no expedition replacement.

import { applyCampCommand } from './camp.mjs';

// Evaluate against the controller's actual draft after writer and revision checks.
// A synchronous throw aborts the draft before persistence. Translate only our
// own rule failures and idempotent bird requests, preserving controller errors.
export async function commitCampCommand(controller, command, input = {}, { now = Date.now } = {}) {
  let skipped;
  const result = await controller.commitCampChange({
    generation: input.generation,
    rev: input.rev,
    mutate(draft) {
      const applied = applyCampCommand(draft, command, { now });
      if (!applied.ok || applied.unchanged) {
        skipped = applied.ok
          ? { status: 'ok', reason: command.type === 'meetBird' ? 'bird-already-met' : 'bird-already-recruited' }
          : { status: 'rejected', reason: applied.reason };
        throw new Error(skipped.reason);
      }
    },
  });
  return skipped && result.status === 'invalid' && result.reason === 'mutation-threw'
    ? { ...result, ...skipped } : result;
}

export function createCampCommands({ now } = {}) {
  const clock = typeof now === 'function' ? now : Date.now;
  const run = (controller, command, input) => commitCampCommand(controller, command, input, { now: clock });
  return {
    buildHousing(controller, input = {}) {
      return run(controller, { type: 'build', key: input.key }, input);
    },
    inviteResident(controller, input = {}) {
      return run(controller, { type: 'invite', id: input.id }, input);
    },
    togglePartyMember(controller, input = {}) {
      return run(controller, { type: 'party', id: input.id }, input);
    },
    trainResident(controller, input = {}) {
      return run(controller, { type: 'train', id: input.id }, input);
    },
    assignJob(controller, input = {}) {
      return run(controller, { type: 'job', id: input.id, resource: input.resource }, input);
    },
    collectJob(controller, input = {}) {
      return run(controller, { type: 'collect', id: input.id }, input);
    },
    collectAllJobs(controller, input = {}) {
      return run(controller, { type: 'collectall' }, input);
    },
    craftItem(controller, input = {}) {
      return run(controller, { type: 'craft', id: input.id, item: input.item }, input);
    },
    meetBird(controller, input = {}) {
      return run(controller, { type: 'meetBird', plumage: input.plumage }, input);
    },
    recruitBird(controller, input = {}) {
      return run(controller, { type: 'recruitBird', name: input.name }, input);
    },
  };
}

export function campCommandInput(controller, extra = {}) {
  const state = controller.getState();
  return {
    generation: state.generation,
    rev: state.rev,
    ...extra,
  };
}
