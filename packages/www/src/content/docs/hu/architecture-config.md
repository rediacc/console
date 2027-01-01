---
title: A konfiguráció felépítése
description: A CLI konfigurációs fájlja, az egyes szakaszok tartalma és a biztonságos szerkesztés módja
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: hu
sourceHash: "498de775a1d24bed"
---

# A konfiguráció felépítése

Minden konfiguráció egy JSON-fájl a `~/.config/rediacc/` könyvtárban. Az alapértelmezett a `rediacc.json`, az elnevezett konfiguráció fájlneve pedig a saját neve (`production.json`). A mezők cél szerint vannak csoportosítva, a legfelső szintű `schemaVersion` (jelenleg `3`) alapján pedig a CLI elutasítja a számára érthetetlen fájlokat.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Szakaszok

| Szakasz | Tartalom |
|---|---|
| `id`, `version` | Állandó UUID és egy minden módosítással növekvő számláló, amely a konfigurációtáron végzett párhuzamos szerkesztések észlelésére szolgál |
| `defaults` | Nem érzékeny alapértelmezések, például `machine`, `language` és `universalUser` |
| `credentials` | Az SSH-kulcspár és az ismert gazdagépek, valamint a DNS API-token |
| `resources.machines` | Az SSH-kapcsolat adatai gépenként |
| `resources.repositories` | Minden adattár GUID-ja és lemezkulcsa |
| `resources.backupStrategies` | Ütemezés, mód, megőrzés és célhelyek |
| `infra` | Tanúsítvány- és DNS-beállítások |
| `encryption.mode` | `plaintext` (alapértelmezett) vagy `master-password` |
| `remote` | Csak akkor van jelen, ha a konfiguráció a [titkosított konfigurációtárral](/hu/docs/config-storage) szinkronizál |

A `master-password` módban minden titok külön titkosítva van, és csak akkor jelenik meg jelszókérés, amikor egy parancs titkot olvas, így az `rdc machine list` sosem kér jelszót.

## Biztonságos szerkesztés

Szövegszerkesztő helyett inkább a CLI-t használja.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- A `config field set` egy értéket módosít. Az érzékeny mezőkhöz `--current` szükséges, amely igazolja, hogy a régi érték ismert.
- Titkot soha nem írunk a parancssorba. A `-` a standard bemenetről olvassa be, így az nem kerül be a shell előzményeibe és a folyamatlistába. Egy hívás egy értéket olvas be, ezért a `config field unset` először a régit távolítja el, majd a `--current null` jelzi, hogy nincs érték. Az az érték, amely nem titok, például egy port, maradhat a parancsban.
- A `config edit` emberek számára nyit szerkesztőt, amelyben a titkok ki vannak takarva. A `--dump` csak olvasható másolatot ír ki, amely szkriptek és ügynökök számára is biztonságos.
- A `config audit` minden módosítást, elutasítást és felfedést felsorol.

A fájl SSH-kulcsokat, lemezkulcsokat és tokeneket tartalmaz, ezért `0600` jogosultsággal íródik. Soha ne ossza meg, és ne tegye verziókezelés alá. Az érzékeny mezők [alapértelmezés szerint ki vannak takarva](/hu/docs/ai-agents-safety), nyílt szövegben pedig csak a `--reveal` kapcsolóval, interaktív terminálon jelennek meg.

## Szinkronizált konfigurációk

A szinkronizált konfiguráció csak titkosított tartalmat küld, a kiszolgáló pedig elutasítja azt az írást, amely a régi érték igazolása nélkül próbál érzékeny értéket módosítani, vagy kihagy egy védett mezőt. Lásd: [A konfigurációtár biztonsága](/hu/docs/config-storage-security) és [Biztonsági modell](/hu/docs/security-model).

## Kapcsolódó oldalak

- [Architektúra](/hu/docs/architecture)
- [Konfigurációtár](/hu/docs/config-storage)
- [Regisztrálás és szinkronizálás](/hu/docs/config-storage-sync)
