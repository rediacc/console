---
title: Arhitektūra
description: Ko Rediacc nodrošina katram repozitorijam - CLI un servera aģentu, izolētu Docker dēmonu un atsevišķu šifrēšanu katram repozitorijam, un kur atrodas konfigurācija
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: lv
sourceHash: "0044f3aacab2aaa9"
---

# Arhitektūra

Rediacc sastāv no divām daļām, kas sazinās pa SSH: `rdc` CLI operatora darbstacijā un Rediacc aģents katrā serverī. Šajā lapā ir aprakstīts, kā tās sadala darbu, kāda izolācija ir katram repozitorijam un kur atrodas konfigurācija.

## Visa uzbūve

Datplūsma no interneta caur reverso starpniekserveri nonāk servera repozitorijos. Katrs repozitorijs ir atsevišķa izolēta vienība:

- **Savs Docker dēmons.** Konteineri, attēli, tīkli un sējumi pieder vienam repozitorijam.
- **Savs privātā tīkla diapazons.** Katram pakalpojumam ir sava adrese, un dažādu repozitoriju konteineri nevar cits citu sasniegt.
- **Sava šifrēšanas atslēga.** Repozitorijs glabāšanā ir šifrēts, un atslēga glabājas klienta konfigurācijā.

Reversais starpniekserveris (Traefik) atrod strādājošos konteinerus visos repozitorijos un maršrutē uz tiem publisko datplūsmu bez starpniekservera manuālas konfigurēšanas. Skatiet [Tīkls](/lv/docs/networking).

## Divi rīki

- **rdc** darbojas operētājsistēmās macOS, Linux un Windows. Tas nolasa lokālo konfigurāciju, pieslēdzas serveriem pa SSH un vada Rediacc aģentu.
- **Rediacc aģents** darbojas serverī ar root tiesībām. Tas pārvalda šifrētos repozitorijus, to Docker dēmonus, pakalpojumu orķestrēšanu un reverso starpniekserveri. `rdc` to instalē un uztur atjauninātu.

Katra `rdc` komanda darbu veic pa SSH, tāpēc manuāli pieslēgties ar SSH nav vajadzības. Vienkāršu principu, kā nošķirt abas daļas, skatiet lapā [CLI un servera aģents](/lv/docs/cli-and-server-agent). Par lokālo testa klasteri skatiet [Eksperimentālās virtuālās mašīnas](/lv/docs/experimental-vms).

## Lietotājs rediacc

`rdc machine setup` izveido sistēmas lietotāju `rediacc`, kam pieder repozitoriju faili un kas izpilda Rediaccfile funkcijas. Neviens ar šo lietotāju nepierakstās. `rdc` pieslēdzas ar konfigurēto SSH lietotāju (piemēram, `deploy`), bet darbs ar repozitoriju notiek kā `rediacc`.

1. SSH lietotājam vajag `sudo` tiesības.
2. Visi repozitorija dati pieder lietotājam `rediacc` neatkarīgi no tā, kurš SSH lietotājs tos pārvalda.
3. Rediaccfile funkcijas `up()` un `down()` tiek izpildītas kā `rediacc`.

## Docker izolācija

Kad repozitorijs tiek palaists, tas saņem atsevišķu Docker dēmonu:

- Dažādu repozitoriju konteineri cits citu neredz.
- Katram repozitorijam ir sava attēlu kešatmiņa, tīkli un sējumi.
- Resursdatora paša Docker dēmons, ja tāds ir, paliek atsevišķi.

Rediaccfile funkcijas un repozitorija čaulas pareizo dēmonu sasniedz automātiski, jo `DOCKER_HOST` jau ir iestatīts. Dēmona dati atrodas šifrētajā repozitorijā, tāpēc ir izolēti no resursdatora un citiem repozitorijiem.

MI aģents, kas ieiet repozitorijā ar `rdc term connect <repo>`, saņem tādu pašu izolāciju: neprivileģētu `rediacc` sesiju, kas ierobežota ar šo repozitoriju un tā vienīgo dēmonu. Darbplūsma „vispirms atzarojums” katram uzdevumam piešķir savu atzarojumu, tāpēc aģents nekad neskar pamatrepozitoriju (produkcijas vidi). Skatiet [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety).

## Konfigurācijas struktūra

Viss CLI stāvoklis ir viens JSON fails mapē `~/.config/rediacc/`, piemēram, `rediacc.json`. Noklusējuma konfigurācija tiek izveidota pirmajā lietošanas reizē, bet `rdc config init <name>` izveido nosauktu konfigurāciju. Tiešam SSH ārējs pakalpojums nav vajadzīgs. Neobligātā [šifrētā konfigurācijas sinhronizācija](/lv/docs/config-storage) glabā to pašu failu katrai komandai. Par tā sadaļām un drošu rediģēšanu skatiet [Konfigurācijas struktūra](/lv/docs/architecture-config).

## Sīkāk

- [Krātuve un šifrēšana](/lv/docs/architecture-storage): šifrētie repozitoriji, krātuves aizmugursistēmas un Kubernetes repozitoriji
- [Konfigurācijas struktūra](/lv/docs/architecture-config): konfigurācijas fails un tā rediģēšana

## Saistītās lapas

- [CLI un servera aģents](/lv/docs/cli-and-server-agent)
- [Servera uzziņa](/lv/docs/server-reference)
- [Drošības modelis](/lv/docs/security-model)
