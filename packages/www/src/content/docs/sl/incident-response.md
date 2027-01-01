---
title: "Odziv na incidente: preiščite, razglasite in ohranite dokaze"
description: "Odprite preiskavo repozitorija ali stroja, preverite dokaze, razglasite incident, da jih zamrznete in zaženete roka 24 ur in 72 ur, ter jih izvozite z rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: sl
sourceHash: "6d60d39c552007d6"
---

# Odziv na incidente

Ta postopek velja za incident v repozitorijih stranke. Uporablja zapise, opisane v [Forenzika](/sl/docs/forensics). Pri uporabniških računih, ki jih gosti Rediacc, so ti zapisi načrtovani in še niso na voljo. Za incidente v lastnih sistemih Rediacc velja [Odziv na varnostne incidente](/sl/docs/security-incident-response).

## Dostop

Za preiskavo potrebujete plačljivi paket ter vlogo lastnika ali skrbnika. Preiskavo lahko odprete le, če ste pred kratkim znova potrdili svojo identiteto. Nato ostane odprta 60 minut. Vsak ogled se zapiše v revizijski dnevnik. Podpora Rediacc vidi podatke samo z dovoljenjem, ki ga izda stranka. Dovoljenje velja največ 7 dni in ga je mogoče kadar koli preklicati.

Za branje prek CLI potrebujete obseg `forensics:read`, za razglasitev in zaprtje pa `incident:manage`. Lastniki in skrbniki dobijo oba po odobritvi s povišanimi pravicami v portalu.

## Branje časovnice

**Preišči** na portalu najprej vpraša po aplikaciji ali strežniku in po času. Seznam označi vse, kar ni poslalo nobenih zapisov. Stran aplikacije in stran strežnika imata gumb **Preišči**, ki vodi naravnost do njune časovnice.

Stran Preiskava združi en repozitorij ali stroj v časovnico revizijskih dogodkov, zagonov, omrežnih tokov, odpiranj datotek in anomalij za okno do 31 dni. Obdobje brez dokazov je prikazano kot vrstica z vrzeljo, ki navede stroj in razlog. Isti podatki so na voljo prek CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` in `--until` sprejmeta trenutek po ISO 8601 ali časovni razpon nazaj od zdaj, na primer `90m`, `24h` ali `7d`. Privzeto okno je zadnjih 24 ur.

## Preverjanje dokazov

**Preveri dokaze** v brskalniku znova izračuna verige zgoščenih vrednosti za okno in našteje vsako vrzel in spremembo. Dokazi nad 2 GiB so za brskalnik preveliki, zato jih preverite iz mape:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Ukaz konča s kodo `1`, če najde vrzel ali spremembo. `--machine-key` poda 64-znakovni ključ stroja, ki ni iz te mape, in jo lahko navedete večkrat.

## Razglasitev incidenta

Z razglasitvijo zamrznete dokaze: incident se zabeleži z oknom, osebo, ki ga je razglasila, in časom seznanitve, okno je zaščiteno pred odstranitvijo, iz repozitorija se naredi fork kot posnetek stanja z oznako `incident-<id>`, zajem pa preklopi na `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Ob seznanitvi začnejo teči trije roki. Seznanitev lahko nastavite pred razglasitvijo, nikoli pa po njej:

| Rok | Se izteče |
|---|---|
| Zgodnje opozorilo | 24 ur po seznanitvi |
| Priglasitev | 72 ur po seznanitvi |
| Končno poročilo | En koledarski mesec po priglasitvi |

`rdc incident status [id]` za vsak rok pokaže, ali čaka, se izteče v 6 urah, je zamujen ali opravljen.

Če korak na stroju ne uspe, se zapis ohrani, ukaz konča s kodo `1` in izpiše ukaz, ki ponovi samo neuspele korake:

```bash
rdc incident declare mail --resume <id>
```

`--resume` ohrani prvotno okno in čas seznanitve, zato izključuje `--since`, `--until` in `--aware-at`.

## Izvoz dokazov

```bash
rdc incident export <id> --out ./incident-evidence
```

Izvoz vsebuje zapis o incidentu, časovnico in datoteke s surovimi dokazi. Verige se preverijo med izvozom, rezultat je v `verification.json`. Ukaz konča s kodo `1`, če dokazi kažejo vrzel ali spremembo. Z `--stage` namesto tega zapiše podpisano poročilo ([Poročila o incidentih](/sl/docs/incident-reports)).

## Zaprtje incidenta

```bash
rdc incident close <id>
```

Zadržanje dokazov se konča 30 dni po zaprtju.

## Povezane strani

- [Forenzika](/sl/docs/forensics)
- [Poročila o incidentih](/sl/docs/incident-reports)
- [Odziv na varnostne incidente](/sl/docs/security-incident-response)
