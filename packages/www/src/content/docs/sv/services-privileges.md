---
title: "Behörigheter och capabilities"
description: "Vad funktionerna i Rediaccfile får göra, hur en operatör ger dem mer och vilka etiketter för capabilities containrar kan begära."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: sv
sourceHash: "cdaecf96720e54a1"
---

# Behörigheter och capabilities

`up()` och `down()` körs som den universella användaren (`rediacc`), inte som root, i en sandlåda som begränsar var de kan läsa och skriva. Miljön byggs för funktionen: variablerna i [Tjänster](/sv/docs/services), repositoryts `REDIACC_SECRET_*`-värden och en minimal `PATH`. `sudo` är aldrig tillgängligt. En maskin vars kärna saknar sandlådan vägrar att köra `up()` och `down()` hellre än att köra dem utan begränsningar.

## Vad som misslyckas och hur du löser det

När en rad behöver mer än standardbehörigheten misslyckas den med sandlådans fel. Journalen och CLI:t skriver ut den berörda raden i Rediaccfile tillsammans med kommandot som ger behörigheten.

| En Rediaccfile gör | Den ser | Lösning |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Ta bort `sudo`. Steget behöver antingen inte root eller behöver en behörighet |
| `chown` eller `rm -rf` på en katalog som en container äger | `Operation not permitted` | Kör steget i en engångscontainer som root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Skriver `.env` eller andra filer i monteringen | Fungerar, filerna tillhör den universella användaren | Behövs inte |
| Läser en skyddad systemsökväg eller en blockenhet | `Permission denied` | Be en operatör om behörighet till sökvägen |
| Läser en hemlighet i en fil direkt | `Permission denied` | Använd `secrets:` i compose eller en hemlighet i env-läge |
| `nvidia-smi` utan behörighet till enheten | Enheten saknas | Ge behörighet till enheten, se [GPU:er](/sv/docs/gpu) |
| `sysctl -w` | `Permission denied` | Ställ in det en gång på maskinen som administratör |

## Ge mer åtkomst

Bara en operatör kan ge åtkomst, och det görs utanför repositoryt:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` lägger till en sökväg, skrivskyddad om inte `:rw` anges. Maskinen nekar en sökväg som når ett annat repository, datalagret eller Rediaccs egen konfiguration.
- `--root` kör funktionerna som root utan att behörigheten sänks. Ett sådant repository avvisas vid en kall säkerhetskopiering.
- En agent kan inte ge `--root` om inte operatören har satt `REDIACC_ALLOW_GRAND_REPO` innan agenten startade.
- En fork börjar utan behörigheter.

## Deklarera vad en Rediaccfile behöver

En kommentarrad anger ett krav. Den är bara en begäran och ger ingenting:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` jämför deklarationen med behörigheterna. Om en saknas nekas `up()` innan någon rad körs, och meddelandet skriver ut exakt det kommando som ger behörigheten. `down()` kontrollerar aldrig detta, så en redigerad kommentar kan inte hindra en operatörs `repo down`. `machine converge` hoppar över ett sådant repository som `needs_lifecycle_grant`.

## Etiketter för capabilities

Containrar startar med en minimal uppsättning Linux-capabilities. En tjänst begär fler med en compose-etikett:

| Etikett | Ger | Används för |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Kontrollpunkt och återställning med CRIU. `--checkpoint` accepteras inte i den här versionen. Se [Regler för livemigrering](/sv/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` och `/dev/net/tun` | En WireGuard-klient inuti containern |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Alla tjänster använder värdens nätverk, så stäng in en WireGuard-tunnel i en egen nätverksnamnrymd inuti containern för att hindra den från att ändra värdens routning. Alternativ som `privileged: true`, `pid: host` och `ipc: host` avvisas oavsett vad etiketterna säger, och repositoryts Docker-daemon besvarar dem med `403`.

## Relaterat

- [Tjänster](/sv/docs/services)
- [GPU:er](/sv/docs/gpu)
- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
