"""`python3 -m rediacc_ci.setup.gitlab_mirror_timer --install|--status|--remove`: the systemd --user timer that runs `rediacc_ci.ops.gitlab_mirror --run` every hour (operator ruling ASKED 2026-12-05, PR-TASK 29d3123a).

`--install` writes `rediacc-gitlab-mirror.service` and `.timer` under `~/.config/systemd/user` (OnCalendar=hourly, Persistent=true, so a run missed while the machine slept fires at the next boot or login), reloads the user manager and enables the timer now. It is IDEMPOTENT: a unit file already holding the wanted text is left alone, and a second install changes nothing. It refuses a lease tree, whose path vanishes at the lease's gc. `--remove` stops and deletes both. `--status` prints the timer's state and next trigger, then each branch's last backed-up sha and lag and the last run rows.

A user timer runs only while the user has a session unless lingering is on; the install says so when `loginctl` reports `Linger=no` and never changes it.
"""

from __future__ import annotations

import argparse
import pathlib
import shutil
import subprocess
import sys

from rediacc_ci.ops import gitlab_mirror

NAME = "rediacc-gitlab-mirror"
LEASE_HOLDER = "/.claude/worktrees/"
UNIT_DIR = pathlib.Path("~/.config/systemd/user")
CTL_S = 60.0


def console_root() -> pathlib.Path:
    return pathlib.Path(__file__).resolve().parents[3]


def unit_texts(root: pathlib.Path, python: str) -> dict[str, str]:
    service = (
        "[Unit]\n"
        "Description=Rediacc hourly GitLab backup of the development and landing branches, and the main mirror\n\n"
        "[Service]\n"
        "Type=oneshot\n"
        "WorkingDirectory=%(root)s\n"
        "Environment=PYTHONPATH=%(root)s/.ci\n"
        "ExecStart=%(python)s -m rediacc_ci.ops.gitlab_mirror --run --root %(root)s\n"
        "TimeoutStartSec=3600\n" % {"root": root, "python": python}
    )
    timer = (
        "[Unit]\n"
        "Description=Rediacc hourly GitLab mirror\n\n"
        "[Timer]\n"
        "OnCalendar=hourly\n"
        "Persistent=true\n"
        "Unit=%s.service\n\n"
        "[Install]\n"
        "WantedBy=timers.target\n" % NAME
    )
    return {NAME + ".service": service, NAME + ".timer": timer}


def _ctl(argv: list[str], runner=subprocess.run) -> subprocess.CompletedProcess:
    try:
        return runner(
            ["systemctl", "--user", *argv],
            capture_output=True,
            text=True,
            timeout=CTL_S,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(
            argv, 124, "", "systemctl --user %s timed out after %g s" % (" ".join(argv), CTL_S)
        )
    except OSError as exc:
        return subprocess.CompletedProcess(argv, 127, "", "systemctl is not runnable: %s" % exc)


def _why(proc: subprocess.CompletedProcess) -> str:
    text = (proc.stderr or proc.stdout or "").strip().splitlines()
    return text[-1][:240] if text else "no output"


def install(
    root: pathlib.Path, unit_dir: pathlib.Path, python: str, out, runner=subprocess.run
) -> int:
    if LEASE_HOLDER in str(root.resolve()) + "/":
        out.write(
            "gitlab-mirror-timer: %s is a lease tree; install from the main checkout\n" % root
        )
        return 1
    unit_dir.mkdir(parents=True, exist_ok=True)
    changed = []
    for name, text in unit_texts(root, python).items():
        path = unit_dir / name
        if path.exists() and path.read_text(encoding="utf-8") == text:
            continue
        path.write_text(text, encoding="utf-8")
        changed.append(name)
    out.write(
        "gitlab-mirror-timer: unit files %s\n"
        % ("written: " + ", ".join(changed) if changed else "already current")
    )
    if changed:
        proc = _ctl(["daemon-reload"], runner)
        if proc.returncode != 0:
            out.write(
                "gitlab-mirror-timer: daemon-reload failed rc=%d: %s\n"
                % (proc.returncode, _why(proc))
            )
            return 1
    proc = _ctl(["enable", "--now", NAME + ".timer"], runner)
    if proc.returncode != 0:
        out.write(
            "gitlab-mirror-timer: enable --now failed rc=%d: %s\n" % (proc.returncode, _why(proc))
        )
        return 1
    out.write("gitlab-mirror-timer: %s.timer enabled\n" % NAME)
    linger = (
        runner(
            ["loginctl", "show-user", "-p", "Linger", "--value"],
            capture_output=True,
            text=True,
            timeout=CTL_S,
            check=False,
        )
        if _has_loginctl()
        else None
    )
    if linger is not None and linger.stdout.strip() == "no":
        out.write(
            "gitlab-mirror-timer: Linger=no, so the timer runs only while this user has a session; `loginctl enable-linger` is the operator's to set\n"
        )
    return 0


def _has_loginctl() -> bool:
    return shutil.which("loginctl") is not None


def remove(unit_dir: pathlib.Path, out, runner=subprocess.run) -> int:
    code = 0
    proc = _ctl(["disable", "--now", NAME + ".timer"], runner)
    if (
        proc.returncode != 0
        and "not loaded" not in (proc.stderr or "")
        and "does not exist" not in (proc.stderr or "")
    ):
        out.write("gitlab-mirror-timer: disable failed rc=%d: %s\n" % (proc.returncode, _why(proc)))
        code = 1
    for suffix in (".timer", ".service"):
        path = unit_dir / (NAME + suffix)
        if path.exists():
            path.unlink()
            out.write("gitlab-mirror-timer: removed %s\n" % path)
    proc = _ctl(["daemon-reload"], runner)
    if proc.returncode != 0:
        out.write(
            "gitlab-mirror-timer: daemon-reload failed rc=%d: %s\n" % (proc.returncode, _why(proc))
        )
        code = 1
    return code


def status(root: pathlib.Path, unit_dir: pathlib.Path, out, runner=subprocess.run) -> int:
    installed = all((unit_dir / (NAME + s)).exists() for s in (".timer", ".service"))
    out.write("timer: %s\n" % ("installed" if installed else "NOT installed (--install)"))
    proc = _ctl(
        [
            "show",
            NAME + ".timer",
            "-p",
            "ActiveState",
            "-p",
            "NextElapseUSecRealtime",
            "-p",
            "LastTriggerUSec",
        ],
        runner,
    )
    if proc.returncode == 0:
        for line in proc.stdout.strip().splitlines():
            out.write("timer: %s\n" % line)
    else:
        out.write("timer: state unreadable rc=%d: %s\n" % (proc.returncode, _why(proc)))
    for line in gitlab_mirror.status_lines(root):
        out.write(line + "\n")
    return 0 if installed else 1


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="rediacc_ci.setup.gitlab_mirror_timer")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--install", action="store_true")
    group.add_argument("--status", action="store_true")
    group.add_argument("--remove", action="store_true")
    parser.add_argument("--unit-dir", default=str(UNIT_DIR.expanduser()))
    args = parser.parse_args(argv)
    unit_dir = pathlib.Path(args.unit_dir)
    if args.install:
        return install(console_root(), unit_dir, sys.executable, sys.stdout)
    if args.remove:
        return remove(unit_dir, sys.stdout)
    return status(console_root(), unit_dir, sys.stdout)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
