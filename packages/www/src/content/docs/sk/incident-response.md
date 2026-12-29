---
title: "Reakcia na incidenty: vyšetrenie, vyhlásenie a uchovanie dôkazov"
description: "Otvorte vyšetrovanie repozitára alebo stroja, overte dôkazy, vyhláste incident, čím ich zmrazíte a spustíte lehoty 24 hodín a 72 hodín, a exportujte ho pomocou rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: sk
sourceHash: "6d60d39c552007d6"
---

# Reakcia na incidenty

Tento postup sa týka incidentu vo vlastných repozitároch zákazníka. Vychádza zo záznamov opísaných na stránke [Forenzika](/sk/docs/forensics). V účtoch hosťovaných v Rediacc sú tieto záznamy plánované a zatiaľ nie sú dostupné. Incidenty vo vlastných systémoch Rediacc sa riadia stránkou [Reakcia na bezpečnostné incidenty](/sk/docs/security-incident-response).

## Prístup

Vyšetrovanie vyžaduje platený balík a rolu vlastníka alebo správcu. Otvorenie vyšetrovania si vyžiada nové overenie totožnosti. Vyšetrovanie potom zostane otvorené 60 minút. Každé zobrazenie sa zaznamenáva do auditu. Podpora Rediacc vidí údaje iba na základe povolenia, ktoré vydá zákazník. Platí najviac 7 dní a dá sa kedykoľvek odvolať.

Čítanie cez CLI vyžaduje oprávnenie `forensics:read`, vyhlásenie a uzavretie vyžaduje `incident:manage`. Vlastníci a správcovia dostanú obe po schválení v portáli v prehliadači, pri ktorom sa znova overí ich totožnosť.

## Čítanie časovej osi

**Vyšetrovanie** na portáli sa najprv spýta na aplikáciu alebo server a na čas. Zoznam označí všetko, čo neposlalo žiadne záznamy. Stránka aplikácie aj stránka servera majú tlačidlo **Vyšetrovanie**, ktoré vedie priamo na ich časovú os.

Stránka Vyšetrovanie spojí jeden repozitár alebo stroj do časovej osi auditných udalostí, spustení, sieťových tokov, otvorení súborov a anomálií za obdobie najviac 31 dní. Úsek bez dôkazov sa zobrazí ako riadok s medzerou, v ktorom je stroj aj dôvod. Tie isté údaje sú dostupné aj cez CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` a `--until` prijímajú okamih vo formáte ISO 8601 alebo časový úsek dozadu od teraz, napríklad `90m`, `24h` alebo `7d`. Predvolené obdobie je posledných 24 hodín.

## Overenie dôkazov

Tlačidlo **Overiť dôkazy** v prehliadači znova vypočíta reťaze hashov za dané obdobie a vypíše každú medzeru a úpravu. Dôkazy väčšie než 2 GiB sú na prehliadač príliš veľké, preto ich overte z priečinka:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Ak príkaz nájde medzeru alebo úpravu, skončí s kódom `1`. `--machine-key` dodáva 64-znakový kľúč stroja z miesta mimo priečinka a dá sa uviesť viackrát.

## Vyhlásenie incidentu

Vyhlásenie zmrazí dôkazy: incident sa zaznamená s obdobím, osobou, ktorá ho vyhlásila, a časom, keď ste sa o ňom dozvedeli. Obdobie je chránené pred odstránením, z repozitára sa vytvorí fork ako snímka so značkou `incident-<id>` a zachytávanie sa prepne na `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Tri lehoty začínajú plynúť od okamihu, keď ste sa o incidente dozvedeli. Tento čas môžete nastaviť skôr ako vyhlásenie, nikdy nie neskôr:

| Lehota | Termín |
|---|---|
| Včasné varovanie | 24 hodín od zistenia |
| Oznámenie | 72 hodín od zistenia |
| Záverečná správa | Jeden kalendárny mesiac od oznámenia |

`rdc incident status [id]` ukáže pri každej lehote, či čaká, vyprší do 6 hodín, je po termíne alebo je splnená.

Ak krok na stroji zlyhá, záznam zostane zachovaný, príkaz skončí s kódom `1` a uvedie príkaz, ktorý zopakuje iba neúspešné kroky:

```bash
rdc incident declare mail --resume <id>
```

`--resume` zachováva pôvodné obdobie aj čas zistenia, preto ho nemožno kombinovať s `--since`, `--until` ani `--aware-at`.

## Export dôkazov

```bash
rdc incident export <id> --out ./incident-evidence
```

Export obsahuje záznam o incidente, časovú os a surové súbory dôkazov. Reťaze sa pritom overia a výsledok je v `verification.json`. Ak dôkazy ukazujú medzeru alebo úpravu, príkaz skončí s kódom `1`. S prepínačom `--stage` namiesto toho zapíše podpísanú správu ([Správy o incidentoch](/sk/docs/incident-reports)).

## Uzavretie incidentu

```bash
rdc incident close <id>
```

Ochrana dôkazov sa skončí 30 dní po uzavretí.

## Súvisiace

- [Forenzika](/sk/docs/forensics)
- [Správy o incidentoch](/sk/docs/incident-reports)
- [Reakcia na bezpečnostné incidenty](/sk/docs/security-incident-response)
