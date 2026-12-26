---
title: "Usklađenost s HIPAA-om"
description: "Kako arhitektura šifriranja i izolacije sustava Rediacc odgovara zaštitnim mjerama koje HIPAA zahtijeva za zdravstvene podatke."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: hr
sourceHash: "25d5c42c279aecac"
---

Zakon o prenosivosti i odgovornosti zdravstvenog osiguranja (Health Insurance Portability and Accountability Act, HIPAA) postavlja američke standarde za čuvanje zaštićenih zdravstvenih podataka (PHI) koje drže obuhvaćeni subjekti i njihovi poslovni suradnici. Cijeli tekst: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc pruža tehničke zaštitne mjere. Za usklađenost s HIPAA-om potrebni su i pravila, analiza rizika, obuka i ugovori, koje nijedan softver ne pruža.

## Tehničke zaštitne mjere

| Zahtjev | Referenca | Što pruža Rediacc |
|-------------|-----------|--------------------|
| Kontrola pristupa | 45 CFR 164.312(a) | Autentifikacija SSH ključem, API tokeni ograničenog opsega vezani uz IP adresu, izolacija među repozitorijima. |
| Revizijske kontrole | 45 CFR 164.312(b) | Revizijski dnevnik obuhvaća autentifikaciju, API tokene, spremište konfiguracija, licenciranje i operacije na strojevima, uz pregled po korisniku i timu i izvoz u JSON. |
| Cjelovitost | 45 CFR 164.312(c) | Forkovi čuvaju kopiju izvornih podataka kakvi su bili prije promjene. `rdc repo admin validate` provjerava šifrirani repozitorij, njegov datotečni sustav i konfiguraciju. |
| Šifriranje | 45 CFR 164.312(a)(2)(iv) | Svaki je repozitorij šifriran u mirovanju vlastitim ključem. Spremište konfiguracija šifrirano je na klijentu. |
| Sigurnost prijenosa | 45 CFR 164.312(e) | Udaljene operacije odvijaju se preko SSH-a, a pri sigurnosnom kopiranju prenose se šifrirani volumeni. |

## Administrativne i fizičke zaštitne mjere

| Zahtjev | Što pruža Rediacc |
|-------------|--------------------|
| Pristup zaposlenika | API tokeni ograničenog opsega i pristup po timovima, uz opoziv tokena pri uklanjanju iz tima. |
| Sigurnosni incidenti | Revizijski dnevnik bilježi tko je što napravio kod operacija koje obuhvaća. Zapisi o tokovima za plaćene pakete, koji pokazuju količinu i odredište, a ne sadržaj, planirani su i još nisu dostupni na korisničkim računima koje hostira Rediacc. Ne izrađuje se nijedno izvješće posebno za HIPAA. |
| Planiranje za izvanredne situacije | Šifrirane sigurnosne kopije na više odredišta naredbama `rdc repo push` i `rdc repo pull` te forkovi za oporavak. |
| Sigurnost prostora i uređaja | Strojevi su pod kontrolom kupca. Nemontirani repozitorij šifrirani je volumen koji se bez vjerodajnica ne može pročitati. |

## Ugovori s poslovnim suradnicima

Softver Rediacc radi na infrastrukturi kupca. Podaci repozitorija ne prolaze kroz sustave tvrtke Rediacc, osim hostiranih sigurnosnih kopija, koje su šifrirane ključevima koje drži kupac, i onoga što [hostirana usluga naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i AI razgovor čitaju kada ih kupac koristi. Sam Rediacc ne nudi BAA. Rediacc AI ne smije se koristiti sa zdravstvenim podacima. BAA je obično potreban s pružateljem infrastrukture, primjerice pružateljem usluga u oblaku ili kolokacije.

Neobavezno spremište konfiguracija sinkronizira konfiguracije šifrirane na klijentu preko poslužitelja korisničkih računa tvrtke Rediacc, koji ih ne može dešifrirati. Je li za uslugu korisničkih računa tvrtke Rediacc potreban BAA, ovisi o tome što organizacija u njoj pohranjuje. PHI držite izvan konfiguracijskih zapisa, naziva repozitorija i oznaka, a procjenu potvrdite s pravnim savjetnikom.

## Razvojne kopije

Fork repozitorija s PHI podacima sadrži PHI. Kuke `up()` u datoteci Rediaccfile mogu nakon forka pokrenuti vlastite skripte organizacije koje uklanjaju PHI i tokene. Rediacc sam ne uklanja identifikacijske podatke, stoga provjerite rezultat prije nego što programeri upotrijebe kopiju.

## Povezano

- [Pregled usklađenosti](/hr/docs/legal-overview)
- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Sigurnosni model](/hr/docs/security-model)
