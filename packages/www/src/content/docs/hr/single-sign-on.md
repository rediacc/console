---
title: Jedinstvena prijava i povezani korisnički računi
description: Prijavite se putem usluge Google, GitHub, Microsoft ili GitLab, povežite te račune s jednim Rediacc korisničkim računom i saznajte kako sesije ostaju vezane uz jednu organizaciju.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: hr
sourceHash: "8e3fac202dd4dc98"
---

# Jedinstvena prijava i povezani korisnički računi

Prijava putem društvenih računa omogućuje pristup portalu s postojećim računom za Google, GitHub, Microsoft ili GitLab. Dostupna je u svakom paketu. Pružatelj se pojavljuje na stranici za prijavu samo kada ga poslužitelj ima konfiguriranog.

## Prijava putem društvenih računa
<!-- proof: identity-route, github-min-age -->

1. Na stranici za prijavu odaberite **Nastavi uz** i pružatelja.
2. Pružatelj traži privolu i vraća vas na Rediacc.
3. Kratka stranica za potvrdu na adresi **/account/sso/continue** dovršava prijavu.

Svaki pružatelj mora jamčiti za adresu e-pošte, a račun kod pružatelja koji to ne može odbija se:

- **Google.** Adresa e-pošte mora biti potvrđena.
- **GitHub.** Račun mora imati potvrđenu primarnu adresu e-pošte i biti star najmanje 7 dana.
- **Microsoft.** Prihvaćaju se osobni i poslovni računi. Račun se prepoznaje po ID-u tenanta i objekta, pa se ista osoba u dva tenanta računa kao dva računa.
- **GitLab.** Adresa e-pošte mora biti potvrđena na gitlab.com.

Račun se prepoznaje po stalnom ID-u pružatelja, a nikada po adresi e-pošte, pa promjena adrese e-pošte kod pružatelja ne mijenja koji Rediacc korisnički račun otvara.

## Povezivanje s postojećim korisničkim računom
<!-- proof: identity-route -->

Kada se adresa e-pošte od pružatelja podudara s postojećim Rediacc korisničkim računom, ništa se ne povezuje automatski. Povezivanje se dovršava samo nakon jednog od sljedećeg:

- Preglednik već ima sesiju tog korisničkog računa.
- Unesen je 6-znamenkasti kod poslan na adresu e-pošte korisničkog računa.

Za adresu e-pošte bez korisničkog računa stvara se novi tamo gdje je registracija otvorena, a adresa se označava kao potvrđena. Korisnički račun ne stvara se iz [zatvorene države](/hr/docs/installation#closed-countries). U državi u kojoj je korisnički račun namijenjen samo za poslovnu upotrebu prijava putem društvenog računa ne stvara korisnički račun: za prvu registraciju potrebne su adresa e-pošte i potvrda poslovne upotrebe. Na instanci u načinu rada za tvrtku registracija je zatvorena i prijava putem društvenih računa ostaje isključena dok je vlasnik ne uključi.

**Postavke** navode povezane račune. Odspajanjem završava svaka sesija prijavljena putem tog pružatelja. Jedini preostali način prijave ne može se odspojiti, pa najprije treba lozinka ili drugi pružatelj.

## Zaključavanje vjerodajnica
<!-- proof: local-factor-refusal, social-session-hours -->

Sesija pokrenuta društvenim računom nije sesija s vjerodajnicama. Dok sesija ne dokaže lokalni faktor, zahtjev za promjenu lozinke, registraciju pristupnog ključa, postavljanje ili isključivanje dvofaktorske autentifikacije, promjenu adrese e-pošte, zahvat u podatke za oporavak ili odspajanje računa odbija se odgovorom 403 `LOCAL_FACTOR_REQUIRED`. Svjež kod iz autentifikatora ili provjera pristupnog ključa u istoj sesiji ukida tu blokadu na 10 minuta. Čarobna poveznica ni lozinka ne računaju se, a dokaz iz druge sesije ne vrijedi.

Sesije putem društvenih računa također završavaju 12 sati nakon prijave, bez obzira na aktivnost.

## Sesije vezane uz organizaciju
<!-- proof: org-gate -->

Svaka sesija pripada jednoj organizaciji, odabranoj pri prijavi. Ako osoba pripada više organizacija, a nijedna nije navedena, sesija se veže uz onu koja je zadnja korištena.

- Zahtjev koji navodi drugu organizaciju dobiva odgovor 403 `ORG_SESSION_MISMATCH`, a portal zaključava svako otključano spremište konfiguracija.
- Odabir druge organizacije u izborniku radnog prostora na portalu otvara novu sesiju vezanu uz odredišnu organizaciju i završava staru. Sesija putem društvenog računa ne može prijeći na drugu, a organizacija koja zahtijeva vlastitu prijavu odgovara s 403 `SSO_REQUIRED` i svojim URL-om za prijavu.
- Sesija koju je poslužitelj opozvao dobiva odgovor 401 `SESSION_REBIND`. Za sesije stvorene prije uvođenja ovog vezanja potrebna je još jedna prijava.

CLI te odgovore pretvara u jednostavne poruke. Nakon takve poruke `rdc auth login` ponovno vas prijavljuje ili se koristi URL za prijavu iz poruke, a zatim se naredba ponavlja.
