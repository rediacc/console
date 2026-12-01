# Workstation OOM survival: keeping tmux and Claude sessions alive

How to set up a Linux dev workstation (Ubuntu with GNOME and systemd) so that running out of memory doesn't take down the long-running tmux sessions that hold Claude Code agents, and how to recover if it happens anyway.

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

Useful commands for tracing a repeat:

```bash
journalctl --since "-6h" | grep -iE "oomd|Killed process|oom-kill|Removed session|Stopped user@"
journalctl -k --since "-6h" | grep -A200 "invoked oom-killer" | less   # kernel per-process table
```

## Machine changes

Apply these on every workstation that runs long-lived agent sessions. Replace `$USER` where a command needs it.

### 1. Enable linger (most important)

Keeps the per-user systemd manager, and every tmux pane under it, running after the user logs out or GNOME crashes.

```bash
loginctl enable-linger "$USER"
loginctl show-user "$USER" -p Linger    # Linger=yes
```

### 2. Mark tmux panes and GNOME Shell "avoid" for systemd-oomd

`ManagedOOMPreference=avoid` makes systemd-oomd pick other cgroups first (browser, VS Code, claude-desktop). It only gets marked cgroups when nothing else is left. For memory-pressure kills, the man page says the mark is honoured for user-owned cgroups when the monitored ancestor (`user@UID.service`) has the same owner.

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

`set-property` without `--runtime` persists to `/etc/systemd/system.control/machine.slice.d/50-Memory{High,Max}.conf`. On nuc12dcmi9 (61 GB RAM) the orchestrator session set these values after the incident. The six-VM fleet is configured for 14.5 GB in total, but `machine.slice` had peaked at 34.5 GB before the cap. Size the cap to the host: leave enough for the desktop, IDE, agents and build tools.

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
rm -r ~/.config/systemd/user/tmux-spawn-.scope.d ~/.config/systemd/user/org.gnome.Shell@.service.d   # removes both the avoid and the OOMPolicy drop-ins
sudo rm /etc/libvirt/hooks/qemu && sudo systemctl restart libvirtd
systemctl --user disable tmux.service && rm ~/.config/systemd/user/tmux.service
systemctl --user daemon-reload
sudo rm /etc/systemd/system.control/machine.slice.d/50-Memory{High,Max}.conf && sudo systemctl daemon-reload
# then remove the tmux() function from ~/.bashrc and the plugin lines from ~/.tmux.conf
```
