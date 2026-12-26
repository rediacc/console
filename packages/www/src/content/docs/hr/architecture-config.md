---
title: Struktura konfiguracije
description: Konfiguracijska datoteka CLI-ja, što koji odjeljak sadrži i kako je sigurno urediti
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: hr
sourceHash: "498de775a1d24bed"
---

# Struktura konfiguracije

Svaka je konfiguracija jedna JSON datoteka u `~/.config/rediacc/`. Zadana je `rediacc.json`, a imenovana konfiguracija koristi svoj naziv kao naziv datoteke (`production.json`). Polja su grupirana po namjeni, a polje `schemaVersion` na najvišoj razini (trenutačno `3`) omogućuje CLI-ju da odbije datoteke koje ne razumije.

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

## Odjeljci

| Odjeljak | Sadržaj |
|---|---|
| `id`, `version` | Nepromjenjivi UUID i brojač koji raste sa svakom promjenom, a služi za otkrivanje istodobnih izmjena u spremištu konfiguracija |
| `defaults` | Neosjetljive zadane vrijednosti kao što su `machine`, `language` i `universalUser` |
| `credentials` | Par SSH ključeva i poznati poslužitelji te DNS API token |
| `resources.machines` | Podaci za SSH vezu po stroju |
| `resources.repositories` | GUID i ključ diska svakog repozitorija |
| `resources.backupStrategies` | Raspored, način rada, čuvanje i odredišta |
| `infra` | Postavke certifikata i DNS-a |
| `encryption.mode` | `plaintext` (zadano) ili `master-password` |
| `remote` | Postoji samo kada se konfiguracija sinkronizira sa [šifriranim spremištem konfiguracija](/hr/docs/config-storage) |

Uz `master-password` svaka se tajna šifrira zasebno, a upit se pojavljuje tek kada naredba čita tajnu, pa `rdc machine list` nikada ne pita.

## Sigurno uređivanje

Dajte prednost CLI-ju pred uređivačem teksta.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` mijenja jednu vrijednost. Osjetljiva polja traže `--current`, čime se dokazuje da znate staru vrijednost.
- Tajna nikada ne stoji u naredbenom retku. `-` je čita sa standardnog ulaza (stdin), pa ona ne ostaje u povijesti ljuske ni na popisu procesa. Jedan poziv čita jednu vrijednost, zato `config field unset` najprije uklanja staru, a `--current null` zatim kaže da vrijednosti nema. Vrijednost koja nije tajna, na primjer port, može ostati u naredbenom retku.
- `config edit` otvara uređivač sa skrivenim vrijednostima, namijenjen ljudima. `--dump` ispisuje kopiju samo za čitanje koja je sigurna za skripte i agente.
- `config audit` prikazuje svaku promjenu, odbijanje i otkrivanje.

Datoteka sadrži SSH ključeve, ključeve diska i tokene, pa se zapisuje s dopuštenjima `0600`. Nikada je nemojte dijeliti ni spremati u Git. Osjetljiva su polja [zadano skrivena](/hr/docs/ai-agents-safety) i prikazuju se u čitljivom obliku samo uz `--reveal` na interaktivnom terminalu.

## Sinkronizirane konfiguracije

Sinkronizirana konfiguracija šalje samo šifrirani sadržaj, a poslužitelj odbija upis koji pokušava promijeniti osjetljivu vrijednost bez dokaza da je stara poznata ili koji ispušta zaštićeno polje. Pogledajte [Sigurnost pohrane konfiguracija](/hr/docs/config-storage-security) i [Sigurnosni model](/hr/docs/security-model).

## Povezano

- [Arhitektura](/hr/docs/architecture)
- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Upis i sinkronizacija](/hr/docs/config-storage-sync)
