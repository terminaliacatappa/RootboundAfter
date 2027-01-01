// Rootbound After - RA-04E camp economy commands.
// Each command writes only through the approved commitCampChange() path.
// No localStorage, no independent save, no expedition replacement.

import {
  applyCampCommand,
  createInitialCamp,
  previewCampCommand,
} from './camp.mjs';

function helperReply(controller, status, reason) {
  const state = controller.getState();
  return {
    status,
    reason,
    mode: state.mode,
    generation: state.generation,
    save: state.save,
    events: [],
    intent: null,
    paused: state.paused === true,
    halted: state.halted === true,
    writer: state.writer ?? null,
    rev: state.rev,
    read: state.read ?? null,
  };
}

function resolveNow(input, fallbackNow) {
  if (typeof input?.now === 'number') return input.now;
  if (typeof input?.now === 'function') return input.now();
  if (typeof fallbackNow === 'function') return fallbackNow();
  if (typeof fallbackNow === 'number') return fallbackNow;
  return Date.now();
}

/**
 * Run one ordinary camp command through commitCampChange.
 * Requires the rendered generation and revision. Invalid rules are rejected
 * before a write. Unchanged bird commands skip the write, matching camp.js
 * meetBird / recruitBird when nothing changes.
 */
export async function commitCampCommand(controller, command, input = {}, { now } = {}) {
  if (!controller || typeof controller.commitCampChange !== 'function') {
    throw new TypeError('controller is required');
  }

  const rendered = {
    generation: input.generation,
    rev: input.rev,
  };

  // Missing or stale generation/revision stay on the controller replies.
  if (input.generation === undefined || input.rev === undefined) {
    return controller.commitCampChange({ ...rendered, mutate() {} });
  }

  const state = controller.getState();
  if (input.generation !== state.generation || input.rev !== state.rev
    || state.paused || state.halted || (!state.save && state.status !== 'missing')) {
    return controller.commitCampChange({
      ...rendered,
      mutate(draft) {
        applyCampCommand(draft, command, { now: resolveNow(input, now) });
      },
    });
  }

  const options = { now: resolveNow(input, now) };
  const missing = state.status === 'missing' || state.read?.status === 'missing' || state.save == null;
  const base = missing ? createInitialCamp() : state.save;
  const preview = previewCampCommand(base, command, options);
  if (!preview.ok) return helperReply(controller, 'rejected', preview.reason);
  if (command.type === 'meetBird' && base.birdForm) {
    return helperReply(controller, 'ok', 'bird-already-met');
  }
  if (command.type === 'recruitBird' && base.units?.visitor) {
    return helperReply(controller, 'ok', 'bird-already-recruited');
  }

  return controller.commitCampChange({
    generation: rendered.generation,
    rev: rendered.rev,
    mutate(draft) {
      const applied = applyCampCommand(draft, command, options);
      if (!applied.ok) {
        const error = new Error(applied.reason);
        error.campReason = applied.reason;
        throw error;
      }
    },
  });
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
