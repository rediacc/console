---
title: "Upravljanje korisničkim računom"
description: "Organizacije, članovi, uloge i timovi u sustavu Rediacc."
category: Guides
tags:
  - account
subcategory: account
order: 12
language: hr
sourceHash: "150de50f3b9d6cab"
---

# Upravljanje korisničkim računom

Registracijom korisničkog računa automatski nastaje organizacija. Organizacija je spremnik najviše razine za strojeve, repozitorije, pretplate i osobe pozvane da na njima rade. Svaki korisnički račun ima točno jednu organizaciju i svi timovi i resursi pripadaju njoj. Paketi, naplata i licenciranje opisani su na stranici [Pretplata i licenciranje](/hr/docs/subscription-licensing).

![Tijek registracije](/img/account-registration-flow.svg)

## Organizacije

Svaka organizacija ima jedinstven naziv, koji je prema zadanim postavkama adresa e-pošte vlasnika, pretplatu i zadani tim kojem se svaki član automatski pridružuje. Novi korisnički računi počinju na paketu Free. Regija podataka odabrana pri registraciji je trajna, a prikazuje je oznaka regije na portalu. Pogledajte [Regije podataka](/hr/docs/data-regions).

## Ograničenja paketa

Svaki paket određuje broj licenci koje pretplata sadrži i ograničenja koja iz njih proizlaze. Jedna licenca pokriva do 5 strojeva. Kako se stroj broji, pogledajte na stranici [Strojevi i klasteri](/hr/docs/subscription-licensing-slots).

| Paket | Licence | Strojevi | Veličina repozitorija (GB) | Postavljanja mjesečno | Korisnici | Repozitoriji | CPU-i po stroju |
|---|---|---|---|---|---|---|---|
| Besplatna licenca | 1 | Bilo koji broj | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 do {{limit:PROFESSIONAL.floatingMax}} | 5 po licenci | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} po licenci | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 do {{limit:BUSINESS.floatingMax}} | 5 po licenci | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} po licenci | Bez ograničenja | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | od {{limit:ENTERPRISE.floatingMin}} naviše | 5 po licenci | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} po licenci | Bez ograničenja | Bez ograničenja | Bez ograničenja |

Veličina repozitorija i broj postavljanja mjesečno za Enterprise zadane su vrijednosti koje Enterprise ponuda može povećati. Cijene su na [stranici s cijenama](/hr/pricing).

## Članovi i uloge

![Hijerarhija uloga](/img/account-role-hierarchy.svg)

| Uloga | Mogućnosti |
|---|---|
| Vlasnik | Potpuna kontrola: naplata, prijenos vlasništva, svi članovi i timovi |
| Administrator | Poziva i uklanja članove, upravlja timovima, opoziva API tokene |
| Član | Pregledava podatke organizacije, stvara API tokene, koristi dodijeljene timove |

Naplatom upravlja samo vlasnik: pokretanjem paketa, promjenom profila za naplatu, nadogradnjom ili otkazivanjem. Otkazani paket vrijedi do kraja već plaćenog razdoblja, a zatim korisnički račun prelazi na paket Free. Pogledajte [Otkazivanje i raskid ugovora](/hr/docs/subscription-licensing#cancelling-and-withdrawing).

### Pozivanje člana

1. Na portalu otvorite **Organizacija > Članovi**.
2. Pod **Pozivanje člana** upišite poslovnu adresu e-pošte.
3. Odaberite **Pošalji pozivnicu**. Pozivnica ostaje na čekanju dok je primatelj ne prihvati.

Pozivnice na čekanju ubrajaju se u ograničenje broja korisnika u paketu. Uklanjanje člana odmah opoziva njegove API tokene i tokene pohrane konfiguracija.

## Timovi

Timovi razgraničavaju resurse unutar organizacije. Svaka organizacija počinje sa zadanim timom.

![Struktura tima](/img/account-team-structure.svg)

| Uloga u timu | Mogućnosti |
|---|---|
| Administrator tima | Dodaje i uklanja članove tima |
| Član | Koristi resurse tima |

Vlasnici i administratori organizacije imaju pristup svakom timu i bez članstva u njemu.

## Povezano

- [Sigurnost korisničkog računa i API](/hr/docs/account-security)
- [Pretplata i licenciranje](/hr/docs/subscription-licensing)
- [Delegacijski certifikati](/hr/docs/license-chain-delegation)
- [Obavijesti na portalu i obavijesti e-poštom](/hr/docs/portal-notifications)
