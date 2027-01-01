---
title: "Drošības noteikumi"
description: "Šifrēšana, piekļuves dati, smilškaste un resursdatora drošības politikas Rediacc repozitorijiem."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: lv
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Drošības noteikumi

Repozitoriji glabāšanā ir šifrēti un izolēti cits no cita. Tas ietekmē arī lietotņu un operatoru darbu. Svarīgākais ir apkopots šeit.

## Šifrēšana un piekļuves dati

- Standarta repozitorijiem **šifrēšana ir obligāta**, un katram repozitorijam ir sava atslēga.
- **Piekļuves dati ir CLI konfigurācijā**, noklusējuma konfigurācijai `~/.config/rediacc/rediacc.json`. Pazaudējot konfigurāciju, zūd piekļuve šifrētajiem sējumiem, tāpēc izveidojiet tās rezerves kopiju.
- **Nekad neiekļaujiet piekļuves datus komitos.** Izmantojiet `env_file`, repozitorija noslēpumus (skatiet [Repozitorija noslēpumi](/lv/docs/repositories-secrets)) un noslēpumus, ko ģenerē `up()`.
- **Izolācija.** Katra repozitorija Docker dēmons, tīkls un krātuve ir nošķirti no visiem citiem repozitorijiem ierīcē.

## Smilškaste

MI aģenti pēc noklusējuma strādā tikai ar atzarojumiem. Katram repozitorijam ir sava SSH atslēga, un katrs savienojums ir smilškastē: citus repozitorijus nevar lasīt, rakstīšana mājas direktorijā ir atsevišķa katram repozitorijam, un robežu nodrošina kodols.

`sudo` smilškastē neizdodas ar ziņojumu `no new privileges flag is set`. Tā tas ir paredzēts: smilškaste aizliedz privilēģiju paaugstināšanu, un repozitorija īpašniekam repozitorijā jau ir visas vajadzīgās atļaujas. Priviliģētu resursdatora darbu veiciet ārpus smilškastes vai no `up()` failā Rediaccfile, ko izvieto ar `rdc repo up`.

## Resursdatora drošības politikas

`rdc machine setup` neinstalē pielāgotu SELinux politiku vai AppArmor profilu. Katrā atbalstītā operētājsistēmā konteineri darbojas ar resursdatora noklusējuma politiku. Ja konteineru slānī vajag stingrāku ierobežošanu, tā jākonfigurē pirms izvietošanas.

| Operētājsistēma | Noklusējuma politika |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor ar standarta Docker konteinera profilu |
| Fedora 43, Oracle Linux 10 | SELinux piemērošanas režīmā, standarta konteinera konteksts; papildu politikas nav |
| Debian 13 | AppArmor pieejams, bet netiek piemērots visos domēnos; Docker profils tomēr ir spēkā |

Pakalpojums darbojas bez AppArmor profila ierobežojumiem tikai tad, ja tā compose failā ir norādīts `security_opt: [apparmor=unconfined]`. Ja iestatīšana neizdodas ar SELinux atteikumiem, skatiet [Problēmu novēršana](/lv/docs/troubleshooting).

## Saistītās lapas

- [Rediacc noteikumi](/lv/docs/rules-of-rediacc)
- [Prasības](/lv/docs/requirements)
- [Drošības modelis](/lv/docs/security-model)
