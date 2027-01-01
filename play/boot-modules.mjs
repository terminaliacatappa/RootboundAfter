/**
 * Rootbound After — RA-04B playable module bootstrap.
 *
 * Single runtime ES-module entry for the playable browser game.
 * play/game.js loads this file with one awaited dynamic import after the
 * editor preview early-return and before normal camp creation.
 *
 * Approved production modules are imported directly from their existing
 * review/ directories. Test files, test helpers, private documentation and
 * development fixtures are not imported.
 *
 * Runtime interface
 * -----------------
 * Namespace exports (each value is the production module namespace):
 *
 *   recovery            RA-01  { recoveryMode }
 *   focus               RA-02  { FOCUS_MIN, FOCUS_MAX, nextFocus }
 *   settlement          RA-03C { MATERIALS, RECEIPT_LIMIT, settleResult }
 *   checkpoint          RA-03D { MATERIALS, MAX_PARTY, FIRST_ENEMY_SLOT,
 *                                FOCUS_MAX, MAX_TURNS_PER_COMBATANT,
 *                                validateCheckpoint }
 *   enemies             RA-03D { ENEMIES }
 *   combat              RA-03E { SKILL_COST, GUARD_HEAL, BALM_HEAL,
 *                                REGROW_HEAL, createBattleCheckpoint,
 *                                chooseEnemyIntent, resolveAction }
 *   storage             RA-03F { SAVE_KEY, WRITER_LOCK, READ_STATUSES,
 *                                canonicalSave, savesEqual, revisionOf,
 *                                isCampStructure, createSaveStore }
 *   recoveryController  RA-03F { createRecoveryController }
 *
 *   runtimeModules      Frozen object holding the eight namespaces above.
 *
 * Importing this entry evaluates the dependency graph only. It does not
 * instantiate the save store or recovery controller, acquire Web Locks,
 * read or write camp storage, migrate saves, or activate combat.
 */

import * as recovery from '../review/ra-01/recovery.mjs';
import * as focus from '../review/ra-02/focus.mjs';
import * as settlement from '../review/ra-03c/settlement.mjs';
import * as checkpoint from '../review/ra-03d/checkpoint.mjs';
import * as enemies from '../review/ra-03d/enemies.mjs';
import * as combat from '../review/ra-03e/combat.mjs';
import * as storage from '../review/ra-03f/storage.mjs';
import * as recoveryController from '../review/ra-03f/recovery-controller.mjs';

export {
  recovery,
  focus,
  settlement,
  checkpoint,
  enemies,
  combat,
  storage,
  recoveryController,
};

export const runtimeModules = Object.freeze({
  recovery,
  focus,
  settlement,
  checkpoint,
  enemies,
  combat,
  storage,
  recoveryController,
});
