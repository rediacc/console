---
title: "Informativni list pružatelja za DORA-u"
description: "Podaci o pružatelju koje financijski subjekt prepisuje u svoj registar informacija prema DORA-i: pravni identitet, usluge, lokacije podataka, podizvođači, rokovi obavijesti i mjerodavno pravo."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: hr
sourceHash: "2e99d5a345f79c07"
---

Ovaj list navodi što financijski subjekt na koji se primjenjuje [Uredba (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) obično prepisuje u svoj registar informacija o trećoj strani pružatelju IKT usluga (Provedbena uredba (EU) 2024/2956, obrasci B_02.02, B_05.01 i B_05.02). Navodi ono što Rediacc danas pruža. Stavke koje su planirane, a još nisu isporučene, označene su kao planirane. Razvrstavanje usluge, procjena kritičnosti i sam registar ostaju na financijskom subjektu. Za pregled u odnosu na propise pogledajte [NIS2 i DORA](/hr/docs/legal-nis2-dora).

## Identitet pružatelja

| Polje | Vrijednost |
|---|---|
| Pravni naziv | {{legalName}} |
| Država registracije | Estonija |
| Registar | {{registerName}} |
| Registarski broj | {{registryCode}} |
| EUID | Potvrđuje se prema izvatku iz estonskog poslovnog registra; dostavlja se na zahtjev |
| PDV ID broj | {{vatNumber}} |
| Adresa sjedišta | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonija |
| LEI | Nije dodijeljen |

## Usluge i lokacije podataka

### Usluge i vrste usluga u registru

| Usluga | Što je | Vrsta usluge u registru |
|---|---|---|
| Hostirana usluga korisničkih računa | Portal korisničkog računa i API na `<region>.rediacc.cloud`: prijava, organizacije, pretplate, izdavanje licenci, šifrirana pohrana konfiguracija, hostirana pohrana sigurnosnih kopija, evidencija incidenata, hostirana usluga naredbi i AI asistent. | S19, hostirana usluga |
| Softver na vlastitoj infrastrukturi | CLI `rdc` i Rediacc agent na poslužitelju, koje financijski subjekt pokreće na vlastitim strojevima. Podaci repozitorija ostaju na tim strojevima. | S13 (softverska licenca) uz S03 (upravljanje IKT projektima i podrška) kad se kupuje podrška |

Koji se redci primjenjuju ovisi o tome što financijski subjekt koristi. Vrste u registru predloženo su razvrstavanje. Konačan odabir donosi subjekt prema vlastitim pravilima za registar.

### Mogućnost rada na vlastitoj infrastrukturi

Repozitoriji, njihovi Docker daemoni i njihovi podaci rade na strojevima kojima upravlja financijski subjekt, a `rdc` im pristupa preko SSH-a. Rediacc obrađuje podatke pokrenutih repozitorija samo ondje gdje subjekt koristi [hostiranu uslugu naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ili AI asistenta. Hostirane sigurnosne kopije, ako se koriste, Rediacc pohranjuje šifrirane ključevima koje drži kupac. Korištenje hostirane usluge korisničkih računa ostaje neobavezno za funkcije licenciranja, konfiguracije i sigurnosnih kopija. Pogledajte [Arhitektura](/hr/docs/architecture) i [Suverenitet podataka](/hr/docs/legal-data-sovereignty).

### Lokacije podataka

Korisnički račun nalazi se u jednoj regiji i ostaje u njoj. Regija se bira pri registraciji i poslije se ne može promijeniti.

| Regija | Domena | Lokacija | Jamstvo smještaja |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Europska unija | Pohrana konfiguracija, hostiranih sigurnosnih kopija i datoteka revizije u jurisdikciji EU-a, što provodi Cloudflare. Za smještaj baze podataka lokacija je samo naznaka. |
| Sjedinjene Američke Države | `us.rediacc.cloud` | Istočni dio Sjeverne Amerike | Naznake lokacije, prema najboljim mogućnostima |
| Azija i Pacifik | `asia.rediacc.cloud` | Azija i Pacifik | Naznake lokacije, prema najboljim mogućnostima |

Lokacije su regije tvrtke Cloudflare, a ne imenovani podatkovni centri. Transakcijska e-pošta za regiju Azija i Pacifik šalje se s krajnje točke u EU-u. Pojedinosti su na stranici [Regije podataka](/hr/docs/data-regions).

## Podizvođači i rokovi obavijesti

### Podizvođači

Popis odgovara odjeljku 7 [Ugovora o obradi podataka](/hr/data-processing-agreement). Sve su stavke izravni podizvođači tvrtke Rediacc (razina 1 u lancu). Ugovor o obradi podataka ne navodi niže razine.

| Podizvođač | Država | Razina | Funkcija |
|---|---|---|---|
| Cloudflare, Inc. | Sjedinjene Američke Države; globalna mreža | 1 | Hosting portala korisničkog računa i API-ja (Workers), baze korisničkih računa (D1), pohrane sigurnosnih kopija koju hostira Rediacc i pohrane objekata (R2), isporuka sadržaja, DNS, zaštita obrazaca od botova (Turnstile), spremnici hostirane usluge naredbi i AI asistenta te pohrana izvješća o aktivnosti (Analytics Engine). Samo ako je kupac prihvatio tekst o usluzi Rediacc AI: prosljeđivanje razgovora društvu Anthropic (AI Gateway) i dnevnik tih zahtjeva, bez pitanja i odgovora |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Regija AWS-a koja poslužuje regiju korisničkog računa | 1 | Dostava transakcijske e-pošte, primjerice poveznica za prijavu, obavijesti i računa |
| Hostinger | Europska unija (virtualni poslužitelji) | 1 | Krajnja točka za telemetriju i praćenje koja prima telemetrijske podatke i dnevnike usluga |
| Anthropic Ireland, Limited | Irska; obrada u Sjedinjenim Američkim Državama, Europi, Aziji i Australiji, pohrana u Sjedinjenim Američkim Državama; radi sigurnosnih provjera, podrške i sigurnosnih incidenata i u drugim državama u kojima radi Anthropic ili njegova grupa | 1 | Samo ako je kupac prihvatio tekst o usluzi Rediacc AI: odgovaranje u razgovoru pomoću AI modela |

Pružatelj modela kojeg kupac poveže s AI asistentom ili s vlastitim AI agentom nije podizvođač jer ga kupac sam odabire i ima ugovor s njim. Pružatelji za Rediacc AI jesu podizvođači jer ih Rediacc bira i s njima ima ugovor.

### Rokovi obavijesti

| Događaj | Rok |
|---|---|
| Dodavanje ili zamjena podizvođača | Najmanje 30 dana prije promjene, ažuriranjem Ugovora o obradi podataka i obaviješću na adresu e-pošte korisničkog računa. Razuman prigovor u tom roku može dovesti do prestanka ugovora za pogođene usluge uz povrat unaprijed plaćenih naknada. Za Rediacc AI vlasnik ili administrator ovlašćuje dva društva navedena u tekstu o toj usluzi tako da ga prihvati, i ona mogu raditi od tog trenutka. |
| Bitna izmjena Uvjeta korištenja | Najmanje 30 dana prije stupanja na snagu |
| Promjena cijene | Najmanje 30 dana (mjesečno) ili 60 dana (godišnje) prije obračunskog razdoblja u kojem se primjenjuje |
| Otklanjanje bitne povrede prije raskida ugovora | 30 dana od obavijesti u tekstualnom obliku |
| Izvoz podataka korisničkog računa nakon prestanka ugovora | U roku od 30 dana, a zatim brisanje iz aktivnih sustava |
| Sigurnosni incident u tvrtki Rediacc | Rano upozorenje u roku od 24 sata i obavijest u roku od 72 sata, oboje od trenutka kad Rediacc sazna za incident, te završno izvješće u roku od mjesec dana od obavijesti. Pogledajte [Odgovor na sigurnosne incidente](/hr/docs/security-incident-response). |

Prva obavijest prema najboljim mogućnostima u roku od 4 sata od trenutka kad Rediacc sazna za incident, za organizacije s profilom DORA, planirana je i nije isporučena. Ostaje nastojanje prema najboljim mogućnostima, a ne jamstvo, dok ne postoje imenovana zamjenska osoba i drugi kanal za uzbunjivanje. Dok to ne bude isporučeno, na svaku se organizaciju primjenjuje rano upozorenje u roku od 24 sata.

## Mjerodavno pravo

Uvjeti korištenja uređeni su pravom Republike Estonije. Podložno odredbama Uvjeta o sporovima, Okružni sud Harju (Harju Maakohus) u Tallinnu ima isključivu nadležnost. Odjeljak o arbitraži primjenjuje se samo na kupce čije je glavno mjesto poslovanja u Sjedinjenim Američkim Državama.

## Obavijesti o incidentima i kontakt

### Kontakt za incidente

| Svrha | Kontakt |
|---|---|
| Sigurnosni incidenti i prijave ranjivosti | [security@rediacc.com](mailto:security@rediacc.com) |
| Pitanja o ugovoru, zaštiti podataka i podizvođačima | [contact@rediacc.com](mailto:contact@rediacc.com) |

Obavijesti o incidentima tvrtke Rediacc stižu vlasnicima, administratorima i sigurnosnom kontaktu pogođene organizacije na portalu i e-poštom. Zasebna kontaktna adresa za DORA-u po organizaciji planirana je i nije isporučena.

### Planirano i neisporučeno

- Prva obavijest prema najboljim mogućnostima u roku od 4 sata od saznanja za organizacije s profilom DORA.
- Kontaktna adresa za DORA-u po organizaciji kao primatelj obavijesti o incidentima.
- Nacrti izvješća o incidentima prema DORA-i u obrascima Komisije, za vlastito izvješćivanje financijskog subjekta.
- Identifikacijski podaci tvrtke Rediacc (pravni naziv, registarski broj, EUID, LEI ako postoji) ispisani na svakoj obavijesti o incidentu.

### Što ostaje na financijskom subjektu

- Registar informacija i njegova procjena kritičnosti.
- Razvrstavanje incidenata i odluka o tome što prijaviti nadležnom tijelu.
- Ugovorne odredbe izvan ovog lista, program testiranja i podaci o upravljačkom tijelu.
