---
title: "Licenciranje na vlastitoj infrastrukturi"
description: "Kako se vlastiti poslužitelj licencira delegacijskim certifikatom te kako ga primijeniti, produljiti i riješiti probleme s njim."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: hr
sourceHash: "1b2e28f4417b433d"
---

# Licenciranje na vlastitoj infrastrukturi

Vlastiti poslužitelj izdaje licence lokalno na temelju delegacijskog certifikata potpisanog na nadređenom poslužitelju. Certifikat ovlašćuje vlastiti potpisni ključ poslužitelja i drži ga unutar ograničenja paketa pretplate. Kriptografsko rješenje opisano je na stranici [Lanac licenci i delegiranje](/hr/docs/license-chain). Ova stranica obuhvaća rad s certifikatom.

## Jedna pretplata, jedna instalacija

Pretplata ima najviše jedan aktivan delegacijski certifikat. Svaka instalacija provodi njegova ograničenja prema vlastitoj lokalnoj evidenciji, pa bi drugi certifikat umnožio kvotu bez mogućnosti usklađivanja. Zasebna okruženja, kao što su probno okruženje, oporavak od katastrofe ili druga regija, trebaju po jednu pretplatu svako. Stvaranje drugog aktivnog certifikata odbija se, uz navođenje postojećeg certifikata i izbor između produljenja (koje čuva lanac) ili opoziva i ponovnog stvaranja (nakon čega lanac počinje iznova).

## Kako certifikat stiže

Instalacija generira potpisne ključeve na stroju, a prijavljeni korisnički račun izdaje certifikat upravo za taj ključ. Instalaciji je potrebna prijava koja smije izdavati delegacijske certifikate. Kod starije prijave ili člana bez te ovlasti javlja se uputa da se `rdc auth login` ponovno pokrene kao vlasnik ili administrator s 2FA. Certifikati se mogu stvoriti i na portalu pod **Certifikati**. Za strojeve bez puta do poslužitelja korisničkih računa pogledajte [Instalacija bez pristupa internetu i CLI](/hr/docs/on-premise-offline).

## Zamjena ili produljenje certifikata

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Naredba predaje certifikat poslužitelju koji radi, a on ga provjerava i odgovara. Poslužitelj s odlaznim HTTPS-om prema poslužitelju korisničkih računa automatski produljuje certifikat kako se bliži istek, pomoću tokena samo za produljenje stvorenog tijekom instalacije. Neuspjelo produljenje zadržava trenutačni certifikat do isteka i pokušava ponovno poslije.

## Kada se certifikat odbija
<!-- proof: cert-at-boot, no-signing-without-cert, free-tier-relay -->

Poslužitelj pri pokretanju odbija certifikat koji je neispravnog oblika, izdan za drugi ključ ili ga nije potpisao Rediacc. Zatim ga odlaže, nastavlja raditi i ne potpisuje nikakve licence: na zahtjev za licencu odgovara s 503 `DELEGATION_CERT_REFUSED`, a `rdc server status` prikazuje `cert REFUSED (reason)`. Status prikazuje i besplatni paket, ali u tom stanju poslužitelj može samo prosljeđivati zahtjeve za besplatne licence tvrtki Rediacc, za što je potrebna internetska veza. Za popravak pokrenite `rdc server cert apply` s valjanim certifikatom.

Istekli certifikat ostaje učitan, ali poslužitelj njime ne potpisuje licence. Na zahtjev za licencu odgovara s 503 `DELEGATION_CERT_EXPIRED`. Strojevi odbijaju i licence izdane ranije pod istim certifikatom. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` i zakazane sigurnosne kopije staju dok se ne primijeni valjani certifikat i ne produlje licence. `repo up`, `repo exec`, `repo down` i automatsko pokretanje nakon ponovnog pokretanja i dalje rade, a pokrenute usluge nastavljaju rad.

| Razlog | Uzrok |
|---|---|
| `malformed` | Datoteka nije valjan certifikat |
| `bad-signature` | Nije potpisan konfiguriranim nadređenim ključem |
| `wrong-key` | Izdan za drugi ključ, a ne za ključ ovog poslužitelja |
| `expired` | Valjanost je već istekla |
| `not-newer` | Nije noviji od certifikata koji je na snazi |
| `other-subscription` | Pripada drugoj pretplati |
| `chain-ahead`, `chain-fork` | Ne odgovara lokalnoj evidenciji izdavanja na poslužitelju |
| `no-upstream-key` | Poslužitelj nema nadređeni ključ za provjeru |

## Sigurnosna svojstva

Model delegiranja štiti od krivotvorenih licenci (poslužitelj potpisuje samo unutar ograničenja paketa), dijeljenja certifikata među instalacijama (produljeni certifikat odgovara samo lancu poslužitelja koji ga je zatražio), zaobilaženja kvote s više instalacija (jedan certifikat po pretplati) i vraćanja lanca unatrag. Token za produljenje daje samo pravo produljenja.

Ne štiti od procurjelog privatnog ključa vlastitog poslužitelja, kojim se mogu potpisivati licence do isteka certifikata. Opozovite certifikat, izdajte novi za novi ključ i licence potpisane starim ključem smatrajte sumnjivima. Nadređeni glavni ključ temelj je povjerenja.

## Povezano

- [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise)
- [Instalacija bez pristupa internetu i CLI](/hr/docs/on-premise-offline)
- [Lanac licenci i delegiranje](/hr/docs/license-chain)
- [Pretplata i licenciranje](/hr/docs/subscription-licensing)
