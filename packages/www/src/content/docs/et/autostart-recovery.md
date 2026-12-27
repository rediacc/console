---
title: "Automaatkäivitus ja taastamine"
description: "Kuidas automaatkäivitus toob hoidlad alglaadimisel üles, kuidas perioodiline lepitaja taastab hoidlad, mis hiljem maha kukuvad, ja kuidas taastamise olekut uurida."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: et
sourceHash: "03b14ffb143cdc05"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Automaatkäivitus ja taastamine

Hoidlad, millel on automaatkäivitus lubatud, tulevad alglaadimisel ise üles. Kui mõni kukub hiljem maha, toob perioodiline lepitaja selle tagasi, ilma küsimuse ja käsitsi taaskäivituseta. Automaatkäivituse lubamist ja keelamist käsitleb [Teenused: automaatkäivitus alglaadimisel](/et/docs/services-autostart).

## Kuidas automaatkäivitus töötab

Automaatkäivituse lubamine lisab hoidla krüptitud köitele teise avamisviisina juhusliku võtmefaili, nii et masin haagib selle ilma kettavõtmeta. Kettavõti töötab edasi muutumatuna. Alglaadimisel haagib üksus `rediacc-autostart.service` iga automaatkäivituse hoidla, käivitab selle Dockeri deemoni ja täidab Rediaccfile'i konksu `up()`. Seiskamisel täidab see `down()`, peatab Dockeri ja sulgeb köited.

> **Turvamärkus:** võtmefail avab hoidla ilma kettavõtmeta. Igaüks, kellel on masinas juurõigused, saab automaatkäivituse hoidlaid haakida. Kaalu seda ohumudeli taustal enne automaatkäivituse lubamist tundlikel hoidlatel.

Hoidlad, mis loodi enne kiiret võtmefaili avamist, maksavad iga haakimisega mitu sekundit võtme tuletamist. Nende teisendamine on operaatori ülesanne masinas, lahtihaagitud hoidlaga.

## Perioodiline lepitaja

Alglaadimise automaatkäivitus töötab ühe korra alglaadimise kohta ja ruuteri valvur taaskäivitab ainult konteinereid töötava Dockeri deemoniga haagitud hoidla sees. Ülejäänu katab lepitaja. Üksus `rediacc-autostart-reconcile.timer` käivitub umbes iga 3 minuti järel ja kontrollib iga automaatkäivituse hoidlat:

1. Kas köide on haagitud?
2. Kas selle Dockeri deemon töötab?
3. Kas selle teenused on üleval?

Kui kontroll ebaõnnestub, haagib lepitaja köite, käivitab deemoni ja täidab `up()`, kasutades võtmefaili. Terved hoidlad, töötava [külma varukoopia](/et/docs/backup-restore-cold) omanduses olevad hoidlad ja hoidlad, mille järgmise katse ooteaeg pole veel möödas, jäetakse vahele.

| Kiht | Käsitleb |
|-------|---------|
| Ruuteri valvur | Konteiner, mis kukkus terves hoidlas kokku |
| Lepitaja | Hoidla, mille köide või Dockeri deemon kadus |

## Korduskatsete viivitused ja tõrkemarkerid

Hoidlat, mis taastuda ei suuda, proovitakse uuesti kasvavate viivitustega.

| Tõrgete arv | Ooteaeg enne järgmist katset |
|---------------|------------------------------|
| 1 | 1 minut |
| 2 | 2 minutit |
| 3 | 5 minutit |
| 4 | 15 minutit |
| 5 | 30 minutit |
| 6 ja hiljem | 60 minutit |

Pärast 5 järjestikust tõrget kirjutab lepitaja markerifaili ja logib vea. Marker elab logi rotatsiooni üle ja tähendab, et hoidla vajab operaatori tähelepanu. Automaatne taastamine jätkub ühe katsega iga 60 minuti järel. Õnnestunud taastamine eemaldab markeri.

Levinud põhjused:

- Mitteusaldatud või aegunud hoidla litsents.
- Kustutatud võtmefail, mis ei jäta haakimiseks ilma kettavõtmeta ühtegi võimalust.
- Katkine Rediaccfile, näiteks süntaksiviga või `up()`, mis alati ebaõnnestub.

## Taastamise uurimine

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Iga markerifail on nimetatud hoidla GUID-i järgi. Seo see nimega käsuga `rdc repo list`. Pärast põhjuse parandamist järgneb järgmine katse 60 minuti jooksul. Et proovida uuesti järgmise taimeri tiksuga, kustuta marker ja salvestatud ooteaeg:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Seotud

- [Teenused: automaatkäivitus alglaadimisel](/et/docs/services-autostart)
- [Varundamine ja taastamine](/et/docs/backup-restore)
