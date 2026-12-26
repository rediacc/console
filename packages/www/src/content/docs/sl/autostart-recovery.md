---
title: "Samodejni zagon in obnovitev"
description: "Kako samodejni zagon ob zagonu stroja vzpostavi repozitorije, kako periodični usklajevalnik pozneje obnovi repozitorije, ki odpovejo, in kako preveriti stanje obnovitve."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: sl
sourceHash: "03b14ffb143cdc05"
---

# Samodejni zagon in obnovitev

Repozitoriji z vklopljenim samodejnim zagonom se ob zagonu stroja vzpostavijo sami. Če kateri pozneje odpove, ga periodični usklajevalnik vrne v delovanje, brez poziva in brez ročnega ponovnega zagona. Vklop in izklop samodejnega zagona opisuje [Samodejni zagon ob zagonu stroja](/sl/docs/services-autostart).

## Kako deluje samodejni zagon

Vklop samodejnega zagona doda naključno datoteko s ključem kot drugi način odklepanja šifriranega nosilca repozitorija, zato ga stroj priklopi brez ključa diska. Ključ diska deluje naprej brez sprememb. Ob zagonu stroja enota `rediacc-autostart.service` priklopi vsak repozitorij s samodejnim zagonom, zažene njegov demon Docker in izvede kljuko `up()` iz Rediaccfile. Ob zaustavitvi izvede `down()`, ustavi Docker in zapre nosilce.

> **Varnostna opomba:** datoteka s ključem odpre repozitorij brez ključa diska. Kdor ima na stroju pravice root, lahko priklopi repozitorije s samodejnim zagonom. Preden vklopite samodejni zagon za občutljive repozitorije, to pretehtajte glede na svoj model groženj.

Repozitoriji, ustvarjeni pred uvedbo hitrega odklepanja z datoteko s ključem, ob vsakem priklopu porabijo več sekund za izpeljavo ključa. Njihovo pretvorbo opravi operater na stroju, ko repozitorij ni priklopljen.

## Periodični usklajevalnik

Samodejni zagon ob zagonu stroja se izvede enkrat na zagon, nadzornik usmerjevalnika pa znova zažene samo vsebnike v priklopljenem repozitoriju z delujočim demonom Docker. Za preostalo poskrbi usklajevalnik. Enota `rediacc-autostart-reconcile.timer` se sproži približno vsake 3 minute in preveri vsak repozitorij s samodejnim zagonom:

1. Ali je nosilec priklopljen?
2. Ali njegov demon Docker teče?
3. Ali njegove storitve delujejo?

Ko preverjanje ne uspe, usklajevalnik z datoteko s ključem priklopi nosilec, zažene demon in izvede `up()`. Zdravi repozitoriji, repozitoriji, ki jih trenutno zaseda [hladna varnostna kopija](/sl/docs/backup-restore-cold), in repozitoriji v obdobju čakanja so preskočeni.

| Sloj | Obravnava |
|-------|---------|
| Nadzornik usmerjevalnika | Vsebnik, ki se je sesul znotraj zdravega repozitorija |
| Usklajevalnik | Repozitorij, katerega nosilec ali demon Docker je izginil |

## Čakanje med poskusi in oznake napak

Repozitorij, ki se ne obnovi, se poskuša znova z vse daljšimi zamiki.

| Število neuspehov | Čakanje pred naslednjim poskusom |
|---------------|------------------------------|
| 1 | 1 minuta |
| 2 | 2 minuti |
| 3 | 5 minut |
| 4 | 15 minut |
| 5 | 30 minut |
| 6 in več | 60 minut |

Po 5 zaporednih neuspehih usklajevalnik zapiše datoteko z oznako in zabeleži napako. Oznaka preživi menjavo dnevnikov in pomeni, da mora za repozitorij poskrbeti operater. Samodejna obnovitev se nadaljuje z enim poskusom vsakih 60 minut. Uspešna obnovitev oznako odstrani.

Pogosti vzroki:

- Nezaupanja vredna ali potekla licenca repozitorija.
- Izbrisana datoteka s ključem, zaradi česar priklop brez ključa diska ni mogoč.
- Pokvarjen Rediaccfile, na primer s sintaktično napako ali s funkcijo `up()`, ki vedno ne uspe.

## Preverjanje obnovitve

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Vsaka datoteka z oznako je poimenovana po GUID repozitorija. Ime poiščite z `rdc repo list`. Ko je vzrok odpravljen, naslednji poskus sledi v 60 minutah. Če želite, da se poskus ponovi že ob naslednjem proženju časovnika, izbrišite oznako in shranjeno čakanje:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Povezane strani

- [Samodejni zagon ob zagonu stroja](/sl/docs/services-autostart)
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
