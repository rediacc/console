---
title: "Rediacc noteikumi"
description: "Vienošanās, kas lietotnei jāievēro, lai darbotos Rediacc repozitorijā: Rediaccfile, compose, izvietošana un biežākās kļūdas."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: lv
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediacc noteikumi

Katrs repozitorijs darbojas izolētā vidē ar savu Docker dēmonu, šifrētu sējumu un atsevišķu adrešu diapazonu. Lietotne, kas ievēro šīs lapas noteikumus, tur darbojas bez izmaiņām. Tīklam, krātuvei, migrācijai darbības laikā un drošībai ir savas lapas.

## Rediaccfile

- Katram repozitorijam vajadzīgs `Rediaccfile`, bash skripts ar dzīves cikla funkcijām.
- `up()` palaiž pakalpojumus, un `down()` tos aptur. `info()` nav obligāta, un tā parāda statusu.
- Failu ielasa ar komandu source, tāpēc tajā var lietot gan čaulas, gan vides mainīgos.

| Mainīgais | Apraksts |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Piemontētā repozitorija sakne |
| `REDIACC_NETWORK_ID` | Repozitorija izolētās vides identifikators |
| `REDIACC_REPOSITORY` | Repozitorija GUID |
| `{SVCNAME}_IP` | Pakalpojuma adrese, pakalpojuma nosaukums ar lielajiem burtiem |

Minimāls piemērs:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Lietojiet `renet compose`, nekad `docker compose`.** Tā ir Rediacc aģenta komanda ierīcē, un tā piemēro tīkla izolāciju, resursdatora tīklu, katra pakalpojuma adreses un pakalpojumu etiķetes.
- **Neiestatiet `network_mode`.** Katram pakalpojumam vienmēr tiek izmantots resursdatora tīkls.
- **Neiestatiet etiķetes, ko pievieno `renet compose`**, piemēram, `rediacc.service_ip`. Ar roku iestatāmās etiķetes ir uzskaitītas lapā [Maršrutēšanas etiķetes](/lv/docs/networking-labels).
- **`ports:` piesaistes tiek ignorētas.** HTTP maršrutam pievienojiet `rediacc.service_port` (pakalpojumam bez tā maršruta nav), bet citu portu pārsūtīšanai `rediacc.tcp_ports` vai `rediacc.udp_ports`.
- **Nestartējiet pakalpojumus ar vienkāršu `docker run`.** Šādu konteineru izdzēš, kad ierīci restartē vai repozitoriju aptur, kopā ar visu, ko tas ierakstījis ārpus sējuma. Compose pakalpojumus, ko startē `up()`, nākamajā startēšanā izveido no jauna.
- **Restartēšanas politikas ir drošas.** Tās tiek pārvaldītas automātiski, un apturētie konteineri tiek atkopti.
- **Bīstami iestatījumi tiek noraidīti.** `privileged: true`, `pid: host`, `ipc: host` un resursdatora sistēmas ceļu piemontēšana (bind mount) neizdodas gan compose, gan Docker API.

Katrā konteinerā `SERVICE_IP` satur tā adresi, bet `REDIACC_NETWORK_ID` repozitorija vides identifikatoru.

## Izvietošana

| Komanda | Ietekme |
|---------|--------|
| `rdc repo up` | Vajadzības gadījumā piemontē sējumu un izpilda `up()` |
| `rdc repo down` | Izpilda `down()`; `--unmount` arī aptur lietotnes Docker un aizslēdz sējumu |
| `rdc repo fork` | Izveido izolētu kopiju ar savu GUID un vidi, gatavu dažās sekundēs jebkuram lielumam, jo tā koplieto nemainītos datus ar oriģinālu |
| `rdc repo promote <fork>` | Aizstāj oriģināla datus ar atzarojuma datiem, saglabājot tā identitāti; vecie dati paliek kā rezerves atzarojums, un `promote` uz tā atgriež iepriekšējo stāvokli |

Pēc izvietošanas `repo up` un `repo fork --up` izvada URL šablonu katram pakalpojumam ar etiķeti `rediacc.service_port`. Maršruti sāk darboties dažas sekundes vēlāk. Brīdinājums „Proxy is not running” izstrādes vidēs ir tikai informatīvs.

Pārbaudīta atzarojuma paaugstināšana (promote) ir drošs atjaunināšanas ceļš: atzarojiet, atjauniniet atzarojumu, pārbaudiet un tad paaugstiniet.

## Biežākās kļūdas

| Kļūda | Tā vietā |
|---------|---------|
| `docker compose` failā Rediaccfile | `renet compose` |
| `privileged: true` | Nav vajadzīgs. Pakalpojums atsevišķas spējas pieprasa ar [etiķeti vai `cap_add`](/lv/docs/services-privileges#capability-labels) |
| IP adreses saglabātā konfigurācijā | Pakalpojumu nosaukumi, kas katrā atzarojumā norāda uz pareizo adresi |
| `rdc term connect -c`, lai apietu neizdevušos komandu | Ziņojiet par kļūmi ar `rdc feedback report` |
| Atlikumi pēc dzēšanas vecajā veidā | `rdc machine prune <machine>` |

## Saistītās lapas

- [Tīkla noteikumi](/lv/docs/rules-of-rediacc-networking) par adresēm, maršrutiem un krātuvi
- [Noteikumi migrācijai darbības laikā](/lv/docs/rules-of-rediacc-criu) par kontrolpunktiem un atjaunošanu
- [Drošības noteikumi](/lv/docs/rules-of-rediacc-security) par šifrēšanu, smilškasti un resursdatora politikām
- [Pakalpojumi](/lv/docs/services)
- [Migrācijas ceļvedis](/lv/docs/migration)
