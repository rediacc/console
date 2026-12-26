---
title: "Regije podataka"
description: "Gdje se pohranjuju podaci korisničkog računa, što je zajamčeno po regiji i kako funkcionira regionalna rezidentnost podataka."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: hr
sourceHash: "5f34880b7a0065fa"
---

# Regije podataka

Korisnički račun stvara se u jednoj regiji podataka, a njegovi se podaci čuvaju u pohrani te regije. Odabir je trajan: korisnički račun ne može se premjestiti u drugu regiju i ne postoji postupak migracije. Regiju treba odabrati prema tome gdje se podaci po zakonu moraju nalaziti, a ne prema tome gdje su danas poslužitelji.

## Regije

| Regija | Domena | Lokacija |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Europska unija |
| Sjedinjene Američke Države (US) | `us.rediacc.cloud` | Istok Sjeverne Amerike |
| Azija i Pacifik | `asia.rediacc.cloud` | Azija i Pacifik |

Lokacija je Cloudflare regija, a ne grad podatkovnog centra, i Cloudflare, američka tvrtka, ne obećava određeni grad.

Proizvod radi na domenama `rediacc.cloud`. Dokumentacija i marketinško web-mjesto nalaze se na `www.rediacc.com`, čiji birač regije pri registraciji predlaže regiju prema lokaciji posjetitelja, a pri prijavi nakon kratkog odbrojavanja koje se može otkazati preusmjerava na regiju korisničkog računa. Tvrtke s vlastitom instalacijom koriste opciju birača „Enterprise kupac?”. Radi pronalaska regije šalje se samo domena adrese e-pošte, a adresa služi samo za unaprijed ispunjavanje stranice za prijavu.

## Što ostaje u regiji

- **Podaci korisničkog računa:** adresa e-pošte, ime, organizacija, članstva u timovima, nazivi strojeva i revizijski dnevnik. Tvrtka Cloudflare može ih čitati.
- **Podaci o naplati i pretplati:** paket, aktivacije i izdavanja licenci.
- **Šifrirani konfiguracijski blobovi:** šifrirani na klijentu, pa ih poslužitelj ne može pročitati.
- **Hostirane sigurnosne kopije:** šifrirane prije prijenosa ključevima koje drži kupac.
- **Transakcijska e-pošta:** ponovno postavljanje lozinke, čarobne poveznice i obavijesti, poslani s regionalne krajnje točke. Azija i Pacifik koristi krajnju točku u EU-u.

## Što je globalno

- **Izdanja CLI-ja:** javne binarne datoteke na globalnom CDN-u.
- **Marketinško web-mjesto i dokumentacija:** poslužuju se diljem svijeta s rubnih lokacija.

## Infrastruktura po regiji
<!-- proof: telemetry-endpoint -->

| Komponenta | EU | US | Azija i Pacifik |
|---|---|---|---|
| Baza podataka | Preporuka za istočnu Europu | Preporuka za istok Sjeverne Amerike | Preporuka za Aziju i Pacifik |
| Pohrana konfiguracija, sigurnosnih kopija i revizije | Jurisdikcija EU-a (zajamčeno) | Bez jurisdikcije (koliko je moguće) | Bez jurisdikcije (koliko je moguće) |
| E-pošta | Frankfurt | Virginia | Frankfurt |

U regiji EU pohrana za konfiguracije, sigurnosne kopije i revizijski dnevnik vezana je za zajamčenu jurisdikciju, koju Cloudflare provodi kao strogo ograničenje. Za smještaj baze podataka i za pohranu u regijama US te Azija i Pacifik koriste se preporuke lokacije, koje se poštuju koliko je moguće. Cloudflare ne jamči da će se baza i ta pohrana nalaziti u preporučenoj regiji.

Cloudflare ostaje američka tvrtka prema američkom pravu. Svaki paket s korisničkim računom može uslugu korisničkih računa pokretati i na vlastitom poslužitelju: pogledajte [Instalacija na vlastitoj infrastrukturi](/hr/docs/on-premise).

Svaka regija ima vlastitu bazu podataka i pohranu i nema upita među regijama. Tri toka podataka prelaze granice regija. E-pošta za Aziju i Pacifik odlazi s krajnje točke u EU-u. Telemetrija iz svih regija ide na jednu krajnju točku u EU-u. Ako je organizacija prihvatila tekst o usluzi Rediacc AI, njezini razgovori idu kroz svjetsku mrežu društva Cloudflare do društva Anthropic. Anthropic ih može obrađivati u Sjedinjenim Američkim Državama, Europi, Aziji i Australiji, a podatke pohranjuje u Sjedinjenim Američkim Državama. Pojedinosti su u [Ugovoru o obradi podataka](/hr/data-processing-agreement).

## Šifriranje konfiguracije

Konfiguracijski blobovi šifriraju se na klijentu prije prijenosa, pa poslužitelj ima samo šifrirani tekst. Jedan ključ organizacije šifrira svaku konfiguraciju, a svaki ga član otvara pristupnim ključem ili kodom za oporavak. Taj ključ nikada nije na poslužitelju. Pogledajte [Pohrana konfiguracija](/hr/docs/config-storage).

## Za provjeru usklađenosti

- Korisnički račun postoji u točno jednoj regiji.
- Svaka regija ima vlastitu bazu podataka i bucket za pohranu.
- Rediacc ključ organizacije pohranjuje samo u zapečaćenom obliku i ne može ga otvoriti. Hostirana usluga naredbi prima ključeve onih dijelova konfiguracije koje otvara ([koje dijelove i na koliko dugo](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Povezano

- [Usklađenost s GDPR-om](/hr/docs/legal-gdpr)
- [Suverenitet podataka](/hr/docs/legal-data-sovereignty)
- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Upravljanje korisničkim računom](/hr/docs/account-management)
