# Workstation resources: memory and CPU, keeping tmux and Claude sessions alive

Formerly "Workstation OOM survival". How to set up a Linux dev workstation (Ubuntu with GNOME and systemd) so that running out of memory doesn't take down the long-running tmux sessions that hold Claude Code agents, and how to recover if it happens anyway.

## The incident (2026-11-27, nuc12dcmi9)

All tmux sessions vanished at 12:16. `uptime` showed no reboot. The journal gave this chain:

1. **Memory ran out.** About 54 GB was in use on a 61 GB host with 8 GB swap. The main users were seven libvirt qemu VMs (about 21 GB), Node and Electron workers, VS Code, `claude` processes, golangci-lint, biome and python test runs.
2. **systemd-oomd killed GNOME Shell.** Memory pressure on `user@1000.service` was 91.9% for more than 20 s, over Ubuntu's default limit of 50% for 20 s. systemd-oomd kills the cgroup under pressure, and it picked `org.gnome.Shell@ubuntu.service`. A second later the kernel OOM killer also killed `claude-desktop`.
3. **The desktop logout took tmux down.** With the shell dead, GDM ended the graphical session. It was the user's last session and linger was off, so systemd stopped `user@1000.service`. tmux 3.6 puts every pane in a `tmux-spawn-*.scope` under that user manager, so every pane was stopped with it.

The Claude CLI sessions were never picked by an OOM killer. They died because tmux died.

## The second incident (2026-12-01, nuc12dcmi9)

The machine changes below were in place, and a Claude session still died at 01:17. This time the chain was different:

1. **A user-level VM ran inside a tmux pane.** A `qemu-system-x86_64` started by a tool in a pane (UID 1000, 3.7 GB) lived in that pane's `tmux-spawn-*.scope`, not in the capped `machine.slice`.
2. **systemd-oomd skipped it.** Pressure on `user@1000.service` reached 95%, but tmux scopes are marked `avoid`, so systemd-oomd killed small desktop services (`gsd-smartcard`, the firmware notifier) and freed almost nothing.
3. **The kernel killed the VM, and systemd stopped the pane.** The kernel OOM killer picked the qemu process, which was the right victim. The pane scope's default `OOMPolicy=stop` then stopped the whole scope, and every process in that pane went with it, the Claude session included.

Two lessons: a kernel OOM kill of one process must not stop the scope that holds it, and a VM must never share a cgroup with an agent session. Sections 6 and 7 below fix both.

## The third incident (2026-12-03, nuc12dcmi9)

Sections 1 to 7 were in place. At 10:23:59 systemd-oomd killed the Claude desktop app, and the kernel OOM killer killed one more VM:

1. **The pressure came from one agent pane.** One orchestrating Claude session in a tmux pane ran eight writer sub-agents and a survey at once. Their vitest, tsc, esbuild and pytest-xdist workers, plus two forgotten `astro dev` servers, are all children of that session, so all of them lived in the pane's `tmux-spawn-*.scope`: 31 GB (20 GB anon, 5.4 GB shmem). Swap was full at 8 of 8 GB.
2. **systemd-oomd could not shed the cause.** Pressure on `user@1000.service` reached 97%. The pane scope is marked `avoid` (section 2), so systemd-oomd took the largest unmarked cgroup under pressure: `app-com.anthropic.Claude-<pid>.scope`, the Claude desktop app (`com.anthropic.Claude`), which carried no mark because it did not exist when this guide was written.
3. **The kernel took a VM.** `esbuild` triggered a global OOM and the kernel killed QEMU of `rediacc22` (score 1000, section 7), as intended. Two more VMs (`rediacc11`, `rediacc12`) had gone the same way at 07:42 and 07:44.

Two lessons. Every Claude front end gets the same marks as a tmux pane (section 8). And the `avoid` mark turns an agent pane into a cgroup systemd-oomd never sheds, so an agent wave has to stay inside the memory that is left; otherwise systemd-oomd kills every unmarked app on the desktop one by one (section 9).

Useful commands for tracing a repeat:

```bash
journalctl --since "-6h" | grep -iE "oomd|Killed process|oom-kill|Removed session|Stopped user@"
journalctl -k --since "-6h" | grep -A200 "invoked oom-killer" | less   # kernel per-process table
# memory per cgroup right now, largest first
cd /sys/fs/cgroup && for d in machine.slice user.slice/user-$(id -u).slice/user@$(id -u).service/app.slice/*; do echo "$(( $(cat $d/memory.current)/1048576 ))M $d"; done | sort -rn | head
```

## The fourth incident (2026-12-09, nuc12dcmi9)

At 06:00 to 06:01 local time systemd-oomd killed Firefox, Chromium, Resources, the Claude desktop app and the user session `dbus.service`, with 21.9 GB still available on the host and no kernel OOM.

1. **The pressure came from a landing check.** A `run-*.scope` holding `tsx scripts/ci-runner/run.ts ... ci --narrow` (05:44 to 06:05) peaked at 24 GB plus 3.8 GB of swap. It sat at the caps `lease_weight` gives every landing scope (`MemoryHigh`, `MemoryMax`, `MemorySwapMax`), and the throttling at the high mark counted as memory pressure for `user@1000.service`, which read 77 to 90% "some" against the 50% for 20 s limit of Ubuntu's `10-oomd-user-service-defaults.conf`.
2. **systemd-oomd shot bystanders.** Commit 6776fcd9ba had given that scope `ManagedOOMPreference=avoid`, so systemd-oomd passed over the cgroup that held the pressure and killed apps whose own pressure was zero, the session bus among them (it restarted at 06:01:17). Since 2026-12-04 the journal holds 34 systemd-oomd kills, most of them landing scopes at 21 to 24 GB.
3. **The repo side.** Commit 3aee16c5db removed the `avoid` preference from `lease_weight` scopes. A follow-up drops `MemoryHigh`, so a runaway check gets a fast OOM kill inside its own scope, adds a per-scope `ManagedOOMMemoryPressure=kill` limit so systemd-oomd acts on the landing scope first, and sizes the narrow run's test workers by memory instead of cores.
4. **The host side, applied with the operator's agreement as user drop-ins under `~/.config/systemd/user/`:** `dbus.service.d/oomd.conf` sets `ManagedOOMPreference=omit`. Prefix drop-ins for `tmux.service`, `tmux-spawn-.scope`, `ptyxis-spawn-.scope` and `vte-spawn-.scope` set `ManagedOOMPreference=avoid`, and the same marks went onto the running scopes with `--runtime` (the `user.oomd_omit` and `user.oomd_avoid` xattrs were checked). `gnome-shell` already carried `avoid`, and an SSH `session-N.scope` sits outside `user@1000.service`, so systemd-oomd never considers it. Later the same morning `tmux.service` (the tmux server) moved to `ManagedOOMPreference=omit`, because killing it would end every pane, and the Claude desktop scopes (`app-gnome-com.anthropic.Claude-*.scope`, `app-com.anthropic.Claude-*.scope`) moved to `avoid`, both as drop-ins in the same place. To undo, delete those `oomd.conf` files and run `systemctl --user daemon-reload`.
5. **What is still unwrapped.** After the fix, the tmux pane scope of the orchestrating Claude session showed `memory.peak` 50.9 GiB, and two other Claude panes 26.3 and 10.9 GiB: gates, tests and builds that writer agents and the lead run directly (`npx vitest`, `pytest`, `npm run` from the main checkout or the proof tree) run inside the pane's own scope, outside any capped `run-*.scope`. With the panes marked `avoid`, that load is the next risk; the fix is to run every heavy command in a capped scope, not only commands started from a lease root. The pre-bash guard `block_uncapped_heavy_run` (section 9) now refuses those commands unwrapped and names the capped form.

The lesson: an `avoid` mark on a heavy scope is never safe, because systemd-oomd then picks the lightest bystanders. Landing scopes stay plain candidates and carry their own pressure limit, and the marks go only on the cgroups the operator works in.

## The fifth incident (2026-12-19, nuc12dcmi9)

At 21:16:57 and 21:17:41 UTC systemd-oomd killed two bench deploys (`lease_weight.py --heavy . python3 -m rediacc_ci.ops.deploy_bench`, rc 137), 33 and 34 s after their start, with the host at a load of about 47. The same deploy run unwrapped then passed.

1. **The scope's own policy fired on a light run.** The journal reads `Killed .../run-p3989873-i406064349.scope due to memory pressure for ... being 41.59% > 20.00% for > 10s with reclaim activity`, and 33.12% for the second scope. The deploy peaks at about 806 MB (one vite build). A cgroup's memory pressure is the share of time its own tasks wait on memory, and on a host short of memory a small run waits too, so a limit far under the host's own level kills on the host's load rather than on the run.
2. **It was not the only one.** Between 2026-12-17T23:32Z and 2026-12-20T06:29Z the journal holds 13 kills of `rediacc-heavy.slice` scopes on that policy: 10 at 20 to 42% pressure (an `enterprise proof release --bench` run at 27.24% among them) and three at 61 to 77%.
3. **The repo side.** On the operator's ruling of 2026-12-20 ("Loosen the rule"), `lease_weight` sets the scope's kill at 50% for 15 s: the same 50% as `user@1000.service`, held for 15 s against its 20 s, so the scope is shed first under shared pressure and the user manager (the desktop with it) is not the first victim. A first cut of 30 s ran past the 20 s and was corrected (review 62e45207.1). `MemoryMax` and `MemorySwapMax` are unchanged, so a runaway still meets the OOM kill inside its own scope at the cap. On 2026-12-20 `oomctl` listed a new `--heavy` scope at `Memory Pressure Limit: 50.00%` and `Memory Pressure Duration: 30s` (before the 15 s correction).

The lesson: the cap on a run is `MemoryMax`, and the scope's pressure kill is for a run that is itself thrashing, so its limit stays no lower than the 50% of `user@1000.service`.

## The sixth incident (2026-12-26, nuc12dcmi9): not memory

At 02:53:04 local time the desktop session and every tmux window ended. The host kept running, and nothing came back until the next login at 05:23. It looked like an OOM, and it was none.

1. **What the journal shows.** `systemd[7851]: Activating special unit exit.target...`, with no oomd kill and no kernel OOM kill in the half hour before. The user manager does that when it gets a SIGTERM. The line `user-1000.slice: The kernel OOM killer killed some processes in this unit` at the end counts over the whole life of the slice, 16 days here, so it proves nothing about the moment.
2. **The likely cause.** One second earlier an agent ran a command that ended its own queued runs: it killed the parent script first, and then killed `$(ps -o ppid= -p <child>)`. A process whose parent has ended is adopted by the user's `systemd --user`, so the second kill went to the user manager. The transcript has the command and its second; which of its two lookups met the orphan is inferred.
3. **Why the protections did not help.** Linger keeps the user manager over a logout, not over a SIGTERM to the manager itself. The oomd marks play no part.

The lesson: look up every parent before the first kill, or kill by a process group or a scope of its own. Section 14 adds a `kill` that refuses such a target.

## Machine changes

Apply these on every workstation that runs long-lived agent sessions. Replace `$USER` where a command needs it.

### 1. Enable linger (most important)

Keeps the per-user systemd manager, and every tmux pane under it, running after the user logs out or GNOME crashes.

```bash
loginctl enable-linger "$USER"
loginctl show-user "$USER" -p Linger    # Linger=yes
```

### 2. Mark tmux panes and GNOME Shell "avoid" for systemd-oomd

`ManagedOOMPreference=avoid` makes systemd-oomd pick other cgroups first (browser, VS Code; the Claude desktop app is marked too, section 8). It only gets marked cgroups when nothing else is left. For memory-pressure kills, the man page says the mark is honoured for user-owned cgroups when the monitored ancestor (`user@UID.service`) has the same owner.

```bash
U=~/.config/systemd/user
mkdir -p "$U/tmux-spawn-.scope.d" "$U/org.gnome.Shell@.service.d"
printf '[Scope]\nManagedOOMPreference=avoid\n'   > "$U/tmux-spawn-.scope.d/50-oomd-avoid.conf"
printf '[Service]\nManagedOOMPreference=avoid\n' > "$U/org.gnome.Shell@.service.d/50-oomd-avoid.conf"
systemctl --user daemon-reload
```

`tmux-spawn-.scope.d` is a prefix drop-in, so it applies to every new `tmux-spawn-<uuid>.scope`. To mark units that are already running without restarting them:

```bash
for u in org.gnome.Shell@ubuntu.service $(systemctl --user list-units --type=scope --no-legend 'tmux-spawn-*' | awk '{print $1}'); do
  systemctl --user set-property --runtime "$u" ManagedOOMPreference=avoid
done
```

`set-property` didn't take on a `ptyxis-spawn-*.scope` (terminal) cgroup. In that case, write the xattr that systemd-oomd reads directly:

```bash
python3 -c 'import os,sys; os.setxattr(sys.argv[1],"user.oomd_avoid",b"1")' \
  /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/app.slice/<scope>
```

Reading a mark back (`1` means marked):

```bash
python3 -c 'import os,sys; print(os.getxattr(sys.argv[1],"user.oomd_avoid"))' /sys/fs/cgroup/.../<unit>
```

### 3. Run the tmux server in its own cgroup

When tmux is started from a terminal, the **server** lives in that terminal's cgroup (for example `ptyxis-spawn-*.scope`). If systemd-oomd or the kernel kills that cgroup, every pane dies. A user service gives the server its own cgroup:

`~/.config/systemd/user/tmux.service`:

```ini
[Unit]
Description=tmux server (own cgroup, deprioritized by systemd-oomd)
Documentation=man:tmux(1)

[Service]
Type=forking
ManagedOOMPreference=avoid
# Login shell so the server inherits the normal PATH/env
ExecStart=/bin/bash -lc 'exec /usr/bin/tmux new-session -d -s main'
ExecStop=-%h/.tmux/plugins/tmux-resurrect/scripts/save.sh quiet
ExecStop=-/usr/bin/tmux kill-server
KillMode=mixed
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable tmux.service     # starts with the user manager (at boot, with linger)
```

This function in `~/.bashrc` makes typing `tmux` with no server running start the server through the service, not inside the current terminal:

```bash
tmux() {
  if ! command tmux has-session 2>/dev/null; then
    systemctl --user start tmux.service 2>/dev/null
  fi
  command tmux "$@"
}
```

Don't run `systemctl --user start tmux.service` while a tmux server is already running. The command just adds a session to the existing server, and the server stays where it is. Move to the service at a quiet moment: save (prefix + `Ctrl-s`), `tmux kill-server`, then `tmux`.

### 4. tmux-resurrect and tmux-continuum

These save sessions, windows, splits, working directories and pane contents every 5 minutes, and restore them when a new server starts.

```bash
mkdir -p ~/.tmux/plugins
git clone --depth 1 https://github.com/tmux-plugins/tmux-resurrect ~/.tmux/plugins/tmux-resurrect
git clone --depth 1 https://github.com/tmux-plugins/tmux-continuum ~/.tmux/plugins/tmux-continuum
```

`~/.tmux.conf`:

```tmux
# Manual: prefix + Ctrl-s = save, prefix + Ctrl-r = restore
set -g @resurrect-capture-pane-contents 'on'
set -g @continuum-save-interval '5'
set -g @continuum-restore 'on'

run-shell ~/.tmux/plugins/tmux-resurrect/resurrect.tmux
run-shell ~/.tmux/plugins/tmux-continuum/continuum.tmux
```

Snapshots go to `~/.local/share/tmux/resurrect/`. Continuum saves from the status line, so auto-save stops if `status` is turned off.

Claude is deliberately **not** in `@resurrect-processes`. Restoring it as `claude --continue` would reopen the same newest conversation in every pane that shares a working directory. Restored panes come back as shells in the right directory with their old scrollback. Resume each one as described in [Recovery](#recovery).

### 5. Cap libvirt VM memory (`machine.slice`)

libvirt VMs run under the system-level `machine.slice`, outside the user manager. Uncapped, they can push the whole host out of memory. A cap makes the VMs throttle (`MemoryHigh`) and, past `MemoryMax`, OOM-kill inside `machine.slice` only:

```bash
sudo systemctl set-property machine.slice MemoryHigh=24G MemoryMax=28G
systemctl show machine.slice -p MemoryHigh,MemoryMax
```

`set-property` without `--runtime` persists to `/etc/systemd/system.control/machine.slice.d/50-Memory{High,Max}.conf`. On nuc12dcmi9 (61 GB RAM) the orchestrator session set these values after the incident. The six-VM fleet is configured for 21 GiB in total (the bridge at 1 GiB and five guests at 4 GiB; the k3s-ceph legs size it to about 14.5 GiB), but `machine.slice` had peaked at 34.5 GB before the cap. Size the cap to the host: leave enough for the desktop, IDE, agents and build tools.

### 6. A kill inside a tmux pane must not stop the pane (`OOMPolicy=continue`)

By default a scope's `OOMPolicy` is `stop`: when the kernel OOM-kills any process in it, systemd stops the whole scope. For a tmux pane that means one killed child (a VM, a test run) takes every process in the pane. A second drop-in beside the `avoid` one keeps the pane running:

```bash
U=~/.config/systemd/user
printf '[Scope]\nOOMPolicy=continue\n' > "$U/tmux-spawn-.scope.d/60-oom-policy-continue.conf"
systemctl --user daemon-reload
for u in $(systemctl --user list-units --type=scope --no-legend 'tmux-spawn-*' | awk '{print $1}'); do
  systemctl --user show "$u" -p OOMPolicy --value   # continue
done
```

`systemctl --user set-property --runtime <scope> OOMPolicy=continue` is refused ("Cannot set property OOMPolicy"), but the drop-in applies to panes that are already running once `daemon-reload` has read it.

### 7. VMs are the first OOM victims (`oom_score_adj` 1000)

The kernel OOM killer picks the process with the highest `oom_score_adj`, and agents run at 200. VMs are cheap to restart (`rdc ops up` brings the fleet back), so every VM process runs at the maximum, 1000:

- **libvirt VMs** (`machine.slice`, `rdc ops` with the KVM backend): a libvirt hook raises each VM's QEMU process when it starts. `/etc/libvirt/hooks/qemu`, mode 755:

  ```sh
  #!/bin/sh
  dom="$1"; op="$2"
  if [ "$op" = "started" ]; then
    pidfile="/run/libvirt/qemu/${dom}.pid"
    if [ -r "$pidfile" ]; then
      pid=$(cat "$pidfile")
      [ -n "$pid" ] && echo 1000 > "/proc/$pid/oom_score_adj" 2>/dev/null
    fi
  fi
  exit 0
  ```

  The hook goes in with `sudo install -m 755 qemu-hook.sh /etc/libvirt/hooks/qemu`, followed by a libvirt restart (`sudo systemctl restart libvirtd`, or `virtqemud` on a modular install; running VMs keep running), and raise the VMs that are already up once:

  ```bash
  for f in /run/libvirt/qemu/*.pid; do echo 1000 | sudo tee /proc/$(sudo cat "$f")/oom_score_adj; done
  ```

- **User-level QEMU** (renet's qemu driver, which runs as the user): renet starts each VM in its own transient user scope (`systemd-run --user --scope`, with `MemoryMax`, `OOMPolicy=continue` and no `avoid` mark, so systemd-oomd may pick it) and raises the QEMU process to 1000. It falls back to a plain child process only where `systemd-run --user` is unavailable. A VM started this way never shares a cgroup with the pane that launched it.

For any other heavy throwaway job started by hand, `choom -n 1000 -- <command>` gives it the same standing.

### 8. The Claude desktop app gets the same marks (`app-com.anthropic.Claude-.scope.d`)

The Linux Claude desktop app runs in `app-com.anthropic.Claude-<pid>.scope` under `app.slice`. It gets the `avoid` mark and `OOMPolicy=continue`, the same as a tmux pane:

```bash
D=~/.config/systemd/user/app-com.anthropic.Claude-.scope.d
mkdir -p "$D"
printf '[Scope]\nManagedOOMPreference=avoid\n' > "$D/50-oomd-avoid.conf"
printf '[Scope]\nOOMPolicy=continue\n'        > "$D/60-oom-policy-continue.conf"
systemctl --user daemon-reload
systemctl --user reset-failed 'app-com.anthropic.Claude-*.scope'   # clears the scopes systemd-oomd killed
```

A scope whose name starts with the prefix picks it up when it is created, so a restart of the app applies it. Proof on a throwaway scope of the same name:

```bash
systemd-run --user --scope --unit=app-com.anthropic.Claude-999999 sleep 20 &
systemctl --user show app-com.anthropic.Claude-999999.scope -p ManagedOOMPreference -p OOMPolicy   # avoid, continue
```

On nuc12dcmi9 the drop-ins went in on 2026-12-03 at about 10:40 after the incident, and the proof above printed `avoid` and `continue`, with the `user.oomd_avoid` xattr set to `1`.

### 9. Size an agent wave to the free memory

Sections 2 and 8 protect agents and the app that hosts them, so under pressure systemd-oomd only has unprotected apps left (VS Code, the browser, the resource monitor), and the agents keep growing. A writer sub-agent with its test runner costs about 1.5 to 3 GB, and a pytest-xdist run adds about 0.5 GB per worker. Before an orchestrating session starts a wave:

```bash
free -g | awk '/Mem:/{print "available GB:", $7}'
awk '/^some/{print "memory pressure avg60:", $3}' /proc/pressure/memory
```

- Start writers only while the available memory covers them, about 3 GB each with 6 GB to spare, and fewer when VMs are up.
- Stop dev servers (`astro dev`, `vite`) left over from an earlier task before a wave; they live in the session's pane and are counted against it.
- Keep test runs inside writers single-process where the suite allows (`vitest --no-file-parallelism`, `pytest -n 2` rather than `-n auto`).
- A wave and a VM fleet run do not overlap (the VMs are the kernel's first victims, section 7).

The repository enforces part of this itself. `npm run ci`, `npm run ci:quick` and every `./run.sh` command from a lease except `vm:check` and `vm` (listed in `UNWEIGHTED_VERBS`) run in their own user scope (`systemd-run --user --scope`, `.ci/rediacc_ci/dev/lease_weight.py`) with `MemoryMax` and `MemorySwapMax` at 40% and 6.25% of MemTotal and no `MemoryHigh`, so a runaway run is OOM-killed inside its own scope at once instead of being throttled for minutes. The scope also carries its own systemd-oomd policy (`ManagedOOMMemoryPressure=kill` at 50% for 15 s), so systemd-oomd kills a run whose own tasks stall on memory, while a light run on a loaded host rides out pressure it did not cause (the fifth incident, where 20% for 10 s killed two bench deploys of about 806 MB), and the CI runner caps each elastic gate's test workers by the memory left in its budget (512 MB per worker). `REDIACC_SCOPE_MEMORY_MAX` and `REDIACC_SCOPE_MEMORY_SWAP_MAX` override the caps (`20G`, `infinity`). Where `systemd-run --user` cannot run (CI, containers), the command runs unscoped and prints one line saying so. Heavy commands typed in an agent shell are covered too: the pre-bash guard `block_uncapped_heavy_run` refuses vitest, pytest, tsc, esbuild, `astro build`, a gate, test, build or lint npm script and `tsx scripts/gates/...` from any tree (main checkout, proof tree, landing tree and leases) while the shell sits in its uncapped pane scope, and names the wrapped form `python3 <root>/.ci/rediacc_ci/dev/lease_weight.py --heavy <root> <command>`, which starts the run in a scope with the same caps and oomd policy. The guard and the wrapper share one predicate in `lease_weight.py` for what is heavy and what is already capped (a `run-*.scope` in `/proc/self/cgroup` whose `memory.max` is set), so a wrapped run that starts another heavy run makes one scope, not two, and where no cap can be made the guard does not refuse.
Every vitest config caps `maxWorkers` at half the cores and at the workers that half the free memory (or the scope's headroom) holds at 512 MB each (`scripts/lib/host-memory.mjs`), and the ci runner plans its pool into 75% of that same budget.

### 10. Keep `/tmp` on disk, not in RAM (`tmp.mount` masked)

On Ubuntu, systemd mounts `/tmp` as a tmpfs sized at half the RAM. Every file there is memory: it counts as shmem, it is never freed until it is deleted or the host reboots, and under pressure it moves to swap instead of being dropped. Agent tooling writes a lot there (scratch clones, test basetemps, VM images, build output). On nuc12dcmi9 on 2026-12-03 the tmpfs held 17.3 GB of its 30.6 GB cap, swap was full at 8 of 8 GB, and the largest entries were VM disk images (`/tmp/ol10` 3.4 GB, `/tmp/d1-ol10` 3.1 GB). Twelve OOM kills had happened since 2026-11-30.

Masking the mount unit leaves `/tmp` as a plain directory on the root filesystem. The change takes effect at the next reboot, so schedule the reboot when no session is mid-run:

```bash
sudo systemctl mask tmp.mount
systemctl is-enabled tmp.mount    # masked
# after the reboot:
findmnt /tmp                      # no output: /tmp is part of / now
```

Cleanup still happens. `systemd-tmpfiles` deletes `/tmp` entries older than 10 days (`q /tmp 1777 root root 10d` in `/usr/lib/tmpfiles.d/tmp.conf`), but a reboot no longer empties `/tmp`. The repository's tooling does not depend on either behaviour: the temp-capacity check (`.ci/rediacc_ci/core/tmp_capacity.py`) and the scratch sweeper (`.claude/hooks/stop/wl_scratch.py`) measure the filesystem `/tmp` is on when they run, and the backup-plane runner keeps its large copies out of `/tmp` already. Their comments that call `/tmp` a tmpfs describe the host before this change.

Until the reboot, the tmpfs keeps its contents. Deleting stale directories nothing is using frees RAM at once; check first that no process still holds a directory open (`lsof +D <dir>`).

### 11. Compressed swap, a larger swap, earlier reclaim and a live systemd-oomd

After the 2026-12-03 reboot swap climbed back to 7.2 of 8 GB at about 2% memory pressure, mostly cold VM pages, and about 28,000 allocation stalls appeared in 85 minutes of builds. Four changes went in on nuc12dcmi9:

1. **zswap with zstd.** Pages are compressed in RAM first and only the coldest are written to the swap file. It is set at runtime and persisted with `w-` lines in `/etc/tmpfiles.d/zswap.conf`, not on the kernel command line: `CONFIG_CRYPTO_ZSTD=m`, so at early boot zstd may not be loaded yet and zswap would silently fall back to lzo.

   ```
   w- /sys/module/zswap/parameters/enabled - - - - Y
   w- /sys/module/zswap/parameters/compressor - - - - zstd
   w- /sys/module/zswap/parameters/max_pool_percent - - - - 25
   w- /sys/module/zswap/parameters/shrinker_enabled - - - - Y
   ```

   Check with `grep -r . /sys/module/zswap/parameters/`. zswap was chosen over zram because the swap holds cold VM pages: zram would keep them in RAM, while zswap writes them back to disk.
2. **Swap grown from 8 to 32 GB.** A second file, `/swap2.img` (24 GB, mode 600, `mkswap`, `swapon`, a line in `/etc/fstab`); `/swap.img` (8 GB) is unchanged.
3. **Earlier reclaim.** `vm.watermark_scale_factor=50` (was 10) in `/etc/sysctl.d/90-vm-watermark.conf`, so kswapd wakes before a build burst reaches direct reclaim.
4. **systemd-oomd monitoring again.** `oomctl` listed nothing because a daemon-reload was pending; after `systemctl daemon-reload` it watches `user@1000.service` (`ManagedOOMMemoryPressure=kill`, 50% for 20 s). In the boot before, systemd-oomd, not the kernel, killed Firefox, VS Code, Chromium and the Claude desktop app. After any change to the drop-ins of sections 2, 6 and 8, run `systemctl --user daemon-reload` and check `oomctl` again.

To undo the first three: delete `/etc/tmpfiles.d/zswap.conf` and write `N` to `/sys/module/zswap/parameters/enabled`; `sudo swapoff /swap2.img`, delete the file and its `/etc/fstab` line; delete `/etc/sysctl.d/90-vm-watermark.conf` and set `vm.watermark_scale_factor=10`. The fourth item changed no setting (it was a reload), so it has nothing to undo.

Deliberately unchanged: swappiness stays 60 (lower would evict the page cache the builds read and would not prevent an OOM); no `ManagedOOMSwap=kill` anywhere (with swap this full it would kill a VM at once); the `machine.slice` caps of section 5 and the QEMU `oom_score_adj` of section 7 stay as they are.

### 12. Builds under a memory cap, and VMs that return free memory

Two code changes follow from the same incident. Heavy build and test entry points run in a user scope with memory limits and capped worker counts, so a runaway build is stopped inside its own scope instead of triggering a global OOM that takes a VM or the editor. The fleet's domain XML carries `<memballoon model='virtio' freePageReporting='on'>`, so a guest hands free pages back to the host; it takes effect only after a full power-off and start of each VM (a guest reboot is not enough), and only free blocks of about 2 MB are returned.

### 13. CPU load on the right cores, `vm_legs` and the live proof order

#### TEMPORARY since 2026-12-22: the AI windows run on 20 threads, not 8

Operator order of 2026-12-22 on nuc12dcmi9: many AI sessions write in parallel, the efficient cores were 100% busy and the performance threads about 13%. Until the operator orders the switch back, the pane pool is `4-23` instead of `16-23`. Threads 0-3 stay for the check runs alone (*Checks go first* below), and 4-15 are shared by the AI windows, the desktop apps, landings, full checks and the VMs. Right after the change 4-15 read 70% busy and 16-23 read 86%.

Two limits hold the windows, and both were widened: each tmux scope (`pane_scope.py`) and their parent `app.slice`. Widening the scopes alone changes nothing and still exits 0. What was run:

```bash
systemctl --user set-property app.slice AllowedCPUs=4-23          # stored, survives a restart
tmux set-environment -g REDIACC_PANE_CPUS 4-23                    # new windows, until the tmux server ends
REDIACC_PANE_CPUS=4-23 python3 .ci/rediacc_ci/dev/pane_scope.py --all
```

**Switch back to 8 cores** (no root needed, no window closes):

```bash
systemctl --user set-property app.slice AllowedCPUs=16-23
tmux set-environment -gu REDIACC_PANE_CPUS
env -u REDIACC_PANE_CPUS python3 .ci/rediacc_ci/dev/pane_scope.py --all
```

Check, before and after; every line reads the pool in force (`4-23` now, `16-23` after the switch back):

```bash
cd /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/app.slice
cat cpuset.cpus.effective tmux-spawn-*.scope/cpuset.cpus.effective | sort | uniq -c
```

After the switch back this whole part is deleted, and the worklist item that tracks it (#ac4a2a7b) is ticked. The permanent rule is the one below.

#### The permanent rule

Memory is not the only shared resource. A ci:quick run needs about 23,000 CPU-seconds, and on a hybrid CPU the Claude panes compete with it for the same cores, which makes hook latency and pane responsiveness depend on build load. The plan is agent/plans/PLAN-local-load-github-feed.md (rulings R2, R3, R4 and R6). Every box below is marked built or planned with its id.

**Core split on a hybrid CPU (R2).** On nuc12dcmi9 (i9-12900) CPUs 0-15 are the 8 performance cores with two threads each (5.0 GHz) and CPUs 16-23 are the 8 efficient cores (3.8 GHz). The ruling is a split into two pools:

- Pane pool, `$PANE_CPUS`: Claude panes and everything they start (pane_scope.py, landed).
- Heavy pool, `$HEAVY_CPUS`: the CI run, lease writers, proof builds and the local KVM VMs, with the ci:quick run at a high `CPUWeight` (for example 1000) over the lease weight of 20 (lease_weight.py, landed; the VMs are covered by `machine.slice` below).

The core types of any machine are listed by the kernel. The files are absent on a CPU that is not hybrid, and then no split is needed.

```bash
cat /sys/devices/cpu_core/cpus   # performance cores, e.g. 0-15
cat /sys/devices/cpu_atom/cpus   # efficient cores, e.g. 16-23
lscpu -e                         # per-CPU core id and max MHz as a cross-check
```

The commands below name the two core sets by variable, read from the kernel, so they run unchanged on any hybrid machine:

```bash
HEAVY_CPUS=$(cat /sys/devices/cpu_core/cpus)   # performance cores: heavy work and VMs
PANE_CPUS=$(cat /sys/devices/cpu_atom/cpus)    # efficient cores: panes, desktop, services
```

The evidence for the pool sizes is CPU-seconds: ci:quick needs about 23,000, so the 8 efficient cores alone put a floor near 47 minutes on it. That is why the heavy work goes to the performance threads and the panes, which are light, to the efficient cores. LG8 measures the preflight wall time, the pytest gate and the hook latency before and after the split.

**cpuset delegation (R6).** `AllowedCPUs` on a user scope has no effect until the user manager delegates the `cpuset` controller. By default it delegates only `cpu memory pids`. Check:

```bash
cat /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers
cat /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.subtree_control
```

Both read `cpu memory pids` before the change. The drop-in, as root:

```bash
sudo mkdir -p /etc/systemd/system/user@.service.d
sudo tee /etc/systemd/system/user@.service.d/delegate-cpuset.conf >/dev/null <<'UNIT'
[Service]
Delegate=cpu cpuset io memory pids
UNIT
sudo systemctl daemon-reload
```

The new delegation reaches the running user manager only after it restarts (`sudo systemctl restart user@$(id -u).service`) or after a fresh login. The restart kills every tmux pane and every agent in them, so the session is paused first (effort off, running sub-agents finished and recorded, a resume point written) and the tmux layout is restored afterwards (section 4). Verify: the first file above lists `cpuset`.

**`machine.slice` for the KVM VMs (R6).** The libvirt VMs live in `machine.slice` on cores 12-23 (operator ruling 2026-12-21): the eight efficient threads plus two performance cores, which fits the full fleet of six guests and 11 vCPUs during the Kubernetes and Ceph legs, while landing and the gates keep the rest of the performance cores:

```bash
sudo systemctl set-property machine.slice AllowedCPUs=12-23
systemctl show machine.slice -p AllowedCPUs   # reads 12-23
```

`set-property` writes a drop-in under `/etc/systemd/system.control/machine.slice.d/`, like the memory caps of section 5. Undo with `sudo rm /etc/systemd/system.control/machine.slice.d/50-AllowedCPUs.conf && sudo systemctl daemon-reload`.

**Everything else on the efficient cores.** With the two pools in place, the rest of the host still competed for the performance cores: system services (docker, containerd and other daemons in `system.slice`), PID 1 (`init.scope`), and the desktop applications of the user session (browsers, the Claude desktop app, in the user manager's `app.slice` and `session.slice`). They move to the efficient cores, so the performance cores serve only the heavy pool and the VMs:

```bash
sudo systemctl set-property system.slice AllowedCPUs=$PANE_CPUS     # persists under /etc/systemd/system.control/
sudo systemctl set-property init.scope AllowedCPUs=$PANE_CPUS       # runtime only: PID 1 itself, reapplied after a reboot
systemctl --user set-property app.slice AllowedCPUs=$PANE_CPUS      # persists under ~/.config/systemd/user.control/
systemctl --user set-property session.slice AllowedCPUs=$PANE_CPUS
```

The heavy runs are not under `app.slice`: `lease_weight.py` starts them in the user manager's `rediacc.slice`, in `rediacc-heavy.slice` or, for a check run, in `rediacc-gate.slice`, which none of these lines touch. Docker containers live under `system.slice`, so they move to the efficient cores too; an image build or container test there runs slower. Kernel threads and interrupts keep every core; confining them needs the `isolcpus` boot parameter, which is meant for real-time hosts and is not used here. Check:

```bash
for s in system.slice init.scope; do systemctl show $s -p AllowedCPUs; done
for s in app.slice session.slice; do systemctl --user show $s -p AllowedCPUs; done
grep Cpus_allowed_list /proc/$(pgrep -x dockerd)/status     # the PANE_CPUS value
```

Undo: `sudo rm -r /etc/systemd/system.control/system.slice.d/50-AllowedCPUs.conf`, `rm ~/.config/systemd/user.control/{app,session}.slice.d/50-AllowedCPUs.conf`, then `sudo systemctl daemon-reload` and `systemctl --user daemon-reload`. Applied on nuc12dcmi9 on 2026-12-09.

**Package power limit.** The cores share one power budget whatever the split: on nuc12dcmi9 the long-term limit (PL1) is 65 W and the short-term limit (PL2) 221 W, and under a sustained heavy run the package sits at PL1, so the performance cores run at the clock 65 W allows. Read it with `sudo cat /sys/class/powercap/intel-rapl:0/constraint_{0,1}_power_limit_uw`. The board sets the 65 W, so a power profile changes nothing under load: on 2026-12-23, with the CPU 82 to 97% busy, `balanced` was 1% slower and `performance` 2% faster than `power-saver` (three rounds each, less than the spread of one profile), all near 2.9 to 3.0 GHz. The machine stays on `power-saver`.

**Slices and scopes (landed: 4ac7b986b0, 8b382635ad).** `.ci/rediacc_ci/dev/lease_weight.py` starts one `systemd-run --user --scope` per heavy or lease run with `MemoryMax`, `MemorySwapMax`, an oomd policy and `AllowedCPUs` of the performance cores, inside `rediacc-heavy.slice` or, for a check run, `rediacc-gate.slice` (*Checks go first* below). `.ci/rediacc_ci/dev/pane_scope.py` sets `AllowedCPUs` of the efficient cores on the tmux scope a pane starts in (`tmux-spawn-<uuid>.scope` under `app.slice`, see section 3). Both read the core sets from `/sys/devices/cpu_core/cpus` and `/sys/devices/cpu_atom/cpus`, so a machine with other core numbers needs no edit. Without `cpuset` delegated, nothing fails: the run keeps its memory scope on every CPU and one stderr line says cpuset is not delegated and names this document. A machine without hybrid cores keeps the old scopes and prints nothing.

**Checks go first (operator ruling 2026-12-23).** No session has to stop its work for a check run. A `ci:quick` run, a land batch and a proof run are check runs: they share `rediacc-gate.slice` and may use every performance thread. Every other wrapped run stays in `rediacc-heavy.slice` and leaves threads 0-3 to the checks. The kernel shares a busy thread by weight, and a weight counts only between siblings, so it is set on both levels:

| Siblings | Weights |
|---|---|
| `rediacc.slice` (all wrapped runs) and `app.slice` (sessions, desktop) | 10000 and 100 |
| `rediacc-gate.slice` (check runs) and `rediacc-heavy.slice` (other runs) | 10000 and 100 |

Every start sets the weights that are not set yet, so they come back after a reboot. An idle check run takes nothing: the others then have the whole share of their threads.

```bash
systemctl --user show rediacc.slice rediacc-gate.slice rediacc-heavy.slice -p Id -p CPUWeight   # read
python3 .ci/rediacc_ci/core_lease.py status                                                    # full runs: going and waiting
systemctl --user set-property --runtime rediacc.slice CPUWeight=100                            # take the priority back
```

`REDIACC_GATE_PRIORITY=off` keeps a start from setting the weights. `REDIACC_GATE_ONLY_CPUS` names other whole cores for the checks, or `none`.

One full check run goes at a time, because two do not fit into memory (20.9 GB each at the peak, 2026-12-23). `core_lease.py full-run` holds the others in a queue: the gate runs of a landing first, then a push check. A full run started inside a full run does not wait. A proof may run beside one: its VM check starts only when no check run goes or waits, and then holds nobody up, since it takes hours.

**After the re-login, once per machine.** The panes that already exist are not moved by the delegation, and tmux needs hooks for new ones:

```bash
python3 <checkout>/.ci/rediacc_ci/dev/pane_scope.py --all                       # move the existing panes
python3 <checkout>/.ci/rediacc_ci/dev/pane_scope.py --tmux-hooks >> ~/.tmux.conf  # new panes, windows and sessions
cat /sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers   # lists cpuset
grep Cpus_allowed_list /proc/self/status                                         # in a pane: the efficient cores
python3 <checkout>/.ci/rediacc_ci/dev/lease_weight.py --heavy <checkout> grep Cpus_allowed_list /proc/self/status   # the performance cores
```

On nuc12dcmi9 (i9-12900) on 2026-12-09 these read `cpuset cpu io memory pids`, `16-23` and `0-15`. To check a pool on another machine:

```bash
cat /proc/self/cgroup                                    # which scope a shell is in
systemctl --user show <scope> -p AllowedCPUs             # the property on the scope
cat /sys/fs/cgroup/<path from /proc/self/cgroup>/cpuset.cpus.effective   # the CPUs actually in force
taskset -cp $$                                           # the affinity a process sees
```

**`vm_legs` (R3, planned, LG5).** A setting in agent/plans/QUEUE.md `## Settings` beside `effort`, with values `local`, `compare` and `github`, default `github`:

```bash
python3 .claude/hooks/stop/worklist.py --queue-set <me> vm_legs=<local|compare|github>
```

- `github`: a green GitHub e2e job for the same head stands in for the matching external local VM leg at the ready flip. The mapping is `ci_jobs` in .ci/config/proof-tiers.json. For each skipped leg the local run prints the command that reproduces it:

  ```bash
  npm run vm:check -- --commit <sha> --only <leg>
  ```

  LG5 makes `--only` run cold for a leg recorded as skipped under `vm_legs`; until then `--only` is refused without a FAILED receipt for the tree.
- `local`: every external leg runs locally.
- `compare`: both run and a disagreement is reported.

The GitHub e2e jobs do not run on every head, because change selection skips the VM jobs. When the mapped jobs did not run for the head, the ready flip names the local leg and its command instead of waiting for a job that never starts.

**Live proof order (R4, planned, LG6).**

1. A bench box that only calls the bench account server bench-eu.rediacc.cloud runs whenever it is ready and counts when it passes. By code, such a box has target `bench` and a registry check whose `deploy` is not `renet-hash`.
2. A box that needs a machine runs first on the local ops VMs (`./rdc.sh --dev`), where iteration is free. That run is the proof and is recorded in agent/ledgers/live-proof.jsonl under the target `vm`.
3. Hostinger serves only a box that truly needs the real server, and only after the same check passed on a VM. A hostinger record without a `vm` row for the check is refused; `--vm-waived` stays the escape.

The full local `vm:check` stops gating bench boxes and still gates the ready flip.

### 14. A `kill` that never ends the desktop session

`~/.bashrc` defines and exports a `kill` function. It refuses process 1, `-1` (every process of the user), the user's `systemd`, the tmux server and GNOME, and hands everything else to the shell's own `kill`. Signal 0 always passes. An exported function reaches every bash started from a tmux window, the shells of the agents and their bash scripts included; a window opened before the change needs a restart of its agent.

```bash
bash -ic 'type -t kill; bash -c "type -t kill"'    # function, twice
```

It does not cover `pkill`, `killall`, `/usr/bin/kill`, `sh` scripts or a kill from another language.

The repository adds a second layer for its agent sessions: the guard `block_session_kill` (`.claude/rediacc_hooks/guards/`) reads a Bash call before it runs. It refuses a kill of a parent looked up in the same command, `-1`, a `pkill` or `killall` of a name that other sessions run too, and the commands that end the login session or the tmux server. A kill inside a script file or a program is seen by neither layer.

## What this does and doesn't guarantee

- When memory really runs out, something still gets killed. These settings choose what: browser tabs, IDE renderers and VMs go before tmux, GNOME Shell and agents.
- `avoid` is a preference, not an exemption. `omit` fits only where it is acceptable that systemd-oomd may then have nothing to kill and the kernel OOM killer acts instead.
- The kernel OOM killer (the last resort, after systemd-oomd) ranks by `oom_score_adj`. Here, user processes started from GNOME run at 200 (Claude included) and Electron apps at 300. Unprivileged users can raise a value but not lower it, so the safe direction is to start heavy throwaway jobs at 1000, for example `choom -n 1000 -- golangci-lint run`.

## Recovery

If sessions die anyway:

1. Find the conversations that were active at the time:
   ```bash
   find ~/.claude/projects -maxdepth 2 -name '*.jsonl' ! -path '*worklist*' \
     -newermt "<crash time> -1 hour" ! -newermt "<crash time> +5 min" -printf '%TT %p\n' | sort
   ```
   Directories like `*worklist-review*` and `*worklist-judge*` hold headless `claude -p` child runs, not interactive sessions.
2. If continuum didn't already restore the layout, restore it with prefix + `Ctrl-r`. Then resume each conversation in its pane from the right directory with `claude --resume <session-id>`, or `claude --resume` for the picker.
3. Tell an orchestrator session what happened before it continues. Ask it to audit its interrupted background agents (worktrees, leases, half-committed changes, ledger entries) and orphaned VMs, containers and locks, then resume in smaller waves.

## Undo

```bash
loginctl disable-linger "$USER"
rm -r ~/.config/systemd/user/tmux-spawn-.scope.d ~/.config/systemd/user/org.gnome.Shell@.service.d ~/.config/systemd/user/app-com.anthropic.Claude-.scope.d   # removes the avoid and the OOMPolicy drop-ins
sudo rm /etc/libvirt/hooks/qemu && sudo systemctl restart libvirtd
systemctl --user disable tmux.service && rm ~/.config/systemd/user/tmux.service
systemctl --user daemon-reload
sudo rm /etc/systemd/system.control/machine.slice.d/50-Memory{High,Max}.conf && sudo systemctl daemon-reload
sudo systemctl unmask tmp.mount    # /tmp is a tmpfs again after the next reboot
# then remove the tmux() function from ~/.bashrc and the plugin lines from ~/.tmux.conf
```
