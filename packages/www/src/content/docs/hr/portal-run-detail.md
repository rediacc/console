---
title: Pojedinosti pokretanja na portalu
description: Stranica jednog pokretanja sa stanjem, autorom, trajanjem, koracima i izlazom te gumbima Pokreni ponovno i Pokreni odmah.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: hr
sourceHash: "b631255504a41703"
---

# Pojedinosti pokretanja na portalu

Svako spremljeno pokretanje ima stranicu na adresi **/account/console/runs/:runId**, do koje vodi poveznica **Pojedinosti** u retku popisa [Pokretanja](/hr/docs/portal-runs). Njezin naslov glasi „naredba na stroju”, a ispod njega sitnim je slovima ID pokretanja.

## Zaključana konfiguracija

Izlaz pokretanja šifriran je konfiguracijskim ključem organizacije. Dok je konfiguracija zaključana, stranica prikazuje samo lokot i **Otključajte za prikaz pokretanja**, uz upit za otključavanje. Ništa se o pokretanju ne čita ni ne prikazuje dok se konfiguracija ne otključa, jer bi i sama naredba i stanje otkrili što se izvodilo.

## Osnovni podaci i koraci

Nakon otključavanja kartica navodi:

- **Stanje**, tekstom i značkom.
- **Pokrenuo**, prijavljeni korisnik ili član tima.
- **Započeto**, po lokalnom vremenu preglednika.
- **Trajanje** ili **U tijeku** dok se pokretanje još izvodi.
- **Kod pogreške**, za neuspjelo pokretanje.

Ako je pokretanje prijavilo korake s vremenima, prikazuje se i kartica **Koraci** s trajanjem svakog koraka.

## Izlaz

Kartica **Izlaz** prikazuje zadnjih 8 KB onoga što je pokretanje ispisalo. Ako je izlaz bio dulji, prikazuje se redak **Prikazano je zadnjih 8 KB izlaza**. Pokretanje koje ništa nije ispisalo prikazuje **Nije zabilježen nikakav izlaz.**, a izlaz koji se trenutačnim ključem ne može otvoriti zamjenjuje se porukom o tome crvenim slovima.

## Zadatak uživo

Odvojeno pokretanje koje je još u tijeku dodaje odjeljak **Zadatak uživo**, koji prati zadatak na njegovu stroju, s koracima i dnevnikom. Dovršeno pokretanje nikad ne pita izvršitelja, pa stroj koji više ne zna za zadatak ne može spremljeni odgovor pretvoriti u pogrešku.

## Pokreni ponovno i Pokreni odmah

**Pokreni ponovno** upisuje spremljeni naredbeni redak u Terminal i ništa ne pokreće, pa se pri pritisku tipke Enter i dalje primjenjuju sve uobičajene provjere. Opcije koje je maskiranje tajni uklonilo ostaju prazne i navedene su pod **Ponovno upišite**, a opcije koje ova verzija više nema izostavljaju se i navode. Gumb čeka dok pokretanje ne odgovori, a kad naredba više ne postoji, onemogućen je uz navedeni razlog.

**Pokreni odmah** vidi samo autor pokretanja, i to samo za naredbu koja nije destruktivna i nije imala maskiran argument. Jedan klik šalje spremljene argumente i otvara stranicu novog pokretanja. Pokretanje koje je započeo asistent umjesto toga nudi **Otvori razgovor**.

## Pokretanja koja nisu dostupna

Pokretanje koje je izbrisano nakon 30 dana, nikad nije postojalo ili pripada timu koji gledatelj ne može vidjeti dobiva jednu neutralnu stranicu: **Ovo pokretanje nije dostupno. Pokretanja se čuvaju 30 dana.** s poveznicom natrag na Pokretanja. Odgovor je u svakom slučaju isti, pa ne otkriva ništa o pokretanjima drugog tima. Čitanje koje ne uspije iz drugog razloga prikazuje rečenicu i **Ponovno učitaj**, što samo ponovno čita.
