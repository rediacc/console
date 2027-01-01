---
title: "Sigurnost pohrane konfiguracija"
description: "Može li Rediacc čitati pohranjene lozinke i ključeve? Što pohrana konfiguracija štiti, što ne može zaštititi i kako otkloniti česte pogreške."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: hr
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Sigurnost pohrane konfiguracija

Rediacc ne može čitati lozinke, ključeve ni druge vrijednosti iz pohranjene konfiguracije, jer njegov poslužitelj nema ključ koji bi ijednu otvorio. Naredba ili razgovor koji se izvršava na hostiranoj usluzi naredbi drugačiji je slučaj: ta usluga na ograničeno vrijeme u svojoj radnoj memoriji otvara dijelove koji su joj potrebni ([što otvara i na koliko dugo](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Pohrana konfiguracija izgrađena je tako da kompromitiranje podataka pohranjenih na poslužitelju ne otkrije konfiguraciju. Poslužitelj koji poslužuje izmijenjenu web-aplikaciju drugi je slučaj. Ova stranica navodi što je zaštićeno, što nikakav dizajn ne može spriječiti i kako riješiti česte pogreške.

## Što je zaštićeno

Spremljene konfiguracije ostaju povjerljive i ako je poslužitelj kompromitiran: on nema ni ključ organizacije, ni tajnu za otključavanje, ni privatni ključ. Svaka je konfiguracija vezana uz svoje spremište, tim i verziju, pa je poslužitelj ne može neprimjetno zamijeniti ili izmijeniti.

Timovi su prema zadanim postavkama odvojeni **kontrolom pristupa na poslužitelju, a ne kriptografskom izolacijom**: jedan ključ organizacije šifrira konfiguracije svih timova, a poslužitelj određuje koje timove član smije čitati. Uz [izolaciju timova](/hr/docs/config-storage#team-isolation) svaki tim ima vlastiti ključ; prelazak organizacije na nju nije dostupan u ovoj verziji.

## Što nikakav dizajn ne može spriječiti

Razvojne alate u otključanom pregledniku same osobe, skriptu koja se izvršava na stranici dok je otključana, zlonamjernu web-aplikaciju koju poslužuje nepouzdan poslužitelj i proširenja preglednika s pristupom stranici.

## Što poslužitelj može, a što ne može

| Poslužitelj može | Poslužitelj ne može |
|---|---|
| Vidjeti ID-ove konfiguracija, timove, brojeve verzija, vremenske oznake, veličine blobova, broj i vrste polja te IP adrese klijenata | Vidjeti nazive strojeva, repozitorija ili pohrana (zaslijepljeni su) ni ijednu vrijednost iz konfiguracije |
| Vidjeti broj šifriranih dijelova konfiguracije (svaki stroj, repozitorij i pružatelj AI usluga zaseban je dio, kao i postavke i ključevi), pa tako vidjeti da je dio dodan ili uklonjen | Vidjeti naziv dijela |
| Odbiti, odgoditi ili izbrisati konfiguracije i njihovu povijest | Poslužiti sadržaj jedne konfiguracije kao drugu ili je urediti, a da to uređaj ne otkrije |
| Poslužiti staru verziju uređaju koji nikad nije vidio noviju | Poslužiti CLI-ju verziju stariju od one koju je već vidio |
| Sakriti verziju od vas ili zadržati kopiju verzije koju ste izbrisali | Prikazati jednu verziju kao drugu |

## U pregledniku

- Ključ organizacije ostaje unutar jednog pozadinskog radnika (background worker) preglednika i ne može se izvesti. Jedno otključavanje vrijedi za sve otvorene kartice.
- Tajne su prikrivene, a otkriva se po jedna vrijednost na 2 minute.
- Konfiguracija se zaključava na zahtjev, pri odjavi ili nakon vremena neaktivnosti koje član odabere (od 5 minuta do 4 sata, zadano 30 minuta), uz gornju granicu koju određuje organizacija. Zaključavanje završava i sesije naredbi te „Opasno dopusti”.

## Ostale zaštite

- **Brisanje traži poznavanje vrijednosti.** Uklanjanje spremljene vrijednosti zahtijeva dokaz da je vrijednost poznata, pa agent s djelomičnim pristupom ne može neprimjetno izbaciti polja.
- **Rotirajući tokeni.** Tokeni konfiguracije mijenjaju se pri svakom zahtjevu, vezani su uz IP adresu prve upotrebe i istječu nakon 7 dana bez upotrebe.
- **Zapečaćeno u mirovanju.** Lokalna predmemorija i datoteke tokena čuvaju tajne samo kao šifrirani tekst pod ključem iz spremnika ključeva operacijskog sustava, pa ih kopirana konfiguracijska datoteka ili sigurnosna kopija ne otkrivaju dok je pečaćenje uključeno (`rdc config seal off` i `REDIACC_SECRET_STORE=file` isključuju ga; pogledajte [Upis i sinkronizacija pohrane konfiguracija](/hr/docs/config-storage-sync)).
- **Opoziv.** Uklanjanje člana odmah briše njegove ključeve i tokene. Ono što je već preuzeo ostaje na njegovu uređaju, a sljedeća promjena ključa sprječava da starim ključem otvori novije verzije.

## Rješavanje problema

| Pogreška | Uzrok | Rješenje |
|---|---|---|
| PRF not supported | Pristupni ključ ne može proizvesti PRF tajnu | Upotrijebite ga kao ključ za odobravanje, a otključajte pružateljem s PRF-om ili telefonom preko QR koda |
| X25519 not supported | Preglednik je prestar | Ažurirajte na Chrome 133+, Edge 133+, Firefox 130+ ili Safari 17+ |
| Already configured | Organizacija već ima spremište | Upravljajte njime na `/account/config-storage` |
| Token expired | Nema aktivnosti 7 dana ili se promijenila mreža | Pokrenite `rdc auth login` ili `rdc vault enable` |
| Konfiguracija se vratila u starijoj verziji | Poslužitelj je vratio stariju kopiju od one koju je uređaj već vidio | Pokušajte ponovno i prijavite ako se ponavlja |
| Cannot remove last member | Spremište bi se trajno zaključalo | Najprije dodajte drugog člana |
| Odobrenje je odbijeno | Naredba se promijenila nakon odobrenja ili je odobrenje već iskorišteno | Ponovno pokrenite naredbu i odobrite je |

## Povezano

- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Sigurnosni model](/hr/docs/security-model)
- [Proxy i izvršitelj](/hr/docs/proxy-and-executor)
