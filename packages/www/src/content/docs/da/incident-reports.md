---
title: "Hændelsesrapporter: trinvise, signerede og verificerbare"
description: "Generer den tidlige varsling, underretningen og den endelige rapport om en hændelse som JSON, STIX 2.1 eller PDF, signeret og verificerbar, med felter knyttet til NIS2 og GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: da
sourceHash: "e5e95424f08100dd"
---

# Hændelsesrapporter

En erklæret hændelse ([Hændelseshåndtering](/da/docs/incident-response)) giver tre trinvise rapporter til indsendelse til en tilsynsmyndighed. Rapporterne er planlagt og ikke tilgængelige endnu på de konti, som Rediacc hoster. Rediacc genererer dokumenterne ud fra beviserne. Om en hændelse er væsentlig eller skal indberettes, er fortsat kundens vurdering, og det står i hver rapport. Rediacc indsender intet på kundens vegne.

## Trin

Hvert trin viderefører afsnittene fra det foregående.

| Trin | Frist | Tilføjer |
|---|---|---|
| Tidlig varsling | 24 timer efter kendskab til hændelsen | Hoved, tidslinje, kompromitteringsindikatorer, mistanke om ondsindet handling og grænseoverskridende konsekvenser |
| Underretning | 72 timer efter kendskab til hændelsen | Indledende vurdering, virkning på data og ATT&CK-teknikker |
| Endelig | En kalendermåned efter underretningen | Grundårsag og afhjælpning |

Den endelige rapport følger efter en underretning, så generer underretningen først. Hver oplysning angiver, hvor den kommer fra: observeret i beviserne, indtastet af kunden eller udledt. En udledt oplysning har en sikkerhedsgrad og en begrundelse. Vurdering, datakategorier, medlemsstater, formodet årsag, iværksatte tiltag, kontaktpunkt og teknikker indtastes på hændelsens side, før du genererer.

## Generer en rapport

Hvor rapporterne er tilgængelige, laves de sådan:

1. Åbn hændelsens side, og udfyld kundens oplysninger for trinnet.
2. Download trinnet i det format, du har brug for, eller kør:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` gælder kun sammen med `--stage` og er som standard `json`. Filen får navn efter rapportens id.

| Format | Brug |
|---|---|
| JSON | Den kanoniske, verificerbare form |
| STIX 2.1 | En samling indikatorer til værktøjer til trusselsefterretning |
| PDF | Et læsbart dokument med ansvarsfraskrivelsen, en QR-kode og rapportens hash i hver sidefod |

PDF-rapporter findes på alle websitets sprog.

## Verificer en rapport

Hver rapport er signeret, så enhver ændring efter signeringen opdages. Der findes tre kontroller:

- **Verificeringsside.** QR-koden på PDF'en åbner `/account/verify/report/<id>`. Kontrollen kører i browseren, og intet uploades. En JSON-fil kontrolleres fuldt ud. En PDF kan kun sammenholdes med rapportens hash, så verificer den JSON, den stammer fra.
- **CLI.** Til en JSON-rapport:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Kommandoen afsluttes med `1`, når indholdet eller signaturen ikke stemmer.
- **Bevisstempel.** I hver rapport står resultatet af **Verificer beviser** for tidsrummet.

## Feltoversigt

Rapportens felter svarer til NIS2 artikel 23, stk. 4, og GDPR artikel 33, stk. 3, så indholdet kan overføres uden at skulle skrives igen. DORA-skabelonen for større hændelser (gennemførelsesforordning (EU) 2025/302, bilag I) er sit eget rapportsæt med egne nummererede felter og udledes ikke af NIS2-trinnene. Tidspunktet for kendskab til hændelsen svarer for eksempel til NIS2 artikel 23, stk. 4, litra a, og GDPR artikel 33, stk. 1, og kronologien til artikel 23, stk. 4, litra d, og artikel 33, stk. 3, litra a. Et felt uden modstykke i et regelsæt angiver hvorfor.

## Hvad en rapport ikke påstår

- Flowposter dokumenterer mængde og destination, ikke indhold.
- Om hændelsen er væsentlig eller skal indberettes, er kundens vurdering.

## Relateret

- [Hændelseshåndtering](/da/docs/incident-response)
- [Efterforskningsdata](/da/docs/forensics)
- [Håndtering af sikkerhedshændelser](/da/docs/security-incident-response)
