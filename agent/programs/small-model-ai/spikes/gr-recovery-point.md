# Recovery-point spike on hostinger (GR11)

Run on 2026-12-22 through `./rdc.sh --config eu-bench` at snapshot 94d5e3424f, on the throwaway original repository `gr11-1222`, deleted afterwards. Each time is one sample. The database was a freshly initialised Postgres 16 with no rows added, because `repo exec` on an original repository asks for the operator's confirmation. The 19 backup units stayed identical after every step.

ANSWER Q1: Yes, `repo commit` applies to an original repository. `repo commit gr11-1222@hostinger --message "gr11 first point"` rc=0; `repo log gr11-1222@hostinger -o json` rc=0 lists commit fdde9926-4407-431b-9388-762fcc4b3bb5 as immutable.

ANSWER Q2: Yes, a commit survives `repo delete` of its repository, with a branch ref and without one. After `repo delete gr11-1222@hostinger -y --confirm-grand gr11-1222` rc=0, `repo list -m hostinger -o json` rc=0 still lists both commits by id, and the branched one opened as a fork whose Postgres started healthy. That commit was taken before the database existed, so it proves that the files come back and nothing about database contents.

ANSWER Q3: `repo log <ref> -o json` rc=0 gives the exact `committed_at`, one repository per call, 15.3 s. `repo list -m hostinger -o json` rc=0 covers the machine in one call, 16.9 s, and shows a commit only as a row named by its id with a modified time; a fork's row repeats its parent's modified time, so it is no recovery-point time.

ANSWER Q4: With Postgres running, `repo commit` rc=0 took 47.7 s, of which the copy was 74 ms, and `repo fork gr11-1222@hostinger --tag f2` rc=0 took 61.2 s, of which the copy was about 350 ms. Without a database they took 45.7 s and 52.7 s. Licence steps are 8.8 s of the commit and 23.7 s of the fork; the rest is overhead around the copy. Neither copy was started, so whether a database opens cleanly from one is untested.

Side findings: `repo gc` lists named `pre-cve` copies as unreachable, so `--apply` is unsafe on this machine, and `repo delete` does not say that the commits stay.
