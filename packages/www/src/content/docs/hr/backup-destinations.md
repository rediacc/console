---
title: "Odredišta sigurnosnih kopija"
description: "Šaljite svaku strategiju sigurnosnog kopiranja u više spremišta, obnovite iz spremišta s najboljom snimkom stanja i čitajte jedan redak statusa po odredištu."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: hr
sourceHash: "b01b885de3164b32"
---

# Odredišta sigurnosnih kopija

Strategija sigurnosnog kopiranja može zapisivati u više spremišta. Svako je odredište zasebna točka oporavka s vlastitom snimkom stanja i retkom statusa, pa spremište koje zakaže nikada ne kvari drugo. Sva spremišta pripadaju jednom korisničkom računu.

## Spremišta

Svaka pretplata ima spremište pod nazivom `home`, u koje zapisuje odredište koje ne imenuje nijedno spremište. Mogu se registrirati još dvije vrste.

- `hosted-r2`: druga hostirana regija. Za registraciju su potrebni ID i regija.
- `customer-s3`: bucket na servisu S3, RustFS ili bilo kojoj usluzi kompatibilnoj sa S3. Za registraciju su potrebni ID, HTTPS krajnja točka, bucket, regija potpisivanja (zadano `us-east-1`) i jedan par pristupnih ključeva.

Stroj nikada nema ključeve bucketa u vlasništvu kupca, nego samo kratkotrajne URL-ove za jedno spremište.

Registracija je poziv API-ja korisničkog računa, a ne `rdc` naredba: `POST /backups/stores` registrira, `GET /backups/stores` ispisuje popis, a `DELETE /backups/stores/<id>` ukida spremište. Za promjene je potreban API token s opsegom `backup:manage`, koji stvara trenutačni vlasnik ili administrator organizacije, a za popis je potreban `backup:read`. Svaka se promjena bilježi u revizijskom dnevniku, a nijedan popis ne prikazuje tajnu.

Poslužitelj provjerava spremište prije nego što ga prihvati. Spremišta koja ne provjeravaju kontrolne zbrojeve odbijaju se, krajnja točka mora koristiti HTTPS na portu 443 i ne smije biti u internoj mreži, a spremište koje odbije brisanje registrira se s isključenim čišćenjem. Registracija postojećeg ID-a zamjenjuje njegove vjerodajnice. Spremište se ne može ukinuti dok ga koristi neko uključeno odredište, a `home` se ne može ukinuti nikada.

Paket ograničava broj spremišta, uključujući `home`: 1 uz besplatnu licencu, 2 u paketu Free, 3 u paketu Professional, 5 u paketu Business i 10 u paketu Enterprise.

## Imenujte spremište odredišta

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

Za `--target <storeId>` potreban je `--destination`, a zadana vrijednost je `home`. Dva uključena odredišta iste strategije ne mogu imenovati isto spremište, a neregistrirano spremište odbija se uz popis registriranih ID-ova.

Svako zakazano pokretanje stvara jednu snimku stanja po uključenom odredištu, redoslijedom deklaracije. Neuspjelo odredište ne preskače sljedeće, a pokretanje i dalje završava izlaznim kodom različitim od nule. `--replicate-from <storeId>` čini odredište replikom koju poslužitelj korisničkih računa puni iz drugog spremišta, pa stroj na nju ne prenosi ništa.

## Obnova iz spremišta

`backup restore`, `backup browse --at` i `backup download --store` prihvaćaju `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Bez `--from` poslužitelj korisničkih računa rangira spremišta koja sadrže tu lozu repozitorija, i to tako da je prvo ono čija je najnovija snimka stanja prošla posljednju provjeru. Naredba počinje od njega i prelazi na sljedeće kada je kvar na strani spremišta: pogreška poslužitelja, odbijeno ovlaštenje ili krajnja točka koja ne odgovara. Snimka stanja koja nedostaje, istekla je ili je oštećena izgleda jednako svuda, pa se umjesto prelaska prikazuje ta pogreška. S `--from` čita se samo to spremište. Ako se rangiranje ne može pročitati, koristi se `home`.

## Status po odredištu

`rdc backup status` ispisuje jedan redak po odredištu: spremište, posljednje pokretanje i njegov rezultat, najnoviju snimku stanja, rezultat posljednje provjere i je li čišćenje uključeno. Najnovija snimka stanja može pripadati bilo kojem repozitoriju na stroju, pa još dva stupca imenuju pojedine repozitorije: `stopped` navodi one čija vlastita sigurnosna kopija kasni, a `noBackup` one koji nemaju vlastitu sigurnosnu kopiju. Zaustavljeno sigurnosno kopiranje završava naredbu s izlaznim kodom 1. Kopija koja nedostaje to ne čini jer raspored može namjerno izostaviti repozitorij. Spremište o kojem korisnički račun ne može izvijestiti prikazuje `-`, a provjera propuštenih pokretanja radi se po spremištu.

## Kvota i čišćenje

Hostirana spremišta ulaze u kvotu paketa po fizički jedinstvenim pohranjenim bajtovima, što prikazuje `rdc backup usage`. Bajtovi u bucketu kupca ne broje se, ali se metapodaci koji se za njega čuvaju mjere kao kod hostiranog spremišta.

Spremište s isključenim čišćenjem zadržava svaki objekt. Istekle snimke stanja više se ne nude za obnovu, a bucket raste dok se isti ID ponovno ne registrira s ključevima koji smiju brisati.

## Povezano

- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Čuvanje i pohrana](/hr/docs/backup-restore-retention)
- [Zakazane sigurnosne kopije](/hr/docs/backup-restore-schedules)
