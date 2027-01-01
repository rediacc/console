---
title: "Hændelseshåndtering: undersøg, erklær og bevar beviser"
description: "Åbn en undersøgelse af et repository eller en maskine, verificer beviserne, erklær en hændelse for at fryse dem og starte fristerne på 24 timer og 72 timer, og eksportér det hele med rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: da
sourceHash: "6d60d39c552007d6"
---

# Hændelseshåndtering

Dette forløb dækker en hændelse i en kundes egne repositories. Det læser de registreringer, der er beskrevet i [Efterforskningsdata](/da/docs/forensics). På de konti, som Rediacc hoster, er disse registreringer planlagt og ikke tilgængelige endnu. Hændelser i Rediaccs egne systemer følger [Håndtering af sikkerhedshændelser](/da/docs/security-incident-response).

## Adgang

En undersøgelse kræver en betalt plan og rollen ejer eller administrator. Når du åbner en undersøgelse, skal du have bekræftet din identitet for nylig. Undersøgelsen er derefter åben i 60 minutter. Hver visning registreres i revisionsloggen. Rediaccs support ser kun data med en tilladelse, som kunden udsteder. Den varer højst 7 dage og kan tilbagekaldes når som helst.

Læsning fra CLI'en kræver rettigheden `forensics:read`, og det kræver `incident:manage` at erklære og lukke en hændelse. Ejere og administratorer får begge efter en skærpet godkendelse i browseren i portalen.

## Læs tidslinjen

**Undersøg** i portalen beder først om en app eller en server og om et tidsrum. Listen markerer alle, der ikke har sendt poster. Siden for en app og siden for en server har en **Undersøg**-knap, der fører direkte til tidslinjen.

Siden Undersøg samler ét repository eller én maskine i en tidslinje med revisionshændelser, kørsler, netværksflows, filåbninger og afvigelser for et tidsrum på op til 31 dage. En periode uden beviser vises som en række, der markerer hullet og angiver maskinen og årsagen. De samme data kan hentes fra CLI'en:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` og `--until` tager et ISO 8601-tidspunkt eller et tidsrum tilbage fra nu, for eksempel `90m`, `24h` eller `7d`. Standardtidsrummet er de seneste 24 timer.

## Verificer beviserne

**Verificer beviser** genberegner hashkæderne for tidsrummet i browseren og viser alle huller og ændringer. Beviser på over 2 GiB er for store til browseren, så verificer dem fra en mappe:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Kommandoen afsluttes med `1`, når den finder et hul eller en ændring. `--machine-key` angiver en maskinnøgle på 64 tegn, der kommer fra et sted uden for mappen, og kan gentages.

## Erklær en hændelse

En erklæring fryser beviserne: Hændelsen registreres med sit tidsrum, hvem der har erklæret den, og tidspunktet for kendskab til den, tidsrummet beskyttes mod at blive fjernet, repositoryet forkes som et snapshot med tagget `incident-<id>`, og registreringen skifter til `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Tre frister begynder at løbe, når man får kendskab til hændelsen. Det tidspunkt kan sættes tidligere end erklæringen, men aldrig senere:

| Frist | Udløber |
|---|---|
| Tidlig varsling | 24 timer efter kendskab til hændelsen |
| Underretning | 72 timer efter kendskab til hændelsen |
| Endelig rapport | En kalendermåned efter underretningen |

`rdc incident status [id]` viser for hver frist, om den afventer, udløber inden for 6 timer, er overskredet eller er udført.

Mislykkes et trin på en maskine, bevares registreringen. Kommandoen afsluttes med `1` og viser den kommando, der kun gentager de mislykkede trin:

```bash
rdc incident declare mail --resume <id>
```

`--resume` beholder det oprindelige tidsrum og tidspunktet for kendskab og kan derfor ikke bruges sammen med `--since`, `--until` og `--aware-at`.

## Eksportér beviserne

```bash
rdc incident export <id> --out ./incident-evidence
```

Eksporten indeholder registreringen af hændelsen, tidslinjen og de rå bevisfiler. Kæderne verificeres undervejs, og resultatet står i `verification.json`. Kommandoen afsluttes med `1`, når beviserne viser et hul eller en ændring. Med `--stage` skriver den i stedet en signeret rapport ([Hændelsesrapporter](/da/docs/incident-reports)).

## Luk en hændelse

```bash
rdc incident close <id>
```

Beskyttelsen af beviserne ophører 30 dage efter lukningen.

## Relateret

- [Efterforskningsdata](/da/docs/forensics)
- [Hændelsesrapporter](/da/docs/incident-reports)
- [Håndtering af sikkerhedshændelser](/da/docs/security-incident-response)
