---
title: "Licenču ķēde un deleģēšana"
description: "Kā Rediacc padara licenču izsniegšanā redzamu jebkuru manipulāciju un kā darbojas deleģētā parakstīšana lokālajās instalācijās."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: lv
sourceHash: "b022967ff67ec012"
---

# Licenču ķēde un deleģēšana

Katru kontu servera izsniegto licenci ieraksta uzskaites reģistrā, kurā ierakstus var tikai pievienot, un katrs ieraksts ir kriptogrāfiski saistīts ar iepriekšējo. Manipulācijas, atkārtota izmantošana un licenču koplietošana kļūst atklājama pašā ierīcē. Lokālajās instalācijās to papildina deleģēšanas sertifikāts, kas ļauj lokālajam serverim parakstīt licences abonementa ierobežojumu robežās.

## Pret ko aizsargā ķēde

- **Izlaisti vai pārkārtoti ieraksti.** Kārtas numuri katram abonementam tikai pieaug.
- **Mainīta vēsture.** Katrs ieraksts ir piesaistīts visiem iepriekšējiem, tāpēc vecas licences maiņa padara nederīgas visas nākamās.
- **Servera atgriešana agrākā stāvoklī.** Rediacc aģents katrā serverī atceras lielāko kārtas numuru, ko tas redzējis katram repozitorijam, tāpēc serveri, kas atgriežas laikā, noraida.

Ierīce noraida licenci, kas neiztur kādu no šīm pārbaudēm, un paziņo iemeslu. Jau instalētās licences atkārtota pārbaude tiek pieņemta, tāpēc repozitoriji katru reizi tiek palaisti kā parasti.

## Ko pārbauda ierīce

| Pārbaude | Neveiksme nozīmē |
|---|---|
| Paraksts ir derīgs | Licence ir viltota vai mainīta |
| Kārtas numurs nav mazāks par pēdējo redzēto | Serveris ir atgriezis ķēdi agrākā stāvoklī |
| Atkārtotam kārtas numuram ir tā pati ķēdes jaucējvērtība | Sazarota ķēde izmantojusi numuru atkārtoti |
| Ķēdes jaucējvērtība atbilst licences saturam | Ķēdes ieraksts ir mainīts |

Reģistrēto ķēdes stāvokli lasa vai virza uz priekšu tikai darbības, kas pārbauda pilnā līmenī. Repozitorija palaišana to nekad nemaina. Skatiet [Kas vajadzīgs katrai darbībai](/lv/docs/subscription-licensing-operations).

## Kā licenci izsniedz un pagarina

Darbstacija pieprasa licenci, būdama autentificēta, un serveris to paraksta ar nākamo kārtas numuru. Pagarināšanu veic no ierīces, kurā nav konta piekļuves datu: pašā instalētā licence ir tiesību pierādījums. Pagarināšana saglabā repozitorija identitāti un saņem jaunus derīguma periodus. Pagarināšanu nekad neatsaka ierīču skaita dēļ, savukārt jaunu licenci var atteikt. Skatiet [Licenču pagarināšana ierīcēs](/lv/docs/subscription-licensing-renewal).

Pagarināšanu var atteikt ar kādu no šiem kodiem. Atteikums instalēto licenci neskar.

| Kods | Nozīme |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Paraksts vai ķēdes jaucējvērtība neatbilst servera ierakstam |
| `INVALID_LICENSE_PAYLOAD` | Licence ir nepareizi veidota |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Pievienotais deleģēšanas sertifikāts neizturēja pārbaudi, ir beidzies vai atsaukts |
| `LICENSE_IDENTITY_MISMATCH` | Ierīce nav tā, kurai izsniegta licence, un 40 dienu labvēlības periods ir pagājis |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Abonementam vajadzīga uzmanība |
| `MACHINE_REMOVED` | Ierīce ir noņemta no konta. Skatiet [Kāpēc pagarināšanu atsaka](/lv/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Repozitorijs pieder citam abonementam |
| `LICENSE_RENEWAL_FAILED` | Jebkura cita kļūme |

## Deleģēšana lokālajām instalācijām

Lokālās instalācijas serveris paraksta licences ar savu atslēgu, ko pilnvarojis augšupējā kontu servera deleģēšanas sertifikāts. Rediacc aģents pārbauda abus līmeņus: sertifikātu pret Rediacc, pēc tam licenci pret sertifikātu. Ierīce noraida licenci, kas pārsniedz sertifikātā norādīto plānu, repozitorija izmēru vai kopējo izsniegumu skaitu, vai ko izmanto pēc sertifikāta beigām. Ierīces un ikmēneša izsniegumus skaita pats lokālās instalācijas serveris. Katram abonementam ir viens aktīvs sertifikāts, un klienti to pārvalda portālā adresē **/account/delegation-certs**.

Derīgums, plānu noklusējumi, viena aktīva sertifikāta ierobežojums un portāla darbplūsma aprakstīti lapā [Deleģēšanas sertifikāti](/lv/docs/license-chain-delegation). Pagarināšana bezsaistē, atzarotu ķēžu atklāšana un auditi aprakstīti lapā [Pagarināšana un audits bez tīkla savienojuma](/lv/docs/license-chain-air-gapped).

## Saistītās lapas

- [Deleģēšanas sertifikāti](/lv/docs/license-chain-delegation)
- [Pagarināšana un audits bez tīkla savienojuma](/lv/docs/license-chain-air-gapped)
- [Lokālā instalācija](/lv/docs/on-premise)
- [Abonements un licencēšana](/lv/docs/subscription-licensing)
- [Laidienu kanāli](/lv/docs/release-channels)
