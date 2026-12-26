---
title: Pristup izvršitelja i propusnice za strojeve
description: Kako ljudi i usluga naredbi pristupaju strojevima te kako ograničiti adrese s kojih se SSH ključevi smiju povezivati
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: hr
sourceHash: "2db6e84fc71217bb"
---

# Pristup izvršitelja i propusnice za strojeve

Ljudi i usluga naredbi pristupaju strojevima pomoću kratkotrajnih propusnica, a organizacija može ograničiti mrežne adrese s kojih se svaki SSH ključ smije povezivati. Model izvršavanja opisan je na stranici [Proxy i izvršitelj](/hr/docs/proxy-and-executor).

## Propusnice za strojeve

Propusnica za stroj SSH je certifikat koji vrijedi oko 8 sati, a potpisuje ga certifikacijsko tijelo kojim upravljaju administratori organizacije. Strojevi vjeruju tom tijelu, a ne pojedinačnim ključevima. Uklonjeni član gubi pristup strojevima kada propusnica istekne ili odmah putem hitnog prekida pristupa.

## Bilježenje identiteta poslužitelja

Usluga naredbi povezuje se samo sa strojevima čiji je ključ poslužitelja zabilježen. Promijenjeni ključ poslužitelja odbija se dok administrator ne potvrdi novi.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` prikazuje rezultat skeniranja bez bilježenja. Web-konzola nudi isti korak i prikazuje otisak za potvrdu.

## Ograničavanje izvorišnih adresa

Odjeljak `access` u konfiguraciji sadrži dopuštene IPv4 i IPv6 raspone za SSH ključeve, postavljene za cijelu konfiguraciju, po ključu ili po stroju. Stroj tada prihvaća ključ samo s adresa s kojih se povezuje njegov izvršitelj.

1. Registrirajte ključ s rasponima hostiranog izvršitelja:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Ta su dva raspona uočeni izlazni rasponi hostiranog izvršitelja, a ne objavljeni popis, pa se mogu promijeniti.

2. Dodijelite ključ stroju:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` i `--clear-ranges` prilagođavaju raspone za taj stroj.

3. Pregledajte, a zatim zapišite retke pristupa na stroj:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Važeće retke pročitajte naredbom `rdc machine access show <machine>`.

`machine setup` ponovno primjenjuje retke pristupa, pa ponovno izgrađen stroj dobiva natrag svoja ograničenja.

## Odbijeno slanje

| Pogreška | Značenje | Radnja |
|---|---|---|
| `ACCESS_LOCKOUT` | Slanje bi prekinulo pristup trenutačnoj SSH sesiji jer je njezina adresa izvan raspona ključa koji se koristi. Ništa se ne zapisuje. | Dodajte trenutačnu adresu u raspone ili pošaljite retke s dopuštene adrese |
| `ACCESS_FILE_CHANGED` | Datoteka se u međuvremenu promijenila na stroju. Ništa nije primijenjeno. | Ponovite slanje |

## Povezano

- [Proxy i izvršitelj](/hr/docs/proxy-and-executor)
- [Sigurnosni model](/hr/docs/security-model)
- [Web-konzola](/hr/docs/web-console)
