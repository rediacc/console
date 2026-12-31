---
title: "Hoidla ressursipiirangud"
description: "Piira hoidla mälu, protsessorit, ketta I/O-d ja protsesside arvu ning anna sellele RAM-köide."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: et
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Hoidla ressursipiirangud

Hoidlal pole vaikimisi mälu-, protsessori- ega I/O-piirangut, seega võib üks hõivatud hoidla võtta ressursse hostilt ja kõigilt teistelt sellel olevatelt hoidlatelt. Piirang kitsendab hoidlat tervikuna: selle konteinereid, selle Rediaccfile'i funktsioone `up()` ja `down()` ning selle RAM-köidet.

## Piirangute seadmine

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Lipp | Tähendus |
|---|---|
| `--memory-max` | Mälupiir (`10G`). Piiril tapab OOM ühe hoidla konteineri ja midagi väljaspool hoidlat ei tapeta |
| `--memory-high` | Piirist madalam aeglustuspunkt, millest kõrgemal mälu tagasi nõutakse jõulisemalt |
| `--cpu-max` | Protsessoripiir tuumades (`4`, `2.5`) või protsendina (`250%`) |
| `--io-max` | Kettapiir: mis tahes alamhulk väärtustest `rbps=`, `wbps=` (baiti sekundis), `riops=`, `wiops=` (toimingut sekundis) |
| `--pids-max` | Protsesside piir |
| `--ram-volume` | RAM-köite suurus (vt allpool) |
| `--clear-limits` | Eemalda kõik piirangud ja RAM-köide |
| `--force` | Luba mälupiir, mis on hoidla praegusest kasutusest madalam |

- Väärtus `max` eemaldab ühe piirangu, näiteks `--memory-max max` või `--io-max wbps=max`.
- Muudatus rakendub töötavale hoidlale ilma taaskäivituseta.
- Piiri saavutamisel tapetakse ainult konteiner, mis hoiab suurimat protsessi. Teised konteinerid ja kõik muud hoidlad töötavad edasi.
- `rdc machine status` näitab mälukasutust piiri vastu, OOM-tapmisi ja RAM-köidet ning nimetab iga hoidla, millel pole mälupiiri.

## Kes saab piiranguid muuta

Hoidla konteinerid, Rediaccfile ja terminaliseansid ei saa selle piiranguid lugeda ega muuta. AI agent, mis muudab grand-hoidla piiranguid, vajab `REDIACC_ALLOW_GRAND_REPO`, nagu teeõiguse puhul. Hargnemine ei vaja midagi.

Hargnemine pärib oma lähtehoidla piirangud ja RAM-köite, seega ei tööta piiratud hoidla hargnemine kunagi piiranguta.

## RAM-köide

`--ram-volume 8G` annab hoidlale RAM-ketta kaustas `.ram` selle haakepunkti sees. Konteinerid seovad selle sees oleva tee nagu mis tahes hoidlatee, näiteks `./.ram/data:/var/lib/data`.

Selle lehed lähevad mälupiiri arvestusse, seega peab piir jääma vähemalt 1 GB köite suurusest kõrgemale. `--memory-max 10G --ram-volume 8G` on lubatud ja `--memory-max 8G --ram-volume 8G` lükatakse tagasi.

| Sündmus | Mis kaob |
|---|---|
| `repo down --unmount`, planeeritud taaskäivitus | Kõik, mida `down()` ei salvesta |
| Krahh, voolukatkestus, planeerimata taaskäivitus | Kõik alates viimasest `down()`-ist |
| Varukoopia või hargnemine | Köide ei kuulu tõmmisesse. Hargnemise `up()` taastab lähtehoidla viimasest salvestusest |

Kuni köide on haagitud, saavad `up()` ja `down()` muutuja `REDIACC_RAM_DIR`. Muster: funktsioonis `up()` taasta salvestatud andmed kataloogi `$REDIACC_RAM_DIR` ainult siis, kui `$REDIACC_RAM_DIR/.restored` puudub, ja loo see marker. Funktsioonis `down()` peata teenused ja kopeeri seejärel andmed hoidlas olevasse salvestuskataloogi.

## Hargnemise väljuv liiklus

`--egress <policy>` seab, mida hargnemine võrgus kätte saab: `none`, `registry`, `open` või komadega eraldatud hostiloend. Hargnemise kujutised laadib alla selle oma Dockeri deemon tuntud konteineriregistritest iga poliitika korral peale `none`. `--egress-shells bound|exempt` valib, kas terminali ja VS Code'i kestad järgivad seda poliitikat.

Hargnemisel, millele keegi pole poliitikat määranud, on `registry`: hargnemine ise ei pääse millegi välise juurde ja ainult selle Dockeri deemon laadib kujutisi alla. Kui soovid lubada hargnemisel väljapoole pöörduda, nimeta aadressid, mida see vajab: `rdc repo policy set orders:test --egress api.example.com`. Hargnemises olev programm, mis pöördub ise registri poole, vajab seal ka selle registri hosti. Hargnemine saab siiski lahendada hostinimesid oma masina nimeserverite kaudu ja lugeda tokeni abil masina mõõdikuid. `--egress none` lõpetab ka nimede lahendamise.

Hargnemises on rakenduse päris andmed ja paroolid, seega on oluline, kes tohib selle võrku avada:

| Mida | Inimene terminalis | AI agent, skript |
|---|---|---|
| Üksikud nimed ja üksikud aadressid konteineritele | Jah | Jah, kuni 16, kui inimene pole seadnud väärtust `none` |
| Kogu internet (`open`) või vahemik, näiteks `10.0.0.0/8` | Jah | Ei |
| Internet hargnemise enda terminalile (`--egress-shells exempt`) | Jah | Jah |
| Meiliteenuste, ajakavade ja taustateenuste töö lubamine (`--workers run`) | Jah | Ei |
| Võrgu sulgemine, taustateenuste kinnipidamine | Jah | Jah |

Agent saab nimetada ka päris meiliteenuse aadressi. `rdc repo policy get orders:test` ja `rdc machine status <machine>` näitavad, kes mis aadressi nimetas ja millal.

Nimi peab olema ühe hosti nimi: `com`, `github.io` või `127.1` lükatakse agendi puhul tagasi. Agendi antud nimi avab kõige rohkem 32 avalikku aadressi ja seda otsitakse iga paari minuti järel uuesti. Poliitika toimib aadressi järgi. Jagatud esiserveri, näiteks CDN-i, taga olev nimi avab ka teised sealsed saidid.

Hargnemine ei pääse ka ülejäänud osani oma masinast: ei teise hoidlani, ruuterini ega hosti meiliserverini. Rakendus, mis pöördub oma avaliku nime poole, näiteks sisselogimislehe poole aadressil `auth-test.example.com`, vajab seda nime poliitikas. Kui nimi viib sellesse masinasse ja selle andis agent, avanevad ainult pordid 80 ja 443. Oma ruuteri (NAT) taga olev masin ei tea oma avalikku aadressi, seega avanevad seal selle aadressi kõik pordid. Hargnemine saab siis kasutada kõike, mida ükskõik milline selle masina rakendus veebis avalikkusele pakub, sealhulgas päris rakendust.

Poliitika hõlmab konteinereid. Hargnemise terminalil on oma säte: `--egress-shells bound`, mis on vaikimisi väärtus, hoiab selle sama poliitika all. Jäta see nii, kui hargnemises töötab AI agent.

Hargnemise konteiner kasutab `--network host` või `none`. Muud Dockeri võrgud lükatakse tagasi seni, kui hargnemise võrk on piiratud.

## Hargnemise taustateenused

Hargnemine peab kinni teenused, mis saadavad e-kirju, täidavad ajakavasid või töötavad läbi järjekorda. `renet compose up` jätab need välja ja Docker keeldub ka igast muust nende käivitamisest. Kui mõni `up()` vajab ühte neist, näiteks käsuga `renet compose exec worker`, siis see ebaõnnestub ja nimetab teenuse. Eraldi käsk, näiteks migratsioon, töötab taustateenuse tõmmises endiselt: `renet compose run worker bin/migrate`. Teenus tuntakse ära kahel viisil:

- Sellel on silt `rediacc.park`.
- Selle nimi sisaldab tervikliku sõnana ühte neist: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Arvesse läheb ka mitmus või sõna järel olev number, nagu nimes `mail-worker-2` või `webhooks`. Samuti `mail`, millele järgneb teine sõna, nagu nimes `mail-sender`. Sõna osa ei loe: `micronaut` jääb tööle.

Teenust, mida ära ei tunta, kinni ei peeta, isegi kui see saadab ise e-kirju. Selle määramiseks anna sellele silt `rediacc.park`. Vastupidisel juhul vajab teenus, millel on ainult taustateenuse nimi, näiteks sõnumivahendaja nimega `queue`, käivitumiseks silti `rediacc.park: none`.

`rdc repo policy set orders:test --workers run` lubab neil selles ühes hargnemises alates selle järgmisest käivitusest töötada ja `--workers held` peab need jälle kinni. Hargnemise võrk jääb selliseks, nagu poliitika ütleb, seega `registry` all töötav meiliteenus ei pääse endiselt ühegi meiliserverini. Käsu `run` saab anda ainult inimene terminalis. Käsk keeldub AI agendist, skriptist ja lipust `--yes`.

Kubernetese klastris paneb järgmine käivitus uuesti tööle need CronJobid ja taustateenused, mille Rediacc oli peatanud. Kellegi teise peatatud CronJob jääb peatatuks ja käsk nimetab selle. Hargnemise võrgupoliitika ei hõlma klastrit: `--egress` ei mõjuta selle pode.

| Mis hargnemisega juhtub | Selle võrgupoliitika ja taustateenused |
|---|---|
| Sellest tehakse uus hargnemine või see saadetakse pushiga teise masinasse | Uus koopia alustab väärtustega `registry` ja `held` |
| Liigutatakse käsuga `rdc repo migrate` | Mõlemad lähevad kaasa. Kui liigutamist ei käsi inimene, jäävad taustateenused kinni peetuks ja avatud võrk ei tule kaasa. Kui inimene on seadnud ühe neist kummaski kahest masinast, kehtib kitsam säte |
| Edendatakse | Rakendus on originaal ja käitab oma taustateenuseid. Selle vanadest andmetest saab hargnemine väärtustega `registry` ja `held` |

## Vanema versiooniga tehtud hargnemised

Vanema versiooniga tehtud hargnemisel pole veel poliitikat ja keegi võib sellega iga päev töötada. Kui masinat uuendatakse, vaadatakse iga hargnemine üks kord üle:

| Hargnemine sel hetkel | Mis juhtub |
|---|---|
| See töötab | See jääb selliseks, nagu on: avatuks, koos oma taustateenustega |
| Krahh või taaskäivitus peatas selle ja sellel on automaatkäivitus | Sama |
| See on maas | See saab järgmisel käivitusel `registry` ja `held`, ja see käivitus ütleb, et see oli varem avatud |
| See on maas ja selle enda litsents või selle kirje masinas ütleb, et see on rakendus | Mitte midagi, välja arvatud juhul, kui selle tõmmis näitab, et see kopeeriti rakendusest. `rdc` nimetab selle ja küsib selle järgmisel käivitamisel terminalis |

Taaskäivituv masin ei vaata midagi üle. Iseenesest käivituv hargnemine töötab nagu varem, kuni `rdc` töötab selle masinaga uuesti.

Kuni inimene pole sellise hargnemise kohta otsust teinud, nimetavad `rdc machine status` ja `rdc repo list` seda. Otsusta selle üle üks kord:

- `rdc repo policy set orders:test --egress open --workers run` jätab selle avatuks.
- `rdc repo policy set orders:test --egress registry --workers held` sulgeb selle.

## Hargnemine või taastatud rakendus

Käsuga `rdc repo fork` tehtud hoidla kohta on teada, et see on hargnemine. Varukoopia näeb välja ühesugune, saab sellest koopia või rakendus ise. Koopia alustab piiratuna nagu hargnemine ja hargnemise varukoopiast saab alati koopia. Rakenduse varukoopia puhul vaatab `rdc backup restore` kõigepealt, kas rakendus on ikka oma masinas:

| Rakendus on | Terminalis | Skriptis |
|---|---|---|
| Ikka oma masinas | Küsitakse. Enter tähendab koopiat | Koopia, et miski ei saadaks oma e-kirju kaks korda |
| Sealt kadunud | Küsitakse. Enter tähendab rakendust ennast | Rakendus ise |
| Masinas, mis ei vasta | Küsitakse. Enter tähendab rakendust ennast | Rakendus ise, koos hoiatusega |

`--lineage fork` või `--lineage original` määrab selle ette ära. Kui masin ei vasta, küsib veebikonsool seda valikut ja AI agendist keeldutakse. AI agent saab öelda ainult `fork`. Rakendus ise käivitub avatud võrgu ja kõigi oma taustateenustega.

Hoidla, mis varem taastati või üles laaditi olemasoleva rakenduse silti, näiteks `orders:old`, võib olla kumbki. Kuni keegi ütleb, mis see on, säilitab see oma võrgu ja taustateenused ning iga käivitus prindib hoiatuse. Ütle see üks kord:

- `rdc repo policy set orders:old --lineage original` päris rakenduse jaoks.
- `rdc repo policy set orders:old --lineage fork` koopia jaoks.

Seda saab öelda ainult inimene terminalis. Käsk keeldub AI agendist, skriptist ja lipust `--yes` ning ei muuda siis midagi. Koopiaks nimetamine lubab ka AI agentidel seda muuta või kustutada nagu iga teist hargnemist, seega küsib käsk enne, kui seda teeb.

Enne seda saab inimene piirata ka selle võrku lipuga `--egress`. Hargnemisele seatu jääb kehtima, kui masin kaotab selle kohta käiva kirje: hargnemine, mis pidas oma taustateenused kinni, peab neid edasi kinni.

`rdc machine status <machine>` näitab iga hargnemise poliitikat, seda, kas selle taustateenused töötavad, ning kes ja millal nii ütles. See nimetab iga hoidla, mis ootab veel vastust. Need reeglid kehtivad selle kohta, mida antakse käsuna `rdc` kaudu. Kes on masinas root, seda need ei seo, seega kuulub root-ligipääs ainult inimestele, kes tohivad selle üle otsustada.

## Seotud

- [Repositooriumid](/et/docs/repositories)
- [Salvestus ja suuruse määramine](/et/docs/repositories-storage)
- [Teenused](/et/docs/services)
