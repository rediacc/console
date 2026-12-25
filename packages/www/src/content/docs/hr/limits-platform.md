---
title: Podržani sustavi i ograničenja kontrolnih točaka
description: Podržani operacijski sustavi, zahtjevi za jezgru te ograničenja stvaranja i obnove kontrolnih točaka.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: hr
sourceHash: "1915c8ae616f4a08"
---

# Podržani sustavi i ograničenja kontrolnih točaka

Na udaljenim strojevima mora raditi jedan od sustava u nastavku, testiranih u CI-ju, s jezgrom **6.1 ili novijom**. Postavljanje odbija starije jezgre uz jasnu pogrešku. Popis odgovara stranici [Zahtjevi](/hr/docs/requirements).

## Podržani operacijski sustavi

| OS | Najniža verzija | Zadana jezgra |
|---|---|---|
| Ubuntu | 24.04 LTS (preporučeno) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Jezgra 6.1 donosi poboljšanja pohrane važna za velika spremišta podataka, a potrebna je i za mrežnu izolaciju koja odvaja repozitorije. Rocky Linux 10 i RHEL 10 nisu podržani jer njihova standardna jezgra dolazi bez modula za pohranu koji je potreban sustavu Rediacc. Oracle Linux 10 radi jer ga njegova jezgra Unbreakable Enterprise Kernel sadrži.

Svih pet sustava pruža značajke jezgre potrebne sustavu Rediacc, uključujući cgroups v2. Landlock je obavezan: ako provjera sandboxa ne javi da je dostupan, Rediacc odbija ljuske s ključem repozitorija i prijenose. Na četiri sustava Landlock je zadano uključen. Na sustavu Oracle Linux 10 treba ga dodati na popis `lsm=` pri pokretanju sustava. Pogledajte [Zahtjevi](/hr/docs/requirements).

## Ograničenja kontrolnih točaka i obnove

Premještanje uživo pomoću CRIU-a ima ova ograničenja:

- **Na izričit zahtjev.** Kontrolne točke stvaraju se samo za spremnike s oznakom `rediacc.checkpoint=true`. Baze podataka i usluge bez stanja pri obnovi se pokreću ispočetka.
- **Jezgra.** Linux 6.1 ili noviji na oba stroja.
- **Mreža hosta.** Za spremnike s prilagođenim mrežnim konfiguracijama ne mogu se stvoriti kontrolne točke.
- **Memorija.** Kontrolna točka velika je koliko i rezidentna memorija procesa. Proces koji u predmemoriji drži 4 GB daje kontrolnu točku od 4 GB.
- **TCP veze.** Aktivne veze ne čuvaju se. Obnovljeni proces vidi zatvorene utičnice i mora se ponovno povezati.
- **Fork uživo na istom stroju.** `rdc repo fork <name> --tag <tag> --checkpoint`, a zatim `rdc repo up`, radi dok je izvornik pokrenut. Obnovljeni procesi preusmjeravaju se s adresa izvornika na vlastite adrese forka, a prva ponovna upotreba obnovljene TCP veze i dalje ne uspijeva.

## Povezano

- [Zahtjevi](/hr/docs/requirements)
- [Ograničenja i kvote](/hr/docs/limits)
