---
title: "Provisionering i molnet"
description: "Skapa och ta bort servrar hos en molnleverantör med rdc CLI, inklusive konfigurering och proxyinställningar."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: sv
sourceHash: "c11ae943b94e8040"
---

# Provisionering i molnet

I stället för att skapa en server för hand registrerar du en molnleverantör en gång och låter `rdc machine provision` skapa den virtuella maskinen, registrera den och konfigurera den. Provisioneringen går genom [OpenTofu](https://opentofu.org/), som måste vara installerat på arbetsstationen.

## Förbered

1. Installera OpenTofu från [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Registrera en SSH-nyckel i konfigurationen, så att nya servrar litar på den:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Exportera leverantörens API-token i en miljövariabel. Tokenen anges aldrig på kommandoraden.

## Lägg till en leverantör

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Alternativ | Beskrivning |
|--------|-------------|
| `--provider <source>` | Känd leverantör som `linode/linode` eller `hetznercloud/hcloud`. Bara ett fåtal är testade. Inställningarna för AWS, Azure och Google Cloud är inte testade än |
| `--source <source>` | OpenTofu-källa för en egen leverantör, med `--resource`, `--ipv4-output` och `--ssh-key-attr` för att mappa den |
| `--token-env <var>` | Miljövariabel som innehåller API-tokenen |
| `--region <region>`, `--type <type>`, `--image <image>` | Standardvärden för nya maskiner |
| `--ssh-user <user>` | SSH-användare, `root` som standard |

Antingen `--provider` eller `--source` krävs. `rdc provider list` visar registrerade leverantörer och `rdc provider remove <name>` tar bort en.

## Provisionera en maskin

```bash
rdc machine provision prod-2 --provider my-linode
```

Kommandot:

1. Skapar den virtuella maskinen.
2. Väntar på SSH.
3. Registrerar maskinen i konfigurationen.
4. Installerar Rediacc-agenten och dess beroenden.
5. Konfigurerar proxyn och DNS och tar basdomänen från syskonmaskiner om inte `--base-domain` anges.

`--region`, `--type` och `--image` åsidosätter leverantörens standardvärden för en maskin. `--no-infra` hoppar över steget med proxy och DNS, och `--debug` skriver ut detaljerade utdata.

## Avveckla en maskin

```bash
rdc machine deprovision prod-2
```

Kommandot raderar den virtuella maskinen och tar bort den från konfigurationen. Det ber om bekräftelse om inte `--force` anges, och fungerar bara för maskiner som har skapats med `machine provision`. `--archive-repos` arkiverar konfigurationsposterna för repositoryn som finns på maskinen, med inloggningsuppgifterna kvar och möjliga att återställa.

Kommandot listar först repositoryn på maskinen. Det nekas, även med `--force`, när något av dem inte nämns i den aktuella konfigurationen eller när listan inte kan läsas, eftersom en annan konfigurations repository skulle gå förlorat. En maskin som är borta eller inte längre svarar tar du bort ur konfigurationen med `rdc machine remove prod-2`, som inte förstör något. En server som fortfarande finns raderar du sedan hos leverantören.

## Relaterat

- [Konfigurera en maskin](/sv/docs/setup) för servrar som skapats för hand
- [Konfigurera publik trafik](/sv/docs/setup-infrastructure) för steget med proxy och DNS
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore) för att skydda repositoryn före avvecklingen
