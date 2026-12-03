---
title: "Installation"
description: "Install, update and roll back the rdc CLI on Linux, macOS and Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: en
---

# Installation

`rdc` is the only tool installed by hand, and it runs on the workstation. The server-side binary, `renet`, is uploaded by `rdc machine setup`. Pick one install method below, then verify it with `rdc --version`.

## Install script

Linux and macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

The binary lands in `$HOME/.local/bin`. Add that directory to `PATH` in the shell profile if it is missing.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

The binary lands in `%LOCALAPPDATA%\rediacc\bin`, and the installer offers to add it to `PATH`.

## Package managers

All repositories are under `releases.rediacc.com/<format>/<channel>/`. Replace `stable` with `edge` for the edge channel.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL-compatible)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** needs Node.js 24.15 or later:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

These package managers install the CLI only. Server operating systems are listed in [Requirements](/en/docs/requirements); Rocky and Alma 10 run the CLI but not as servers.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tags: `:stable` (also `:latest`), `:edge`, and `:<version>` for an immutable pin.

## Update and roll back

| Task | Command |
|------|---------|
| Update | `rdc update` |
| Check without installing | `rdc update --check-only` |
| Show version, channel and status | `rdc update --status` |
| Return to the previous version | `rdc update --rollback` |

## Release channels

`stable` receives a release after seven days on `edge`; `edge` receives every merge to main. Preview builds use a `pr-N` channel. The channel applies to install scripts, package repositories, Docker tags and `rdc update` alike. See [Release Channels](/en/docs/release-channels) for the trade-offs.

The install scripts default to `edge`, or to the channel already stored in an existing config. Select another channel by setting the variable on the shell that runs the script:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

A CLI installed from a pull-request preview site is configured for that preview automatically: updates and account commands follow the `pr-N` channel and server.

## Remote binary updates

Commands that change a machine, such as deploys, backups and `rdc machine setup`, install the matching `renet` on it first. When the binary changes, the route server restarts in one to two seconds. Routes keep serving from their last configuration, existing connections are unaffected and application containers are untouched. Read-only commands never replace the binary and print a warning when versions differ.

Skip the restart with `--skip-router-restart` or `REDIACC_SKIP_ROUTER_RESTART=1`.

## Related

- [Requirements](/en/docs/requirements)
- [Quick Start](/en/docs/quick-start)
- [Release Channels](/en/docs/release-channels)
- [Tools](/en/docs/tools)
