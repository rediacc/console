---
title: "Delegacijski certifikati"
description: "Pravila valjanosti, ograničenje na jedan aktivni certifikat i postupak na portalu za delegacijske certifikate na instalacijama na vlastitoj infrastrukturi."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: hr
sourceHash: "a3d1a527c6db0f6e"
---

# Delegacijski certifikati

Delegacijski certifikat ovlašćuje instalaciju na vlastitoj infrastrukturi da potpisuje licence vlastitim ključem, u granicama pretplate. Organizacijama čiji strojevi mogu dosegnuti Rediacc poslužitelj korisničkih računa nije potreban. Stranica portala na adresi **/account/delegation-certs** vidljiva je svakom kupcu, a po paketima se razlikuju samo ograničenja valjanosti.

## Što certifikat sadrži

Certifikat navodi pretplatu i u njega su ugrađena ograničenja njezina paketa: strojevi, veličina repozitorija i mjesečna izdavanja. Određuje i gornju granicu ukupnog broja izdavanja, javni ključ vlastitog poslužitelja, početnu točku lanca i razdoblje valjanosti. Potpisuje ga Rediacc, pa se ne može uređivati.

## Valjanost
<!-- proof: renewal-threshold -->

| Paket | Zadana valjanost | Gornja granica |
|---|---|---|
| Free | 15 dana | 30 dana |
| Professional | 60 dana | 120 dana |
| Business | 90 dana | 180 dana |
| Enterprise | 120 dana | 365 dana |

Zadana valjanost primjenjuje se kada se ne zatraži trajanje, a gornja granica najdulje je trajanje koje se može zatražiti. Podrška može na pretplati postaviti prilagođenu vrijednost, koja zamjenjuje i zadanu vrijednost i gornju granicu, u rasponu od 1 do 365 dana. Svaki je certifikat dodatno ograničen datumom završetka pretplate uz razdoblje odgode od 3 dana, pa mjesečne pretplate dobivaju certifikate usklađene s obračunskim ciklusom.

Dijalog za stvaranje unaprijed prikazuje stvarno trajanje i navodi zašto je skraćeno: gornja granica paketa, posebna postavka pretplate ili završetak pretplate.

Instalacije s automatskim produljenjem obnavljaju certifikat kada preostane otprilike trećina valjanosti, ali nikada ranije od postavljenog broja dana prije isteka (zadano 14).

## Jedan aktivni certifikat

Pretplata ima najviše jedan aktivni certifikat. Svaka instalacija provodi svoje kvote prema vlastitoj lokalnoj evidenciji, pa bi više certifikata umnožilo kvotu bez mogućnosti usklađivanja. Okruženjima kao što su produkcija, testno okruženje i oporavak od katastrofe potrebna je po jedna pretplata za svako.

Pri stvaranju drugog certifikata prikazuje se dijalog s dvije mogućnosti:

- **Renew (recommended).** Preporučeno. Produljuje postojeći lanac. Već izdane licence i dalje rade.
- **Revoke and Create New.** Pokreće novi lanac. Licence izdane pod starim certifikatom prestaju prolaziti provjeru kada mu istekne valjanost. Odaberite to samo nakon prelaska na novu instalaciju s drugim ključem ili nakon kompromitiranog ključa.

Stvaranje je ograničeno na 10 pokušaja u svakom razdoblju od 24 sata po pretplati, uključujući neuspjele pokušaje. Portal prikazuje kada možete pokušati ponovno.

## Tko što smije

| Radnja | Vlasnik | Administrator | Član |
|---|---|---|---|
| Popis, prikaz, preuzimanje | Da | Da | Da |
| Stvaranje, opoziv, izdavanje tokena za automatsko produljenje, obrada produljenja bez pristupa internetu | Da | Da | Ne |

## Uključivanje automatskog produljenja

Automatsko produljenje uključuje `rdc server install` kada certifikat izdaje prijavljeni korisnički račun. Naredba stvara token i upisuje vrijednosti `UPSTREAM_URL` i `UPSTREAM_API_KEY` u postavke poslužitelja. Portal nema gumb za taj token.

Token nikada ne istječe i ne daje pristup korisničkom računu: može produljiti certifikat i, ako je uključeno prosljeđivanje push poruka, slati te poruke. Postavke okruženja opisane su na stranici [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise).

## Povezano

- [Lanac licenci i delegiranje](/hr/docs/license-chain)
- [Produljenje i revizija bez pristupa internetu](/hr/docs/license-chain-air-gapped)
- [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise)
