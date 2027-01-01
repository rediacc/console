---
title: "Usklađenost s PCI DSS-om"
description: "Kako se šifriranje, izolacija po repozitoriju i revizijski dnevnik sustava Rediacc odnose na zahtjeve standarda PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: hr
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 primjenjuje se na svaku organizaciju koja pohranjuje, obrađuje ili prenosi podatke o vlasnicima platnih kartica. Referenca: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc je infrastrukturni alat i nije usluga certificirana prema PCI-ju. Njegova izolacija repozitorija i šifriranje mogu suziti krug sustava koji sadrže podatke o vlasnicima kartica. Određivanje opsega, dokazi i procjena ostaju posao organizacije i njezina ocjenjivača.

## Povezivanje sa zahtjevima

| Zahtjev | Mogućnost sustava Rediacc |
|-------------|--------------------|
| Req 1, mrežne sigurnosne kontrole | Svaki repozitorij radi u vlastitom Docker daemonu i mreži, a spremnici različitih repozitorija ne komuniciraju. |
| Req 2, sigurne konfiguracije | Kuke životnog ciklusa u datoteci Rediaccfile čine konfiguraciju ponovljivom. Vjerodajnice za šifriranje nasumične su. |
| Req 3, zaštita pohranjenih podataka o računima | Svaki repozitorij šifriran je u mirovanju vlastitim ključem. |
| Req 4, zaštita podataka u prijenosu | Udaljene operacije idu preko SSH-a, a sigurnosne kopije prenose šifrirane volumene. |
| Req 6, siguran razvoj | Fork daje testno okruženje bez veze s produkcijom. Fork i dalje sadrži produkcijske podatke, pa ga anonimizirajte ili ga smatrajte dijelom opsega procjene. |
| Req 7, ograničavanje pristupa | Pristup jednom repozitoriju ne daje pristup drugome. Autentifikacija SSH ključem. |
| Req 8, identifikacija i autentifikacija | SSH ključevi, API tokeni s ograničenim opsegom i vezanjem uz IP adresu, neobavezna dvofaktorska autentifikacija. |
| Req 9, fizički pristup | Strojevima upravlja kupac. Šifrirani volumeni ne mogu se čitati bez vjerodajnica. |
| Req 10, bilježenje i nadzor | Revizijski dnevnik bilježi prijave, API tokene, spremište konfiguracija, licenciranje i operacije na strojevima, s filtriranjem po korisniku, timu, vrsti i datumu te izvozom u JSON. |
| Req 12.8, vanjski pružatelji usluga | Rediacc ne obrađuje podatke repozitorija, osim hostiranih sigurnosnih kopija, koje pohranjuje šifrirane, i onoga što [hostirana usluga naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i AI razgovor čitaju kada ih organizacija koristi. |

## Segmentacija mreže

Izolacija je zadana za svaki repozitorij, a ne skup pravila vatrozida koji treba održavati. Repozitorij za obradu plaćanja ima vlastiti Docker daemon i mrežu, odvojene od drugih aplikacija na istom stroju.

Zadovoljava li ta segmentacija Req 1 za određeno okruženje s podacima o vlasnicima kartica, odlučuje ocjenjivač. Kontrole na razini računala domaćina, vlastiti vatrozid stroja i pristup stroju izvan su granice repozitorija.

## Opseg

Vlastiti hosting može smanjiti opseg na ove načine:

- Nijedan pružatelj usluga u oblaku ne nalazi se u toku podataka o vlasnicima kartica kroz Rediacc.
- Vjerodajnice za šifriranje čuvaju se u konfiguraciji kupca.
- Fizičkom sigurnošću upravlja kupac.

Usluga korisničkih računa tvrtke Rediacc obrađuje podatke o korisničkim računima i licencama, a ne sadržaj repozitorija. Ne upisujte podatke o vlasnicima kartica u zapise spremišta konfiguracija, nazive repozitorija ni oznake.

## Povezano

- [Pregled usklađenosti](/hr/docs/legal-overview)
- [Arhitektura](/hr/docs/architecture)
- [Sigurnost korisničkog računa i API](/hr/docs/account-security)
