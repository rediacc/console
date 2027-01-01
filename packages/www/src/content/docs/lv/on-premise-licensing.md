---
title: "Lokālās instalācijas licencēšana"
description: "Kā lokālās instalācijas serveri licencē ar deleģēšanas sertifikātu un kā to piemērot, pagarināt un novērst problēmas."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: lv
sourceHash: "1b2e28f4417b433d"
---

# Lokālās instalācijas licencēšana

Lokālās instalācijas serveris izsniedz licences lokāli saskaņā ar deleģēšanas sertifikātu, ko parakstījis augšupējais kontu serveris. Sertifikāts pilnvaro servera paša parakstīšanas atslēgu un notur to abonementa plāna ierobežojumu robežās. Kriptogrāfiskā uzbūve aprakstīta lapā [Licenču ķēde un deleģēšana](/lv/docs/license-chain). Šajā lapā aprakstītas darbības.

## Viens abonements, viena instalācija

Abonementam var būt ne vairāk kā viens aktīvs deleģēšanas sertifikāts. Katra instalācija ierobežojumus piemēro pēc savas lokālās uzskaites, tāpēc otrs sertifikāts vairotu kvotu bez iespējas to saskaņot. Atsevišķām vidēm, piemēram, pirmsprodukcijas videi, avārijas atjaunošanai vai citam reģionam, katrai vajag savu abonementu. Otra aktīva sertifikāta izveidi atsaka, nosaucot esošo sertifikātu un iespēju to pagarināt (tas saglabā ķēdi) vai atsaukt un izveidot no jauna (tas ķēdi atiestata).

## Kā sertifikāts nonāk serverī

Instalācija ierīcē ģenerē parakstīšanas atslēgas, un pierakstītais konts izsniedz sertifikātu tieši šai atslēgai. Instalācijai vajag pierakstīšanos, kas drīkst izsniegt deleģēšanas sertifikātus. Ja pierakstīšanās ir vecāka vai dalībniekam šādu tiesību nav, instalācija norāda, ka īpašniekam vai administratoram ar 2FA vēlreiz jāpalaiž `rdc auth login`. Sertifikātus var izveidot arī portāla lapā **Sertifikāti**. Ierīcēm bez savienojuma ar kontu serveri skatiet [Lokālā instalācija bezsaistē un CLI](/lv/docs/on-premise-offline).

## Sertifikāta nomaiņa vai pagarināšana

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Komanda nodod sertifikātu strādājošam serverim, kas to pārbauda un atbild. Serveris ar izejošu HTTPS savienojumu ar kontu serveri pagarina automātiski, kad tuvojas derīguma beigas, izmantojot instalēšanas laikā izveidotu tikai pagarināšanai paredzētu pilnvaru. Ja pagarināšana neizdodas, pašreizējais sertifikāts paliek līdz derīguma beigām, un serveris vēlāk mēģina vēlreiz.

## Kad sertifikātu noraida

Serveris sāknēšanā noraida sertifikātu, ja tas ir nepareizi veidots, izsniegts citai atslēgai vai to nav parakstījis Rediacc. Tad serveris to noliek malā, turpina darboties un neparaksta nevienu licenci: uz licences pieprasījumu atbild ar 503 `DELEGATION_CERT_REFUSED`, un `rdc server status` rāda `cert REFUSED (reason)`. Statusā redzams arī bezmaksas līmenis, taču šādā stāvoklī serveris var tikai pārsūtīt bezmaksas licenču pieprasījumus uz Rediacc, kam vajag interneta savienojumu. Lai to salabotu, palaidiet `rdc server cert apply` ar derīgu sertifikātu.

Sertifikāts, kam beidzies derīgums, paliek ielādēts, bet serveris ar to licences neparaksta. Uz licences pieprasījumu tas atbild ar 503 `DELEGATION_CERT_EXPIRED`. Arī ierīces noraida licences, kas agrāk izsniegtas ar to pašu sertifikātu. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` un plānotās rezerves kopijas apstājas, līdz piemēro derīgu sertifikātu un pagarina licences. `repo up`, `repo exec`, `repo down` un automātiskā palaišana pēc pārstartēšanas joprojām darbojas, un jau palaistie pakalpojumi turpina darboties.

| Iemesls | Cēlonis |
|---|---|
| `malformed` | Fails nav derīgs sertifikāts |
| `bad-signature` | Nav parakstīts ar konfigurēto augšupējo atslēgu |
| `wrong-key` | Izsniegts citai atslēgai, nevis šī servera atslēgai |
| `expired` | Derīguma termiņš jau ir pagājis |
| `not-newer` | Nav jaunāks par spēkā esošo sertifikātu |
| `other-subscription` | Pieder citam abonementam |
| `chain-ahead`, `chain-fork` | Neatbilst servera lokālajai izsniegumu uzskaitei |
| `no-upstream-key` | Serverim nav augšupējās atslēgas, ar ko pārbaudīt |

## Drošības īpašības

Deleģēšanas modelis aizsargā pret viltotām licencēm (serveris paraksta tikai plāna ierobežojumu robežās), sertifikāta koplietošanu starp instalācijām (pagarināts sertifikāts der tikai tā servera ķēdei, kas to pieprasīja), kvotas apiešanu ar vairākām instalācijām (viens sertifikāts katram abonementam) un ķēdes atgriešanu agrākā stāvoklī. Pagarināšanas pilnvara ļauj tikai pagarināt.

Tas neaizsargā pret noplūdušu lokālās instalācijas privāto atslēgu, ar kuru var parakstīt licences, līdz sertifikāts beidzas. Atsauciet sertifikātu, izsniedziet jaunu jaunai atslēgai un uzskatiet ar veco atslēgu parakstītās licences par aizdomīgām. Uzticības sakne ir augšupējā galvenā atslēga.

## Saistītās lapas

- [Lokālā instalācija](/lv/docs/on-premise)
- [Lokālā instalācija bezsaistē un CLI](/lv/docs/on-premise-offline)
- [Licenču ķēde un deleģēšana](/lv/docs/license-chain)
- [Abonements un licencēšana](/lv/docs/subscription-licensing)
