---
title: "Uzraudzība"
description: "Pārbaudiet ierīču un repozitoriju darbspēju, konteinerus, pakalpojumus un krātuvi un palaidiet diagnostiku no CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: lv
sourceHash: "3f198cf606092ff9"
---

# Uzraudzība

CLI ziņo par ierīces, tās repozitoriju, konteineru un pakalpojumu, kā arī lokālās vides darbspēju. Katra pārbaude tikai lasa un atgriež izejas kodu, tāpēc tās pašas komandas der gan palaišanai ar roku, gan CI.

## Ierīces darbspēja

```bash
rdc machine health server-1
```

Pārskats aptver sistēmas resursus, konteinerus, systemd pakalpojumus, disku stāvokli, repozitoriju piemontējumus un aizņemto vietu, rezerves kopijas, licences, novecojušus Rediacc aģenta procesus, repozitoriju darbspēju un starpniekservera sertifikātus. Katram konstatējumam ir kods, smaguma pakāpe (`info`, `warning`, `error` vai `critical`), objekts un apraksts. Konstatējumiem, kam ir drošs labojums, ir arī `fix`.

| Izejas kods | Nozīme |
|---|---|
| `0` | Nav konstatējumu |
| `1` | Brīdinājums |
| `2` | Kļūda |
| `3` | Kritiski: disks sāk bojāties vai kāds konteiners vai pakalpojums nemitīgi restartējas |

Pievienojiet `--output json`, lai iegūtu pilnu pārskatu, tostarp `findings` un vienu `repo_health` ierakstu katram repozitorijam.

Sertifikāti, kam līdz derīguma beigām mazāk par 21 dienu, rada `cert.expiry.near` (brīdinājumu, bet mazāk par 7 dienām kļūdu). Starpniekserveris pagarina sertifikātus 30 dienas iepriekš, tāpēc brīdinājums nozīmē, ka pagarināšana neizdodas jau vairākas dienas. `acme.challenge.cname-shared` atzīmē DNS ierakstus, kuru dēļ pagarināšanas saduras. Abas problēmas novērš ar [labošanu](/lv/docs/monitoring-repair).

## Repozitorija darbspēja

Rediaccfile var definēt funkciju `health()`: izejas kods `0` nozīmē kārtībā, `1` brīdinājumu un `2` kļūdu ([Pakalpojumi](/lv/docs/services)).

```bash
rdc repo health my-app@server-1
```

Repozitorijs bez `health()` pārbaudes izdrukā **no check** un beidzas ar `0`; to nekad neuzrāda kā darbspējīgu. Pārbaude, kurai iestājas noildze, kuru pārtrauc vai kura nevar sasniegt ierīci, ir kļūda. `rdc machine health` izpilda katra piemontētā repozitorija pārbaudi un sliktāko līmeni ietver savā izejas kodā.

## Konteineri, pakalpojumi un repozitoriji

`rdc machine status` katram skatam pieņem vienu karodziņu. Katrs skats pieņem `--output json`.

| Komanda | Rāda |
|---|---|
| `rdc machine status server-1` | Resursdatora, atmiņas, diska, datu krātuves un katra repozitorija pārskatu |
| `rdc machine status server-1 --containers` | Konteinera stāvokli, darbspēju, CPU, atmiņu un repozitoriju, kam tas pieder |
| `rdc machine status server-1 --services` | systemd vienības, stāvokli un restartēšanu skaitu |
| `rdc machine status server-1 --repositories` | Lielumu, piemontēšanas stāvokli, Docker dēmonu, konteinerus un aizņemto diska vietu |

`--health-check` pievieno aktīvas konteineru pārbaudes. `--stability-check` atzīmē neizdevušās vienības un vienības, kas restartētas vairāk nekā 3 reizes. `--search <text>` filtrē repozitorijus pēc nosaukuma vai piemontēšanas ceļa.

## Krātuves stāvoklis

`rdc machine status server-1 --storage-health` parāda katra repozitorija kvotu, iedalīto vietu, unikālos un koplietotos datus un atgūstamo vietu, kā arī pūla kopsavilkumu. Skatiet [Uzraudzība: krātuves stāvoklis un integritātes pārbaude](/lv/docs/monitoring-storage).

## Labošana

`rdc machine repair` piemēro drošos darbspējas konstatējumu labojumus un pārbauda vēlreiz. Klases, apkopes logi, repozitorija labošana un ACME enkurs aprakstīti lapā [Uzraudzība: labošana](/lv/docs/monitoring-repair).

## Diagnostika

```bash
rdc doctor
```

`rdc doctor` pārbauda CLI, Node.js, Rediacc aģentu, Docker, aktīvo konfigurāciju, SSH atslēgu un lokālo virtuālo mašīnu atbalstu. Katra pārbaude uzrāda OK, Warning vai Error, un izejas kods atbilstoši ir `0`, `1` vai `2`. Ja kaut kas neizdodas, vispirms palaidiet šo komandu.

## Pakalpojumu gatavība izvietošanas laikā

`repo up` laikā pakalpojumiem, kurus Docker uzrāda kā darbspējīgus, uzticas uzreiz. Citus HTTP pakalpojumus pārbauda pa TCP līdz 15 sekundēm. [Docker darbspējas pārbaude](https://docs.docker.com/reference/dockerfile/#healthcheck) lēni startējošiem pakalpojumiem dod izvietošanai skaidru gatavības signālu.

## Saistītās lapas

- [Uzraudzība: labošana](/lv/docs/monitoring-repair)
- [Uzraudzība: krātuves stāvoklis un integritātes pārbaude](/lv/docs/monitoring-storage)
- [Problēmu novēršana](/lv/docs/troubleshooting)
- [Pakalpojumi](/lv/docs/services)
- [SIEM integrācija](/lv/docs/siem-integration)
