---
title: "NIS2 i DORA"
description: "Kako Rediacc odgovara na zahtjeve direktive EU-a NIS2 o kibernetičkoj sigurnosti i uredbe DORA o digitalnoj operativnoj otpornosti."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: hr
sourceHash: "8703b08bc5497725"
---

NIS2 i DORA postavljaju zahtjeve kibernetičke sigurnosti i operativne otpornosti za kritične sektore i financijski sektor EU-a. Rediacc pruža tehničke kontrole i dokaze o incidentima. Razvrstavanje u ključne subjekte, procjene rizika i prijave ostaju na organizaciji.

## NIS2

[Direktiva (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) obuhvaća „ključne” i „važne” subjekte.

| Zahtjev | Mogućnost sustava Rediacc |
|-------------|--------------------|
| Upravljanje rizicima (čl. 21.) | Šifriranje u mirovanju po repozitoriju, izolacija po repozitoriju, pristup strojevima samo putem SSH-a, revizijski dnevnik. |
| Postupanje s incidentima (čl. 21. st. 2. točka (b)) | Zapisi o mrežnom toku po repozitoriju i uz njih vremenska crta istrage planirani su za plaćene pakete i još nisu dostupni na korisničkim računima koje hostira Rediacc. Zapisi o toku pokazuju količinu i odredište, ne sadržaj. |
| Kontinuitet poslovanja (čl. 21. st. 2. točka (c)) | `rdc repo push` i `rdc repo pull` na šifrirana odredišta sigurnosnih kopija te forkovi za vraćanje na prethodno stanje. |
| Lanac opskrbe (čl. 21. st. 2. točka (d)) | Podaci repozitorija ostaju na strojevima kupca, osim hostiranih sigurnosnih kopija i onoga što [hostirana usluga naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i AI razgovor čitaju. Hostirane sigurnosne kopije pohranjene su šifrirane kod američke tvrtke Cloudflare. Usluga korisničkih računa tvrtke Rediacc i dalje je dobavljač, osim ako je kupac sam ne pokreće. Uz Rediacc AI Anthropic je još jedan dobavljač u lancu. |
| Sigurnost mreže (čl. 21. st. 2. točka (e)) | Jedan Docker daemon i mreža po repozitoriju. |
| Šifriranje (čl. 21. st. 2. točka (h)) | Svaki repozitorij šifriran je u mirovanju vlastitim ključem. Spremište konfiguracija šifrira se na klijentu. |
| Kontrola pristupa (čl. 21. st. 2. točka (i)) | SSH ključevi, API tokeni s opsezima i vezanjem na IP, neobavezna dvofaktorska prijava. |
| Izvješćivanje o incidentima (čl. 23.) | Prijava incidenta pokreće rokove od 24 sata i 72 sata. Mjesec dana za završno izvješće računa se od obavijesti. |

### Izvješćivanje o incidentima

Prijava incidenta bilježi trenutak saznanja i od njega pokreće tri roka: 24 sata za rano upozorenje, 72 sata za obavijest i jedan kalendarski mjesec nakon obavijesti za završno izvješće. Potpisano izvješće za svaku fazu u formatima PDF, JSON i STIX 2.1, s mapom polja prema Direktivi, planirano je i još nije dostupno na korisničkim računima koje hostira Rediacc.

Je li incident značajan i što se šalje CSIRT-u ili nadležnom tijelu, ostaje procjena i prijava kupca. Pogledajte [Odgovor na incident](/hr/docs/incident-response) i [Izvješća o incidentima](/hr/docs/incident-reports).

## DORA

[Uredba (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) obuhvaća banke, osiguravatelje, investicijska društva i pružatelje usluga povezanih s kriptoimovinom.

| Zahtjev | Mogućnost sustava Rediacc |
|-------------|--------------------|
| Upravljanje IKT rizicima (čl. 6.) | Šifriranje, izolacija, revizijski dnevnik i sigurnosne kopije kao sloj tehničkih kontrola. |
| Zaštita (čl. 9.) | Šifriranje u mirovanju po repozitoriju, izolacija po repozitoriju, pristup samo putem SSH-a. |
| Otkrivanje (čl. 10.) | Detektori anomalija za neuobičajen promet planirani su i još nisu dostupni na korisničkim računima koje hostira Rediacc. Revizijski dnevnik podržava pregled po korisniku i po timu. |
| Odgovor i oporavak (čl. 11.) | Forkovi za vraćanje na prethodno stanje i testiranje oporavka, uz sigurnosno kopiranje na više odredišta. |
| IKT rizik trećih strana (čl. 28. do 30.) | Podaci repozitorija ostaju na infrastrukturi ustanove, osim hostiranih sigurnosnih kopija i onoga što hostirana usluga naredbi i AI razgovor čitaju. Hostirane sigurnosne kopije pohranjene su šifrirane kod američke tvrtke Cloudflare. Upotrebu usluge korisničkih računa tvrtke Rediacc možda i dalje treba upisati kao IKT uslugu. |
| Testiranje otpornosti (čl. 24. do 27.) | Testirajte na forku umjesto na produkciji. |

### Testiranje na forku

1. Napravite fork produkcijskog repozitorija naredbom `rdc repo fork`.
2. Pokrenite testove na forku.
3. Izbrišite fork naredbom `rdc repo delete name:tag`.

Fork je kopija na istom stroju koja sadrži produkcijske podatke, pa se na njega primjenjuju kontrole pristupa i eventualno čišćenje podataka kao na produkciju.

## Povezano

- [Pregled usklađenosti](/hr/docs/legal-overview)
- [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations)
- [Odgovor na sigurnosne incidente](/hr/docs/security-incident-response)
