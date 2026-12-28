---
title: "Usklađenost s GDPR-om"
description: "Kako arhitektura sustava Rediacc, koji hostirate sami, odgovara zahtjevima GDPR-a za zaštitu podataka i privatnost."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: hr
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Opća uredba o zaštiti podataka (GDPR) uređuje kako se prikupljaju, obrađuju i pohranjuju osobni podaci pojedinaca u EU-u. Cijeli tekst: [Uredba (EU) 2016/679](https://gdpr-info.eu/).

Rediacc se hostira na vlastitoj infrastrukturi, pa podaci repozitorija ostaju na strojevima kupca, a kupac odlučuje što oni sadrže. Ova stranica povezuje relevantne članke s ponašanjem proizvoda. Pravna odgovornost ostaje na voditelju obrade.

## Pregled po člancima

| Članak | Zahtjev | Što pruža Rediacc |
|---------|-------------|--------------------|
| [čl. 5.](https://gdpr-info.eu/art-5-gdpr/), načela | Smanjenje količine podataka, cjelovitost, povjerljivost | Forkovi nastaju na istom stroju bez prijenosa preko mreže. Svaki je repozitorij šifriran u mirovanju vlastitim ključem. |
| [čl. 17.](https://gdpr-info.eu/art-17-gdpr/), brisanje | Brisanje osobnih podataka na zahtjev | `rdc repo delete` zaustavlja aplikaciju, a njezin stroj uklanja disk nakon najmanje 7 dana, ili odmah kad osoba doda `--now`. Pogledajte odjeljak Brisanje u nastavku. |
| [čl. 25.](https://gdpr-info.eu/art-25-gdpr/), tehnička zaštita | Integrirana privatnost | Šifriranje je uvijek uključeno. Repozitoriji su međusobno izolirani. Spremište konfiguracija šifrirano je na klijentu. |
| [čl. 28.](https://gdpr-info.eu/art-28-gdpr/), izvršitelj obrade | Obrada od strane treće strane | Forkovi i klonovi ostaju na strojevima kupca. Sigurnosne kopije idu na odredišta koja kupac odabere; hostirano spremište tvrtke Rediacc radi kod američke tvrtke Cloudflare i prima ih šifrirane. Za ono što hostirana usluga naredbi i AI razgovor čitaju izvršitelj obrade je Rediacc. |
| [čl. 30.](https://gdpr-info.eu/art-30-gdpr/), evidencija | Evidencija aktivnosti obrade | Revizijski dnevnik obuhvaća autentifikaciju, API tokene, operacije spremišta konfiguracija, licenciranje i operacije na strojevima, uz izvoz u JSON sa stranice aktivnosti na portalu. |
| [čl. 32.](https://gdpr-info.eu/art-32-gdpr/), sigurnost | Odgovarajuće tehničke mjere | Šifriranje u mirovanju, izolacija po repozitoriju, pristup strojevima samo preko SSH-a, API tokeni ograničenog opsega i neobavezna dvofaktorska autentifikacija. |
| [čl. 33.](https://gdpr-info.eu/art-33-gdpr/), obavijest o povredi | Obavijest u roku od 72 sata | Rok od 72 sata odbrojava se od saznanja za incident, a polja izvješća po fazama povezana su s čl. 33. st. 3. |

## Brisanje

Zahtjev se obično odnosi na jednu osobu. Izbrišite zapise o toj osobi u samoj aplikaciji. Ranije napravljene kopije i dalje ih sadrže: forkovi, sigurnosne kopije i diskovi navedeni u nastavku.

`rdc repo delete` zaustavlja aplikaciju, a njezin stroj čuva šifrirani volumen najmanje 7 dana, kako bi se pogreška mogla ispraviti. Da bi izbrisala aplikaciju bez tog čekanja, osoba za terminalom izvršava `rdc repo delete <repo>@<machine> --now`. Ista naredba prekida čekanje aplikacije koja je već izbrisana. Volumen forka uklanja se odmah.

Ovo ostaje i nakon volumena ako se za to ne pobrinete:

- **Sigurnosne kopije u oblaku** istječu same neko vrijeme nakon brisanja ako je osoba to brisanje odobrila. Nakon brisanja bez tog odobrenja, primjerice kada briše skripta ili AI, ostaju dok ih osoba ne izbriše naredbom `rdc backup purge`. Osoba dodaje `--now --purge-backups` da bi se izbrisale ranije: brisanje počinje kada završi [odgoda brisanja](/hr/docs/backup-restore-retention#delayed-destruction) koja vrijedi za korisnički račun, prema zadanim postavkama nakon 7 dana. Uz odgodu 0 brisanje počinje odmah.
- **Konfiguracijski zapisi.** Konfiguracijski zapis izbrisane aplikacije ili forka ostaje, zajedno s ključem diska koji otvara njegove sigurnosne kopije, dok se ne očisti, primjerice naredbom `rdc repo admin archive purge <name>`. Nakon `--now` naredba pokazuje kako izbrisati i ključ.
- **Stari diskovi nakon premještanja.** `rdc repo migrate` ostavlja stari disk na starom stroju najmanje 7 dana, a uz `--keep-source` dok ga osoba ne izbriše. `rdc repo deleted list` prikazuje svaki disk koji se čuva, s najranijim vremenom njegova uklanjanja.
- **Kopije sklonjene na stranu.** Kopija koju je push ili pull [sklonio na stranu](/hr/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer) ostaje dok je osoba ne izbriše.

Uklanjanje kopija na drugim strojevima, sigurnosnih kopija na drugim odredištima i izvezenih podataka ostaje zadatak kupca.

## Obavijest o povredi

U plaćenim paketima Incident Response pri proglašenju incidenta pokreće odbrojavanje rokova od 24 sata i 72 sata. Mjesec dana za završno izvješće računa se od obavijesti. Zapisi o mrežnim tokovima za odabrane repozitorije planirani su i još nisu dostupni na korisničkim računima koje hostira Rediacc. Oni pokazuju količinu i odredište, a ne sadržaj. Voditelj obrade i dalje procjenjuje treba li povredu prijaviti i što se predaje. Pogledajte [Izvješća o incidentima](/hr/docs/incident-reports).

## Neprodukcijske kopije

Fork produkcije nosi produkcijske podatke. Kuka `up()` u datoteci Rediaccfile može nakon forka pokrenuti skripte za čišćenje, primjerice uklanjanje osobnih podataka iz baza i tokena iz sesija, tako da razvojne kopije zadrže strukturu bez identiteta. Rediacc takve skripte ne pokreće automatski; za njih se brine kupac.

## Voditelj i izvršitelj obrade

Za podatke repozitorija kupac je i voditelj i izvršitelj obrade. Za ono što [hostirana usluga naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i AI razgovor čitaju iz repozitorija izvršitelj obrade je Rediacc. Ako je organizacija prihvatila tekst o usluzi Rediacc AI, Anthropic Ireland, Limited odgovara u razgovoru kao podizvršitelj obrade društva Rediacc, a Cloudflare, Inc. prosljeđuje ga. Rediacc vodi uslugu korisničkih računa, koja obrađuje podatke korisničkog računa, kao što su adrese e-pošte članova, zapisi o licenciranju i revizijski događaji, te čuva konfiguracije i hostirane sigurnosne kopije šifrirane ključevima koje drži kupac. Usluga radi kod američke tvrtke Cloudflare, osim ako je kupac pokreće na vlastitom poslužitelju. Odabir regije trajan je: pogledajte [Regije podataka](/hr/docs/data-regions).

## Povezano

- [Pregled usklađenosti](/hr/docs/legal-overview)
- [Suverenitet podataka](/hr/docs/legal-data-sovereignty)
- [Pohrana konfiguracija](/hr/docs/config-storage)
