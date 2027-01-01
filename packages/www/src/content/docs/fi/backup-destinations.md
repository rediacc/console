---
title: "Varmuuskopioinnin kohteet"
description: "Lähetä jokainen varmuuskopiointistrategia useampaan varastoon, palauta siitä varastosta, jossa on paras tilannevedos, ja lue yksi tilarivi kohdetta kohti."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: fi
sourceHash: "b01b885de3164b32"
---

# Varmuuskopioinnin kohteet

Varmuuskopiointistrategia voi kirjoittaa useampaan varastoon. Jokainen kohde on erillinen palautuspiste, jolla on oma tilannevedoksensa ja tilarivinsä, joten yhden varaston vikaantuminen ei pilaa muita. Kaikki varastot kuuluvat yhdelle tilille.

## Varastot

Jokaisella tilauksella on varasto nimeltä `home`. Siihen kirjoittaa kohde, joka ei nimeä varastoa. Lisäksi voi rekisteröidä kahdenlaisia varastoja.

- `hosted-r2`: toinen Rediaccin ylläpitämä alue. Rekisteröintiin tarvitaan tunniste (id) ja alue.
- `customer-s3`: bucket S3-, RustFS- tai muussa S3-yhteensopivassa palvelussa. Rekisteröintiin tarvitaan tunniste, HTTPS-päätepiste, bucket, allekirjoitusalue (oletus `us-east-1`) ja yksi käyttöavainpari.

Koneella ei koskaan ole asiakkaan bucketin avaimia, vain lyhytikäisiä URL-osoitteita yhteen varastoon.

Rekisteröinti on tilin API-kutsu, ei `rdc`-komento: `POST /backups/stores` rekisteröi, `GET /backups/stores` luettelee ja `DELETE /backups/stores/<id>` poistaa käytöstä. Muutokset vaativat API-tunnuksen, jolla on käyttöalue `backup:manage` ja jonka on luonut organisaation nykyinen omistaja tai ylläpitäjä. Luettelointi vaatii käyttöalueen `backup:read`. Jokainen muutos kirjataan auditointilokiin, eikä mikään luettelo näytä salaisuuksia.

Palvelin tarkistaa varaston ennen sen hyväksymistä. Varastot, jotka eivät valvo tarkistussummia, hylätään. Päätepisteen on käytettävä HTTPS:ää portissa 443, eikä se saa olla sisäverkossa. Jos varasto ei salli poistamista, se rekisteröidään niin, että siivous on pois käytöstä. Olemassa olevan tunnisteen rekisteröinti uudelleen vaihtaa sen tunnistetiedot. Varastoa ei voi poistaa käytöstä niin kauan kuin jokin käytössä oleva kohde nimeää sen, eikä `home`-varastoa voi poistaa käytöstä.

Paketti rajoittaa varastojen määrää, `home` mukaan lukien: maksuttomalla lisenssillä 1, Free-paketissa 2, Professionalissa 3, Businessissa 5 ja Enterprisessa 10.

## Nimeä kohteen varasto

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` vaatii valitsimen `--destination`, ja sen oletus on `home`. Yhden strategian kaksi käytössä olevaa kohdetta eivät voi nimetä samaa varastoa, ja rekisteröimätön varasto hylätään. Virheilmoituksessa luetellaan rekisteröidyt tunnisteet.

Jokainen ajastettu ajo ottaa yhden tilannevedoksen käytössä olevaa kohdetta kohti, määrittelyjärjestyksessä. Yhden kohteen epäonnistuminen ei estä seuraavaa, mutta ajo päättyy silti nollasta poikkeavaan paluukoodiin. `--replicate-from <storeId>` tekee kohteesta replikan, jonka tilipalvelin täyttää toisesta varastosta, joten kone ei lähetä siihen mitään.

## Palauta varastosta

`backup restore`, `backup browse --at` ja `backup download --store` hyväksyvät valitsimen `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Ilman `--from`-valitsinta tilipalvelin asettaa järjestykseen varastot, joissa on säilön sukulinja. Ensimmäisenä on se, jonka uusin tilannevedos läpäisi viimeisimmän todentamisensa. Komento aloittaa siitä ja siirtyy seuraavaan, kun vika johtuu varastosta: palvelinvirhe, hylätty valtuutus tai vastaamaton päätepiste. Puuttuva, vanhentunut tai vioittunut tilannevedos on samanlainen kaikissa varastoissa, joten silloin näytetään itse virhe. Valitsimella `--from` luetaan vain kyseinen varasto. Jos järjestystä ei voi lukea, käytetään varastoa `home`.

## Tila kohteittain

`rdc backup status` tulostaa yhden rivin kohdetta kohti: varaston, viimeisimmän ajon ja sen tuloksen, uusimman tilannevedoksen, viimeisimmän todentamisen tuloksen ja sen, onko siivous käytössä. Uusin tilannevedos voi olla mistä tahansa koneen säilöstä, joten kaksi muuta saraketta nimeää yksittäisiä säilöjä: `stopped` luettelee säilöt, joiden oma varmuuskopio on myöhässä, ja `noBackup` säilöt, joilla ei ole omaa varmuuskopiota. Pysähtynyt varmuuskopiointi päättää komennon paluukoodiin 1. Puuttuva varmuuskopio ei tee näin, koska ajastus voi jättää säilön tarkoituksella pois. Varasto, josta tili ei voi raportoida, näyttää merkin `-`, ja väliin jääneiden ajojen tarkistus tehdään varastokohtaisesti.

## Kiintiö ja siivous

Rediaccin ylläpitämät varastot kuluttavat paketin kiintiötä fyysisesti tallennettujen yksilöllisten tavujen mukaan. Määrän näyttää `rdc backup usage`. Asiakkaan bucketin tavuja ei lasketa, mutta sitä varten säilytettävä metatieto mitataan samoin kuin Rediaccin ylläpitämän varaston.

Varasto, jonka siivous on pois käytöstä, säilyttää jokaisen objektin. Vanhentuneita tilannevedoksia ei enää tarjota palautettaviksi, ja bucket kasvaa, kunnes sama tunniste rekisteröidään uudelleen avaimilla, joilla saa poistaa.

## Aiheeseen liittyvää

- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Säilytys ja tallennustila](/fi/docs/backup-restore-retention)
- [Ajastetut varmuuskopiot](/fi/docs/backup-restore-schedules)
