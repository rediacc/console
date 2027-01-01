# PLAN: make the netaudit capture cheap enough to pass D14 honestly -- socket-first fast path, per-socket counters, a per-task file-open dedupe front, measured floor first
Status: approved -- operator ruling ASKED:2026-11-29T09:59Z "Make the feature cheaper" (limits stay 3% network, 5% open-close; no skip, no threshold change), worklist #d2956d07, quoted under Rulings
Owner: d778be9d
First-Seen: 2026-11-29
Depends-On: no-dep -- the honest budget method already landed (renet fd309215); PLAN-forensics-capture.md FC10 stays open on its test-map half only, and an edge would hold every box here behind an unrelated .ci/config edit
Priority: P1 -- the D14 budget tests fail on the honest method on host (loopback 4.5%, host 6.5%, open-close 6.1-6.4%) and on rediacc11 (host 3.9-5.2%), so ci-ops-test's TestEBPF_ step is red on every renet change
Concurrency: parallel -- PLAN-forensics-capture.md's open boxes touch neither netaudit* nor fileopen* today, and Owns keeps every other plan out of these files
Owns: agent/plans/PLAN-netaudit-cost.md, private/renet (gitlink bump only), private/renet/pkg/ebpf/netaudit*, private/renet/pkg/ebpf/fileopen*, private/renet/pkg/ebpf/gen.go
Live-Proof: hostinger -- renet-live on hostinger proves the cheaper capture still records the flow, DNS name and file open of a real paid repo end to end through the signed spool

## Rulings

- ASKED:2026-11-29T09:59Z: "Make the feature cheaper". The limits stay 3% (Basic and Standard, iperf3, loopback and host address) and 5% (Full, open-close). No skip, no threshold change, no change to the measuring method of fd309215 (CPU per unit of work, ABBA, 90% CI of the paired median difference).

## Problem, measured (2026-11-29, renet fd309215, netaudit_e2e_test.go + netaudit_budget_stat_test.go)

- Host (i9-12900, 24 CPUs, kernel 7.0): loopback 4.5%, host address 6.5%, open-close 6.1-6.4%; wall throughput loss only 1.6-3.5%. Direct probe (BPF run stats, which add their own clock reads): ~266 ns per egress run and ~290 ns per ingress run (~3% of CPU per MiB); file-open hook 118-197 ns per open.
- rediacc11 (2 vCPU, no PMU, cpu.stat meter): loopback 2.2-3.2%, host 3.9-5.2%. GitHub runner: 4 cores, ci-ops-test.yml step "Test: eBPF socket-isolation behavior" runs `go test -tags=ebpf_e2e -run TestEBPF_`.

## Where the cycles go (read from the code)

Packet path, netaudit.c `handle_skb` (both cgroup_skb programs, attached at the rediacc.slice cgroup, so every packet of every repo socket runs them, loopback included; a cgroup hook cannot be left off `lo`):

1. `bpf_skb_ancestor_cgroup_id` + `netaudit_enable` HASH lookup + `bpf_skb_cgroup_id`, all BEFORE the loopback decision (:417-423).
2. `parse_skb`: 5 to 6 `bpf_skb_load_bytes` helper calls per packet (:359-392), plus the IPv6 extension walk.
3. The loopback skip is only at :435, after 1 and 2 (it has to stay after the DNS copy at :430, because answers from the 127.0.0.53 stub arrive over loopback, D2/D5). This is why loopback costs 4.5% while recording nothing.
4. Non-loopback: `bpf_sk_fullsock` + `bpf_sk_storage_get`, `bpf_ktime_get_boot_ns`, an LRU_HASH lookup with a 48-byte key (jhash plus a bucket walk), two `__sync_fetch_and_add` and a `last_ns` store into one shared flow value. On loopback and host-address traffic the client's egress runs on the work CPU and its ingress (the ACKs) in the softirq of the peer's CPU, so one cache line moves between two CPUs on every packet. That is likely most of the gap between the 3% direct probe and the 6.5% measured.
5. The cgroup-bpf entry cost itself (`__cgroup_bpf_run_filter_skb`: header push/pull, run array, rcu/migrate) is outside the program's run stats and is the floor nothing in netaudit.c can remove. It is unmeasured today (NC1).

Not hot: the ring buffers (closed flows and DNS only; one iperf3 connection emits nothing per packet), sockops (per connection), sock_addr hooks (per syscall, not per packet).

File-open path, fileopen.c (already fentry, not kprobe): trampoline enter/exit, `bpf_get_current_ancestor_cgroup_id`, an enable HASH lookup, `bpf_ktime_get_boot_ns`, `bpf_get_current_cgroup_id` + `pid_tgid`, then an LRU_HASH lookup on a 24-byte dedupe key and a per-CPU counter. The budget loop is dominated by the dedupe-HIT path (the test clears the dedupe map per window, so the event path with `bpf_d_path` runs at most 64 times a window).

## Design

D1. Floor first. A test-only series attaches null programs (cgroup_skb ingress+egress `return 1`, and an fentry on security_file_open `return 0`) and measures them with the same ABBA/CI method, logged and never judged. It says how much of each limit belongs to the kernel hook itself. If the null cgroup_skb floor on loopback has a CI upper bound above 2.5%, no change to netaudit.c can pass loopback, and NC6 becomes the route.

D2. Socket-first decision cache (cgroup_skb). The first instruction reads `skb->sk`, then `bpf_sk_fullsock` and `bpf_sk_storage_get(netaudit_owner, sk, 0, 0)`. `sock_owner` gains `state` (UNDECIDED, SKIP, FAST), `gen`, and a cached `flow_key`. A FAST or SKIP socket whose `gen` equals the global enable generation (a one-entry ARRAY map `netaudit_gen`, bumped by Go `Enable`/`Disable`, shared with FileOpen through the same map replacement as `netaudit_enable`) returns or accounts without the ancestor lookup, the enable hash, the cgroup id or any parse.

- SKIP is set for a TCP socket, or a connected UDP socket whose remote port is not 53, when its key is loopback. It is set at the first packet and, where possible, at connect4/6 from `ctx->user_ip4`/`user_ip6`. An accepted socket inherits it through BPF_F_CLONE when the listener is bound to loopback.
- UDP to or from port 53, unconnected UDP, request socks (SYN-ACK before accept), sockets without storage, and any socket with a stale `gen` take the existing slow path, unchanged. So DNS capture, D2's loopback-DNS exception and attribution are byte-identical.
- The slow path creates storage (F_CREATE, cgroup and repo taken from the skb, pid 0 as today when no owner exists) for a TCP full socket, so a socket opened before Enable joins the fast path.
- The slow path parses with direct packet access (`skb->data`/`data_end`, cgroup_skb supports reads), falling back to `bpf_skb_load_bytes` only when the header is not in the linear area.

D3. Per-socket counters (FAST). A FAST socket adds to `out{bytes,packets,last_j}` and `in{...}` in its own storage. The two direction blocks are 64-byte aligned, so the egress and ingress CPUs never write the same cache line, and the adds are atomic but uncontended. `last_j` is `bpf_jiffies64()`, a plain load. `first_ns`, `pid`, `comm`, `flags`, `repo_cgroup_id` live on the socket, stamped exactly as today (ktime at creation or ESTABLISHED). A FAST TCP socket creates no flow-table entry. CNT_FLOW_CREATED still counts it once.

- Interval read: a `bpf_iter` program over the `netaudit_owner` sk_storage map (kernel 5.9+, inside the 6.1 floor; READ-only, no atomics on the iterator buffer) writes one row per FAST socket (key, totals, last_j, first_ns, pid, comm, flags) through `bpf_seq_write`. Go `batchRead` runs it before BatchLookup and merges rows into the snapshot by key, summing with any slow-path entry of the same key (handshake packets). `decodeFlow`'s delta logic is unchanged because the socket totals only ever grow.
- Close: sockops STATE_CB(TCP_CLOSE) and sock_release (connected UDP) build the closed event from socket storage plus any table entry of the key (deleted after), so totals at close are exact. A long-lived flow can no longer be evicted from the LRU table under a connection flood, because it is not in the table.
- `last_ns` = `ktime_boot_at_read - (jiffies_at_read - last_j) * (NSEC_PER_SEC / CONFIG_HZ)`, with `CONFIG_HZ` from a `__kconfig` extern (cilium/ebpf v0.22 resolves it).

D4. File-open per-task front (fentry). The hook takes a `BPF_MAP_TYPE_TASK_STORAGE` entry for current: `{cgroup_id, gen, level_ok, ring[8] of (dev, ino, stamp_j)}`.

- When `bpf_get_current_cgroup_id()` and `gen` match, the ancestor lookup and enable hash are skipped.
- A ring hit younger than 60 s returns.
- A miss falls through to today's exact path (global LRU, token bucket, ringbuf, d_path). The ring is filled only after an emitted event or a global-dedupe hit, and with the global stamp, never `now`. A dropped, rate-limited or d_path-failed open is never cached, so it is retried exactly as today.
- An early return when the level-1 ancestor is not rediacc.slice (its id in a rodata constant set at load) removes the enable hash for every non-repo open on the host. This does not move the budget series, but it is the host-wide cost.

D5. Rejected, with the reason:

- Sampling byte counts: exact totals are the exfil evidence.
- Per-CPU LRU flow map: 131072 x CPUs x 72 B (226 MiB at 24 CPUs), and the reader must sum; D3 removes the contention without it.
- Ring-buffer batching: nothing per packet goes through a ring buffer.
- An `lo` ifindex skip: traffic to the host's own address also goes over `lo`, and that intra-host lateral traffic is recorded today.
- An eBPF LSM hook for file opens: needs `lsm=bpf` (D6).
- A per-CPU LRU dedupe map: the insert path is ~64 per window, so it is not the cost.
- tc programs on `lo`: they would run for every host process.

## Forensic fidelity, per box

- NC2: none. The same packets reach the same records; SKIP applies only where the per-packet key would have been loopback, and never to port-53 traffic.
- NC3: `last_ns` resolution goes from ns to one jiffy (1-4 ms; it can drift across a host suspend, which servers do not do). Byte and packet totals, first_ns, pid, comm, flags and closed_ns are unchanged. Handshake packets of a passive connection are summed into the flow by key at read and close, so no record splits. Gain: heavy long-lived flows are no longer LRU-evicted under a flood.
- FC1: none. Every open that emits today emits, and every retry still happens; a thread-local hit only skips a global lookup that would also have deduped.
- NC6 (contingency only): TCP byte counts would become TCP payload bytes (bytes_acked or bytes_sent), not wire bytes including headers. That changes the meaning of a record field, so it goes to the operator before it is built.

## Boxes

- [x] NC1 [writer+live] Floor series in netaudit_e2e_test.go: `TestEBPF_NetauditFloor` loads a test-only object (null cgroup_skb ingress/egress, null fentry on security_file_open, built by a `//go:generate` line in gen.go under the ebpf_e2e tag), runs the loopback, host and one-path open-close series with the D14 method, and logs `budget: floor ...` lines, never judged. Live: sudo on the dev host. Accept: `cd private/renet && go generate ./pkg/ebpf/ && git status --porcelain pkg/ebpf` empty on a second run, and `sudo /tmp/ebpf-e2e.test -test.run TestEBPF_NetauditFloor -test.v` rc 0 printing three floor lines, recorded under Measured.
    (ticked) 2026-11-29T11:39:16Z by d778be9d: NC1 renet dd92e719 (gitlink febf4139): sudo floor run rc 0: loopback 0.98% CI<=1.12, host 0.94% CI<=1.06, open-close 1.16% CI<=1.60
    (corrected 2026-11-29, review a6be154f.1) The three floor lines are recorded under ## Measured.
- [x] NC2 [writer] Socket-first decision cache and generation map (D2): `netaudit_gen`, `sock_owner.state/gen/key`, SKIP at first packet and at connect, slow path unchanged for UDP/53, unconnected UDP, request socks and stale gen; direct packet access in parse_skb with the load_bytes fallback; Go Enable/Disable bump the gen and FileOpen shares the map. Controls (new root tests): a Disable mid-connection stops accounting on the next packet; a connected UDP socket to 127.0.0.53 still delivers DNS answers; a socket opened before Enable is accounted; loopback TCP creates no flow and accounts no bytes. Accept: `cd private/renet && go generate ./pkg/ebpf/ && go vet ./pkg/ebpf/ && go test ./pkg/ebpf/ && sudo go test -tags=root -run 'TestNetaudit|TestFileOpen' ./pkg/ebpf/` rc 0.
    (ticked) 2026-11-29T11:39:11Z by d778be9d: NC2 renet d5a2ee4f (gitlink 61ed5e2a): socket decision cache + gen; sudo root TestNetaudit|TestFileOpen PASS on the landed tree; loopback 4.5% -> 2.26%
    (corrected 2026-11-29, review a6be154f.2) `go vet -tags "root ebpf_e2e renet_test" ./pkg/ebpf/` and `go test ./pkg/ebpf/` returned rc 0 on the landed tree (gitlink 61ed5e2a; the 61ed5e2a11 commit message records both) beside the sudo root run named above.
- [x] NC3 [writer] Per-socket counters with an iterator read and close-time merge (D3): direction blocks 64-byte aligned, `bpf_jiffies64` last stamp, `__kconfig CONFIG_HZ`, iter program over netaudit_owner, the batchRead merge, sockops/sock_release closed events from storage plus table. Controls: TestNetaudit_LiveFlowDeltas and TestNetaudit_TCPAndUDPFlowsWithBytesAndComm unchanged and green; a new test where a 10 MiB TCP transfer is read in three intervals whose deltas sum exactly to the closed event's totals; a flood of 140k short UDP flows does not evict a live TCP flow's record. Accept: `cd private/renet && go generate ./pkg/ebpf/ && go test ./pkg/ebpf/ && sudo go test -tags=root -run 'TestNetaudit' ./pkg/ebpf/` rc 0, and the arm64 object loads (`go test -tags=root -run TestNetaudit_TCPAndUDPFlowsWithBytesAndComm` on an arm64 ops VM if one exists, else noted as owed).
    (ticked) 2026-11-29T11:39:13Z by d778be9d: NC3 renet 2b9cfc94 + 22ae86b6 (gitlinks 61ed5e2a, febf4139): per-socket counters, iterator read, close merge; sudo root tests PASS on landed tree; host 6.5% -> 2.14-2.20%, all four throughput series pass; arm64 object builds, arm64 load owed (no arm64 ops VM)
- [x] FC1 [writer] File-open per-task front (D4): TASK_STORAGE ring of 8, gen and cgroup check, ring filled only after emit or global-dedupe hit with the global stamp, rodata rediacc.slice level-1 early return. Controls: TestFileOpen_SensitiveOpenOnceWithin60s, StandardLevelRecordsNothing, FullLevelRecordsTheSameOpen and SameInodeOnTwoFilesystemsGivesTwoEvents unchanged and green; a new test where a rate-limited open is emitted on the next open after refill; and one where two threads of one process opening one file still give exactly one event within 60 s. Accept: `cd private/renet && go generate ./pkg/ebpf/ && go test ./pkg/ebpf/ && sudo go test -tags=root -run 'TestFileOpen' ./pkg/ebpf/` rc 0.
    (ticked) 2026-11-29T11:39:15Z by d778be9d: FC1 renet 9b1fd87d (gitlink b6dd39af): per-task ring front, slice early return, atomic dedupe claim; sudo root TestFileOpen PASS on landed tree
- [x] FC2 [writer] The budget probe lines name the path taken: e2eProbe and e2eHookProbe also log fast-path and slow-path run counts (two new per-CPU counters), so a measured series proves it exercised the fast path. In the host series a captured window whose slow-path count exceeds 1% of its runs is a hard failure. Accept: `cd private/renet && go vet -tags=ebpf_e2e ./pkg/ebpf/ && go test ./pkg/ebpf/` rc 0.
    (ticked) 2026-11-29T17:24:22Z by d778be9d: FC2: counters netaudit 1dc8ad1e + fileopen 61cbdea8, e2e judgement renet 2df7aea2 (gitlink c661ea60cc); sudo TestEBPF_NetauditBudget PASS with 326 windows none over 1%
- [x] FC3 [writer] A ring miss pays the global dedupe path (pid read, 24-byte LRU_HASH lookup, compare-and-swap) on every open, so the many-paths open-close series (64 files, an 8-entry per-task ring) stays at ~5.2% after FC1 and the shared generation (renet d63bda5d, 61cbdea8; one-path passes at 3.7-3.9%). Make the miss path cheaper without losing a record: size the per-task ring to cover a realistic working set or index it by inode hash, avoid the pid read and the CAS on a hit of a still-fresh global stamp, and measure which of these moves the many-paths series. Controls: the FC1 controls and TestFileOpen_CountersSplitFastAndSlowPath stay green; a planted 65th file still emits exactly once within 60 s. Accept: `cd private/renet && go test ./pkg/ebpf/ && sudo go test -tags=root -run 'TestFileOpen' ./pkg/ebpf/` rc 0, and the many-paths budget line `verdict=pass` on this host at load < 12.
    (ticked) 2026-11-29T16:57:39Z by d778be9d: FC3 renet b85367d1 (gitlink 4448fbe385): many-paths 2.55-2.85% CI<=3.66 vs base 4.27-5.29%; sudo root TestFileOpen|TestNetaudit PASS on landed tree; ruling ASKED:2026-11-29T16:56Z keeps the jiffies expiry
    (corrected 2026-11-29, review 6c83b162.1) The many-paths budget runs for gitlink 4448fbe3 started at 1-minute load below 8 (inside the Accept's load < 12) and printed `verdict=pass`; the 2.55-2.85% (CI<=3.66) figures above are those runs. ASKED:2026-11-29T16:56Z marks the operator's answered ruling "Keep it" on the jiffies expiry (the 4448fbe385 commit message quotes it), not an open question.
- [x] M1 [live] Re-measure on the dev host (sudo, 24 CPU, cycles meter) after NC2, NC3, FC1, FC2: the full `TestEBPF_Netaudit` run plus the floor and an `NETAUDIT_E2E_CONTROL=aa` run. Accept: `go test -tags=ebpf_e2e -c -o /tmp/ebpf-e2e.test ./pkg/ebpf/ && sudo /tmp/ebpf-e2e.test -test.run 'TestEBPF_Netaudit' -test.v -test.timeout 20m` rc 0 with every `budget:` line `verdict=pass`, the lines pasted under Measured.
    (ticked) 2026-11-30T20:09:17Z by d778be9d: M1 rc 0 on the dev host (renet b37ca722): every budget line verdict=pass, pasted under Measured commit:d304c28df5
- [ ] M2 [live] The same run on rediacc11 (2 vCPU, cpu.stat meter; the binary copied over the allowlisted 192.168.111.* ssh route, or the ops-VM route PLAN-forensics-capture FC10 names). Accept: `sudo /tmp/ebpf-e2e.test -test.run 'TestEBPF_Netaudit' -test.v -test.timeout 20m` on rediacc11 rc 0, every budget line `verdict=pass`, recorded under Measured.
- [ ] M3 [live] GitHub runner, 4 cores: the TestEBPF_ step of ci-ops-test.yml on the PR head carrying this plan's gitlink bump goes green with every budget line `verdict=pass`. GitHub-only: native-runner -- the 4-core GitHub runner is the third hardware class D14 must hold on and no local machine reproduces it
    Needs: pushed-head
  Accept: `.ci/scripts/ci/ci-trace.py --wait` on the PR run reports ci-ops-test green, and `--job <id> --log` shows every `budget:` line with `verdict=pass`.
- [ ] NC6 [writer] CONTINGENCY, opened only if NC1's loopback floor CI upper bound exceeds 2.5% or M1/M2 still fail after NC2-NC3: TCP accounting leaves cgroup_skb (sockops reads skops->bytes_received/bytes_acked/data_segs_in/out at ESTABLISHED and close; a bpf_iter/tcp program reads them per interval), UDP moves to fentry on udp_send_skb / udp_queue_rcv_one_skb and their v6 twins gated by sk_storage, and the cgroup_skb programs are no longer attached. It changes what TCP byte totals mean (payload, not wire), so it is built only after an operator `/ask` answer recorded under Rulings. Accept: the NC3 controls rc 0 on the new path, plus M1 and M2 re-run green.
- [ ] LP-hostinger [live] On hostinger, set one paid repo to Full, generate outbound traffic, a DNS lookup through the stub and a `.env` read, and show the flow (with exact bytes against the client's count), the DNS name, the file open and a valid chain through `renet netaudit status` and the spool verifier, on the renet carrying NC2, NC3 and FC1.
  Accept: live-proof hostinger renet-live machine=hostinger
  (corrected 2026-12-28) Opened again. The proof lp-44eb8c6dcb78 of 2026-12-14 ran the state of a machine and the hash of the engine alone, and not what this step names.

## Expected savings (estimates to be replaced by M1 numbers)

- NC2 on loopback: removes the ancestor lookup, enable hash, cgroup id and full parse (~150-200 of the ~266-290 ns probe figure) and leaves fullsock + storage get + a flag check (~15-25 ns). Loopback falls to NC1's floor plus ~0.3-0.5%.
- NC2 on host: removes about 40-60 ns per packet (parse helpers, enable hash).
- NC3 on host: removes the 48-byte LRU lookup (~40-60 ns), ktime (~15-25 ns; more on kvm-clock VMs) and the cross-CPU cache-line bounce on the shared value (indirect, probably the largest share of the 6.5% - 3% gap). Fast path ~40-70 ns per packet. Target: host at floor plus ~1%.
- FC1: a dedupe hit becomes trampoline + task-storage get + 8-entry scan (~40-60 ns, from 118-197). Target: open-close at floor plus ~1.5-2.5%.
- Risk order: NC2 low (slow path untouched, one cached flag); FC1 low-to-medium (verifier on task storage in fentry, retry semantics); NC3 medium (verifier on the sk_storage iterator, the merge-by-key in Go, arm64 object); NC6 high.

## Live versus code

- Pure code with root functional tests (sudo `go test -tags=root`): NC2, NC3, FC1, FC2.
- Live runs: NC1 and M1 (sudo on the dev host); M2 (rediacc11 ops VM); M3 (PR CI on the GitHub runner); LP-hostinger (renet-live on hostinger).

## Measured

NC1 floor series (renet dd92e719, gitlink febf4139; sudo on the dev host, rc 0; the budget method of fd309215, floors never judged):

- floor loopback 0.98% CI<=1.12
- floor host 0.94% CI<=1.06
- floor open-close, one path 1.16% CI<=1.60

M1 (renet b37ca722, e2e binary sha256 c97ab733...0eb9; dev host, 24 CPU, cycles meter; `sudo ebpf-e2e.test -test.run 'TestEBPF_Netaudit' -test.v -test.timeout 20m` rc 0, 2026-11-30 19:39-19:44Z, load 3.1; evidence .ci/cache/pause/d778be9d/netaudit/):

- loopback level 1 1.63% CI<=2.81 (limit 3%) verdict=pass
- host level 1 0.22% CI<=2.53 (limit 3%) verdict=pass
- loopback level 2 2.14% CI<=2.63 (limit 3%) verdict=pass
- host level 2 2.30% CI<=2.58 (limit 3%) verdict=pass
- open-close, one path 2.98% CI<=3.57 (limit 5%) verdict=pass
- open-close, many paths 3.90% CI<=4.22 (limit 5%) verdict=pass
- floor loopback -0.36% CI<=1.08, floor host 1.45% CI<=1.74, floor open-close 1.13% CI<=1.96 (not judged)
- NETAUDIT_E2E_CONTROL=aa at load 8-12: rc 0, all six series within [-0.92%, 0.47%]; an earlier A/A run at load 15.8-18.5 failed two series with zero capture, so a contended host can fail a run on its own.

M2 (rediacc11) failed on the harness, not the cost: Ubuntu 24.04 iperf3 3.16 exits 1 on SIGINT after a complete report, which e2eIperfStopErr (private/renet/pkg/ebpf/netaudit_budget_iperf_test.go:169) treats as failure; re-run after the fix. M3 pending on the PR head CI.
