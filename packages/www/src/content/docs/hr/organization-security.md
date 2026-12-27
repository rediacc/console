---
title: Sigurnost organizacije
description: Pogledajte koji članovi imaju dvofaktorsku autentifikaciju, učinite je obaveznom za cijelu organizaciju i vratite pristup suspendiranom članu.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: hr
sourceHash: "72a446ccf3fef951"
---

# Sigurnost organizacije

Stranica Sigurnost organizacije na portalu postavlja zaštite koje vrijede za sve članove organizacije. Ova stranica obuhvaća dvofaktorski status članova, obaveznu dvofaktorsku autentifikaciju za cijelu organizaciju, ograničenja za sesije portala, tokene, ovlaštenja agentima i razdoblja rada bez nadzora te domene za pozivnice, obaveznu sigurnosnu e-poštu, tri razine sigurnosti, kontrolni popis, zadržane promjene i izvoz za usklađenost.

## Dvofaktorski status članova

Vlasnici i administratori na stranici Članovi vide stupac 2FA. Za svakog člana prikazuje se TOTP, Pristupni ključ ili Nema, a filtar Bez 2FA ispisuje samo članove koji nemaju ni jedno ni drugo. Član koji nije vlasnik ni administrator ne vidi stupac, a zahtjev za popis članova izostavlja to polje.

Pristupni ključ vezan uz bilo koji konfiguracijski identitet člana računa se kao drugi faktor, jednako kao aplikacija za autentifikaciju.

## Rezervni kodovi

Nakon što postavljanje dvofaktorske autentifikacije prikaže rezervne kodove, gumb **Kodovi su spremljeni** bilježi da ih je član spremio. Potvrda se briše kad se kodovi ponovno generiraju. Sigurnosni kontrolni popis ima redak Rezervni kodovi su spremljeni, koji prati tu potvrdu. Pogledajte [Sigurnost korisničkog računa i API](/hr/docs/account-security).

## Obavezna dvofaktorska autentifikacija

Vlasnik ili administrator na stranici Sigurnost organizacije uključuje postavku Obavezna dvofaktorska autentifikacija, ili to potvrđuje pristupnim ključem na kartici u [razgovoru s asistentom](/hr/docs/ai-console#portal-settings-in-the-chat). Za promjenu su potrebne tri stvari:

- Osoba koja je provodi ima uključenu dvofaktorsku autentifikaciju. Bez nje zahtjev se odbija.
- Sesija s povišenim ovlastima.
- Razdoblje odgode od 1 do 30 dana, zadano 14. Kasnija promjena odgode ne pomiče rok koji već teče.

Uključivanje postavlja rok na trenutak uključivanja plus razdoblje odgode, a stranica prikazuje taj datum prije potvrde promjene. Organizacija koja nikad nije mijenjala postavku tu obvezu nema uključenu.

Svaka promjena zapisuje događaj `org.security.setting_changed` sa starom i novom vrijednošću. Uključivanje obveze ili skraćivanje odgode primjenjuje se odmah; isključivanje obveze ili produljenje odgode ublažava zaštitu organizacije, pa se promjena zadržava do odobrenja (pogledajte [Zadržane promjene](#held-changes)).

## Odgoda i suspenzija

Dok je obveza uključena, svaki je član u jednom od tri stanja:

| Stanje | Značenje |
|---|---|
| Usklađen | Ima TOTP ili pristupni ključ, ili je vlasnik. |
| Odgoda | Nema ni jedno, a rok nije prošao. |
| Suspendiran | Nema ni jedno, a rok je prošao. |

Član koji se pridruži nakon uključivanja obveze dobiva cijelo razdoblje odgode od dana pridruživanja. Vlasnici se nikad ne suspendiraju.

Suspenzija vrijedi samo za tu jednu organizaciju. Članstvo, timovi i podaci ostaju sačuvani, a ista osoba zadržava puni pristup organizacijama koje ne zahtijevaju dvofaktorsku autentifikaciju. Suspendiranom članu svaki se zahtjev za organizaciju odbija s `ORG_TWO_FACTOR_REQUIRED`: stranice portala, konfiguracije, API tokeni i ovlaštenja agentima. Prijava, postavke korisničkog računa, postavljanje dvofaktorske autentifikacije, popis organizacija, prebacivanje organizacije i izlazak iz organizacije ostaju dostupni.

Na portalu suspendirani član vidi zaslon za postavljanje s poveznicom na postavke korisničkog računa. U CLI-ju naredba staje s retkom koji navodi organizaciju i URL za postavljanje.

## Podsjetnici e-poštom

Članovi bez dvofaktorske autentifikacije primaju e-poruku kad se obveza uključi te ponovno 7, 3 i 1 dan prije roka. Uz odgodu od 7 dana ili kraću preskaču se e-poruka pri uključivanju i podsjetnici čiji je dan već prošao. Prva je e-poruka tada ona za razdoblje u koje pada uključivanje: podsjetnik za 7 dana uz odgodu od 4 do 7 dana, podsjetnik za 3 dana uz 2 do 3 dana a podsjetnik za 1 dan uz 1 dan. Nakon roka slijedi jedna obavijest o suspenziji. Vlasnici i administratori u trenutku isteka roka primaju jedan sažetak s imenima suspendiranih članova. Svaka se e-poruka šalje jednom.

## Vraćanje pristupa

Suspendirani član uključuje TOTP ili dodaje pristupni ključ u postavkama korisničkog računa. Pristup se vraća pri sljedećem zahtjevu, bez ponovne prijave. Tokeni i ovlaštenja agentima tog člana ponovno rade u istom trenutku.

Vlasnik organizacije koja zahtijeva dvofaktorsku autentifikaciju ne može isključiti vlastitu. Najprije isključite obvezu.

Isključivanje obveze briše rok.

## Ograničenja sesije

Kartica Ograničenja sesije portala određuje koliko dugo traje sesija portala:

- **Istek zbog neaktivnosti.** Od 15 do 10.080 minuta bez pritiska tipke ili pomaka pokazivača. Pozadinsko osvježavanje otvorene kartice ne računa se kao aktivnost.
- **Trajanje sesije.** Od 1 do 8.760 sati nakon prijave, bez obzira na aktivnost.

Oba su ograničenja zadano isključena, a prazno polje isključuje ograničenje. Člana više organizacija veže najstrože ograničenje među svima njima.

Portal obnavlja sesiju u razmacima od najviše 15 minuta i pri svakoj obnovi provjerava oba ograničenja. Sesija koja prijeđe ograničenje završava, stranica za prijavu navodi razlog (neaktivnost ili trajanje) i zapisuje se događaj `auth.session.expired`. Prijave u CLI-ju su API tokeni, pa ih umjesto toga veže ograničenje za tokene u nastavku.

## Ograničenja za tokene, ovlaštenja i rad bez nadzora

Kartica Ograničenja za tokene, ovlaštenja i rad bez nadzora određuje koliko najdulje u organizaciji smije vrijediti pojedina vjerodajnica:

| Ograničenje | Raspon | Zadano |
|---|---|---|
| Najdulje trajanje API tokena | od 1 do 365 dana | 365 dana |
| Svaki API token mora imati rok isteka | uključeno ili isključeno | isključeno |
| Najdulje trajanje ovlaštenja agentu | od 1 do 30 dana | 30 dana |
| Najdulje razdoblje rada bez nadzora | od 0 do 24 sata, 0 znači isključeno | 24 sata |

Zahtjev koji premašuje ograničenje odbija se s `ORG_TTL_FLOOR`, uz navedeni maksimum: API token koji traje predugo, token bez isteka dok je istek obavezan, ovlaštenje agentu koje traje predugo ili razdoblje rada bez nadzora dulje od maksimuma. Novo ovlaštenje agentu traje 7 dana, odnosno koliko i maksimum ako je on kraći. Maksimum od 0 sati odbija svako razdoblje rada bez nadzora. Token za prijavu u CLI-ju istječe najkasnije kad istekne najdulje trajanje API tokena.

Snižavanje ograničenja skraćuje i ono što je već izdano. Svaki dulji API token i ovlaštenje agentu završavaju kad istekne novi maksimum, računajući od sada, a otvoreno razdoblje rada bez nadzora kad istekne novi maksimum, računajući od početka razdoblja. Kad istek postane obavezan, svaki token bez roka dobiva rok jednak maksimumu, računajući od sada. Ništa se nikad ne produljuje.

## Domene za pozivnice

Kartica Domene za pozivnice ograničava tko se može pridružiti. Kad je popis postavljen, odbija se pozivnica na adresu izvan njega, kao i prihvaćanje pozivnice s takvom adresom, u oba slučaja s `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` propušta samo adrese na domeni example.com.
- `*.example.com` propušta poddomene kao što je `eu.example.com`, ali ni samu domenu example.com ni sličnu domenu poput `example.com.evil.io`.
- Usporedba ne razlikuje velika i mala slova.

Prazan popis propušta svaku domenu i to je zadano. Postojeći članovi izvan popisa ostaju članovi, a partnerske pozivnice se ne provjeravaju.

## Obavezna sigurnosna e-pošta

Pet vrsta sigurnosnih e-poruka za svakog je korisnika neobavezno: prijava s novog uređaja, odobren kod uređaja, stvoren API token, blokada zbog neuspjelih prijava i opozvana sesija. Organizacija može bilo koju od njih učiniti obaveznom. Član koji se odjavio i dalje prima obaveznu e-poruku, a stranica Postavke obavijesti prikazuje njezin prekidač zaključan, s nazivom organizacije koja je zahtijeva. Korisnik koji nije ni u jednoj takvoj organizaciji zadržava vlastiti odabir.

## Razine sigurnosti

Kartica Razina sigurnosti nudi tri unaprijed zadane razine. Standardna je ono što organizacija ima prije nego što išta promijeni, osim razdoblja odgode za dvofaktorsku autentifikaciju, koje na početku iznosi 14 dana. Pojačana i Stroga postavljaju strožu donju granicu za postavke u nastavku. Vrijednosti su prikazane onako kako ih zapisuje izvoz za usklađenost: `off` znači bez ograničenja, `none` je prazan popis, a `≤ 60` je gornja granica u minutama.

| Postavka | Ključ u izvozu | Standardna | Pojačana | Stroga |
|---|---|---|---|---|
| Obavezna dvofaktorska autentifikacija | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Odgoda za dvofaktorsku autentifikaciju (dani) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Istek sesije zbog neaktivnosti (minute) | `session.idleMinutes` | `off` | `720` | `60` |
| Trajanje sesije (sati) | `session.absoluteHours` | `off` | `168` | `24` |
| Najdulje trajanje API tokena (dani) | `token.apiMaxDays` | `365` | `90` | `30` |
| API tokeni moraju imati rok isteka | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Najdulje trajanje ovlaštenja agentu (dani) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Najdulje razdoblje rada bez nadzora (sati) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Obavezna sigurnosna e-pošta | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Najdulje do zaključavanja spremišta (minute) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Najdulje razdoblje odobrenja (minute) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Opasno dopusti | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Ponovna pozivnica nakon promjene ključa | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimum dodatne provjere | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Onemogućeni AI načini | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Horizont SSH propusnice (dani) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Preuzimanje repozitorija od strane druge organizacije | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Postavka preuzimanja repozitorija određuje kako druga plaćena organizacija može preuzeti repozitorij koji je vezan uz ovu organizaciju: uz dokaz ključa repozitorija i zatim 7 ili 30 dana za prigovor, ili samo uz odobrenje vlasnika ili podrške. Preuzimanje uz dokaz još nije dostupno, pa danas prijenos na svakoj razini zahtijeva to odobrenje.

Razine Pojačana i Stroga čine i neke sigurnosne e-poruke obaveznima. Postavke spremišta konfiguracija vrijede samo za organizaciju koja ga ima. Unaprijed zadana razina nikad ne mijenja zaštite s kontrolnog popisa, kao što su obveza pristupnog ključa ili sigurnosni kontakt.

## Prilagođeno i Zadovoljava

Kartica prikazuje trenutačnu oznaku i ono što organizacija zadovoljava. Zadovoljava navodi najvišu razinu čije sve donje granice trenutačne vrijednosti ispunjavaju. Oznaka je primijenjena razina dok vrijedi svaka njezina donja granica. Ako se neka postavka promijeni na vrijednost blažu od donje granice primijenjene razine, oznaka postaje Prilagođeno, a pooštravanje postavke iznad razine zadržava oznaku. Pod Prilagođeno svaku postavku možete mijenjati zasebno.

Organizaciji koja nikad nije primijenila razinu jednom se dodijeli razina koju zadovoljava; ništa što je sama postavila ne mijenja se.

## Pregled i primjena

Odabir razine prije ikakve promjene prikazuje pregled: svaku postavku koja se mijenja, sa starom i novom vrijednošću, te učinak:

- članove bez dvofaktorske autentifikacije i odgodu koju dobivaju;
- sesije koje završavaju pri sljedećoj obnovi i njihove članove;
- API tokene i ovlaštenja agentima koji se skraćuju te razdoblja rada bez nadzora koja završavaju;
- članove čije isključene e-poruke postaju obavezne;
- odabire zaključavanja zbog neaktivnosti koji se ograničavaju.

Potvrda primjenjuje točno pregledani plan i zahtijeva sesiju s povišenim ovlastima. Ako se neka vrijednost promijenila nakon pregleda, primjena se odbija s `LEVEL_PREVIEW_STALE` i potreban je novi pregled. Svaka postavka koju plan pooštrava primjenjuje se odmah; postavke koje ublažava čekaju zajedno kao jedna zadržana promjena. Minimum dodatne provjere i popis AI načina pripadaju zapečaćenim pravilima konfiguracije, koja poslužitelj ne može pisati, pa ih primjena ostavlja na čekanju dok se ne spreme iz otključanog spremišta konfiguracija. Razina se bilježi tek kad je sve primijenjeno: dok neki korak čeka ili je promjena zadržana, oznaka i dalje prati ranije zabilježenu razinu (pogledajte [Prilagođeno i Zadovoljava](#custom-and-meets)), a bilježi se kad razinu ponovno primijenite nakon što se taj dio provede.

## Sigurnosni kontrolni popis

Kartica Sigurnosni kontrolni popis navodi zaštite koje unaprijed zadana razina nikad ne postavlja, svaku sa stanjem i, dok je otvorena, s poveznicom za popravak:

- obavezan pristupni ključ za otključavanje spremišta konfiguracija;
- zaseban ključ za odobravanje;
- izolacija timova i njezino provođenje na stroju;
- sigurnosni kontakt;
- oporavak za vlasnika: drugi vlasnik ili administrator, ili utor u kompletu za oporavak koji drži vlasnik;
- rezervni kodovi koje su spremili vlasnik i svaki administrator koji koristi aplikaciju za autentifikaciju;
- dvofaktorska autentifikacija za svakog vlasnika i administratora;
- postavljene domene za pozivnice.

Redak je u stanju: gotovo, treba napraviti, još nije dostupno (zaštita koju Rediacc zasad ne nudi, kao što su popis dopuštenih IP adresa ili izvoz revizijskog dnevnika) ili nije primjenjivo (redak spremišta konfiguracija u organizaciji bez njega ili izolacija timova u organizaciji koja nikad nije prešla na nju jer prijelaz nije dostupan u ovoj verziji). [Jedinstvena prijava](/hr/docs/single-sign-on), SCIM i potvrđene domene nisu obavezni: svaka od tih stavki gotova je kad se već koristi, prije toga nije primjenjiva i ne mijenja ocjenu. Ocjena je udio ispunjene težine u primjenjivoj, od mogućih 100, za sve retke i sve postavke razina; postavka razine smatra se ispunjenom na donjoj granici razine Pojačana ili strože.

## Zadržane promjene

Promjena koja ublažava postavku razine ne primjenjuje se odmah, bez obzira na to s koje je stranice provedena: postavke organizacije, postavke sesije, odobrenja i SSH propusnica spremišta konfiguracija, Opasno dopusti, prekidač za ponovnu pozivnicu, zapis pravila ili primjena razine. Na isti se način zadržavaju i dvije vrste postavki bez razine: prekidač protiv brisanja od strane povezanih AI-ja i ograničenja o tome tko može pristupiti aplikacijama. Odgovor je HTTP 202 s nepromijenjenim vrijednostima, a kartica Sigurnosne promjene na čekanju navodi promjenu.

- Drugi vlasnik ili administrator, koji je nije predložio, odobrava je uz dvofaktorsku autentifikaciju i sesiju s povišenim ovlastima, i ona se primjenjuje odmah.
- Organizacija bez drugog vlasnika ili administratora primjenjuje je nakon 24 sata, osim ako je vlasnik ili administrator prije toga ne otkaže.
- Zadržana promjena istječe nakon 7 dana i ne primjenjuje ništa.

Pooštravanje se primjenjuje odmah. Obveza pristupnog ključa, zaseban ključ za odobravanje i domene za pozivnice u oba se slučaja primjenjuju odmah. Za predlaganje bilo koje promjene predlagatelj mora imati vlastitu dvofaktorsku autentifikaciju.

## Upozorenja o odstupanju

Kad se ublažavanje primijeni ili oznaka prijeđe u Prilagođeno, događaj `org.security.posture_drift` bilježi staru i novu oznaku, postavke, osobu koja je provela promjenu i onu koja ju je odobrila. Svaki vlasnik dobiva obavijest, a svaki vlasnik i sigurnosni kontakt dobivaju e-poruku. Upozorenje je obavezno: ne može se isključiti nijednom postavkom obavijesti.

## Izvoz za usklađenost

Na kartici Izvoz za usklađenost vlasnici i administratori preuzimaju JSON ili CSV datoteku: po jedan redak za svaku postavku s trenutačnom vrijednošću, vrijednošću na svakoj razini, oznakom i razinom koju zadovoljava, kontrolama SOC 2 i ISO 27001 i posljednjom promjenom, uz osobu koja ju je provela i osobu koja ju je odobrila, a zatim retke kontrolnog popisa i ocjenu. Svako preuzimanje zapisuje događaj `org.security.exported`. Stranice [SOC 2](/hr/docs/legal-soc2) i [ISO 27001](/hr/docs/legal-iso27001) povezuju svaki ključ iz izvoza s njegovim kontrolama.
