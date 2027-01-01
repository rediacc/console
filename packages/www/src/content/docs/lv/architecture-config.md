---
title: "Konfigurācijas struktūra"
description: "CLI konfigurācijas fails, ko satur katra sadaļa un kā to droši rediģēt"
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: lv
sourceHash: "498de775a1d24bed"
---

# Konfigurācijas struktūra

Katra konfigurācija ir viens JSON fails direktorijā `~/.config/rediacc/`. Noklusējuma fails ir `rediacc.json`, bet nosauktai konfigurācijai faila nosaukums ir tās nosaukums (`production.json`). Lauki ir grupēti pēc nozīmes, un augstākā līmeņa `schemaVersion` (pašlaik `3`) ļauj CLI noraidīt failus, ko tas nesaprot.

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

## Sadaļas

| Sadaļa | Saturs |
|---|---|
| `id`, `version` | Nemainīgs UUID un skaitītājs, kas pieaug ar katru izmaiņu; pēc tā konfigurāciju krātuvē atklāj vienlaicīgas rediģēšanas |
| `defaults` | Nesensitīvas noklusējuma vērtības, piemēram, `machine`, `language` un `universalUser` |
| `credentials` | SSH atslēgu pāris un zināmie resursdatori, kā arī DNS API pilnvara |
| `resources.machines` | SSH savienojuma dati katrai ierīcei |
| `resources.repositories` | Katra repozitorija GUID un diska atslēga |
| `resources.backupStrategies` | Grafiks, režīms, glabāšanas noteikumi un galamērķi |
| `infra` | Sertifikātu un DNS iestatījumi |
| `encryption.mode` | `plaintext` (noklusējums) vai `master-password` |
| `remote` | Ir tikai tad, ja konfigurācija tiek sinhronizēta ar [šifrēto konfigurāciju krātuvi](/lv/docs/config-storage) |

Ar `master-password` katru noslēpumu šifrē atsevišķi, un uzvedne parādās tikai tad, kad komanda noslēpumu lasa, tāpēc `rdc machine list` nekad neko neprasa.

## Droša rediģēšana

Teksta redaktora vietā izmantojiet CLI.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` maina vienu vērtību. Sensitīviem laukiem vajag `--current`, kas pierāda, ka vecā vērtība ir zināma.
- Noslēpumu nekad neraksta komandrindā. `-` to nolasa no stdin, tāpēc tas nenonāk čaulas vēsturē un procesu sarakstā. Viens izsaukums nolasa vienu vērtību, tāpēc `config field unset` vispirms noņem veco, un `--current null` pēc tam norāda, ka vērtības nav. Vērtība, kas nav noslēpums, piemēram, ports, var palikt komandrindā.
- `config edit` atver cilvēkiem paredzētu redaktoru ar maskētām vērtībām. `--dump` izdrukā tikai lasāmu kopiju, ko droši var izmantot skripti un aģenti.
- `config audit` uzskaita katru izmaiņu, atteikumu un atklāšanu.

Failā ir SSH atslēgas, disku atslēgas un pilnvaras, tāpēc to ieraksta ar `0600` atļaujām. Nekad to nekopīgojiet un neievietojiet Git repozitorijā. Sensitīvie lauki [pēc noklusējuma ir maskēti](/lv/docs/ai-agents-safety), un atklātā tekstā tie redzami tikai ar `--reveal` interaktīvā terminālī.

## Sinhronizētās konfigurācijas

Sinhronizēta konfigurācija sūta tikai šifrētu saturu, un serveris noraida ierakstu, kas mēģina mainīt sensitīvu vērtību, nepierādot veco, vai kas izmet aizsargātu lauku. Skatiet [Konfigurāciju krātuves drošība](/lv/docs/config-storage-security) un [Drošības modelis](/lv/docs/security-model).

## Saistītās lapas

- [Arhitektūra](/lv/docs/architecture)
- [Konfigurāciju krātuve](/lv/docs/config-storage)
- [Reģistrēšana un sinhronizēšana](/lv/docs/config-storage-sync)
