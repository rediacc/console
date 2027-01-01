---
title: "Nadzor"
description: "Provjeravajte ispravnost strojeva i repozitorija, spremnike, usluge i pohranu te pokrećite dijagnostiku iz CLI-ja."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: hr
sourceHash: "3f198cf606092ff9"
---

# Nadzor

CLI izvještava o ispravnosti stroja, njegovih repozitorija, spremnika i usluga te lokalnog okruženja. Svaka provjera samo čita i vraća izlazni kod, pa iste naredbe rade ručno i u CI-ju.

## Ispravnost stroja

```bash
rdc machine health server-1
```

Izvješće obuhvaća resurse sustava, spremnike, systemd usluge, ispravnost diskova, montiranja i potrošnju repozitorija, sigurnosne kopije, licence, zastarjele procese Rediacc agenta, ispravnost repozitorija i certifikate proxyja. Svaki nalaz ima kod, ozbiljnost (`info`, `warning`, `error` ili `critical`), predmet i opis. Nalazi sa sigurnim popravkom imaju i `fix`.

| Izlazni kod | Značenje |
|---|---|
| `0` | Nema nalaza |
| `1` | Upozorenje |
| `2` | Pogreška |
| `3` | Kritično: disk koji otkazuje ili spremnik ili usluga u petlji ponovnog pokretanja |

Dodajte `--output json` za cijelo izvješće, uključujući `findings` i jedan unos `repo_health` po repozitoriju.

Certifikati koji istječu za manje od 21 dana izazivaju `cert.expiry.near` (upozorenje, a pogreška ako je manje od 7 dana). Proxy ih obnavlja 30 dana unaprijed, pa upozorenje znači da obnova ne uspijeva već danima. `acme.challenge.cname-shared` označava DNS zapise zbog kojih se obnove sudaraju. Oboje ispravlja [popravak](/hr/docs/monitoring-repair).

## Ispravnost repozitorija

Rediaccfile može definirati funkciju `health()`: izlaz `0` znači u redu, `1` upozorenje, a `2` pogrešku ([Usluge](/hr/docs/services)).

```bash
rdc repo health my-app@server-1
```

Repozitorij bez provjere `health()` ispisuje **no check** i završava s `0`; nikada se ne prijavljuje kao ispravan. Provjera kojoj istekne vrijeme, koja je prekinuta ili ne može doći do stroja smatra se pogreškom. `rdc machine health` pokreće provjeru svakog montiranog repozitorija i uključuje najlošiju razinu u vlastiti izlazni kod.

## Spremnici, usluge i repozitoriji

`rdc machine status` prima jednu zastavicu po prikazu. Svaki prikaz prihvaća `--output json`.

| Naredba | Prikazuje |
|---|---|
| `rdc machine status server-1` | Pregled poslužitelja, memorije, diska, spremišta podataka i repozitorija |
| `rdc machine status server-1 --containers` | Stanje spremnika, ispravnost, CPU, memoriju i repozitorij kojem pripada |
| `rdc machine status server-1 --services` | systemd jedinice, stanje i broj ponovnih pokretanja |
| `rdc machine status server-1 --repositories` | Veličinu, stanje montiranja, Docker daemon, spremnike i potrošnju diska |

`--health-check` dodaje aktivne provjere spremnika. `--stability-check` označava neuspjele jedinice i jedinice s više od 3 ponovna pokretanja. `--search <text>` filtrira repozitorije po nazivu ili putanji montiranja.

## Ispravnost pohrane

`rdc machine status server-1 --storage-health` prikazuje kvotu, dodjelu, jedinstvene i dijeljene podatke i prostor koji se može osloboditi po repozitoriju, uz sažetak cijelog spremišta. Pogledajte [Ispravnost pohrane i scrub](/hr/docs/monitoring-storage).

## Popravak

`rdc machine repair` primjenjuje sigurne popravke za nalaze o ispravnosti i ponovno provjerava. Klase, razdoblja održavanja, popravak repozitorija i ACME sidro opisani su na stranici [Popravak](/hr/docs/monitoring-repair).

## Dijagnostika

```bash
rdc doctor
```

`rdc doctor` provjerava CLI, Node.js, Rediacc agenta, Docker, aktivnu konfiguraciju, SSH ključ i podršku za lokalne virtualne strojeve. Svaka provjera javlja OK, Warning ili Error, a izlazni kod je u skladu s tim `0`, `1` ili `2`. Kada nešto ne radi, najprije pokrenite ovu naredbu.

## Spremnost usluga tijekom postavljanja

Tijekom `repo up` usluge za koje Docker javi da su ispravne odmah se smatraju spremnima. Ostale HTTP usluge ispituju se putem TCP-a do 15 sekundi. [Docker provjera ispravnosti](https://docs.docker.com/reference/dockerfile/#healthcheck) za usluge koje se sporo pokreću daje postavljanju jasan signal spremnosti.

## Povezano

- [Nadzor: popravak](/hr/docs/monitoring-repair)
- [Nadzor: ispravnost pohrane i scrub](/hr/docs/monitoring-storage)
- [Rješavanje problema](/hr/docs/troubleshooting)
- [Usluge](/hr/docs/services)
- [Integracija sa SIEM-om](/hr/docs/siem-integration)
