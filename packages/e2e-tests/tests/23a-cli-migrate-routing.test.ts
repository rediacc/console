import { expect, test } from '@playwright/test';
import { CliMigrateSuite, canRun, DS, failureText, M1, M2 } from '../src/utils/cliMigrateHarness';

// Suite 23a (`E2E Full Integration`, ubuntu-24.04 CLI_SUITE leg): the FIRST rdc-driven e2e. The two-VM `repo migrate` routing family is CLI logic — config placement rewrite + `config reconcile` — that renet-side tests structurally cannot cover (07 §1-9). This suite drives the real `rdc` binary via CliRunner and cross-checks the CLI's claims against the bridge (SSH → renet) so the CLI
// asserts are falsifiable, not self-referential. Its sibling 23b (migrate ordering, failed target, gc race) shares the harness in src/utils/cliMigrateHarness.ts and runs in another CI leg (ct-tests.yml gives each its own fleet; the vm:check cli-migrate-23 leg runs the two files one after the other under --workers 1, never together): tests 7 and 8 here run an UNFILTERED `config reconcile` and assert on every conflict in the e2e-cli config, so 23b's repos must never exist on this fleet while they run.
//
// Gated on TWO worker VMs (machine-11 / machine-12).
const APP = 'e2ecli-app';
const APP2 = 'e2ecli-twice';
const APP3 = 'e2ecli-keep';

// Shape of `config reconcile -o json` (the ReconcileReport the command prints — see packages/cli/src/commands/config.ts runReconcileInner).
interface ReconcileJson {
  conflicts: { kind: 'placement' | 'duplicate'; repository: string; message: string }[];
  placementsAccepted: { repository: string; from: string; to: string }[];
}

test.describe
  .serial('rdc migrate routing (CLI-driven) @cli @migrate @landlock', () => {
    test.skip(!canRun, 'Requires two worker VMs (machine-11 / machine-12)');
    test.setTimeout(600_000);

    const s = new CliMigrateSuite([APP, APP2, APP3]);

    // Run `config reconcile` with `-o json` and hand back the parsed report. Asserting on the conflicts ARRAY is the honest surface: the old regex (`.not.toMatch(/duplicat|conflict/)`) false-matched the JSON field name "conflicts" even when the array was empty.
    //
    // `-o json` wraps the payload in the standard CLI envelope
    // ({ success, command, data, errors, warnings, metrics } — output.ts
    // formatJson), so the ReconcileReport lives under `.data`, not at top level.
    const reconcileJson = async (...args: string[]): Promise<ReconcileJson> => {
      const { result, json } = await s.cli.runJson<{ data: ReconcileJson }>([
        'config',
        'reconcile',
        ...args,
      ]);
      expect(result.code, `config reconcile ${args.join(' ')}: ${result.stderr}`).toBe(0);
      expect(json?.data, `non-JSON reconcile output: ${result.stdout.slice(0, 400)}`).toBeDefined();
      return json!.data;
    };

    // GUID-named entries already under <datastore>/repositories, per machine, before any test creates a repo (the fleet's own `vmcheck-base` grand repo, for one). The snapshot is taken right after `s.setup()`, which configures the CLI, registers the machines and deletes this suite's own residue, so it creates no GUID-named entry there. 5b judges each machine against its OWN snapshot only: a GUID resident on one machine never excuses the same GUID on the other. The phase-1 base is a fresh random UUID per migrate, so a base this run's migrate leaves behind is never in either set; a base an earlier run left unpruned is, and is not this run's verdict to give.
    const preexisting = new Map<string, Set<string>>();
    const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

    test.beforeAll(async () => {
      await s.setup();
      for (const [runner, label] of s.workerPairs()) {
        const res = await runner.executeViaBridge(`sudo ls -1 ${DS}/repositories`);
        // A listing that failed would leave the snapshot empty or partial, so 5b would flag the fleet's own GUIDs: refuse here, where the cause is.
        expect(res.code, `ls repositories on ${label} before the suite: ${res.stderr}`).toBe(0);
        preexisting.set(
          label,
          new Set(
            res.stdout
              .split('\n')
              .map((l) => l.trim())
              .filter((l) => GUID_RE.test(l))
          )
        );
      }
    });

    test.afterAll(async () => {
      await s.teardown();
    });

    test('1. preflight: both machines respond to `rdc machine status` (CliRunner + config wired)', async () => {
      // Read-only probes of two different machines, so they run side by side.
      const [s1, s2] = await Promise.all([
        s.cli.run(['machine', 'status', M1]),
        s.cli.run(['machine', 'status', M2]),
      ]);
      expect(s1.code, `machine status ${M1}: ${s1.stderr}`).toBe(0);
      expect(s2.code, `machine status ${M2}: ${s2.stderr}`).toBe(0);
    });

    test('2. create e2ecli-app on machine-11, bring it up, seed a marker', async () => {
      // TRANSCRIPT-CONFIRMED live: create takes EXACTLY ONE placement flag — -m for a docker repo on the default datastore (this suite), or --datastore for a named one. Passing both is a validation error.
      const create = await s.cli.run(['repo', 'create', APP, '-m', M1, '--size', '1G']);
      expect(create.code, `repo create: ${create.stderr}`).toBe(0);
      s.guids[APP] = await s.guidOf(APP);
      expect(s.guids[APP], 'create registered no GUID in the config').toBeTruthy();
      const up = await s.cli.run(['repo', 'up', `${APP}@${M1}`]);
      expect(up.code, `repo up: ${up.stderr}`).toBe(0);
      // The repo is really on machine-11 (bridge ground truth).
      expect(await s.repoPresentOnBridge(s.w1, APP)).toBe(true);
      expect(await s.placementOf(APP)).toBe(M1);
    });

    test('3. migrate to machine-12 rewrites the config placement', async () => {
      const mig = await s.cli.run(['repo', 'migrate', `${APP}@${M1}`, '--to', M2]);
      expect(mig.code, `migrate: ${failureText(mig, 600)}`).toBe(0);
      // The whole point: config now resolves the repo to machine-12.
      expect(await s.placementOf(APP)).toBe(M2);
    });

    test('4. `repo up` with NO machine flag derives machine-12 from the ref and lands there', async () => {
      // Derivation from the ref is the point — no -m flag.
      const up = await s.cli.run(['repo', 'up', APP]);
      expect(up.code, `repo up (derived): ${up.stderr}`).toBe(0);
      expect(await s.repoPresentOnBridge(s.w2, APP)).toBe(true);
    });

    test('5. default migrate left no repo on the source (machine-11), only its old disk with an end', async () => {
      // The bridge is ground truth, so this is a real absence, not a config-only claim.
      expect(await s.repoPresentOnBridge(s.w1, APP)).toBe(false);
      const kept = await s.keptOn(M1, s.guids[APP]!);
      expect(kept, 'machine-11 keeps no old disk').toBeDefined();
      expect(Date.parse(kept?.until ?? '')).toBeGreaterThan(Date.now());
    });

    test('5b. default migrate left no phase-1 delta base: only live repos remain under <datastore>/repositories', async () => {
      // The phase-1 base is a GUID-named file beside the repo images. The cutover push asks for it to be pruned, so a GUID that is neither a live repo's nor one already resident on THIS machine before the suite (`preexisting`, e.g. vm:check's vmcheck-base) means the prune never ran.
      const live = new Set(Object.values(s.guids));
      for (const [runner, label] of s.workerPairs()) {
        const before = preexisting.get(label);
        expect(before, `no pre-suite snapshot for ${label}`).toBeDefined();
        const res = await runner.executeViaBridge(`sudo ls -1 ${DS}/repositories`);
        expect(res.code, `ls repositories on ${label}: ${res.stderr}`).toBe(0);
        const stray = res.stdout
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => GUID_RE.test(l) && !live.has(l) && !before!.has(l));
        expect(stray, `surviving non-live GUIDs on ${label}`).toEqual([]);
      }
    });

    test('6. `--keep-source` keeps the old disk without an end; config still points at the target', async () => {
      const create = await s.cli.run(['repo', 'create', APP3, '-m', M1, '--size', '1G']);
      expect(create.code, `repo create keep: ${create.stderr}`).toBe(0);
      const guid = await s.guidOf(APP3);
      s.guids[APP3] = guid;
      await s.cli.run(['repo', 'up', `${APP3}@${M1}`]);

      const mig = await s.cli.run([
        'repo',
        'migrate',
        `${APP3}@${M1}`,
        '--to',
        M2,
        '--keep-source',
      ]);
      expect(mig.code, `migrate --keep-source: ${failureText(mig, 600)}`).toBe(0);
      expect(await s.placementOf(APP3)).toBe(M2);
      expect(await s.repoPresentOnBridge(s.w2, APP3)).toBe(true);
      // The old disk is no repo any more, so nothing starts from it, and no day ends it.
      expect(await s.repoPresentOnBridge(s.w1, APP3)).toBe(false);
      expect(await s.keptOn(M1, guid!)).toMatchObject({ until: null, movedTo: expect.any(String) });
      const { conflicts } = await reconcileJson();
      expect(conflicts, 'an old disk is reported as a second copy').toEqual([]);
    });

    test('7. `config reconcile` reports a second copy WITHOUT silently picking a side', async () => {
      const create = await s.cli.run(['repo', 'create', APP2, '-m', M1, '--size', '1G']);
      expect(create.code, `repo create twice: ${create.stderr}`).toBe(0);
      s.guids[APP2] = await s.guidOf(APP2);
      // A push leaves the source alone, so both machines have it, under one GUID.
      const push = await s.cli.run(['repo', 'push', `${APP2}@${M1}`, '--to', M2]);
      expect(push.code, `push: ${failureText(push, 600)}`).toBe(0);
      expect(await s.repoPresentOnBridge(s.w1, APP2)).toBe(true);
      expect(await s.repoPresentOnBridge(s.w2, APP2)).toBe(true);

      // Unfiltered, the scanner sees the declared copy (machine-11) PLUS the stray (machine-12): a "duplicate" conflict, and nothing accepted.
      const full = await reconcileJson();
      expect(full.conflicts).toContainEqual(
        expect.objectContaining({ kind: 'duplicate', repository: APP2 })
      );
      expect(full.placementsAccepted).toEqual([]);

      // A --machine filtered scan sees only machine-12's copy, so the partial evidence surfaces as a "placement" conflict, still never a rewrite.
      const filtered = await reconcileJson('--machine', M2);
      expect(filtered.conflicts).toContainEqual(
        expect.objectContaining({ kind: 'placement', repository: APP2 })
      );

      // Reporting only: neither run touched the declaration.
      expect(await s.placementOf(APP2)).toBe(M1);
    });

    test('8. `--accept-observed` refuses the ambiguous duplicate, then resolves a real single-machine drift', async () => {
      // TRANSCRIPT-CONFIRMED live: --accept-observed must run UNFILTERED (no --machine). A partial scan cannot prove a placement is observed on exactly one machine, so the product refuses the combination (exit 2) rather than guess the rewrite direction.
      //
      // Phase 1: ambiguity is never rewritten. With a copy on BOTH machines, --accept-observed keeps reporting the duplicate and leaves the declaration alone (spec/04 §4.3: ambiguity errors, never guesses). Only the "declared X, observed on exactly one different Y" drift class carries an acceptance.
      const ambiguous = await reconcileJson('--accept-observed');
      expect(ambiguous.placementsAccepted).toEqual([]);
      expect(ambiguous.conflicts).toContainEqual(
        expect.objectContaining({ kind: 'duplicate', repository: APP2 })
      );
      expect(await s.placementOf(APP2)).toBe(M1);

      // Phase 2: manufacture that unambiguous drift: remove the DECLARED machine's copy (machine-11) OUT-OF-BAND via the bridge, as manual renet surgery would (the CLI's config is not told). Only machine-12's copy survives.
      const guid = (await s.guidOf(APP2)) ?? s.guids[APP2];
      expect(guid, 'no GUID recorded for the drift setup').toBeTruthy();
      const del = await s.w1.executeViaBridge(
        `sudo renet repository delete --name ${guid} --force --stop-docker`
      );
      expect(del.code, `bridge delete on ${M1}: ${del.stderr.slice(-400)}`).toBe(0);
      expect(await s.repoPresentOnBridge(s.w1, APP2)).toBe(false);
      expect(await s.repoPresentOnBridge(s.w2, APP2)).toBe(true);

      // Phase 3 — the accept: the declaration is rewritten to the single observed machine, visible in the report AND in the config file itself.
      const accepted = await reconcileJson('--accept-observed');
      expect(accepted.placementsAccepted).toContainEqual({
        repository: APP2,
        from: M1,
        to: M2,
      });
      expect(accepted.conflicts).toEqual([]);
      expect(await s.placementOf(APP2)).toBe(M2);

      // Phase 4 — after acceptance, a plain unfiltered reconcile is clean.
      const after = await reconcileJson();
      expect(after.conflicts).toEqual([]);
      expect(after.placementsAccepted).toEqual([]);
    });

    test('9. teardown removes the repos with zero residue on either machine', async () => {
      // Where another machine keeps an old disk, after a move or after the delete by renet in step 8, only a name with its machine says which one goes at once. The old one goes first.
      for (const ref of [`${APP}@${M1}`, APP, `${APP2}@${M1}`, APP2, `${APP3}@${M1}`, APP3]) {
        const gone = await s.cli.run(['repo', 'delete', ref, '--now', '-y']);
        expect(gone.code, `delete ${ref}: ${gone.stderr}`).toBe(0);
      }
      for (const app of [APP, APP2, APP3]) {
        expect(await s.keptOn(M1, s.guids[app]!), `${M1} still keeps ${app}`).toBeUndefined();
      }
      for (const [runner, label] of s.workerPairs()) {
        expect(await s.repoPresentOnBridge(runner, APP), `${APP} residue on ${label}`).toBe(false);
        expect(await s.repoPresentOnBridge(runner, APP2), `${APP2} residue on ${label}`).toBe(
          false
        );
      }
    });
  });
