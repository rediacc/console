/**
 * The switch of Rediacc AI (the AI that Rediacc provides and meters in credits), one per server: the var
 * `REDIACC_AI` of its account Worker config. The credit ledger reads it before every reservation, so nothing is
 * called and no credit moves while it is off. Only the exact value `on` is on: a missing, empty or misspelled one is
 * off. Root's pause (`ai_credit_control`) stays beside it as the emergency stop; either one stops every call.
 *
 * `.ci/config/rediacc-ai.json` says what the production configs carry, and rediacc_ci.deploy.proxy_configs refuses
 * `on` there until that file says that the contracts with the model companies are in place.
 */
export function rediaccAiOn(value: unknown): boolean {
  return value === 'on';
}
