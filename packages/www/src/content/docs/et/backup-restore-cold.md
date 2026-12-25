---
title: "Külmad hetktõmmised"
description: "Peata hoidla külmutuse ajaks, et salvestatud tõmmis oleks rakendusega ühtlane, ja millest külm käivitus keeldub."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: et
sourceHash: "2836918c2216fdac"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Külmad hetktõmmised

Kuum hetktõmmis on krahhikindel: olek pärast voolukatkestust, ilma seisakuta. Enamik andmebaase ja järjekordi taastub sellest. Külm hetktõmmis peatab hoidla konteinerid enne külmutamist, nii et rakendus avab tõmmise ilma esmalt taastumata. Külm vahetab lühikese katkestuse selle garantii vastu.

```bash
rdc backup snapshot my-app --cold
```

## Mida külm käivitus teeb

Iga valitud hoidla puhul:

1. Peata selle konteinerid Rediaccfile'i konksu `down()` kaudu.
2. Tühjenda hoidla kettale.
3. Kinnita, et konteinerid peatusid.
4. Tee hoidlast hetkeline ajahetke koopia.
5. Käivita konteinerid uuesti.

Üleslaadimine algab alles siis, kui iga hoidla on taas töös. Katkestus on peatamine ja käivitamine ning see ei kasva hoidla suurusega, sest koopia valmib sama hetkega olenemata suurusest. Hoidlast, milles ei tööta ühtki konteinerit, tehakse hetktõmmis ilma katkestuseta.

Tüüpiline peatamine ja käivitamine hoidla kohta: 5-15 s väikese puhul, 20-45 s vahemäluga veebirakenduse puhul, 60-120 s andmebaasi koos järjekordade ja postiga puhul. Hoidlad käivituvad samaaegselt, seega sõltub käivituse seinakellaaeg hostist.

## Millest külm käivitus keeldub

Külma käivitust ei alandata kunagi vaikselt kuumaks.

- **Konteinerid, mis ei peatunud.** Hoidlast keeldutakse. Kinnitamata jätmine loetakse mittepeatunuks.
- **Loetamatu litsents.** Sellisest hoidlast tehakse vahelejätt ilma seda peatamata. Kui ükski pole loetav, keeldutakse käivitusest enne, kui midagi peatatakse.
- **Teine külm käivitus samas andmehoidlas.** Hõivatud lukk keeldub sellest otsekohe.

Kui käivitus katkeb, kuni konteinerid on maas, käivitatakse need uuesti enne väljumist ning masina taaste käivitab need uuesti, kui käivitust enam pole.

## Tulemuse kontrollimine

Kui `up()` ebaõnnestub pärast hetktõmmist, käivitatakse konteinerid otse uuesti ja valvur proovib seni, kuni need töötavad, olenemata nende taaskäivituspoliitikast.

1. Käivita `rdc machine status <machine> --containers` ja võrdle oodatud hulgaga.
2. Loe käivituse viimast logirida `Cold backup: post-snapshot restart summary`. Mittetühi `failed_repos` nimetab hoidlad, mida uurida.

## Kattuvad ajakavad

Käivitus, mis kestab kauem kui selle ajakava intervall, ei pane järgmist järjekorda. Taimeri käivitused käivituse ajal jäetakse vahele, ilma häire ja järeletamiseta, ning `Persistent=true` ei esita neid uuesti. Kontrolli käsuga `systemctl show <unit> -p ActiveEnterTimestamp` teenust, mis on aktiveerumas oodatust kauem. Iga tsükli käivitamiseks kasuta käsu `OnCalendar` asemel `OnUnitInactiveSec`, mis käivitab iga käivituse eelmise lõppedes ja lubab kellaajal triivida.

## Kuuma või külma valik

| | Kuum | Külm |
|---|-----|------|
| Ühtlus | Krahhikindel | Rakendusega ühtlane |
| Seisak | Puudub | Hoidlapõhine peatamine ja käivitamine |
| Sagedus | Tunnis või kiiremini | Päevas või nädalas |

Mõlemad kirjutavad samasse tükihoidlasse ja andmed, mida mõlemad sisaldavad, salvestatakse ühe korra. Hoidla võib olla tunnipõhisel kuumal strateegial ja nädalapõhisel külmal. Strateegiad on lehel [Ajastatud varukoopiad](/et/docs/backup-restore-schedules).

## Seotud

- [Varukoopia hetktõmmised](/et/docs/backup-restore-snapshots)
- [Automaatkäivitus ja taastamine](/et/docs/autostart-recovery)
