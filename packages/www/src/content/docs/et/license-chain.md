---
title: "Litsentsiahelad ja delegeerimine"
description: "Kuidas Rediacc muudab litsentside väljastamise manipuleerimist avaldavaks ja kuidas delegeeritud allkirjastamine kohapealsetes juurutustes töötab."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: et
sourceHash: "d7b52786d30bb780"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Litsentsiahelad ja delegeerimine

Iga litsents, mille kontoserver välja annab, salvestatakse ainult lisamise pearaamatusse ja iga kirje on krüptograafiliselt seotud eelmisega. Manipuleerimine, taasesitused ja litsentsi jagamine muutuvad tuvastatavaks masinas endas. Kohapealsed juurutused laiendavad seda delegeerimissertifikaadiga, mis laseb kohalikul serveril litsentse allkirjastada tellimuse piirides.

## Mille eest ahel kaitseb

- **Vahelejäetud või ümberjärjestatud kirjed.** Järjenumbrid on tellimuse kohta monotoonsed.
- **Muudetud ajalugu.** Iga kirje seotakse kõigi eelnevatega, seega muudab mineviku litsentsi muutmine kehtetuks kõik järgnevad.
- **Serveri tagasipööramine.** Iga serveri Rediacci agent jätab meelde kõrgeima järjenumbri, mida ta on iga hoidla kohta näinud, seega lükatakse server, mis läheb ajas tagasi, tagasi.

Masin lükkab tagasi litsentsi, mis ebaõnnestub mis tahes kontrollil, ja teatab põhjuse. Juba paigaldatud litsentsi uuesti kontrollimine aktsepteeritakse, seega hoidlad käivituvad iga kord tavapäraselt.

## Mida masin kontrollib

| Kontroll | Ebaõnnestumine tähendab |
|---|---|
| Allkiri on kehtiv | Litsents võltsiti või muudeti |
| Järjenumber pole viimati nähtust madalam | Server pööras ahela tagasi |
| Korduv järjenumber kannab sama ahelaräsi | Hargnenud ahel kasutas numbrit uuesti |
| Ahelaräsi vastab litsentsi sisule | Ahela kirjet muudeti |

Ainult toimingud, mis kontrollivad täielikul tasemel, loevad või edendavad salvestatud ahela olekut. Hoidla käivitamine ei liiguta seda kunagi. Vaata [Mida iga toiming vajab](/et/docs/subscription-licensing-operations).

## Kuidas litsents väljastatakse ja uuendatakse

Töökoht taotleb litsentsi autenditult ja server allkirjastab selle järgmise järjenumbriga. Uuendus käib masinast, millel pole konto mandaate: paigaldatud litsents ise on õiguse tõend. Uuendus säilitab hoidla identiteedi ja saab uued kehtivusaknad. Tasulisel paketil ei ebaõnnestu see kunagi masinapiirangu ületamise tõttu, uus väljastus aga ebaõnnestub. Tasuta pakutaval paketil lükatakse piiri ületav uuendus tagasi, välja arvatud 30 päeva jooksul pärast tasulise paketi lõppu. Vaata [Litsentsi uuendamine masinates](/et/docs/subscription-licensing-renewal).

Uuendusest saab keelduda ühe nende koodidega. Keeldumine jätab paigaldatud litsentsi puutumata.

| Kood | Tähendus |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Allkiri või ahelaräsi ei ühti serveri kirjega |
| `INVALID_LICENSE_PAYLOAD` | Litsents on vigase kujuga |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Lisatud delegeerimissertifikaat ebaõnnestus, aegus või tühistati |
| `LICENSE_IDENTITY_MISMATCH` | Masin pole litsentsitud masin ja 40-päevane armuaeg on möödas |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED`, `TRIAL_REQUIRED` | Tellimus vajab tähelepanu |
| `RENEWAL_OVER_MACHINE_LIMIT` | Tasuta pakutaval paketil ületaks uuendus masinapiirangu ja 30 päeva pärast tasulise paketi lõppu on möödas |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Hoidla kuulub teisele tellimusele |
| `LICENSE_RENEWAL_FAILED` | Mis tahes muu tõrge |

## Delegeerimine kohapealsele

Kohapealne server allkirjastab litsentse oma võtmega, mille volitab ülesvoolu kontoserveri delegeerimissertifikaat. Rediacci agent kontrollib mõlemat taset: sertifikaati Rediacci vastu, seejärel litsentsi sertifikaadi vastu. Kohapealne server ei saa allkirjastada väljaspool oma plaanipiire, ei saa ületada sertifikaadis olevat väljastuste koguarvu ega jätkata allkirjastamist pärast kehtivuse lõppu. Igal tellimusel on üks aktiivne sertifikaat ja kliendid haldavad seda portaalis aadressil **/account/delegation-certs**.

Kehtivus, plaani vaikeväärtused, ühe aktiivse jõustamine ja portaali töövoog on lehel [Delegeerimissertifikaadid](/et/docs/license-chain-delegation). Võrguühenduseta uuendus, hargnemise tuvastamine ja auditid on lehel [Õhkvaakumiga uuendamine ja audit](/et/docs/license-chain-air-gapped).

## Seotud

- [Delegeerimissertifikaadid](/et/docs/license-chain-delegation)
- [Õhkvaakumiga uuendamine ja audit](/et/docs/license-chain-air-gapped)
- [Kohapealne paigaldus](/et/docs/on-premise)
- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
- [Väljalaskekanalid](/et/docs/release-channels)
