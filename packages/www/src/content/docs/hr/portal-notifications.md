---
title: Obavijesti na portalu i obavijesti e-poštom
description: Stranica Obavijesti s upozorenjima o licencama, sigurnosnim kopijama i korisničkom računu te stranica s postavkama obavijesti koja određuje koje e-poruke portal šalje.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: hr
sourceHash: "bb35d442e0f794b3"
---

# Obavijesti na portalu i obavijesti e-poštom

Portal javlja događaje na dva mjesta. Obavijesti su popis upozorenja o licencama, sigurnosnim kopijama i korisničkom računu unutar portala. Stranica s postavkama obavijesti određuje koji od tih događaja stižu i e-poštom.

## Obavijesti

Stranica Obavijesti na adresi **/account/notices** služi da saznate što traži pozornost bez čekanja na e-poruku: licenca blizu roka za osvježavanje, sigurnosna kopija koja nije uspjela, certifikat koji uskoro istječe. Obavijesti se čuvaju 180 dana. Zvono u zaglavlju portala prikazuje broj nepročitanih i otvara nekoliko najnovijih, a Prikaži sve vodi na cijelu stranicu.

Glavne radnje:

- **Pročitano** označava jednu obavijest pročitanom. **Označi sve pročitanim** pod zvonom čini to za sve.
- **Odbaci** uklanja obavijest s popisa.
- **Prikaži pojedinosti** otvara obavijest koja objedinjuje više repozitorija ili licenci. Nazivi repozitorija prikazuju se kada je pohrana konfiguracija otključana, a do tada svaka stavka prikazuje prvih 8 znakova svog GUID-a.
- **Otvori vremensku crtu** pojavljuje se na obavijesti o forenzičkoj anomaliji i vodi na vremensku crtu pogođenog repozitorija.
- **Dalje** vodi na starije obavijesti u povijesti.

Obavijest o licencama navodi svaku licencu s datumima do kojeg je treba osvježiti i konačnog isteka. `rdc plan status` prikazuje točnu naredbu koja produljuje svaku od njih. Licenca čiji repozitorij više ne postoji uklanja se naredbom `rdc plan retire <guid>` ili gumbom Odbaci na stranici Paket.

### Skočne obavijesti

Nova se obavijest pojavljuje i kao skočni prozor dolje desno na portalu, u jednoj po jednoj kartici preglednika. Obavijesti koje su postojale prije prvog posjeta u pregledniku ne iskaču.

- **Označi pročitanim** uklanja obavijest i smanjuje broj na zvonu.
- **Zatvori** skriva skočni prozor i ostavlja obavijest nepročitanom.
- Informativni i upozoravajući skočni prozori nestaju nakon 10 sekundi, uz pauzu dok je pokazivač na njima ili imaju fokus. Kritični ostaju dok ne reagirate.
- Istodobno se prikazuju najviše tri, a `+N more` („Još N”) otvara zvono.

Prekidač **Prikazuj nove obavijesti u skočnim prozorima** pod **Na portalu** na stranici s postavkama obavijesti isključuje skočne prozore. Zvono se ne mijenja.

## Postavke obavijesti

Stranica Postavke obavijesti na adresi **/account/notifications** služi za odabir e-poruka koje portal šalje. Postavke su po članu, a svaki se prekidač primjenjuje odmah.

Stranica ima tri skupine:

- **Sigurnost.** Promjene lozinke, e-pošte i dvofaktorske prijave uvijek se šalju i imaju oznaku Obavezno. Prijave s novih uređaja, odobrenja CLI uređaja, stvaranje API tokena, blokade zbog neuspjelih prijava i opozvane sesije mogu se isključiti.
- **Organizacija i proizvod.** Prihvaćene pozivnice, promjene uloga i timova, podsjetnici za osvježavanje i istek repozitorija, podsjetnici za produljenje licence, stanje sigurnosnih kopija, istek certifikata, probne licence i delegacijskog certifikata te upozorenja o forenzičkim anomalijama. Događaj se šalje samo kada je zbog uloge člana za njega relevantan.
- **Bilten.** Pretplati se ili Odjavi pretplatu upravljaju novostima o proizvodu i biltenom, neovisno o gornjim porukama o korisničkom računu.
