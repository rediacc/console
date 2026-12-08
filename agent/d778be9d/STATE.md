## SESSION d778be9d 2026-12-08T09:39:27Z

# STATE d778be9d (2026-12-08 09:4xZ)

## Operator rulings today
- Every live target allowed (ASKED:2026-12-08T05:52Z). Bench allowlist expiry 3 days (b6dd1fb7ba).
- Bitwarden, no upgrade (#d6b67df3): projects pr-safe / release (old ci-shared) / admin (old enterprise + 7 rotation keys); accounts ci-pr / release (old mc-migrate) / admin (old rotation-admin); token files bws-ci-pr-token, bws-release-token, bws-admin-token; CI secrets BWS_CI_PR_TOKEN, BWS_RELEASE_TOKEN (release also runs locally, GitLab later). Never move enterprise into release. Today mc-migrate (GitHub CI token) reads enterprise.
- GPU: code prep yes, 15-min native GPU access check yes with a 25 GB datastore cap, no Gemma trial now; revisit the 20-min ai:check cap and the release check after the docs gain user "how" questions (#cf8efbcc). Host is native Linux + RTX 3060 (plans corrected f5637c1ca3).
- SF1 done by the session with operator consent: rediacc-ci-cd app now covers rediacc/ai-lab; ai-lab main seeded (331be18298).

## Delegated
- a5e8e2171b659c74c #db46d873: repo side of the Bitwarden reorg; then the lead runs its vault steps in order. W8 held on it (#c4c61369).
- acbdc8402c86241c5 #46d999bd: native GPU access check (W1) on this host, 25 GB datastore.
- aab68a00b82ac9ce3 #07d43781: resolve lease 1051 (gc --slim) conflict and re-queue; then run `./run.sh worktree gc --slim --write` (frees ~109 GB; disk refilled to 57 GB and failed the ceph/k8s legs twice).
- ae59b721858b459b9 #a233375a: i18n-hashes registry names account-web.
- a52e3b9d9463475ec #f64d384c: CR4 tool-code reduction.
- Background check btwog7n2m: `npm run ci -- --only check:ci-hook-cross-os` (the red area holding leases 988, 1049, 1050).

## Owed ticks
- After landings: SF2 gitlink by the lead (`git update-index --add --cacheinfo 160000,87d0545a0eddeb436babddcc2582b30b6855998c,private/ai-lab` then commit) once entry 895 lands; FS8 once entries 885+888 land; RA13 after 888; SF11 after 869; RS4 box correction (run-tail.ts keeps run args); EA5 Outcome correction (#8d020663); FD2 wiring (#f04e452e).
- Box audit: `worklist.py --box-audit d778be9d` lists landed-but-unjudged boxes.

## Big pieces
- Disk: land 1051, then gc --slim --write; until then, trims (go cache >2 days, docker builder prune --filter until=24h) buy ~10-40 GB.
- Proof cycles: last all-targets cycle (09:33Z, 133 min) verified nothing: ceph/k8s legs refused on disk; 3 bench signer failures and 4 settings-ui-gates misclassed boxes tracked (#66f788b2).

## Next action
1. Read btwog7n2m (cross-OS hook check) and staff its fix so leases 988/1049/1050 land.
2. When 1051 lands: gc --slim --write, then rerun the all-targets proof cycle.
3. When the reorg writer reports: land it, then run its vault steps (browser, names only).
4. Renew land-held items every 2 h by parsing the stop hook's saved output; writer round every 20 min.
