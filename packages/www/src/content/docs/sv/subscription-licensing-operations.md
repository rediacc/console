---
title: "Vad varje åtgärd kräver"
description: "Vilka repositoryåtgärder som kräver en giltig licens, vad som fortsätter att fungera när ett abonnemang har upphört och hur licensfel åtgärdas."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: sv
sourceHash: "2aae94fb62c6febe"
---

# Vad varje åtgärd kräver

En repositorylicens binder ett repository till en maskin och ett abonnemang. Åtgärder kontrolleras på en av fyra nivåer, och nivån avgör vad en utgången licens eller ett förfallet abonnemang stoppar.

| Nivå | Åtgärder | Kontroll av utgångsdatum |
|---|---|---|
| Provisionering | `repo create`, `repo fork`, `repo commit` | Ja, och en licens utfärdas först |
| Full | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, schemalagda säkerhetskopior | Ja |
| Drift | `repo up`, `repo up --all`, `repo exec`, autostart vid omstart | Nej |
| Ingen | `repo down`, `repo delete`, listningar och kommandon som bara läser | Ingen licens krävs |

Signaturer, bindningen till maskinen och bindningen till repositoryt kontrolleras på alla nivåer. Bara tidsfönstren är uppmjukade för drift, så en utgången licens kan aldrig hindra ett repository från att köras eller stängas ned.

En maskin utöver planens gräns tar inte emot nytt arbete; det som körs fortsätter. Se [Maskiner och kluster](/sv/docs/subscription-licensing-slots).

## När ett abonnemang har upphört

Repositoryn som körs fortsätter att fungera. För allt annat gäller två regler:

- **Åtgärder som behöver kontoservern** stoppas direkt, eftersom servern vägrar att signera: `create`, `fork` och all uppdatering eller förnyelse.
- **Åtgärder som bara behöver en giltig installerad licens** fortsätter tills licensen går ut definitivt: `resize`, `expand` och överföring av säkerhetskopior. Ett repositorys licens går ut definitivt 60 dagar efter abonnemangets slutdatum. En forks licens gäller i högst 7 dagar, så maskiner med många forkar är beroende av [egen förnyelse](/sv/docs/subscription-licensing-renewal).

Ett förfallet abonnemang hindrar därför genast att nya repositoryn tillkommer, och efter 60 dagar även att befintliga repositoryn växer.

## Maskiner utan uppkoppling

Kontrollen görs på maskinen, så kommandon för drift behöver ingen anslutning till kontoservern. Signaturverifieringen kan inte stängas av. En utgången licens måste ersättas före `resize` eller `expand`, antingen från arbetsstationen eller genom att maskinen förnyar sig själv.

## Flytta en virtuell maskin

Maskinens ID härleds från hårdvaruidentifierare och ändras när en leverantör migrerar en virtuell maskin. En licens godtas i 40 dagar från den dag den utfärdades, även när maskin-ID:t inte längre stämmer. En uppdatering inom den tiden binder den till det nya ID:t. På en plan som tillhandahålls utan kostnad till en organisation som aldrig har betalat är den respiten 72 timmar. Inom den tiden fortsätter repositoryn att köras utan att du behöver göra något, och efter uppdateringen räknas den flyttade maskinen som samma maskin när [antalet maskiner](/sv/docs/subscription-licensing-slots) räknas. Kontrollera med `rdc machine status <machine> --system --licenses`.

## Åtgärda fel

| Resultat | Vad som händer |
|---|---|
| `missing` | `rdc` begär auktorisering vid behov, uppdaterar licenserna och försöker en gång till. Normalt vid första användningen i ett nyss forkat datalager |
| `expired` | `rdc` uppdaterar licenserna och försöker en gång till |
| `machine_mismatch` | Misslyckas; utfärda på nytt från den aktuella maskinen |
| `repository_mismatch` | Misslyckas; uppdatera licenserna uttryckligen med `rdc plan refresh` |
| `identity_mismatch` | Misslyckas; repositoryt stämmer inte med den installerade licensen, till exempel en fil som kopierats från ett annat datalager |
| `invalid_signature`, `sequence_regression` | Misslyckas som ett fel i dataintegriteten |
| `cert_expired` | Alla åtgärder på nivåerna Provisionering och Full misslyckas, medan `repo up` och autostart fortsätter att fungera. Förnya delegeringscertifikatet |
| `cert_invalid` | Misslyckas; utfärda certifikatet på nytt efter att den överskridna gränsen har åtgärdats |

Fall som misslyckas förbrukar inga anrop för uppdatering eller utfärdande på kontot.

## Relaterat

- [Abonnemang och licensiering](/sv/docs/subscription-licensing)
- [Licenskedja och delegering](/sv/docs/license-chain)
- [Repositoryn](/sv/docs/repositories)
