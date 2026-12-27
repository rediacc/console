---
title: "Hvad hver handling kræver"
description: "Hvilke repository-handlinger der kræver en gyldig licens, hvad der fortsat virker, når et abonnement ophører, og hvordan licensfejl udbedres."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: da
sourceHash: "2aae94fb62c6febe"
---

# Hvad hver handling kræver

En repository-licens binder ét repository til én maskine og ét abonnement. Handlinger kontrolleres på et af fire niveauer, og niveauet afgør, hvad en udløbet licens eller et ophørt abonnement stopper.

| Niveau | Handlinger | Udløb kontrolleres |
|---|---|---|
| Klargøring | `repo create`, `repo fork`, `repo commit` | Ja, og der udstedes først en licens |
| Fuld | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, planlagte sikkerhedskopier | Ja |
| Drift | `repo up`, `repo up --all`, `repo exec`, autostart ved genstart | Nej |
| Ingen | `repo down`, `repo delete`, visning af lister og kommandoer, der kun læser | Ingen licens nødvendig |

Signaturer, binding til maskine og binding til repository håndhæves på alle niveauer. Kun tidsvinduerne er lempet for drift, så en udløbet licens kan aldrig forhindre et repository i at køre eller lukke ned.

En maskine ud over planens grænse får intet nyt arbejde; det, der kører, fortsætter. Se [Maskiner og klynger](/da/docs/subscription-licensing-slots).

## Når et abonnement ophører

Kørende repositories bliver ved med at virke. To regler gælder for alt andet:

- **Handlinger, der kræver kontoserveren,** stopper med det samme, fordi serveren nægter at signere: `create`, `fork` og enhver opdatering eller fornyelse af licenser.
- **Handlinger, der kun kræver en gyldig installeret licens,** fortsætter, indtil den udløber endegyldigt: `resize`, `expand` og overførsel af sikkerhedskopier. Et repositorys licens udløber endegyldigt 60 dage efter abonnementets slutdato. En forks licens gælder højst 7 dage, så maskiner med mange forks er afhængige af [selvfornyelse](/da/docs/subscription-licensing-renewal).

Et ophørt abonnement betyder derfor, at der straks ikke kan komme nye repositories til, og at eksisterende repositories ikke længere kan udvides, når der er gået 60 dage.

## Maskiner uden forbindelse

Valideringen sker på maskinen, så du kan køre kommandoer uden forbindelse til kontoserveren. Kontrollen af signaturer kan ikke slås fra. En udløbet licens skal udskiftes før `resize` eller `expand`, enten fra arbejdsstationen eller ved at maskinen selv fornyer den.

## Flytning af en VM

Et maskin-id udledes af identifikatorer i hardwaren og ændrer sig, når en udbyder migrerer en VM. En licens accepteres i 40 dage fra den dag, den blev udstedt, også når maskin-id'et ikke længere passer. En opdatering inden for den tid binder den til det nye id. På en plan, der stilles gratis til rådighed for en organisation, der aldrig har betalt, er denne frist 72 timer. Inden for den tid bliver repositories ved med at køre uden manuelle trin, og efter opdateringen tæller den flyttede maskine som den samme maskine i [antallet af maskiner](/da/docs/subscription-licensing-slots). Kontrollér med `rdc machine status <machine> --system --licenses`.

## Udbedring af fejl

| Resultat | Adfærd |
|---|---|
| `missing` | `rdc` autoriserer ved behov, opdaterer licenserne og forsøger én gang til. Normalt ved første brug i en nyligt forket datastore |
| `expired` | `rdc` opdaterer licenserne og forsøger én gang til |
| `machine_mismatch` | Mislykkes; udsted licensen igen fra den aktuelle maskine |
| `repository_mismatch` | Mislykkes; opdater licenserne udtrykkeligt med `rdc plan refresh` |
| `identity_mismatch` | Mislykkes; repositoryet passer ikke til den installerede licens, for eksempel en fil kopieret fra en anden datastore |
| `invalid_signature`, `sequence_regression` | Mislykkes som et integritetsproblem |
| `cert_expired` | Alle handlinger på niveauerne Klargøring og Fuld mislykkes, mens `repo up` og autostart bliver ved med at virke. Forny delegeringscertifikatet |
| `cert_invalid` | Mislykkes; udsted certifikatet igen, når den overtrådte grænse er bragt i orden |

De mislykkede tilfælde bruger ingen af kontoens kald til opdatering eller udstedelse.

## Relateret

- [Abonnement og licenser](/da/docs/subscription-licensing)
- [Licenskæde og delegering](/da/docs/license-chain)
- [Repositories](/da/docs/repositories)
