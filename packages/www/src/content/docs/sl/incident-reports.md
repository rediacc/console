---
title: "Poročila o incidentih: po stopnjah, podpisana in preverljiva"
description: "Ustvarite zgodnje opozorilo, priglasitev in končno poročilo o incidentu kot JSON, STIX 2.1 ali PDF, podpisana in preverljiva, s polji, preslikanimi na NIS2 in GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: sl
sourceHash: "e5e95424f08100dd"
---

# Poročila o incidentih

Razglašen incident ([Odziv na incidente](/sl/docs/incident-response)) ustvari tri poročila po stopnjah za oddajo regulatorju. Poročila so načrtovana in pri uporabniških računih, ki jih gosti Rediacc, še niso na voljo. Rediacc dokumente ustvari iz dokazov. Ali je incident pomemben ali ga je treba priglasiti, ostaja presoja stranke, in to piše v vsakem poročilu. Rediacc v imenu stranke ne odda ničesar.

## Stopnje

Vsaka stopnja prevzame razdelke prejšnje.

| Stopnja | Rok | Doda |
|---|---|---|
| Zgodnje opozorilo | 24 ur po seznanitvi | Glavo, časovnico, kazalnike ogroženosti, sum zlonamernosti in čezmejni vpliv |
| Priglasitev | 72 ur po seznanitvi | Začetno oceno, vpliv na podatke in tehnike ATT&CK |
| Končno poročilo | En koledarski mesec po priglasitvi | Temeljni vzrok in ukrepe za ublažitev |

Končno poročilo sledi priglasitvi, zato najprej ustvarite priglasitev. Pri vsakem dejstvu je navedeno, kako je znano: je opaženo v dokazih, ga je vnesla stranka ali je sklepano. Sklepano dejstvo ima stopnjo zaupanja in razlog. Oceno, kategorije podatkov, države članice, domnevni vzrok, sprejete ukrepe, kontaktno točko in tehnike vnesete na strani incidenta, preden ustvarite poročilo.

## Ustvarjanje poročila

Kjer so poročila na voljo, se ustvarijo tako:

1. Odprite stran incidenta in izpolnite podatke stranke za to stopnjo.
2. Prenesite stopnjo v želeni obliki ali zaženite:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` velja samo skupaj z `--stage` in ima privzeto vrednost `json`. Datoteka je poimenovana po ID poročila.

| Oblika | Uporaba |
|---|---|
| JSON | Kanonična, preverljiva oblika |
| STIX 2.1 | Sveženj kazalnikov za orodja za obveščanje o grožnjah |
| PDF | Berljiv dokument z omejitvijo odgovornosti, kodo QR in zgoščeno vrednostjo poročila v nogi vsake strani |

Poročila PDF so na voljo v vseh jezikih spletnega mesta.

## Preverjanje poročila

Vsako poročilo je podpisano, zato se zazna vsaka sprememba po podpisu. Obstajajo tri preverjanja:

- **Stran za preverjanje.** Koda QR na PDF odpre `/account/verify/report/<id>`. Preverjanje teče v brskalniku in nič se ne naloži. Datoteka JSON se preveri v celoti. PDF je mogoče le primerjati z zgoščeno vrednostjo poročila, zato preverite JSON, iz katerega je nastal.
- **CLI.** Za poročilo JSON:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Ukaz konča s kodo `1`, kadar se vsebina ali podpis ne ujema.
- **Žig dokazov.** V vsakem poročilu je rezultat funkcije **Preveri dokaze** za časovno okno.

## Preslikava polj

Polja poročila so preslikana na člen 23(4) NIS2 in člen 33(3) GDPR, zato se vsebina prenese brez ponovnega tipkanja. Predloga DORA za večje incidente (Izvedbena uredba (EU) 2025/302, Priloga I) je ločen sklop poročil z lastnimi oštevilčenimi polji in se ne preslika iz stopenj NIS2. Na primer, čas seznanitve se preslika na člen 23(4)(a) NIS2 in člen 33(1) GDPR, časovni potek pa na člen 23(4)(d) in člen 33(3)(a). Polje, ki v določenem predpisu nima ustreznika, pojasni, zakaj.

## Česa poročilo ne trdi

- Zapisi pretokov dokazujejo količino in cilj, ne vsebine.
- Ali je incident pomemben ali ga je treba priglasiti, presodi stranka.

## Povezane strani

- [Odziv na incidente](/sl/docs/incident-response)
- [Forenzika](/sl/docs/forensics)
- [Odziv na varnostne incidente](/sl/docs/security-incident-response)
