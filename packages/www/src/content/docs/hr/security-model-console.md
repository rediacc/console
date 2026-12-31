---
title: "Sigurnosni model: konzola, strojevi i preglednik"
description: "Kako usluga za naredbe, propusnice za strojeve i preglednik štite tajne te što nijedan dizajn ne može spriječiti."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: hr
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Sigurnosni model: konzola, strojevi i preglednik

Ova stranica opisuje što štiti naredbu pokrenutu iz web-konzole, kako ljudi pristupaju strojevima i što čuva preglednik. Širi model opisuje stranica [Sigurnosni model](/hr/docs/security-model).

## Usluga za naredbe

Usluga za naredbe izvršava naredbe za [web-konzolu](/hr/docs/web-console) ([Proxy i izvršitelj](/hr/docs/proxy-and-executor)).

- Prije nego što joj išta zapečati, preglednik provjerava potpisani ključ usluge, fiksiran u web-aplikaciji i CLI-ju.
- Ono što preglednik zapečati vezano je uz sesiju, organizaciju i cilj.
- Sesije završavaju nakon 30 minuta neaktivnosti, a traju najviše 8 sati.
- Svaka naredba i njezin ispis putuju zapečaćeni između preglednika i usluge naredbi, pa poslužitelj korisničkih računa između njih prenosi samo šifrirani sadržaj.
- [Sljedeći odjeljak](#what-the-hosted-command-service-opens-and-for-how-long) navodi što hostirana usluga naredbi otvara.
- Stroj bez zabilježenog identiteta poslužitelja odbija se dok ga administrator jednom ne zabilježi: skeniranje, zatim potvrda.

## Što hostirana usluga naredbi otvara i na koliko dugo

Konfiguracija se pohranjuje šifrirana, u zasebnim dijelovima. Preglednik ili `rdc` daje hostiranoj usluzi naredbi ključeve onih dijelova koje neki rad otvara, zapečaćene za tu uslugu. Usluga te dijelove otvara u svojoj radnoj memoriji. Dok su otvoreni, čitljivi su unutar usluge. Hostirana usluga naredbi nikada ne prima ključ organizacije.

| Rad | Što usluga otvara | Do kada |
|---|---|---|
| Naredba na stroju ili repozitoriju | Taj stroj ili repozitorij i ono o čemu ovisi, s vjerodajnicama i tajnama repozitorija među njima. Uvijek i osnovni dijelovi: unos računa, zadane vrijednosti, SSH ključ konfiguracije, postavke infrastrukture i dio stanja (ID-ovi mreža, a može sadržavati i podatke o certifikatima) i popis kopija koje je rdc ostavio na strojevima | Dok naredba ne završi, kao i svaki posao čiji napredak prati |
| Naredba koja ne imenuje nijedan stroj ni repozitorij, na primjer `repo list` nad svim strojevima | Svi strojevi, svi repozitoriji sa svojim tajnama, spremišta podataka, klasteri, planovi sigurnosnog kopiranja, tokeni pružatelja usluga u oblaku i osnovni dijelovi. Bez tokena za Cloudflare DNS i bez ključeva pružatelja AI usluga | Do istog trenutka |
| Naredba nad samom konfiguracijom, na primjer `config show` ili `config set` | Cijela konfiguracija, uključujući ključeve svih pružatelja AI usluga. Nekoliko tih naredbi otvara manje. `backup store key set` i `backup store key remove` otvaraju samo ključ spremišta kopija koje imenuju | Do istog trenutka |
| AI razgovor | Cijela konfiguracija s kojom razgovor radi: SSH ključevi, vjerodajnice i tajne svih repozitorija, tokeni pružatelja usluga u oblaku i token za Cloudflare DNS. Zapis o izbrisanim repozitorijima ostaje u pregledniku. Isto vrijedi za ključeve kojima se može brisati u kupčevim vlastitim spremištima kopija. Od ključeva pružatelja AI usluga samo onaj koji se koristi, a uz model koji pruža Rediacc nijedan | Dok ne završe odgovor i svaki posao i pozadinski zadatak koji je pokrenuo |
| Test, popis modela i govorni unos pružatelja AI usluga | Samo taj pružatelj: njegov ključ, adresa i postavke | Dok odgovor ne završi |
| Zakazano pokretanje, razdoblje rada bez nadzora ili ključ stroja | Odobreni strojevi i repozitoriji te osnovni dijelovi. Bez tokena pružatelja usluga u oblaku i bez ključeva pružatelja AI usluga | Dok pokretanje ne završi. Zadatak u tijeku može se nastaviti i nakon razdoblja ako to odabere osoba koja je otvorila razdoblje, ali nikada nakon isteka odobrenja |
| AI povezan preko udaljenog MCP-a | Strojevi i repozitoriji iz ovlaštenja sa svojim tajnama (svi, ako ovlaštenje ne postavlja ograničenje) i osnovni dijelovi. Bez tokena pružatelja usluga u oblaku i bez ključeva pružatelja AI usluga | Dok ovlaštenje ne završi, dok ga ne zamijeni novija verzija ili dok usluga ne prijeđe u stanje mirovanja. Dijelovi ostaju otvoreni između poziva |
| Usluga naredbi koju sami pokrećete ili `rdc` bez `--proxy` | Hostirana usluga naredbi ne koristi se i ne otvara ništa. Rediacc ne prima čitljive ključeve ni tajne iz konfiguracije | Ne primjenjuje se |

- Neke naredbe otvaraju više od stroja, spremišta podataka ili klastera koji imenuju, jer ga uspoređuju s ostatkom konfiguracije:
  - Svi repozitoriji sa svojim tajnama: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Izbrisani repozitoriji koji se još čuvaju: `machine prune`, `repo deleted list`, `repo delete --purge-backups` te `repo undelete`, koja vraća jedan od njih
  - Svi strojevi: `cluster create`, `cluster scale`, `cluster destroy`
  - Sva spremišta podataka: `datastore delete`, `config reconcile`, `cluster destroy`
  - Token za Cloudflare DNS: `cluster create`, `cluster destroy`, `machine infra push`
- Usluga prima i ključeve koji otvaraju pravila konfiguracije i organizacije te jedan kojim se provjerava koji je korak odobren. Nijedan od njih ne otvara drugi dio konfiguracije.
- Usluga nema ključ kojim bi mogla spremiti konfiguraciju. Svaku promjenu vraća, a preglednik ili `rdc` je provjerava i sprema. Promjena preko udaljenog MCP-a čeka zapečaćena dok je čovjek ne odobri u pregledniku.
- Repozitorij stvoren preko hostirane usluge naredbi ondje dobiva svoj ključ; usluga ga vraća zapečaćenog i ne pohranjuje kopiju.
- AI razgovor koji čeka odobrenje ne drži ništa, osim ako se posao koji je pokrenuo još izvodi. Pozadinski zadatak koji čeka drži konfiguraciju dok ne završi.
- Razgovor tima ne otvara zajedničku konfiguraciju organizacije, osim jednog pružatelja AI usluga kojeg razgovor iz nje koristi.
- Nakon vremena iz tablice otvorene dijelove više ništa ne koristi. Memorija se u tom trenutku ne prebrisuje.
- Neke naredbe tijekom povezivanja zapisuju jedan SSH ključ u privremenu datoteku, a zatim tu datoteku brišu.
- Nijedan spremnik ne poslužuje dvije organizacije.
- Odobrenje zakazanog pokretanja stoji zapečaćeno na poslužitelju korisničkih računa dok ne istekne.
- Uz `--proxy` `rdc` radi preko usluge naredbi na koju je usmjeren, hostirane ili one koju sami pokrećete.

Ovaj odjeljak govori o konfiguraciji. [Politika privatnosti](/hr/privacy-policy) navodi koje razgovore, rezultate naredbi i izvješća o aktivnosti Rediacc obrađuje.

## Pristup strojevima

Ljudi pristupaju strojevima kratkotrajnim propusnicama: SSH certifikatima koji vrijede oko 8 sati, izdanima pod ovlasti koju drže administratori. Uklonjeni član gubi pristup strojevima kad propusnica istekne ili odmah, hitnim prekidom pristupa.

## U pregledniku

- Ključ organizacije ostaje unutar jednog pozadinskog procesa preglednika (worker) i ne može se izvesti.
- Stranice prikazuju tajne skrivene i otkrivaju jednu po jednu vrijednost, na 2 minute.
- Stroga pravila sigurnosti sadržaja dopuštaju skripte samo s vlastitog izvora web-aplikacije.

## Što nijedan dizajn ne može spriječiti

- Razvojne alate u vlastitom otključanom pregledniku osobe.
- Skriptu koja se izvršava na stranici dok je otključana.
- Zlonamjernu web-aplikaciju koju poslužuje nepouzdani poslužitelj.
- Proširenja preglednika s pristupom stranici.

## Povezano

- [Sigurnosni model](/hr/docs/security-model)
- [Web-konzola](/hr/docs/web-console)
- [Proxy i izvršitelj](/hr/docs/proxy-and-executor)
