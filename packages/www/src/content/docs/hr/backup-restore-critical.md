---
title: "Sigurnosne kopije kritične razine"
description: "Zadajte cilj zaštite za repozitorij koji smije izgubiti minute, a ne cijeli dan, umirite aplikaciju pomoću kuke i prilagodite veličinu ćelije."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: hr
sourceHash: "ee55e3ed023ec27a"
---

# Sigurnosne kopije kritične razine

Repozitorij koji smije izgubiti minute, a ne cijeli dan, zadaje cilj zaštite. Snimke stanja tada se izvode u kratkim razmacima, prenose se samo promijenjene ćelije, a korisnički račun prati cilj.

## Zadajte cilj

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Izmjerite koliko se repozitorij mijenja naredbom `rdc backup churn`. Rezultat daje projekciju i preporuku veličine ćelije.
2. Zadajte cilj za jedan repozitorij pomoću `--repo-rpo <repo>=<duration>` ili za sve repozitorije koje strategija obuhvaća pomoću `--rpo <duration>` (najmanje `5m`, `none` briše cilj).
3. Pročitajte procjenu mjesečnog troška koju naredba ispisuje. Repozitorij bez mjerenja odbija se dok se ne pokrene `churn` ili dok ne dodate `--no-estimate`. `--dry-run` prikazuje promjenu bez zapisivanja.

Cilj određuje razdoblje mogućeg gubitka: vrijeme od posljednje promjene koju obnova može vratiti do kvara, uključujući vrijeme prijenosa. Izvođenje koje završi kasnije od cilja smatra se promašajem, čak i kad snimka stanja uspije. `rdc machine health` prikazuje postignutu vrijednost uz cilj.

Nepromijenjen repozitorij bilježi izvođenje `unchanged` umjesto nove snimke stanja. Svako izvođenje ima rok, pa se zaglavljeno izvođenje prekida i računa kao promašaj. Repozitoriji istog stroja dijele jedno mjesto za izvođenje.

## Upozorenja o promašenom cilju

Tok s ciljem šalje vlastito upozorenje kad mu sljedeće izvođenje kasni ili kad su mu posljednja tri izvođenja promašila, najviše jednom po toku u 6 sati. Upozorenje navodi cilj, postignutu vrijednost i razlog. Provjera se izvodi svaki sat, pa upozorenje može stići do sat vremena nakon promašaja. Tok bez cilja ostaje u dnevnom sažetku.

## Kuka prije sigurnosnog kopiranja

Repozitorij može umiriti svoju aplikaciju oko zamrzavanja pomoću dvije neobavezne funkcije u datoteci Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Pri vrućem izvođenju pokreće se `backup_prepare`, datotečni sustav se zamrzava, a `backup_finish` uvijek se pokreće nakon toga, čak i ako priprema nije uspjela. Prijenos počinje tek kad `backup_finish` završi, pa aplikacija nikada ne čeka na prijenos. Svaka funkcija zadano istječe nakon 30 sekundi (najviše 300) i nakon toga se prekida. Snimka stanja koja je koristila kuku bilježi se kao `app-quiesced`, a snimka bez nje kao `crash-consistent`. Hladno izvođenje nikada ne koristi kuku.

Kuka je kod repozitorija i izvodi se bez vjerodajnica za sigurnosne kopije. Kuka koja ne uspije ili istekne bilježi se i prijavljuje, a ako istekne funkcija za završetak, upozorenje se šalje odmah jer je aplikacija možda i dalje umirena.

## Veličina ćelije

Zadana ćelija ima 4 MiB. Repozitorij s malim raspršenim zapisivanjima, primjerice spremište pošte, pri 1 MiB prenosi znatno manje bajtova, dok velika grupirana zapisivanja od manje ćelije ne dobivaju ništa. `rdc backup churn` preporučuje veličinu, a `--repo-cell-size mail=1M` primjenjuje je uz `strategy set`.

Nakon promjene veličine ćelije repozitorij se prenosi ispočetka: svaka se ćelija prenosi iznova, naplaćuje se kao aktivna dok pravila čuvanja ne uklone stari lanac, a forkovi na staroj mreži prestaju se deduplicirati. Zakazano izvođenje nikada samo ne mijenja mrežu. Veličina koja bi sliku podijelila na više od 262.144 ćelije odbija se.

## Povezano

- [Čuvanje sigurnosnih kopija i pohrana](/hr/docs/backup-restore-retention)
- [Zakazane sigurnosne kopije](/hr/docs/backup-restore-schedules)
- [Provjera i popravak](/hr/docs/backup-restore-verify)
