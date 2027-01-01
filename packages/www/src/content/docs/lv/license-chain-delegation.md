---
title: "Deleģēšanas sertifikāti"
description: "Derīguma noteikumi, viena aktīva sertifikāta ierobežojums un portāla darbplūsma deleģēšanas sertifikātiem lokālās instalācijās."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: lv
sourceHash: "a3d1a527c6db0f6e"
---

# Deleģēšanas sertifikāti

Deleģēšanas sertifikāts ļauj lokālai instalācijai parakstīt licences ar savu atslēgu abonementa ierobežojumu robežās. Organizācijām, kuru ierīces sasniedz Rediacc kontu serveri, tas nav vajadzīgs. Portāla lapa **/account/delegation-certs** redzama visiem klientiem, un atkarībā no plāna atšķiras tikai derīguma ierobežojumi.

## Kas ir sertifikātā

Sertifikātā nosaukts abonements un iestrādāti tā plāna ierobežojumi: ierīču skaits, repozitorija izmērs un licenču izsniegumi mēnesī. Tajā ir arī maksimālais izsniegumu kopskaits, lokālā servera publiskā atslēga, ķēdes sākumpunkts un derīguma logs. To paraksta Rediacc, tāpēc to nevar rediģēt.

## Derīgums

| Plāns | Noklusējuma derīgums | Maksimums |
|---|---|---|
| Free | 15 dienas | 30 dienas |
| Professional | 60 dienas | 120 dienas |
| Business | 90 dienas | 180 dienas |
| Enterprise | 120 dienas | 365 dienas |

Noklusējums ir spēkā, ja garumu nepieprasa, bet maksimums ir garākais, ko var pieprasīt. Atbalsta dienests abonementam var iestatīt pielāgotu vērtību, kas aizstāj gan noklusējumu, gan maksimumu, robežās no 1 līdz 365 dienām. Katru sertifikātu ierobežo arī abonementa beigu datums, kam pieskaitīts 3 dienu labvēlības periods, tāpēc mēneša abonementiem sertifikāti atbilst norēķinu ciklam.

Izveides dialogs iepriekš parāda faktisko garumu un paskaidro, kāpēc tas saīsināts: plāna maksimums, abonementam iestatīta vērtība vai abonementa beigas.

Instalācijas ar automātisko pagarināšanu sertifikātu pagarina, kad atlikusi apmēram trešdaļa derīguma, bet nekad agrāk par konfigurēto dienu skaitu pirms derīguma beigām (pēc noklusējuma 14).

## Viens aktīvs sertifikāts

Abonementam ir ne vairāk kā viens aktīvs sertifikāts. Katra instalācija kvotas piemēro pēc sava lokālā reģistra, tāpēc vairāki sertifikāti kvotu pavairotu bez iespējas to saskaņot. Produkcijas videi, testa videi un avārijas atkopšanas videi katrai vajag savu abonementu.

Ja veidojat otru sertifikātu, dialogs piedāvā divas iespējas:

- **Renew (recommended)** (pagarināt, ieteicams). Pagarina esošo ķēdi. Jau izsniegtās licences turpina darboties.
- **Revoke and Create New** (atsaukt un izveidot jaunu). Sāk jaunu ķēdi. Ar veco sertifikātu izsniegtās licences vairs neiztur pārbaudi, tiklīdz beidzas šī sertifikāta derīgums. Izmantojiet tikai pēc pārejas uz jaunu instalāciju ar citu atslēgu vai ja atslēga ir kompromitēta.

Izveidi vienam abonementam var mēģināt ne vairāk kā 10 reizes slīdošā 24 stundu periodā, ieskaitot neizdevušos mēģinājumus. Portāls parāda, kad var mēģināt atkal.

## Kas ko drīkst

| Darbība | Īpašnieks | Administrators | Dalībnieks |
|---|---|---|---|
| Skatīt sarakstu, apskatīt, lejupielādēt | Jā | Jā | Jā |
| Izveidot, atsaukt, izsniegt automātiskās pagarināšanas pilnvaru, apstrādāt no tīkla izolētas instalācijas pagarināšanu | Jā | Jā | Nē |

## Automātiskās pagarināšanas ieslēgšana

`rdc server install` to ieslēdz, ja sertifikātu izsniedz pierakstītais konts. Tā izveido pilnvaru un ieraksta vērtības `UPSTREAM_URL` un `UPSTREAM_API_KEY` servera iestatījumos. Portālā šai pilnvarai pogas nav.

Pilnvarai nav derīguma termiņa, un tā nedod piekļuvi kontam: ar to var pagarināt sertifikātu un, ja ieslēgta push ziņu pārsūtīšana, sūtīt šīs ziņas. Vides iestatījumi aprakstīti lapā [Lokālā instalācija](/lv/docs/on-premise).

## Saistītās lapas

- [Licenču ķēde un deleģēšana](/lv/docs/license-chain)
- [Pagarināšana un audits bez tīkla savienojuma](/lv/docs/license-chain-air-gapped)
- [Lokālā instalācija](/lv/docs/on-premise)
