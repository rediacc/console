---
title: "Uzraudzība: labošana"
description: "Izmantojiet drošos labojumus ierīču un repozitoriju darbspējas konstatējumiem, iestatiet apkopes logu un novērsiet ACME izaicinājumu sadursmes."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: lv
sourceHash: "c839e2225723c3cc"
---

# Uzraudzība: labošana

`rdc machine health` tikai ziņo. `rdc machine repair` rīkojas ar konstatējumiem, kam ir drošs labojums, un pēc tam vēlreiz pārbauda ierīci. Katrs labojums vispirms pārliecinās, ka tā konstatējums joprojām pastāv, tāpēc otrajā reizē komanda ziņo, ka darāmā nav.

## Labošanas palaišana

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Palaidiet ar `--dry-run`, lai redzētu, kas tiktu izpildīts.
2. Palaidiet bez tā, lai veiktu pēc noklusējuma atļautos labojumus.
3. Beigās izlasiet atkārtotās pārbaudes rezultātu. Izejas kods ir `0`, ja nekas nav palicis, `1`, ja paliek brīdinājumi vai tikai operatoram paredzēti punkti, un `2`, ja paliek kļūda vai kritisks konstatējums vai labojums neizdevās. Labošana nekad nebeidzas ar kodu `3`.

Katra darbība tiek ierakstīta ierīces žurnālā ar birku `rediacc-repair` un uzskaitīta `--output json` masīvā `actions`.

## Labojumu klases

| Klase | Uzvedība |
|---|---|
| `auto-safe` | Tiek izpildīts pēc noklusējuma |
| `auto-with-backup` | Tiek izpildīts tikai ar `--with-backup` pēc veiksmīga momentuzņēmuma; neizdevies momentuzņēmums atceļ labojumu |
| `operator-only` | Nekad netiek izpildīts. Komanda izdrukā, kas jāpalaiž ar roku |

Viss, kas dzēš nosauktus datus vai tērē naudu, ir `operator-only`.

| Konstatējums | Labojums |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Veikt trim un pēc tam iztīrīt apturētos konteinerus, nepiesaistītos sējumus un neizmantotos attēlus |
| `container.unhealthy`, `container.restart-loop` | Restartēt konteineru |
| Kāds Rediacc pakalpojums joprojām darbina aizstātu versiju (kods beidzas ar `.binary.replaced`) | Restartēt skartos repozitorija pakalpojumus (tikai apkopes logā) |
| `cert.expiry.near` | Restartēt starpniekserveri, lai tas atkārtoti mēģinātu pagarināt |
| `acme.challenge.cname-shared` | Pievienot ACME enkura ierakstu (skatiet tālāk) |
| `repo.health.warning`, `repo.health.error` | Palaist repozitorija `repair()` |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Izdrukāts kā palaižama komanda |

Par konstatējumiem, kam nav labojuma, piemēram, SMART kļūmēm, temperatūru, atmiņu un neizdevušos rezerves kopijas pārbaudi, tiek tikai ziņots. Tīrīšana nekad neskar Hub lietotāju mājas direktorijus.

## Apkopes logs

Daži labojumi tiek izpildīti tikai ierīces apkopes logā, ko pieraksta kā `HH:MM-HH:MM` pēc UTC (tas var iet pāri pusnaktij). Ierīce bez loga tos pati nekad neizpilda.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` ļauj ar roku palaist labojumus, kas paredzēti tikai logam.

## Repozitorija labošana

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Komanda izpilda `repair()` funkcijas, ko deklarē Rediaccfile ([Pakalpojumi](/lv/docs/services)), ar tām pašām klasēm. `repair()` bez deklarācijas ir `operator-only` un tiek izpildīta tikai pēc uzvednes vai ar `--yes`. Pēc tam darbspēju pārbauda vēlreiz, un izejas kods atbilst galīgajam līmenim: `0` viss kārtībā vai nav pārbaudes, `1` brīdinājums, `2` kļūda vai neizdevusies labošana.

## ACME izaicinājumu sadursmes

Aizstājējzīmes DNS ieraksts, kas ir CNAME, liek visiem `_acme-challenge.<host>` nosaukumiem sekot tam, tāpēc sertifikātu pagarināšanas saduras. Labojums, izmantojot starpniekservera Cloudflare pilnvaru, katram sadursmē esošajam nosaukumam pievieno TXT ierakstu ar vērtību `rediacc-acme-anchor` un pēc tam restartē starpniekserveri. Esošie ieraksti nekad netiek mainīti. Tas tiek izpildīts arī `rdc machine infra push` laikā.

Apzinātai deleģēšanai, piemēram, ja `_acme-challenge.mail.example.com` norāda uz citu zonu, ierakstiet sertifikāta nosaukumu `ACME_DELEGATED_NAMES` starpniekservera `config.env`. Uzskaitītajiem nosaukumiem enkurus nepievieno un par tiem neziņo. Bez lietojamas Cloudflare pilnvaras deleģēšanas gadījumā konstatējums paliek `operator-only`. Ja pārbaude nevar atrisināt nosaukumu, tā ziņo `acme.challenge.unknown` kā brīdinājumu.

## Saistītās lapas

- [Uzraudzība](/lv/docs/monitoring)
- [Pakalpojumi](/lv/docs/services)
- [Repozitoriji](/lv/docs/repositories)
