---
title: "Säilön resurssirajat"
description: "Rajoita säilön muistia, suoritinta, levyn I/O:ta ja prosessien määrää ja anna sille RAM-taltio."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: fi
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Säilön resurssirajat

Säilöllä ei oletuksena ole muisti-, suoritin- eikä I/O-rajaa, joten yksi kuormitettu säilö voi viedä resursseja isäntäkoneelta ja sen kaikilta muilta säilöiltä. Raja rajoittaa säilöä kokonaisuutena: sen kontteja, sen Rediaccfile-tiedoston funktioita `up()` ja `down()` sekä sen RAM-taltiota.

## Rajojen asettaminen

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Valitsin | Merkitys |
|---|---|
| `--memory-max` | Muistin yläraja (`10G`). Kun raja täyttyy, yksi säilön konteista lopetetaan muistin loppumisen takia (OOM). Säilön ulkopuolelta ei lopeteta mitään |
| `--memory-high` | Hidastusraja ylärajan alapuolella; sen ylittyessä muistia vapautetaan voimakkaammin |
| `--cpu-max` | Suoritinraja ytiminä (`4`, `2.5`) tai prosentteina (`250%`) |
| `--io-max` | Levyn raja: yksi tai useampi näistä: `rbps=`, `wbps=` (tavua sekunnissa), `riops=`, `wiops=` (toimintoa sekunnissa) |
| `--pids-max` | Prosessien yläraja |
| `--ram-volume` | RAM-taltion koko (katso alla) |
| `--clear-limits` | Poistaa kaikki rajat ja RAM-taltion |
| `--force` | Sallii muistirajan, joka on säilön nykyistä käyttöä pienempi |

- Arvo `max` poistaa yksittäisen rajan, esimerkiksi `--memory-max max` tai `--io-max wbps=max`.
- Muutos koskee käynnissä olevaa säilöä ilman uudelleenkäynnistystä.
- Kun raja saavutetaan, vain suurimman prosessin sisältävä kontti lopetetaan. Muut kontit ja kaikki muut säilöt jatkavat toimintaansa.
- `rdc machine status` näyttää muistin käytön rajaan verrattuna, OOM-lopetukset ja RAM-taltion sekä nimeää jokaisen säilön, jolta puuttuu muistiraja.

## Kuka voi muuttaa rajoja

Säilön kontit, Rediaccfile ja pääteistunnot eivät voi lukea eivätkä muuttaa sen rajoja. Tekoälyagentti, joka muuttaa alkuperäisen säilön (grand) rajoja, tarvitsee muuttujan `REDIACC_ALLOW_GRAND_REPO`, kuten polun valtuutuksessa. Haarauma ei tarvitse mitään.

Haarauma perii emosäilönsä rajat ja RAM-taltion, joten rajoitetun säilön haarauma ei koskaan toimi rajoittamattomana.

## RAM-taltio

`--ram-volume 8G` antaa säilölle RAM-levyn hakemistoon `.ram` sen liitoksen sisällä. Kontit liittävät siinä olevan polun kuten minkä tahansa säilön polun, esimerkiksi `./.ram/data:/var/lib/data`.

Sen muistisivut lasketaan muistirajaan, joten rajan on pysyttävä vähintään 1 Gt taltion kokoa suurempana. `--memory-max 10G --ram-volume 8G` hyväksytään, ja `--memory-max 8G --ram-volume 8G` hylätään.

| Tapahtuma | Mitä menetetään |
|---|---|
| `repo down --unmount`, suunniteltu uudelleenkäynnistys | Kaikki, mitä `down()` ei tallenna |
| Kaatuminen, sähkökatko, suunnittelematon uudelleenkäynnistys | Kaikki viimeisimmän `down()`-ajon jälkeen |
| Varmuuskopio tai haarauma | Taltio ei ole osa levykuvaa. Haarauman `up()` palauttaa tiedot emon viimeisimmästä tallennuksesta |

Kun taltio on liitettynä, `up()` ja `down()` saavat muuttujan `REDIACC_RAM_DIR`. Toimintamalli: palauta funktiossa `up()` tallennetut tiedot hakemistoon `$REDIACC_RAM_DIR` vain, kun `$REDIACC_RAM_DIR/.restored` puuttuu, ja luo sitten kyseinen merkkitiedosto. Pysäytä funktiossa `down()` palvelut ja kopioi sitten tiedot säilössä olevaan tallennushakemistoon.

## Haarauman lähtevä liikenne

`--egress <policy>` määrittää, mihin haarauma saa olla verkossa yhteydessä: `none`, `registry`, `open` tai pilkuilla erotettu isäntäluettelo. Haarauman levykuvat lataa sen oma Docker-daemon tunnetuista konttirekistereistä kaikilla käytännöillä paitsi `none`. `--egress-shells bound|exempt` valitsee, koskeeko sama käytäntö pääte- ja VS Code -komentotulkkeja.

Haaraumalla, jolle kukaan ei ole antanut käytäntöä, on `registry`: haarauma itse ei tavoita mitään ulkopuolista, ja vain sen Docker-daemon lataa levykuvia. Jos haluat päästää haarauman ottamaan yhteyksiä ulos, nimeä osoitteet, joita se tarvitsee: `rdc repo policy set orders:test --egress api.example.com`. Haaraumassa oleva ohjelma, joka ottaa itse yhteyttä rekisteriin, tarvitsee sinne myös kyseisen rekisterin isännän. Haarauma voi silti selvittää nimiä koneensa nimipalvelimien kautta, ja se voi lukea tokenilla koneen mittaustiedot. `--egress none` lopettaa myös nimien selvittämisen.

Haaraumassa on sovelluksen oikea data ja oikeat salasanat, joten sillä on väliä, kuka saa avata sen verkon:

| Mitä | Ihminen päätteellä | Tekoälyagentti tai skripti |
|---|---|---|
| Yksittäiset nimet ja yksittäiset osoitteet konteille | Kyllä | Kyllä, enintään 16, ellei ihminen ole asettanut arvoa `none` |
| Koko internet (`open`) tai osoitealue, kuten `10.0.0.0/8` | Kyllä | Ei |
| Internet haarauman omalle päätteelle (`--egress-shells exempt`) | Kyllä | Kyllä |
| Sähköpostipalvelujen, ajastimien ja taustapalvelujen ajamisen salliminen (`--workers run`) | Kyllä | Ei |
| Verkon sulkeminen, taustapalvelujen pidättäminen | Kyllä | Kyllä |

Agentti voi nimetä myös oikean sähköpostipalvelun osoitteen. `rdc repo policy get orders:test` ja `rdc machine status <machine>` näyttävät, kuka nimesi minkäkin osoitteen ja milloin.

Nimen on oltava yhden isäntäkoneen nimi: `com`, `github.io` tai `127.1` hylätään agentilta. Agentin antama nimi avaa enintään 32 julkista osoitetta, ja se selvitetään uudelleen muutaman minuutin välein. Käytäntö toimii osoitteen perusteella. Jaetun edustapalvelun, kuten CDN:n, takana oleva nimi avaa myös muut siellä olevat sivustot.

Haarauma ei tavoita myöskään oman koneensa muita osia: ei toista säilöä, ei reititintä eikä isäntäkoneen sähköpostipalvelinta. Sovellus, joka kutsuu omaa julkista nimeään, esimerkiksi kirjautumissivua osoitteessa `auth-test.example.com`, tarvitsee kyseisen nimen käytäntöön. Jos nimi johtaa tähän koneeseen ja agentti antoi sen, vain portit 80 ja 443 aukeavat. Oman reitittimen (NAT) takana oleva kone ei tiedä julkista osoitettaan, joten siellä kaikki kyseisen osoitteen portit aukeavat. Haarauma voi silloin käyttää kaikkea, mitä mikä tahansa tämän koneen sovellus tarjoaa julkisesti verkossa, myös oikeaa sovellusta.

Käytäntö kattaa kontit. Haarauman päätteellä on oma asetuksensa: oletusarvo `--egress-shells bound` pitää sen saman käytännön alaisena. Jätä se näin, kun haaraumassa työskentelee tekoälyagentti.

Haarauman kontti käyttää asetusta `--network host` tai `none`. Muut Docker-verkot hylätään niin kauan kuin haarauman verkko on rajoitettu.

## Haarauman taustapalvelut

Haarauma pidättää palvelut, jotka lähettävät sähköpostia, ajavat ajastettuja tehtäviä tai käsittelevät työjonoa. `renet compose up` jättää ne pois, ja Docker hylkää myös jokaisen muun tavan käynnistää sellainen. Jos `up()` tarvitsee jotakin niistä, esimerkiksi komennolla `renet compose exec worker`, se epäonnistuu ja nimeää palvelun. Erillinen oma komento, kuten migraatio, voidaan silti ajaa taustapalvelun levykuvassa: `renet compose run worker bin/migrate`. Palvelu tunnistetaan kahdella tavalla:

- Sillä on label `rediacc.park`.
- Sen nimessä on kokonaisena sanana jokin näistä: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Myös sanan monikko tai sen perässä oleva numero lasketaan, kuten nimissä `mail-worker-2` tai `webhooks`. Samoin lasketaan `mail`, jota seuraa toinen sana, kuten nimessä `mail-sender`. Sanan osa ei riitä: `micronaut` jää käyntiin.

Palvelua, jota ei tunnisteta, ei pidätetä, vaikka se lähettäisi itse sähköpostia. Nimeä se antamalla sille label `rediacc.park`. Päinvastaisessa tapauksessa palvelu, jolla on vain taustapalvelun nimi, esimerkiksi `queue`-niminen viestinvälittäjä, tarvitsee labelin `rediacc.park: none` käynnistyäkseen.

`rdc repo policy set orders:test --workers run` antaa niiden olla käynnissä tässä yhdessä haaraumassa sen seuraavasta käynnistyksestä alkaen, ja `--workers held` pidättää ne taas. Haarauman verkko pysyy käytännön mukaisena, joten `registry`-käytännön alla toimiva sähköpostipalvelu ei edelleenkään tavoita yhtään sähköpostipalvelinta. Vain ihminen päätteellä voi antaa määräyksen `run`. Komento hylkää tekoälyagentin, skriptin ja valitsimen `--yes`.

Kubernetes-klusterissa seuraava käynnistys palauttaa toimintaan ne CronJobit ja taustapalvelut, jotka Rediacc oli pysäyttänyt. Jonkun muun keskeyttämä CronJob pysyy keskeytettynä, ja komento nimeää sen. Haarauman verkkokäytäntö ei kata klusteria: `--egress` ei vaikuta sen podeihin.

| Mitä haaraumalle tapahtuu | Sen verkkokäytäntö ja taustapalvelut |
|---|---|
| Haarautetaan uudelleen tai lähetetään toiselle koneelle | Uusi kopio aloittaa arvoilla `registry` ja `held` |
| Siirretään komennolla `rdc repo migrate` | Molemmat siirtyvät mukana. Kun kukaan ihminen ei määrää siirtoa, taustapalvelut pysyvät pidätettyinä eikä avoin verkko siirry mukana. Jos ihminen on asettanut jommankumman näistä kummallakin kahdesta koneesta, suppeampi asetus on voimassa |
| Ylennetään | Sovellus on alkuperäinen ja ajaa taustapalvelunsa. Sen vanhasta datasta tulee haarauma arvoilla `registry` ja `held` |

## Vanhemmalla versiolla tehdyt haaraumat

Vanhemmalla versiolla tehdyllä haaraumalla ei vielä ole käytäntöä, ja joku voi käyttää sitä joka päivä. Kun kone päivitetään, jokainen haarauma tarkastellaan kerran:

| Haarauma sillä hetkellä | Mitä tapahtuu |
|---|---|
| Se on käynnissä | Se pysyy ennallaan: avoimena ja taustapalveluineen |
| Kaatuminen tai uudelleenkäynnistys pysäytti sen, ja sillä on automaattinen käynnistys | Sama |
| Se on alhaalla | Se saa arvot `registry` ja `held` seuraavassa käynnistyksessään, joka kertoo, että haarauma oli aiemmin avoin |
| Se on alhaalla, ja sen oma lisenssi tai siitä koneella oleva merkintä kertoo, että se on sovellus | Ei mitään, ellei sen levykuva osoita, että se on kopioitu sovelluksesta. `rdc` nimeää sen ja kysyy sen seuraavan päätteeltä tehdyn käynnistyksen yhteydessä |

Uudelleen käynnistyvä kone ei tarkastele mitään. Itsestään käynnistyvä haarauma toimii kuten ennenkin, kunnes `rdc` työskentelee taas kyseisen koneen kanssa.

Kunnes ihminen ratkaisee tällaisen haarauman asian, `rdc machine status` ja `rdc repo list` nimeävät sen. Ratkaise asia kerran:

- `rdc repo policy set orders:test --egress open --workers run` pitää sen avoimena.
- `rdc repo policy set orders:test --egress registry --workers held` sulkee sen.

## Haarauma vai palautettu sovellus

Komennolla `rdc repo fork` tehdyn säilön tiedetään olevan haarauma. Varmuuskopio näyttää samalta, tulipa siitä kopio tai itse sovellus. Kopio aloittaa rajoitettuna kuten haarauma, ja haarauman varmuuskopiosta tulee aina kopio. Kun kyse on sovelluksen varmuuskopiosta, `rdc backup restore` katsoo ensin, onko sovellus yhä koneellaan:

| Sovellus on | Päätteellä | Skriptissä |
|---|---|---|
| Yhä koneellaan | Kysytään. Enter tarkoittaa kopiota | Kopio, jotta mikään ei lähetä sähköposteja kahteen kertaan |
| Poissa koneelta | Kysytään. Enter tarkoittaa itse sovellusta | Itse sovellus |
| Koneella, joka ei vastaa | Kysytään. Enter tarkoittaa itse sovellusta | Itse sovellus, varoituksen kera |

`--lineage fork` tai `--lineage original` kertoo sen etukäteen. Kun kone ei vastaa, verkkokonsoli pyytää tätä valintaa, ja tekoälyagentti hylätään. Tekoälyagentti voi sanoa vain `fork`. Itse sovellus käynnistyy avoimella verkolla ja kaikkine taustapalveluineen.

Säilö, joka on aiemmin palautettu tai lähetetty olemassa olevan sovelluksen tagiin, kuten `orders:old`, voi olla kumpi tahansa. Kunnes joku kertoo, mikä se on, se pitää verkkonsa ja taustapalvelunsa, ja jokainen käynnistys tulostaa varoituksen. Kerro se kerran:

- `rdc repo policy set orders:old --lineage original` oikealle sovellukselle.
- `rdc repo policy set orders:old --lineage fork` kopiolle.

Vain ihminen päätteellä voi kertoa sen. Komento hylkää tekoälyagentin, skriptin ja valitsimen `--yes`, eikä silloin muuta mitään. Kun säilö nimetään kopioksi, myös tekoälyagentit saavat muuttaa tai poistaa sen kuten minkä tahansa muun haarauman, joten komento kysyy ennen kuin tekee niin.

Ennen sitä ihminen voi myös rajoittaa sen verkkoa valitsimella `--egress`. Haaraumalle asetettu pysyy voimassa, kun kone kadottaa siitä tekemänsä merkinnän: haarauma, joka pidätti taustapalvelunsa, pidättää ne edelleen.

`rdc machine status <machine>` näyttää jokaisen haarauman käytännön, sen, ovatko sen taustapalvelut käynnissä, sekä kuka niin määräsi ja milloin. Se nimeää jokaisen säilön, joka odottaa yhä vastausta. Nämä säännöt koskevat sitä, mitä määrätään `rdc`:n kautta. Koneen root-käyttäjää ne eivät sido, joten root-oikeudet kuuluvat vain ihmisille, jotka saavat päättää tästä.

## Aiheeseen liittyvää

- [Säilöt](/fi/docs/repositories)
- [Tallennustila ja mitoitus](/fi/docs/repositories-storage)
- [Palvelut](/fi/docs/services)
