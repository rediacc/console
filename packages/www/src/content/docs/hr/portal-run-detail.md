---
title: Pojedinosti pokretanja na portalu
description: Stranica jednog pokretanja sa stanjem, autorom, trajanjem, koracima i izlazom te gumbima Pokreni ponovno i Pokreni odmah.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: hr
sourceHash: "774576272a299b44"
---

# Pojedinosti pokretanja na portalu

Svako spremljeno pokretanje ima stranicu na adresi **/account/console/runs/:runId**, do koje vodi poveznica **Pojedinosti** u retku popisa [Pokretanja](/hr/docs/portal-runs). Njezin naslov glasi „naredba na stroju”, a ispod njega sitnim je slovima ID pokretanja.

## Zaključana konfiguracija

Izlaz pokretanja šifriran je konfiguracijskim ključem organizacije. Dok je konfiguracija zaključana, stranica prikazuje samo lokot i **Otključajte za prikaz pokretanja**, uz upit za otključavanje. Ništa se o pokretanju ne čita ni ne prikazuje dok se konfiguracija ne otključa, jer bi i sama naredba i stanje otkrili što se izvodilo.

## Osnovni podaci

Nakon otključavanja stranica navodi:

- **Stanje**, tekstom i značkom.
- **Pokrenuo**, prijavljeni korisnik ili član tima.
- **Započeto**, po lokalnom vremenu preglednika.
- **Trajanje** ili **U tijeku** dok se pokretanje još izvodi.
- **Kod pogreške**, za neuspjelo pokretanje.

Ispod osnovnih podataka nalazi se kartica pokretanja. Razgovor i stranica naredbe prikazuju pokretanje istom karticom.

## Rezultat i izlaz

Na kartici su dva prikaza:

- **Pokretanje** prikazuje korake, s trajanjem svakog koraka koji ga je prijavio, i rezultat. Neuspjelo pokretanje navodi razlog i što je iza njega ostalo.
- **Ispis** prikazuje tekst onako kako je ispisan, najviše zadnjih 8 KB. **Kopiraj** ga stavlja u međuspremnik, a kad je izlaz bio dulji, na gumbu piše **Kopiraj (djelomično)**.

Spremljeni izlaz naredbe koju je pokrenuo asistent otvara se jednim pritiskom na **Prikaži ispis**, jer može sadržavati vrijednosti koje su bile skrivene od asistenta. Pokretanje koje ništa nije ispisalo prikazuje **Nije zabilježen nikakav izlaz.** Za izlaz koji trenutačni ključ ne otvara prikazuje se **Izlaz se nije mogao otvoriti.**

## Zadatak koji se nastavlja

Odvojeno pokretanje koje je još u tijeku prati svoj zadatak na stroju, a koraci se pojavljuju na kartici kako pristižu. Dovršeno pokretanje nikad ne pita izvršitelja, pa stroj koji više ne zna za zadatak ne može spremljeni odgovor pretvoriti u pogrešku.

## Pokreni ponovno i Pokreni odmah

**Pokreni ponovno** upisuje spremljeni naredbeni redak u tekstno polje asistenta i ništa ne pokreće, pa se pri pritisku tipke Enter i dalje primjenjuju sve uobičajene provjere. Opcije koje je maskiranje tajni uklonilo ostaju prazne i navedene su pod **Ponovno upišite**, a opcije koje ova verzija više nema izostavljaju se i navode. Gumb čeka dok pokretanje ne odgovori, a kad naredba više ne postoji, onemogućen je uz navedeni razlog.

**Pokreni odmah** vidi samo autor pokretanja, i to samo za naredbu koja nije destruktivna i nije imala maskiran argument. Jedan klik šalje spremljene argumente i otvara stranicu novog pokretanja. Pokretanje koje je započeo asistent umjesto toga nudi **Otvori razgovor**.

## Pokretanja koja nisu dostupna

Pokretanje koje je izbrisano nakon 30 dana, nikad nije postojalo ili pripada timu koji gledatelj ne može vidjeti dobiva jednu neutralnu stranicu: **Ovo pokretanje nije dostupno. Pokretanja se čuvaju 30 dana.** s poveznicom **Natrag na Pokretanja**. Odgovor je u svakom slučaju isti, pa ne otkriva ništa o pokretanjima drugog tima. Čitanje koje ne uspije iz drugog razloga prikazuje rečenicu i **Ponovno učitaj**, što samo ponovno čita.
