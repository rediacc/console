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
proofs:
  - id: telemetry-decision
    ref: packages/cli/src/services/telemetry/telemetry-switch.ts#telemetryState
    hash: 'f1c3d80b8ade'
  - id: telemetry-command
    ref: packages/cli/src/commands/telemetry.ts#registerTelemetryCommand
    hash: '96fad5ecacf9'
  - id: telemetry-question
    ref: packages/cli/src/services/telemetry/telemetry-question.ts#personCanAnswer
    hash: 'e657ac1b2746'
  - id: telemetry-login
    ref: packages/cli/src/services/telemetry/otlp-credentials.ts#fetchOtlpCredentials
    hash: 'e98b0c55019a'
  - id: telemetry-to-agent
    ref: packages/cli/src/services/telemetry/otlp-credentials.ts#agentTelemetry
    hash: 'ff30032d20ab'
  - id: telemetry-org
    ref: private/account/src/services/org-telemetry.service.ts#OrgTelemetryService
    hash: '543d4d6e6665'
  - id: closed-place-list
    ref: packages/shared/src/legal/closed-places.ts#CLOSED_PLACES
    hash: '939c84d0aa17'
  - id: closed-place-download
    ref: workers/www/src/closed-places.ts#refuseClosedDownload
    hash: 'baab6555a89f'
  - id: closed-place-account
    ref: private/account/src/middleware/closed-place.ts#openPlace
    hash: '2dbf56bd2ddb'
  - id: closed-place-order
    ref: private/account/src/pricing/customer-countries.ts#CUSTOMER_COUNTRIES
    hash: 'ff092c0c34d9'
  - id: closed-place-update
    ref: packages/cli/src/services/update/updater.ts#httpError
    hash: '055d8e937d50'
---

# Installation

`rdc` is the only tool installed by hand, and it runs on the workstation. The Rediacc agent on the server is installed by `rdc machine setup`. Pick one install method below, then verify it with `rdc --version`.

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

Commands that change a machine, such as deploys, backups and `rdc machine setup`, install the matching Rediacc agent on it first. The update does not interrupt traffic: routes keep serving from their last configuration, existing connections are unaffected and application containers are untouched. Read-only commands never replace the agent and print a warning when versions differ.

Skip the proxy route refresh after an update with `--skip-router-restart` or `REDIACC_SKIP_ROUTER_RESTART=1`.

## Usage data
<!-- proof: telemetry-decision, telemetry-command, telemetry-question, telemetry-login, telemetry-to-agent, telemetry-org -->

`rdc` sends usage data, for example which command ran, how long it took and whether it failed, only after a person has said yes. It asks once at a terminal, during `rdc auth login` or `rdc config init`. The [Telemetry Policy](/en/telemetry-policy) lists everything. The answer can be changed at any time:

| Task | Command |
|------|---------|
| Say no | `rdc telemetry off` |
| See the question again and answer it | `rdc telemetry on` |
| Show on or off, and why | `rdc telemetry status` |

The answer covers every config and every `rdc` command of the same user account. It is stored on the device only and never synced. No answer, or one that cannot be read, counts as no: `rdc` then opens no connection for usage data. A script, a CI job or an AI agent is never asked, and `rdc telemetry on` refuses them. The environment variables `REDIACC_TELEMETRY_DISABLED=1` and `CI` keep usage data off even after a yes.

The Rediacc agent on a server sends usage data only when the owner of the organization has allowed it in the organization settings of the portal. When `rdc` starts the agent, the answer on the device must be yes as well. The same settings page switches usage data off for all computers of the organization, and the statistics of the hosted console.

The switch on a device does not reach:

- Other people, other user accounts and other devices. Each has its own answer.
- Commands that run in the hosted console or through a proxy. The Telemetry Policy says what is recorded there.
- Work that is already running. A job on a machine keeps the setting it started with, and a running command can still send its last performance profile.

Scheduled backups and other timers on a machine run without `rdc` and send no usage data.

## Closed countries
<!-- proof: closed-place-list, closed-place-download, closed-place-account, closed-place-order, closed-place-update -->

European Union law closes Russia, Belarus and North Korea to this software. The check looks at the country of the network address at that moment. It asks nobody for a nationality and does not search for a VPN or Tor.

| Place | Download and updates | New account | Free license | Paid order |
|------|------|------|------|------|
| Russia, Belarus, North Korea | No | No | No | No |
| Iran, Syria, Cuba, the occupied parts of Ukraine | Yes | Yes | Yes | No |

A closed door answers with HTTP status 451 and a short text. The documentation and the public source code stay open everywhere.

For a customer who travels to Russia, Belarus or North Korea:

- Running apps go on. Installed licenses stay valid until their own end date, and servers in other countries renew theirs as usual.
- Signing in to an existing account works.
- `rdc update` and a new or renewed license are refused with a message that names the reason.

After a refusal by mistake, for example because of a wrong network address, write to contact@rediacc.com.

## Related

- [Requirements](/en/docs/requirements)
- [Quick Start](/en/docs/quick-start)
- [Release Channels](/en/docs/release-channels)
- [Tools](/en/docs/tools)
