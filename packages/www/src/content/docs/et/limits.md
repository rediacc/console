---
title: Piirangud ja kvoodid
description: >-
  Viide piirangutele, maksimumidele ja kvootidele, mis kehtivad Rediacci
  hoidlatele, teenustele, võrgundusele ja salvestusele.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: et
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Piirangud ja kvoodid

See leht koondab piirangud, mis juurutust kujundavad. Kolm on kõvad ega liigu riistvaraga: 61 teenust hoidla kohta, Linuxi tuuma 6.1 miinimum ja Let's Encrypti sertifikaatide piir domeeni kohta. Kõik muu on pehme ja kasvab masinaga. Paketist sõltuvad arvud (hoidla suurus, kasutajad, hoidlad, hostitud varukoopia salvestus) on [hinnalehel](/et/pricing).

## Teenuseid hoidla kohta

Hoidla käitab korraga kuni **61 teenust**. Iga teenus saab oma privaatse IP-aadressi ja hoidla aadresside plokis on 61 pesa. Piirini jõudmine viitab tavaliselt arhitektuuriprobleemile: tõsta külgvankrid ja jälgimisagendid eraldi hoidlasse või vähenda sõltumatute protsesside arvu.

## Hoidlad ja hargnemised

Hoidlate arvul masina kohta kõva ülempiiri pole. Otsustavad ketas, RAM ja CPU:

| Ressurss | Mõju |
|---|---|
| Ketas | Iga hoidla on krüptitud ja salvestatud andmehoidla kogumisse ning kõik hoidlad peavad sinna mahtuma |
| RAM | Iga töötav hoidla käivitab oma Dockeri deemoni ja konteinerid |
| CPU | Paralleelne käivitamine, varundamine ja hargnemine lisavad ajutist koormust |

32 GB RAM-i ja 500 GB salvestusega masinad käitavad tavaliselt 100 või rohkem hoidlat. Hargnemistel pole samuti piirangut. Hargnemine jagab muutmata andmeid oma allikaga, sellel on oma aadressid ja Dockeri deemon ning see kasutab ketast ainult pärast loomist kirjutatud andmete jaoks.

## Andmehoidla ja hoidla suurus

Andmehoidla on masina seadistamisel loodud fikseeritud suurusega kogum. See ei kasva ise.

- Soovitatav miinimum on 50 GB ja maksimum on ketas.
- [Kasvata kogumit](/et/docs/setup-datastore#grow-a-datastore) käsitsi. Masina seadistamisel loodud kogum kasvab kasutuse ajal, täiendav kohalik siis, kui see pole kasutusel.
- Kogum vajab **Linuxi tuuma 6.1 või uuemat**.

Igal hoidlal on loomisel seatud maksimaalne suurus, vaikimisi 10 GB. Muuda seda käsitsi käsuga `rdc repo resize` või sea [automaatne suuruspoliitika](/et/docs/repositories-storage#automatic-size-policy), et masin kasvataks seda võrgus kuni selge laeni. Automaatselt kasvavad ainult hoidlad, mitte kunagi kogum. Hoidla hõivab ainult kirjutatu ja [`repo trim`](/et/docs/repositories-storage#reclaim-space-with-trim) annab vabanenud ruumi kogumisse tagasi. Kvoodid võivad kokku anda rohkem kui kogum, seega jälgi [salvestuse tervise aruannet](/et/docs/monitoring#storage-health).

## CLI

| Piirang | Väärtus |
|---|---|
| Samaaegsed `rdc` käsud masina kohta | Piiramatu; igaüks avab oma SSH-ühenduse |
| Paralleelsed hoidla käivitused (`repo up --all`) | Vaikimisi 3, seatakse lipuga `--concurrency` |
| `rdc` seansi pikkus | Ajalõppu pole |

## Seotud

- [Pordid, marsruudid ja sertifikaadid](/et/docs/limits-networking)
- [Varukoopiate piirangud ja kvoot](/et/docs/limits-backups)
- [Toetatud süsteemid ja kontrollpunkti piirangud](/et/docs/limits-platform)
- [Nõuded](/et/docs/requirements)
