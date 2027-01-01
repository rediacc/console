---
title: "Pakalpojumi"
description: "Izvietojiet un pārvaldiet konteinerizētus pakalpojumus ar Rediaccfile: palaišana, apturēšana, lielapjoma darbības un compose noteikumi, ko ievēro katrs pakalpojums."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: lv
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Pakalpojumi

Pakalpojumi ir konteineri, ko darbina repozitorijs. **Rediaccfile**, Bash skripts repozitorijā, nosaka, kā tos palaiž un aptur, un `renet compose`, Rediacc aģenta komanda ierīcē, tos darbina repozitorija paša Docker dēmonā.

## Rediaccfile

Rediaccfile sauc `Rediaccfile` vai `rediaccfile`, un tas atrodas repozitorija saknē vai pirmā līmeņa apakšdirektorijā. Slēptās direktorijas tiek izlaistas. Failu ielasa ar source, tāpēc tā funkcijas izmanto vienu čaulu un redz eksportēto vidi.

| Funkcija | Kad izpildās | Kļūmes gadījumā |
|---|---|---|
| `up()` | Repozitorijs startē | Kļūme saknē aptur visu. Kļūmi apakšdirektorijā ieraksta žurnālā, un pārējās turpina |
| `down()` | Repozitorijs apstājas | Pēc labākajām iespējām: mēģina izpildīt katru Rediaccfile |
| `health()` | Notiek darbspējas pārbaude | Izejas kods `0` kārtībā, `1` brīdinājums, `2` kļūda, `75` vēl iesilst |
| `repair()` | `rdc repo repair` | Salabo to, ko ziņoja tā paša faila `health()` |

Neviena funkcija nav obligāta. Minimāls fails:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Lietojiet `renet compose --`, nevis `docker compose`: tas piemēro resursdatora tīklu, piešķir IP adreses un pievieno starpniekserverim vajadzīgās etiķetes, bet parasto `docker compose` noraida. Nelietojiet `sudo docker`: `sudo` atmet `DOCKER_HOST`, un Rediacc to bloķē.

### Secība un izkārtojums

`up` vispirms izpilda sakni, tad apakšdirektorijas no A līdz Z. `down` izpilda apakšdirektorijas no Z līdz A, tad sakni. Katrai neatkarīgai pakalpojumu grupai ir sava apakšdirektorija ar savu Rediaccfile un compose failu.

### Vide

| Mainīgais | Apraksts |
|---|---|
| `REDIACC_WORKING_DIR` | Repozitorija montēšanas ceļš |
| `REDIACC_REPOSITORY` | Repozitorija GUID |
| `REDIACC_NETWORK_ID` | Repozitorija izolētās vides identifikators |
| `DOCKER_HOST` | Repozitorija paša Docker dēmons |
| `{SERVICE}_IP` | Katra pakalpojuma adrese, piemēram, `POSTGRES_IP` |

Darbspējas pārbaudes, labošana, noildzes un apturēšanas norise aprakstītas lapā [Rediaccfile dzīves cikls](/lv/docs/services-lifecycle).

## Palaišana un apturēšana

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` vajadzības gadījumā piemontē repozitoriju, palaiž tā Docker dēmonu, no compose failiem izveido pakalpojumu karti un katrā Rediaccfile izpilda `up()`. Pēc tam izvadē uzskaitīti katra pakalpojuma starpniekservera maršruti, un pielāgotie domēni redzami kā primārais URL.

| Karodziņš | Attiecas uz | Apraksts |
|---|---|---|
| `--no-start` | `up` | Piemontēt un sagatavot, neizpildot `up()` |
| `--no-wait` | `up` | Atgriezties, tiklīdz konteineri startē. Darbspējas pārbaudes pabeidz fonā |
| `--unmount` | `down` | Apturēt arī Docker dēmonu un atmontēt repozitoriju |
| `--skip-router-restart` | abas | Neatsvaidzināt starpniekservera maršrutus |

Pēc `up()` katru HTTP pakalpojumu pārbauda, līdz tas pieņem savienojumus, lai pirmais pieprasījums nesaņemtu starpniekservera kļūdu 502. Pārbaude beidzas pēc 15 sekundēm, un `--no-wait` to izlaiž.

## Lielapjoma darbības

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` aptur arī atzarojumus. `up --all` palaiž atzarojumus tikai ar `--include-forks` un nosauc katru, ko izlaiž, kopā ar komandu, kas to palaiž.

| Karodziņš | Apraksts |
|---|---|
| `--include-forks` | Tikai `up`: palaist arī atzarojumus |
| `--dry-run` | Parādīt, kas notiktu |
| `--parallel` | Tikai `up`: izpildīt darbības paralēli |
| `--concurrency <n>` | Tikai `up`: lielākais vienlaicīgo darbību skaits (noklusējums 3) |

## Noslēpumi compose failā

Īstus piekļuves datus neglabājiet repozitorija compose un `.env` failos, jo atzarojumi tos manto. [Repozitorija noslēpumus](/lv/docs/repositories-secrets) ievada izvietošanas brīdī, un tos nekopē uz atzarojumiem.

## Saistītās lapas

- [Rediaccfile dzīves cikls](/lv/docs/services-lifecycle): darbspēja, labošana, noildzes
- [Privilēģijas un spējas](/lv/docs/services-privileges)
- [Pakalpojumu tīkls](/lv/docs/services-networking)
- [Automātiska palaišana pēc ierīces ieslēgšanas](/lv/docs/services-autostart)
- [Tīkls](/lv/docs/networking) un [CLI un servera aģents](/lv/docs/cli-and-server-agent)
