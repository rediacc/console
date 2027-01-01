---
title: "Ograničenja resursa repozitorija"
description: "Ograničite memoriju, CPU, disk I/O i broj procesa repozitorija te mu dodijelite RAM volumen."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: hr
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Ograničenja resursa repozitorija

Repozitorij prema zadanim postavkama nema ograničenje memorije, CPU-a ni I/O-a, pa jedan opterećen repozitorij može oduzeti resurse domaćinu i svim drugim repozitorijima na njemu. Ograničenje se odnosi na repozitorij u cjelini: njegove spremnike, funkcije `up()` i `down()` iz njegove datoteke Rediaccfile i njegov RAM volumen.

## Postavljanje ograničenja

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Zastavica | Značenje |
|---|---|
| `--memory-max` | Gornja granica memorije (`10G`). Na granici se jedan od spremnika repozitorija prekida zbog nedostatka memorije (OOM), a ništa izvan repozitorija |
| `--memory-high` | Prag usporavanja ispod gornje granice, iznad kojega se memorija oslobađa agresivnije |
| `--cpu-max` | Gornja granica CPU-a u jezgrama (`4`, `2.5`) ili kao postotak (`250%`) |
| `--io-max` | Ograničenje diska: bilo koji podskup od `rbps=`, `wbps=` (bajtovi u sekundi), `riops=`, `wiops=` (operacije u sekundi) |
| `--pids-max` | Gornja granica broja procesa |
| `--ram-volume` | Veličina RAM volumena (pogledajte u nastavku) |
| `--clear-limits` | Uklanja sva ograničenja i RAM volumen |
| `--force` | Dopušta granicu memorije manju od trenutačne potrošnje repozitorija |

- Vrijednost `max` uklanja jedno ograničenje, primjerice `--memory-max max` ili `--io-max wbps=max`.
- Izmjena se primjenjuje na pokrenuti repozitorij bez ponovnog pokretanja.
- Kad se granica dosegne, prekida se samo spremnik s najvećim procesom. Ostali spremnici i svi drugi repozitoriji nastavljaju raditi.
- `rdc machine status` prikazuje potrošnju memorije u odnosu na granicu, prekide zbog nedostatka memorije i RAM volumen te navodi svaki repozitorij bez ograničenja memorije.

## Tko može mijenjati ograničenja

Spremnici repozitorija, datoteka Rediaccfile i terminalske sesije ne mogu ni čitati ni mijenjati njegova ograničenja. AI agentu koji mijenja ograničenja grand repozitorija potrebna je varijabla `REDIACC_ALLOW_GRAND_REPO`, kao i za dodjelu putanje. Za fork ne treba ništa.

Fork nasljeđuje ograničenja i RAM volumen svog izvornika, pa fork ograničenog repozitorija nikad ne radi bez ograničenja.

## RAM volumen

`--ram-volume 8G` daje repozitoriju RAM disk na `.ram` unutar njegove točke montiranja. Spremnici povezuju putanju unutar njega kao i svaku putanju repozitorija, primjerice `./.ram/data:/var/lib/data`.

Memorija koju volumen zauzme ulazi u granicu memorije, pa granica mora biti najmanje 1 GB veća od veličine volumena. `--memory-max 10G --ram-volume 8G` se prihvaća, a `--memory-max 8G --ram-volume 8G` se odbija.

| Događaj | Što se gubi |
|---|---|
| `repo down --unmount`, planirano ponovno pokretanje | Sve što `down()` ne spremi |
| Pad sustava, nestanak struje, neplanirano ponovno pokretanje | Sve od posljednjeg izvršavanja funkcije `down()` |
| Sigurnosna kopija ili fork | Volumen nije dio slike. Funkcija `up()` forka obnavlja iz posljednjeg spremanja izvornika |

Dok je volumen montiran, `up()` i `down()` dobivaju `REDIACC_RAM_DIR`. Obrazac: u `up()` obnovite spremljene podatke u `$REDIACC_RAM_DIR` samo kad `$REDIACC_RAM_DIR/.restored` ne postoji, a zatim stvorite tu oznaku. U `down()` zaustavite usluge, a zatim kopirajte podatke u direktorij za spremanje u repozitoriju.

## Odlazni promet forka

`--egress <policy>` određuje što fork smije dosegnuti na mreži: `none`, `registry`, `open` ili popis domaćina odvojenih zarezima. Slike forka preuzima njegov vlastiti Docker daemon, iz poznatih registara spremnika, uz svako pravilo osim `none`. `--egress-shells bound|exempt` određuje slijede li terminalske i VS Code ljuske to pravilo.

Fork kojem nitko nije zadao pravilo ima `registry`: sam fork ne doseže ništa izvana, a slike preuzima samo njegov Docker daemon. Da biste forku dopustili veze prema van, navedite adrese koje mu trebaju: `rdc repo policy set orders:test --egress api.example.com`. Ako program u forku sam kontaktira neki registar, i host tog registra mora biti ondje naveden. Fork i dalje može razrješavati imena preko poslužitelja imena svojeg stroja i s tokenom može čitati metrike stroja. `--egress none` prekida i razrješavanje imena.

Fork sadrži stvarne podatke i lozinke aplikacije, pa je važno tko mu smije otvoriti mrežu:

| Što | Osoba za terminalom | AI agent, skripta |
|---|---|---|
| Pojedinačni nazivi i pojedinačne adrese za spremnike | Da | Da, do 16, osim ako je osoba postavila `none` |
| Cijeli internet (`open`) ili raspon poput `10.0.0.0/8` | Da | Ne |
| Internet za njegov vlastiti terminal (`--egress-shells exempt`) | Da | Da |
| Dopustiti rad usluga za slanje pošte, rasporeda i workera (`--workers run`) | Da | Ne |
| Zatvoriti mrežu, zadržati workere | Da | Da |

Agent može navesti i adresu stvarne usluge e-pošte. `rdc repo policy get orders:test` i `rdc machine status <machine>` prikazuju tko je i kada naveo koju adresu.

Naziv mora biti naziv jednog domaćina: `com`, `github.io` ili `127.1` agentu se odbijaju. Naziv koji je naveo agent otvara najviše 32 javne adrese i ponovno se razrješava svakih nekoliko minuta. Pravilo djeluje prema adresi. Naziv iza zajedničkog prednjeg poslužitelja, primjerice CDN-a, otvara i druge stranice na njemu.

Fork ne dopire ni do ostatka vlastitog stroja: ni do drugog repozitorija, ni do usmjerivača, ni do poslužitelja e-pošte na domaćinu. Aplikaciji koja poziva vlastiti javni naziv, primjerice stranicu za prijavu na `auth-test.example.com`, taj je naziv potreban u pravilu. Ako naziv vodi na ovaj stroj i naveo ga je agent, otvaraju se samo portovi 80 i 443. Stroj iza vlastitog usmjerivača (NAT) ne zna svoju javnu adresu, pa se ondje otvara svaki port te adrese. Fork tada može koristiti sve što bilo koja aplikacija na ovom stroju nudi javnosti na webu, uključujući pravu aplikaciju.

Pravilo obuhvaća spremnike. Terminal forka ima vlastitu postavku: `--egress-shells bound`, što je zadana vrijednost, drži ga pod istim pravilom. Ostavite tako kad u forku radi AI agent.

Spremnik u forku koristi `--network host` ili `none`. Druge Docker mreže odbijaju se dok je mreža forka ograničena.

## Workeri u forku

Fork zadržava usluge koje šalju poštu, izvršavaju rasporede ili obrađuju red čekanja. `renet compose up` ih izostavlja, a Docker odbija svako drugo pokretanje takve usluge. Ako nekom `up()` treba jedna od njih, primjerice uz `renet compose exec worker`, on ne uspijeva i imenuje uslugu. Vlastita zasebna naredba ipak se izvršava u slici workera, primjerice migracija: `renet compose run worker bin/migrate`. Usluga se prepoznaje na dva načina:

- Ima oznaku `rediacc.park`.
- Njezin naziv sadrži kao cijelu riječ jedno od ovoga: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Računa se i množina ili broj iza riječi, kao u `mail-worker-2` ili `webhooks`. Isto vrijedi za `mail` iza kojeg slijedi druga riječ, kao u `mail-sender`. Dio riječi ne računa se: `micronaut` nastavlja raditi.

Usluga koja nije prepoznata ne zadržava se, čak ni kad sama šalje poštu. Dajte joj oznaku `rediacc.park` da biste je označili. Obrnuto, usluga koja od workera ima samo naziv, primjerice posrednik poruka nazvan `queue`, treba oznaku `rediacc.park: none` da bi se pokrenula.

`rdc repo policy set orders:test --workers run` dopušta im rad u tom jednom forku od njegova sljedećeg pokretanja, a `--workers held` ponovno ih zadržava. Njegova mreža ostaje kakvu određuje njegovo pravilo, pa usluga za slanje pošte koja radi uz `registry` i dalje ne dopire ni do jednog poslužitelja e-pošte. Samo osoba za terminalom može narediti `run`. Naredba odbija AI agenta, skriptu i `--yes`.

Na Kubernetes klasteru sljedeće pokretanje ponovno aktivira CronJobs i workere koje je Rediacc bio zaustavio. CronJob koji je suspendirao netko drugi ostaje suspendiran, a naredba ga imenuje. Mrežno pravilo forka ne obuhvaća klaster: `--egress` nema učinka na njegove podove.

| Što se događa s forkom | Njegovo mrežno pravilo i njegovi workeri |
|---|---|
| Ponovno forkan ili poslan pushem na drugi stroj | Nova kopija počinje s `registry` i `held` |
| Premješten naredbom `rdc repo migrate` | Oboje ide s njim. Kad premještanje ne naredi osoba, workeri ostaju zadržani, a otvorena mreža ne prelazi s njim. Ako je osoba na svakom od dva stroja postavila jednu od te dvije postavke, vrijedi uža postavka |
| Promaknut | Aplikacija je izvornik i izvršava svoje workere. Njezini stari podaci postaju fork s `registry` i `held` |

## Forkovi napravljeni starijom verzijom

Fork napravljen starijom verzijom još nema pravilo, a netko možda s njim radi svaki dan. Kad se stroj ažurira, svaki se fork pregleda jednom:

| Fork u tom trenutku | Što se događa |
|---|---|
| Radi | Ostaje kakav jest: otvoren, sa svojim workerima |
| Zaustavio ga je pad sustava ili ponovno pokretanje, a ima automatsko pokretanje | Isto |
| Ne radi | Pri sljedećem pokretanju dobiva `registry` i `held`, a pokretanje javlja da je prije bio otvoren |
| Ne radi, a njegova vlastita licenca ili njegov zapis na stroju kaže da je aplikacija | Ništa, osim ako njegova slika pokazuje da je kopiran iz aplikacije. `rdc` ga imenuje i pita pri njegovu sljedećem pokretanju u terminalu |

Stroj koji se ponovno pokreće ne pregledava ništa. Fork koji se pokreće sam radi kao dosad dok `rdc` ponovno ne bude radio s tim strojem.

Dok osoba ne odluči o takvom forku, `rdc machine status` i `rdc repo list` ga imenuju. Odlučite o njemu jednom:

- `rdc repo policy set orders:test --egress open --workers run` ostavlja ga otvorenim.
- `rdc repo policy set orders:test --egress registry --workers held` pečati ga.

## Fork ili obnovljena aplikacija

Za repozitorij napravljen naredbom `rdc repo fork` zna se da je fork. Sigurnosna kopija izgleda jednako bez obzira na to postaje li kopija ili sama aplikacija. Kopija počinje ograničena, kao fork, a sigurnosna kopija forka uvijek postaje kopija. Kod sigurnosne kopije aplikacije `rdc backup restore` najprije provjerava je li aplikacija još na svojem stroju:

| Aplikacija je | U terminalu | U skripti |
|---|---|---|
| Još na svojem stroju | Pita se. Enter znači kopiju | Kopija, kako ništa ne bi dvaput slalo svoju poštu |
| Nestala s njega | Pita se. Enter znači samu aplikaciju | Sama aplikacija |
| Na stroju koji ne odgovara | Pita se. Enter znači samu aplikaciju | Sama aplikacija, uz upozorenje |

`--lineage fork` ili `--lineage original` to kaže unaprijed. Kad stroj ne odgovara, web-konzola traži taj odabir, a AI agent se odbija. AI agent može reći samo `fork`. Sama aplikacija pokreće se s otvorenom mrežom i sa svim svojim workerima.

Repozitorij koji je ranije obnovljen ili prenesen u oznaku postojeće aplikacije, primjerice `orders:old`, može biti jedno ili drugo. Dok netko ne kaže što je, zadržava svoju mrežu i svoje workere, a svako pokretanje ispisuje upozorenje. Recite to jednom:

- `rdc repo policy set orders:old --lineage original` za pravu aplikaciju.
- `rdc repo policy set orders:old --lineage fork` za kopiju.

To može reći samo osoba za terminalom. Naredba odbija AI agenta, skriptu i `--yes` i tada ništa ne mijenja. Ako ga proglasite kopijom, i AI agenti mogu ga mijenjati ili brisati kao svaki drugi fork, pa naredba pita prije nego što to učini.

Prije toga osoba može i ograničiti njegovu mrežu pomoću `--egress`. Ono što je postavljeno za fork ostaje na snazi kad stroj izgubi svoj zapis o tome: fork koji je zadržavao svoje workere nastavlja ih zadržavati.

`rdc machine status <machine>` prikazuje pravilo svakog forka, rade li njegovi workeri te tko je i kada to odredio. Imenuje svaki repozitorij koji još čeka odgovor. Ova pravila vrijede za ono što se naređuje putem `rdc`. Tko je na stroju root, nije njima vezan, stoga root pristup trebaju imati samo osobe koje smiju o tome odlučivati.

## Povezano

- [Repozitoriji](/hr/docs/repositories)
- [Pohrana i veličina repozitorija](/hr/docs/repositories-storage)
- [Usluge](/hr/docs/services)
