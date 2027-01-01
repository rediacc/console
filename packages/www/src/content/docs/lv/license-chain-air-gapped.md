---
title: "Pagarināšana un audits bez tīkla savienojuma"
description: "Pagariniet deleģēšanas sertifikātu bez izejošās piekļuves, atklājiet koplietotus sertifikātus un konfigurējiet e-pastu lokālās instalācijas serveriem."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: lv
sourceHash: "e0bfa479a963d287"
---

# Pagarināšana un audits bez tīkla savienojuma

Lokāla instalācija bez izejošās HTTPS piekļuves pagarina savu deleģēšanas sertifikātu ar parakstītu failu, ko pārnes ar roku.

## Sertifikāta pagarināšana bezsaistē

1. Lokālās instalācijas administrēšanas lapā izvēlieties **Download renewal request** (lejupielādēt pagarināšanas pieprasījumu). Failā ir lokālās ķēdes pozīcija, un to parakstījusi instalācija.
2. Ar USB vai šifrētu e-pastu pārnesiet failu uz ierīci, no kuras var piekļūt portālam.
3. Portāla lapā **/account/delegation-certs** izvēlieties **Upload renewal request** (augšupielādēt pagarināšanas pieprasījumu) un norādiet failu.
4. Lejupielādējiet jauno sertifikātu un pārnesiet to atpakaļ uz lokālo serveri.
5. Augšupielādējiet to lokālās instalācijas administrēšanas lapā.

Augšupējais serveris noraida pieprasījumu, kas ir vecāks par 7 dienām, parakstīts ar citu atslēgu nekā aktīvais sertifikāts vai kuram nav aktīva sertifikāta, ko pagarināt. Ja pieprasījumu noraida ķēdes neatbilstības dēļ, ir atklāta ķēdes sazarošanās (skatiet tālāk). Noraidīts pieprasījums atstāj pašreizējo sertifikātu spēkā.

Kamēr fails ir ceļā, instalācija turpina izsniegt licences. Kad augšupielādē jauno sertifikātu, instalācija to pieņem, ja tas saistās ar zināmu punktu lokālajā uzskaitē. Sertifikātu, kas ir priekšā lokālajai ķēdei vai nesakrīt ar to, noraida ar `chain-ahead` vai `chain-fork`. Rakstīšana nav jāiesaldē.

## Sazarošanās atklāšana

Divi serveri, kas darbojas ar vienu sertifikātu, veido divas atšķirīgas ķēdes. Pagarinātajā sertifikātā norādīta tā servera ķēdes pozīcija, kurš to pieprasīja, un serveris, kura paša ķēde neatbilst šai pozīcijai, to noraida ar `chain-ahead` vai `chain-fork`. Augšupējais serveris noraida pagarināšanu ar `CHAIN_FORK_DETECTED`, ja paziņotā pozīcija ir pretrunā ar licenci, ko tas pats izsniedzis šim abonementam. Tas neredz licences, ko izsniedz lokāls serveris, tāpēc nepamana katru koplietoto sertifikātu.

## Audits pēc pieprasījuma

Starp pagarināšanām automātiska audita nav. Ja par ķēdi rodas šaubas, Rediacc atbalsts var salīdzināt klienta ķēdes pozīcijas ar saviem ierakstiem. Atbilde ir „derīga” vai pirmais kārtas numurs, kurā abas atšķiras.

## E-pasta transports

Lokālās instalācijas serveris sūta konta e-pastus (pierakstīšanās saites, paroles atiestatīšanu, drošības paziņojumus) ar vienu no diviem transporta veidiem, ko izvēlas palaišanas laikā ar `EMAIL_TRANSPORT`.

| Transports | Iestatījumi |
|---|---|
| `ses` (noklusējums) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Der jebkurš SMTP serveris, piemēram, Exchange, Postfix, SendGrid vai Mailgun. Veidnes visiem transporta veidiem ir vienādas.

## Saistītās lapas

- [Deleģēšanas sertifikāti](/lv/docs/license-chain-delegation)
- [Licenču ķēde un deleģēšana](/lv/docs/license-chain)
- [Lokālā instalācija](/lv/docs/on-premise)
