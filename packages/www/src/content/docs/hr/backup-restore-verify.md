---
title: "Provjera i popravak sigurnosnih kopija"
description: "Provjerite mogu li se snimke stanja obnoviti, dokažite da je ključ diska ispravan, popravite oštećene blokove, spasite ono što je ostalo i pročitajte upozorenja o neuspjehu."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: hr
sourceHash: "c85e91efbd4a61a6"
---

# Provjera i popravak sigurnosnih kopija

Snimka stanja koja je prenesena još nije snimka koja se može obnoviti. Svaka snimka stanja ima stanje provjere, a donje ga provjere mijenjaju.

| Stanje | Postavlja ga | Dokazuje |
|-------|--------|--------|
| `unverified` | Svaka nova snimka stanja | Još ništa |
| `verified` | Nasumična provjera nakon izvođenja, `--deep` ili uspješan prolaz `--store` | Hashevi sidra ili pohranjenih blokova podudaraju se |
| `proven` | `rdc backup check` ili `--restore-test` | Ključ diska otvara stvarni sadržaj |
| `failed` | Bilo koja provjera koja je pronašla problem | Na nju se ne možete osloniti |

Snimka stanja u stanju `failed` ostaje takva dok ne prođe provjera koja je čitala iste podatke. Pravila čuvanja usto zadržavaju najnoviju snimku `verified` i najnoviju snimku `proven` svakog toka, a brisanje bilo koje od njih odbija se.

## Pokrenite provjeru

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` ponovno izračunava hash svake ćelije na stroju.
- `--store` nalaže poslužitelju da ponovno izračuna hash svakog pohranjenog bloka i navede svaki koji nedostaje ili je oštećen. Obuhvaća repozitorij s njegovim forkovima i njegovim kopijama na drugim strojevima jer dijele blokove.
- `--restore-test` obnavlja snimku stanja sidra iz spremišta pod privremenim nazivom, uspoređuje je i briše kopiju. `--restore-to <machine>` izvodi to na drugom mjestu kad na izvoru nema dovoljno slobodnog prostora.
- `rdc backup check` uzima najnoviju snimku stanja ovog repozitorija nastalu na njegovu vlastitom stroju, ključem diska otvara njezin popis sadržaja i obnavlja jednu datoteku u privremeni direktorij. Fork provjerite kao `name:tag`. `--path <file>` bira datoteku. Snimka stanja bez pohranjenog popisa nije `proven`.

Prve tri ne mogu se kombinirati. Zakazane jedinice nemaju ključ diska, pa se `check` i `--restore-test` pokreću iz CLI-ja. Razuman je ritam `check` svaki mjesec i `--restore-test` svako tromjesečje.

## Zakazana provjera

`rdc backup schedule` dodaje provjeru nasumičnih ćelija nakon svakog izvođenja te dnevni mjerač vremena koji pri svakom izvođenju potpuno provjeri jedan repozitorij, redom kroz sve. To se prilagođava blokom `verify` strategije.

## Dokažite obnovu na svakom stroju

Stroj na kojem nikada nije uspješno proveden cijeli krug kopiranja i obnove nema pravu sigurnosnu kopiju.

1. Pokrenite `rdc backup snapshot my-app`.
2. Provjerite snimku stanja naredbom `rdc backup manifests my-app -o json`.
3. Pokrenite `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Usporedite kopiju, a zatim pokrenite `rdc repo delete my-app-drill --yes`.

Produkcijski repozitorij ostaje netaknut. Starije rješenje za sigurnosne kopije ostavite uključeno dok ova provjera ne uspije.

## Popravak i spašavanje

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` nalaže poslužitelju da ponovno pročita svaki oštećeni objekt, izbriše ga samo ako je i dalje neispravan i ponovno prenese ćeliju iz sidra na stroju. Ne radi dok je sigurnosno kopiranje iste loze repozitorija u tijeku, pogođene snimke stanja označava kao `failed` i završava s kodom različitim od nule kad sidru nedostaje blok. `--dry-run` ne mijenja ništa.

`--salvage` je za snimke stanja koje se ne mogu popraviti. Obnavlja samo pod novim nazivom, neispravne ćelije zapisuje kao praznine, navodi ih po rasponu bajtova i završava s kodom različitim od nule i `restored-damaged`. Ako je praznina u zaglavlju šifriranja repozitorija, slika se ne može otvoriti, ali pojedina datoteka izvan neispravne ćelije i dalje se obnavlja pomoću `--path`.

## Ključ popisa sadržaja

Popisi sadržaja snimki stanja zapečaćeni su javnim ključem koji CLI instalira pri postavljanju rasporeda. `rdc backup toc-key sync my-app --dry-run` provjerava ga, a `--replace` zamjenjuje ključ koji se razlikuje. Snimka stanja bez popisa i dalje se obnavlja u cijelosti.

## Upozorenja o neuspjehu

Neuspjela snimka stanja ili provjera, ili tok koji prestane javljati, javlja se korisničkom računu jednom dnevno e-porukom sa sažetkom po pretplati. Tim porukama upravljate postavkom Upozorenja o stanju sigurnosnih kopija na stranici Postavke obavijesti na portalu. `rdc machine health` prikazuje neuspjelu provjeru i završava s kodom različitim od nule. Repozitoriji s ciljem zaštite šalju i vlastita upozorenja, pogledajte [Sigurnosne kopije kritične razine](/hr/docs/backup-restore-critical).

## Povezano

- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Snimke stanja za sigurnosne kopije](/hr/docs/backup-restore-snapshots)
