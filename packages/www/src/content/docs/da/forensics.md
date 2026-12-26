---
title: "Efterforskningsdata: beviser inde fra et kompromitteret repository"
description: "Registrer netværksflows og åbninger af følsomme filer pr. repository på et valgt registreringsniveau, gemt som signerede, kædede beviser, der overlever en kompromittering."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: da
sourceHash: "a4fb641949a85020"
---

# Efterforskningsdata

Når software inde i et repository er blevet kompromitteret, besvarer efterforskningsdata to spørgsmål: hvornår blev der taget data, og hvilke data var det? Rediacc kan ikke lukke et hul i software fra tredjepart, så det registrerer beviser, der overlever kompromitteringen. En opsamler på maskinen skriver posterne uden for repositoryet, og de sendes til lagerplads, som kundens administratorer ikke kan ændre. På de konti, som Rediacc hoster, er denne lagerplads planlagt og ikke tilgængelig endnu, så der gemmes ingen poster der.

Posterne beviser mængde, destination og tidspunkt, ikke indhold. [Arbejdsgangen for hændelser](/da/docs/incident-response) læser dem, og [hændelsesrapporter](/da/docs/incident-reports) gør dem til signerede dokumenter til en myndighed.

## Hvad der registreres

Registreringen sker pr. repository.

| Post | Indhold |
|---|---|
| Netværksflow | Tidspunkt, proces, destinationsadresse og port, protokol, byte ud og ind, DNS-navn, ASN og land, når de kendes |
| Filåbning | Tidspunkt, proces og sti, for en sti på listen over følsomme filer |
| Heartbeat | En signeret markør i hver batch, så en stoppet opsamler viser sig som et hul og ikke som stilhed |

Standardlisten over følsomme filer omfatter `.env`-filer, nøgler, certifikater, adgangskodedatabaser og databasedumps. Et repository kan udvide eller erstatte listen. Datapakkernes indhold og filernes indhold registreres aldrig.

## Vælg registreringsniveau

Hvert repository har ét niveau. Et højere niveau registrerer alt, hvad et lavere gør.

| Niveau | Registreres |
|---|---|
| `basic` | En opsummering hvert 5. minut pr. destination, port og protokol |
| `standard` | En flowpost hvert minut med proces og DNS-navn |
| `full` | Standard plus filåbninger på følsomme stier |

```bash
rdc forensics level mail standard
```

Niveauet er begrænset til det, planen omfatter, og en plan uden en kvote til efterforskningsdata registrerer intet. Efterforskningsdata findes kun på betalte planer, og en opgradering starter uden historik. En plans kvote til efterforskningsdata er en fjerdedel af dens kvote til backuplager ([Priser](/da/pricing)).

Et repository, hvis udgående trafik stiger langt over sit normale niveau, skifter automatisk til `full` i 24 timer ([Efterforskningsdata: opdagelse](/da/docs/forensics-detection)).

## Kvote og opbevaring

Når kvoten er fuld, fjernes de ældste poster først. De nyeste 7 dage er låst og fjernes aldrig. Hvis de låste poster alene overskrider kvoten, afvises nye batches, og niveauet sænkes til `basic`, når der ikke ville være plads til den forventede datamængde. Ejere og administratorer får besked ved 80 procent af kvoten, ved sænkningen til `basic` og ved en afvisning.

Poster inden for en erklæret hændelse bevares, indtil 30 dage efter at hændelsen er lukket ([Hændelseshåndtering](/da/docs/incident-response)).

## Integritet

Posterne sendes i batches hvert 30. sekund. Hver batch signeres af maskinen og kædes til den foregående, så en fjernet eller redigeret batch bryder kæden. Maskinen kan tilføje poster, men kan ikke overskrive eller slette dem. Batches venter lokalt, når forbindelsen er afbrudt. De daglige revisionsfiler kædes på samme måde.

`rdc forensics verify` og knappen **Verificer beviser** på undersøgelsens side genberegner kæderne og viser hvert hul og hver ændring.

## Hvad Rediacc kan læse

Kontoserveren læser destinationer, porte, procesnavne, DNS-navne, antal byte og stier til følsomme filer, fordi tidslinjen og opdagelsen har brug for dem. Indgående klientadresser gemmes afkortet og slettes helt efter 30 dage, og kæden kan stadig verificeres. Udgående destinationer forbliver hele, fordi de er beviset.

Kunder læser posterne gennem en undersøgelse, som kræver en betalt plan, rollen som ejer eller administrator og en nylig fornyet godkendelse. Hver visning registreres i revisionsloggen. Rediaccs support ser kun efterforskningsdata med en tidsbegrænset tilladelse, som kunden udsteder. Vilkårene for behandlingen står i [databehandleraftalen](/da/data-processing-agreement).

## Relateret

- [Efterforskningsdata: opdagelse](/da/docs/forensics-detection)
- [Hændelseshåndtering](/da/docs/incident-response)
- [Hændelsesrapporter](/da/docs/incident-reports)
