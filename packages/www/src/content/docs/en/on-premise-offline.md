---
title: "On-Premise Offline and CLI"
description: "Install the server on an air-gapped machine, and install and update the CLI from the on-premise server."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: en
---

# On-Premise Offline and CLI

Air-gapped machines install from a signed bundle built elsewhere. Once the server runs, the CLI can be installed from it and told to update from it. For the standard install, see [On-Premise Installation](/en/docs/on-premise).

## Install on an air-gapped machine

1. On a machine with internet access, build the bundle:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   The command prints a signer fingerprint. Carry it to the air-gapped side by a path other than the bundle.

2. Move the bundle to the workstation that reaches the machine, and start the install:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   The install verifies the bundle, calls nothing upstream and stops at the licensing step. It writes a certificate request file. Only `--tls byo` works offline.

3. On a machine online and logged in, mint the certificate:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Rerun the install from step 2 with `--cert cert.json`.

Upgrade the same way, with `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Install the CLI from the server

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

The script downloads the CLI from the server, reads the update channel from the server and writes a default config pointing at it. `rdc update` then checks the server. No channel variable is needed.

With no internet access, also set the releases location so updates come from the server and not the public CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Use several servers

Named configs keep environments apart. Each stores its own account server URL and API token, so switching configs switches the whole context.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variables

| Variable | Used by | Purpose |
|---|---|---|
| `REDIACC_SERVER_URL` | Install script | Account server URL |
| `REDIACC_RELEASES_URL` | Install script, updater | Release endpoint. Default: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Install script | Override the update channel detected from the server |
| `REDIACC_ACCOUNT_SERVER` | CLI | Override the account server for all commands |
| `REDIACC_UPDATE_CHANNEL` | CLI | Override the channel for `rdc update` |

The CLI learns the server's encryption public key, minimum supported CLI version and update channel from the server itself, so only the server URL is needed.

## Related

- [On-Premise Installation](/en/docs/on-premise)
- [On-premise licensing](/en/docs/on-premise-licensing)
- [Release Channels](/en/docs/release-channels)
