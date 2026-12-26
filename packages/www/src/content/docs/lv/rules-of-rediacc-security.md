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
sourceHash: "92afe2bc30b4bc06"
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

Vienīgais izņēmums ir konteiners ar etiķeti `rediacc.checkpoint=true`, kas darbojas bez AppArmor ierobežojumiem (skatiet [Noteikumi migrācijai darbības laikā](/lv/docs/rules-of-rediacc-criu)). Ja iestatīšana neizdodas ar SELinux atteikumiem, skatiet [Problēmu novēršana](/lv/docs/troubleshooting).

## Saistītās lapas

- [Rediacc noteikumi](/lv/docs/rules-of-rediacc)
- [Prasības](/lv/docs/requirements)
- [Drošības modelis](/lv/docs/security-model)
