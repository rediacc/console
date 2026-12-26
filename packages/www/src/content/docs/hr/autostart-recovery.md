---
title: "Automatsko pokretanje i oporavak"
description: "Kako automatsko pokretanje podiže repozitorije pri pokretanju sustava, kako periodički usklađivač oporavlja repozitorije koji se poslije zaustave i kako provjeriti stanje oporavka."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: hr
sourceHash: "03b14ffb143cdc05"
---

# Automatsko pokretanje i oporavak

Repozitoriji s omogućenim automatskim pokretanjem sami se podižu pri pokretanju sustava. Ako se neki poslije zaustavi, periodički ga usklađivač vraća u rad, bez upita i bez ručnog ponovnog pokretanja. Omogućavanje i onemogućavanje automatskog pokretanja opisano je na stranici [Automatsko pokretanje pri podizanju sustava](/hr/docs/services-autostart).

## Kako radi automatsko pokretanje

Omogućavanjem automatskog pokretanja dodaje se nasumična datoteka ključa kao drugi način otključavanja šifriranog volumena repozitorija, pa ga stroj montira bez ključa diska. Ključ diska i dalje radi kao i prije. Pri pokretanju sustava jedinica `rediacc-autostart.service` montira svaki repozitorij s automatskim pokretanjem, pokreće njegov Docker daemon i izvršava kuku `up()` iz datoteke Rediaccfile. Pri gašenju izvršava `down()`, zaustavlja Docker i zatvara volumene.

> **Sigurnosna napomena:** datoteka ključa otvara repozitorij bez ključa diska. Svatko tko ima root pristup na stroju može montirati repozitorije s automatskim pokretanjem. Procijenite taj rizik prema svom modelu prijetnji prije nego što omogućite automatsko pokretanje za osjetljive repozitorije.

Kod repozitorija stvorenih prije uvođenja brzog otključavanja datotekom ključa svako montiranje traje nekoliko sekundi dulje zbog izvođenja ključa. Njihova je pretvorba zadatak operatera na stroju, dok je repozitorij demontiran.

## Periodički usklađivač

Automatsko pokretanje izvršava se jednom po pokretanju sustava, a nadzornik usmjerivača ponovno pokreće samo spremnike unutar montiranog repozitorija s pokrenutim Docker daemonom. Sve ostalo pokriva usklađivač. Jedinica `rediacc-autostart-reconcile.timer` okida se otprilike svake 3 minute i provjerava svaki repozitorij s automatskim pokretanjem:

1. Je li volumen montiran?
2. Radi li njegov Docker daemon?
3. Jesu li njegove usluge pokrenute?

Kada provjera ne uspije, usklađivač s pomoću datoteke ključa montira volumen, pokreće daemon i izvršava `up()`. Preskaču se ispravni repozitoriji, repozitoriji na kojima se upravo izvodi [hladna sigurnosna kopija](/hr/docs/backup-restore-cold) i repozitoriji u razdoblju odgode ponovnog pokušaja.

| Sloj | Rješava |
|-------|---------|
| Nadzornik usmjerivača | Spremnik koji se srušio unutar ispravnog repozitorija |
| Usklađivač | Repozitorij čiji je volumen ili Docker daemon nestao |

## Odgoda ponovnih pokušaja i oznake neuspjeha

Ako oporavak repozitorija ne uspije, ponavlja se u sve duljim razmacima.

| Broj neuspjeha | Čekanje prije sljedećeg pokušaja |
|---------------|------------------------------|
| 1 | 1 minuta |
| 2 | 2 minute |
| 3 | 5 minuta |
| 4 | 15 minuta |
| 5 | 30 minuta |
| 6 i više | 60 minuta |

Nakon 5 uzastopnih neuspjeha usklađivač zapisuje datoteku oznake i bilježi pogrešku. Oznaka preživljava rotaciju dnevnika i znači da repozitorij treba pozornost operatera. Automatski oporavak nastavlja se, s jednim pokušajem svakih 60 minuta. Uspješan oporavak uklanja oznaku.

Česti uzroci:

- Nepouzdana ili istekla licenca repozitorija.
- Izbrisana datoteka ključa, zbog čega se repozitorij više ne može montirati bez ključa diska.
- Neispravan Rediaccfile, na primjer sintaktička pogreška ili `up()` koji uvijek završi neuspjehom.

## Provjera oporavka

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Svaka datoteka oznake nosi naziv po GUID-u repozitorija. Povežite ga s nazivom pomoću `rdc repo list`. Nakon što uklonite uzrok, sljedeći pokušaj slijedi u roku od 60 minuta. Želite li novi pokušaj već pri sljedećem okidanju mjerača vremena, izbrišite oznaku i spremljeno čekanje:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Povezano

- [Automatsko pokretanje pri podizanju sustava](/hr/docs/services-autostart)
- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
