---
title: "Omejitve virov repozitorija"
description: "Omejite pomnilnik, CPU, V/I diska in število procesov repozitorija ter mu dodajte nosilec v RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: sl
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Omejitve virov repozitorija

Repozitorij privzeto nima omejitve pomnilnika, CPU ali V/I, zato lahko en obremenjen repozitorij jemlje vire gostitelju in vsem drugim repozitorijem na njem. Omejitev velja za repozitorij kot celoto: za njegove vsebnike, `up()` in `down()` iz datoteke Rediaccfile ter za njegov nosilec v RAM.

## Nastavitev omejitev

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Zastavica | Pomen |
|---|---|
| `--memory-max` | Zgornja meja pomnilnika (`10G`). Ko je dosežena, sistem zaradi pomanjkanja pomnilnika (OOM) prisilno ustavi enega od vsebnikov repozitorija, zunaj repozitorija pa ničesar |
| `--memory-high` | Prag omejevanja pod zgornjo mejo, nad katerim se pomnilnik močneje sprošča |
| `--cpu-max` | Zgornja meja CPU v jedrih (`4`, `2.5`) ali v odstotkih (`250%`) |
| `--io-max` | Zgornja meja diska: poljubna kombinacija `rbps=`, `wbps=` (bajti na sekundo), `riops=`, `wiops=` (operacije na sekundo) |
| `--pids-max` | Zgornja meja procesov |
| `--ram-volume` | Velikost nosilca v RAM (glejte spodaj) |
| `--clear-limits` | Odstrani vse omejitve in nosilec v RAM |
| `--force` | Dovoli mejo pomnilnika pod trenutno porabo repozitorija |

- Vrednost `max` odstrani posamezno omejitev, na primer `--memory-max max` ali `--io-max wbps=max`.
- Sprememba velja za delujoči repozitorij brez ponovnega zagona.
- Ko je meja dosežena, se prisilno ustavi samo vsebnik z največjim procesom. Drugi vsebniki in vsi drugi repozitoriji delujejo naprej.
- `rdc machine status` prikaže porabo pomnilnika glede na mejo, prisilne ustavitve zaradi OOM in nosilec v RAM ter navede vsak repozitorij brez meje pomnilnika.

## Kdo lahko spreminja omejitve

Vsebniki repozitorija, datoteka Rediaccfile in terminalske seje ne morejo ne brati ne spreminjati njegovih omejitev. Agent UI, ki spreminja omejitve glavnega repozitorija, potrebuje `REDIACC_ALLOW_GRAND_REPO`, tako kot pri dovoljenju za pot. Pri forku ni potrebno nič.

Fork podeduje omejitve in nosilec v RAM svojega izvirnika, zato fork omejenega repozitorija nikoli ne teče brez omejitev.

## Nosilec v RAM

`--ram-volume 8G` da repozitoriju disk v RAM na poti `.ram` znotraj njegovega priklopa. Vsebniki pot v njem priklopijo kot katero koli pot repozitorija, na primer `./.ram/data:/var/lib/data`.

Njegove strani se štejejo v mejo pomnilnika, zato mora meja ostati vsaj 1 GB nad velikostjo nosilca. `--memory-max 10G --ram-volume 8G` je sprejeto, `--memory-max 8G --ram-volume 8G` pa zavrnjeno.

| Dogodek | Kaj se izgubi |
|---|---|
| `repo down --unmount`, načrtovan ponovni zagon | Vse, česar `down()` ne shrani |
| Sesutje, izpad napajanja, nenačrtovan ponovni zagon | Vse od zadnjega `down()` |
| Varnostna kopija ali fork | Nosilec ni del slike. `up()` v forku obnovi podatke, ki jih je izvirnik nazadnje shranil |

Dokler je nosilec priklopljen, `up()` in `down()` prejmeta `REDIACC_RAM_DIR`. Vzorec: v `up()` shranjene podatke obnovite v `$REDIACC_RAM_DIR` samo, kadar `$REDIACC_RAM_DIR/.restored` manjka, nato ta označevalec ustvarite. V `down()` ustavite storitve, nato podatke iz nosilca kopirajte v mapo za shranjene podatke v repozitoriju.

## Odhodni promet forka

`--egress <policy>` določa, kaj sme fork doseči v omrežju: `none`, `registry`, `open` ali z vejicami ločen seznam gostiteljev. Slike forka prenaša njegov lastni demon Docker iz znanih registrov vsebnikov pri vsakem pravilniku razen `none`. `--egress-shells bound|exempt` izbere, ali lupine terminala in VS Code sledijo temu pravilniku.

Fork, ki mu nihče ni določil pravilnika, ima `registry`: fork sam ne doseže ničesar zunaj in samo njegov demon Docker prenaša slike. Če naj se fork povezuje navzven, navedite naslove, ki jih potrebuje: `rdc repo policy set orders:test --egress api.example.com`. Program v forku, ki sam poizveduje v registru, potrebuje tam tudi gostitelja tega registra. Fork lahko še vedno razrešuje imena prek imenskih strežnikov svojega stroja in z žetonom lahko bere metrike stroja. `--egress none` konča tudi razreševanje imen.

Fork hrani prave podatke in gesla aplikacije, zato je pomembno, kdo sme odpreti njegovo omrežje:

| Kaj | Oseba pri terminalu | Agent UI, skript |
|---|---|---|
| Posamezna imena in posamezni naslovi za vsebnike | Da | Da, do 16, razen če je oseba nastavila `none` |
| Ves internet (`open`) ali obseg, kot je `10.0.0.0/8` | Da | Ne |
| Internet za lasten terminal forka (`--egress-shells exempt`) | Da | Da |
| Dovoliti delovanje poštnim storitvam, urnikom in delavcem (`--workers run`) | Da | Ne |
| Zapreti omrežje, zadržati delavce | Da | Da |

Agent lahko navede tudi naslov prave poštne storitve. `rdc repo policy get orders:test` in `rdc machine status <machine>` pokažeta, kdo je navedel kateri naslov in kdaj.

Ime mora biti ime enega samega gostitelja: agentu so `com`, `github.io` in `127.1` zavrnjeni. Ime, ki ga je navedel agent, odpre največ 32 javnih naslovov in se vsakih nekaj minut znova razreši. Pravilnik deluje po naslovih. Ime za skupnim vstopnim strežnikom, kot je CDN, odpre tudi druga spletna mesta na njem.

Fork ne doseže niti preostanka lastnega stroja: ne drugega repozitorija, ne usmerjevalnika in ne poštnega strežnika gostitelja. Aplikacija, ki kliče svoje javno ime, na primer prijavno stran na `auth-test.example.com`, potrebuje to ime v pravilniku. Če ime vodi na ta stroj in ga je navedel agent, se odpreta samo vrata 80 in 443. Stroj za lastnim usmerjevalnikom (NAT) ne pozna svojega javnega naslova, zato se tam odprejo vsa vrata tega naslova. Fork lahko potem uporablja vse, kar katera koli aplikacija na tem stroju ponuja javnosti na spletu, vključno s pravo aplikacijo.

Pravilnik zajema vsebnike. Terminal forka ima svojo nastavitev: `--egress-shells bound`, ki je privzeta, ga ohrani pod istim pravilnikom. Pustite jo tako, kadar v forku dela agent UI.

Vsebnik v forku uporablja `--network host` ali `none`. Druga omrežja Docker so zavrnjena, dokler je omrežje forka omejeno.

## Delavci v forku

Fork zadrži storitve, ki pošiljajo pošto, izvajajo urnike ali obdelujejo čakalno vrsto. `renet compose up` jih izpusti, Docker pa zavrne tudi vsak drug zagon takšne storitve. Če `up()` katero od njih potrebuje, na primer z `renet compose exec worker`, ne uspe in navede storitev. Lasten ukaz v sliki delavca še vedno deluje, na primer migracija: `renet compose run worker bin/migrate`. Storitev je prepoznana na dva načina:

- Ima oznako `rediacc.park`.
- Njeno ime vsebuje eno od teh kot celo besedo: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Šteje tudi množina ali številka za besedo, kot v `mail-worker-2` ali `webhooks`. Šteje tudi `mail`, ki mu sledi druga beseda, kot v `mail-sender`. Del besede ne šteje: `micronaut` deluje naprej.

Storitev, ki ni prepoznana, ni zadržana, tudi če sama pošilja pošto. Dajte ji oznako `rediacc.park`, da jo označite. Obratno pa storitev, ki ima le ime delavca, na primer posrednik sporočil z imenom `queue`, za zagon potrebuje oznako `rediacc.park: none`.

`rdc repo policy set orders:test --workers run` dovoli, da v tem enem forku delujejo od njegovega naslednjega zagona, `--workers held` pa jih znova zadrži. Njegovo omrežje ostane takšno, kot določa pravilnik, zato poštna storitev, ki teče pod `registry`, še vedno ne doseže nobenega poštnega strežnika. `run` lahko ukaže samo oseba pri terminalu. Ukaz zavrne agenta UI, skript in `--yes`.

V gruči Kubernetes naslednji zagon znova omogoči opravila CronJob in delavce, ki jih je ustavil Rediacc. CronJob, ki ga je začasno ustavil nekdo drug, ostane ustavljen, ukaz pa ga navede. Omrežni pravilnik forka ne zajema gruče: `--egress` na njene pode nima učinka.

| Kaj se zgodi s forkom | Njegov omrežni pravilnik in delavci |
|---|---|
| Znova forkan ali potisnjen na drug stroj | Nova kopija začne z `registry` in `held` |
| Preseljen z `rdc repo migrate` | Oboje gre z njim. Kadar selitve ne ukaže oseba, delavci ostanejo zadržani, odprto omrežje pa se ne prenese. Če je oseba na vsakem od obeh strojev nastavila eno od njiju, velja ožja nastavitev |
| Povišan | Aplikacija je izvirnik in poganja svoje delavce. Njeni stari podatki postanejo fork z `registry` in `held` |

## Forki, narejeni s starejšo različico

Fork, narejen s starejšo različico, še nima pravilnika, in nekdo morda z njim dela vsak dan. Ko se stroj posodobi, se vsak fork pregleda enkrat:

| Fork v tistem trenutku | Kaj se zgodi |
|---|---|
| Deluje | Ostane, kakršen je: odprt, s svojimi delavci |
| Ustavilo ga je sesutje ali ponovni zagon in ima samodejni zagon | Enako |
| Ne deluje | Ob naslednjem zagonu dobi `registry` in `held`, zagon pa pove, da je bil prej odprt |
| Ne deluje in njegova lastna licenca ali njegov zapis na stroju pravi, da je aplikacija | Nič, razen če njegova slika pokaže, da je bil kopiran iz aplikacije. `rdc` ga navede in ob naslednjem zagonu pri terminalu vpraša |

Stroj, ki se znova zažene, ne pregleda ničesar. Fork, ki se zažene sam, deluje kot prej, dokler `rdc` spet ne dela s tem strojem.

Dokler oseba o takšnem forku ne odloči, ga `rdc machine status` in `rdc repo list` navajata. O njem odločite enkrat:

- `rdc repo policy set orders:test --egress open --workers run` ga ohrani odprtega.
- `rdc repo policy set orders:test --egress registry --workers held` ga zapre.

## Fork ali obnovljena aplikacija

Za repozitorij, narejen z `rdc repo fork`, se ve, da je fork. Varnostna kopija pa je videti enako, ne glede na to, ali iz nje nastane kopija ali sama aplikacija. Kopija začne omejena, tako kot fork, in iz varnostne kopije forka vedno nastane kopija. Pri varnostni kopiji aplikacije `rdc backup restore` najprej pogleda, ali je aplikacija še na svojem stroju:

| Aplikacija je | Pri terminalu | V skriptu |
|---|---|---|
| Še na svojem stroju | Vprašanje. Enter pomeni kopijo | Kopija, da nič ne pošlje svoje pošte dvakrat |
| Ni je več na njem | Vprašanje. Enter pomeni samo aplikacijo | Sama aplikacija |
| Na stroju, ki se ne odziva | Vprašanje. Enter pomeni samo aplikacijo | Sama aplikacija, z opozorilom |

To lahko poveste vnaprej z `--lineage fork` ali `--lineage original`. Če se stroj ne odziva, spletna konzola zahteva to izbiro, agent UI pa je zavrnjen. Agent UI lahko reče samo `fork`. Sama aplikacija se zažene z odprtim omrežjem in z vsemi svojimi delavci.

Repozitorij, ki je bil prej obnovljen ali naložen v oznako obstoječe aplikacije, na primer `orders:old`, je lahko eno ali drugo. Dokler nekdo ne pove, kaj je, obdrži svoje omrežje in delavce, vsak zagon pa izpiše opozorilo. Povejte enkrat:

- `rdc repo policy set orders:old --lineage original` za pravo aplikacijo.
- `rdc repo policy set orders:old --lineage fork` za kopijo.

To lahko pove samo oseba pri terminalu. Ukaz zavrne agenta UI, skript in `--yes` ter takrat ničesar ne spremeni. Če ga označite za kopijo, ga lahko agenti UI tudi spreminjajo ali izbrišejo kot vsak drug fork, zato ukaz pred tem vpraša.

Pred tem lahko oseba tudi omeji njegovo omrežje z `--egress`. Kar je bilo nastavljeno za fork, ostane v veljavi tudi, ko stroj izgubi zapis o tem: fork, ki je zadrževal svoje delavce, jih zadržuje še naprej.

`rdc machine status <machine>` pokaže pravilnik vsakega forka, ali njegovi delavci delujejo ter kdo je to določil in kdaj. Navede vsak repozitorij, ki še čaka na odgovor. Ta pravila veljajo za to, kar je ukazano prek `rdc`. Tistega, ki je na stroju root, ne zavezujejo, zato naj ima dostop root samo tisti, ki sme o tem odločati.

## Povezane strani

- [Repozitoriji](/sl/docs/repositories)
- [Shramba in velikost repozitorija](/sl/docs/repositories-storage)
- [Storitve](/sl/docs/services)
