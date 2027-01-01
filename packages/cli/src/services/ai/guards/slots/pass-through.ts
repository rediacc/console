/**
 * The pass-through every pipeline slot starts as (GR1 of PLAN-sma-security-first): it stops no
 * call and leaves every result as it is. A box that builds a slot's guard replaces the slot's import
 * in ../registry.ts with its own module.
 */

import type { GuardModule } from '../pipeline.js';
import type { PluggableGuardSlot } from '../registry.js';

/** A module for `slot` that passes every call. */
export function passThrough(slot: PluggableGuardSlot): GuardModule {
  return { slot, check: () => null };
}
