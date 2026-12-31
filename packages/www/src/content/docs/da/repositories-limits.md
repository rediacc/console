---
title: "Ressourcegrænser for repositories"
description: "Sæt loft over et repositorys hukommelse, CPU, disk-I/O og antal processer, og giv det et RAM-volumen."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: da
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Ressourcegrænser for repositories

Et repository har som standard ingen grænse for hukommelse, CPU eller I/O, så ét travlt repository kan tage ressourcer fra værten og fra alle andre repositories på den. En grænse lægger loft over repositoryet som helhed: dets containere, `up()` og `down()` i dets Rediaccfile og dets RAM-volumen.

## Sæt grænser

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Betydning |
|---|---|
| `--memory-max` | Loft for hukommelse (`10G`). Når loftet nås, afsluttes en af repositoryets containere på grund af hukommelsesmangel (OOM), og intet uden for repositoryet rammes |
| `--memory-high` | Drosselgrænse under loftet. Over den frigøres hukommelse mere aggressivt |
| `--cpu-max` | Loft for CPU i kerner (`4`, `2.5`) eller i procent (`250%`) |
| `--io-max` | Loft for disken: et vilkårligt udvalg af `rbps=`, `wbps=` (bytes pr. sekund), `riops=`, `wiops=` (operationer pr. sekund) |
| `--pids-max` | Loft for antal processer |
| `--ram-volume` | RAM-volumenets størrelse (se nedenfor) |
| `--clear-limits` | Fjern alle grænser og RAM-volumenet |
| `--force` | Tillad et hukommelsesloft under repositoryets aktuelle forbrug |

- Værdien `max` fjerner en enkelt grænse, for eksempel `--memory-max max` eller `--io-max wbps=max`.
- En ændring gælder for det kørende repository uden genstart.
- Når loftet nås, afsluttes kun den container, der har den største proces. De andre containere og alle andre repositories kører videre.
- `rdc machine status` viser hukommelsesforbruget i forhold til loftet, OOM-afslutninger og RAM-volumenet og nævner hvert repository uden et hukommelsesloft.

## Hvem der kan ændre grænser

Repositoryets containere, Rediaccfile og terminalsessioner kan hverken læse eller ændre dets grænser. En AI-agent, der ændrer grænserne for et grand-repository, skal have `REDIACC_ALLOW_GRAND_REPO`, ligesom ved en tilladelse til en sti. En fork kræver intet.

En fork arver det overordnede repositorys grænser og RAM-volumen, så en fork af et repository med loft kører aldrig uden loft.

## RAM-volumen

`--ram-volume 8G` giver repositoryet en RAM-disk i `.ram` i dets monteringsmappe. Containere binder en sti inde i den ligesom enhver sti i repositoryet, for eksempel `./.ram/data:/var/lib/data`.

Dets hukommelsessider tæller med i hukommelsesloftet, så loftet skal være mindst 1 GB over volumenets størrelse. `--memory-max 10G --ram-volume 8G` accepteres, og `--memory-max 8G --ram-volume 8G` afvises.

| Hændelse | Hvad der går tabt |
|---|---|
| `repo down --unmount`, planlagt genstart | Alt det, `down()` ikke gemmer |
| Nedbrud, strømsvigt, uplanlagt genstart | Alt siden den seneste `down()` |
| Sikkerhedskopi eller fork | Volumenet er ikke en del af imaget. En forks `up()` gendanner fra det overordnede repositorys seneste gemte data |

Mens volumenet er monteret, får `up()` og `down()` `REDIACC_RAM_DIR`. Mønsteret er dette: i `up()` gendanner du gemte data til `$REDIACC_RAM_DIR`, kun når `$REDIACC_RAM_DIR/.restored` mangler, og opretter derefter den markør. I `down()` stopper du tjenesterne og kopierer derefter dataene ud til en gemmemappe i repositoryet.

## Udgående trafik fra forks

`--egress <policy>` bestemmer, hvad en fork må nå på netværket: `none`, `registry`, `open` eller en kommasepareret liste over værter. En forks images hentes af dens egen Docker-daemon, fra kendte containerregistre, under alle politikker undtagen `none`. `--egress-shells bound|exempt` vælger, om terminal- og VS Code-shells skal følge den politik.

En fork, som ingen har givet en politik, har `registry`: selve forken når intet udenfor, og kun dens Docker-daemon henter images. Vil du lade forken kalde ud, så nævn de adresser, den har brug for: `rdc repo policy set orders:test --egress api.example.com`. Et program i forken, der selv spørger et register, skal også have det registers vært stående der. En fork kan stadig slå navne op via navneserverne på sin maskine, og den kan læse maskinens måleværdier med et token. `--egress none` sætter også en stopper for navneopslag.

En fork indeholder appens rigtige data og adgangskoder, så det betyder noget, hvem der må åbne dens netværk:

| Hvad | Et menneske ved en terminal | En AI-agent, et script |
|---|---|---|
| Enkelte navne og enkelte adresser til containerne | Ja | Ja, op til 16, medmindre et menneske har sat `none` |
| Hele internettet (`open`) eller et område som `10.0.0.0/8` | Ja | Nej |
| Internettet til dens egen terminal (`--egress-shells exempt`) | Ja | Ja |
| Lade mailtjenester, planlagte job og workers køre (`--workers run`) | Ja | Nej |
| Lukke netværket, holde workers tilbage | Ja | Ja |

En agent kan også nævne adressen på en rigtig mailtjeneste. `rdc repo policy get orders:test` og `rdc machine status <machine>` viser, hvem der har nævnt hvilken adresse, og hvornår.

Et navn skal være navnet på én vært: `com`, `github.io` eller `127.1` afvises for en agent. Et navn, en agent har angivet, åbner højst 32 offentlige adresser og slås op igen med få minutters mellemrum. Politikken virker på adresser. Et navn bag en fælles frontend, for eksempel et CDN, åbner også de andre websteder dér.

En fork når heller ikke resten af sin egen maskine: ikke et andet repository, ikke routeren, ikke en mailserver på værten. En app, der kalder sit eget offentlige navn, for eksempel en loginside på `auth-test.example.com`, skal have det navn i politikken. Fører navnet til denne maskine, og har en agent angivet det, åbnes kun port 80 og 443. En maskine bag sin egen router (NAT) kender ikke sin offentlige adresse, så dér åbnes alle porte på den adresse. Forken kan da bruge alt, hvad en hvilken som helst app på denne maskine tilbyder offentligheden på nettet, også den rigtige app.

Politikken dækker containerne. Forkens terminal har sin egen indstilling: `--egress-shells bound`, som er standard, holder den under samme politik. Lad den blive stående, når en AI-agent arbejder i forken.

En container i en fork bruger `--network host` eller `none`. Andre Docker-netværk afvises, så længe dens netværk er begrænset.

## Workers i en fork

En fork holder de tjenester tilbage, der sender mail, kører planlagte job eller arbejder sig gennem en kø. `renet compose up` udelader dem, og Docker afviser enhver anden start af en af dem. Har en `up()` brug for en af dem, for eksempel med `renet compose exec worker`, fejler den og nævner tjenesten. En selvstændig kommando kører stadig i en workers image, for eksempel en migrering: `renet compose run worker bin/migrate`. En tjeneste genkendes på to måder:

- Den har labelen `rediacc.park`.
- Dens navn indeholder et af disse som helt ord: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Flertal eller et tal efter ordet tæller også, som i `mail-worker-2` eller `webhooks`. Det gør `mail` efterfulgt af et andet ord også, som i `mail-sender`. En del af et ord tæller ikke: `micronaut` bliver ved med at køre.

En tjeneste, der ikke genkendes, holdes ikke tilbage, selv om den sender mail af sig selv. Giv den labelen `rediacc.park` for at udpege den. Omvendt skal en tjeneste, der kun har navn som en worker, for eksempel en message broker ved navn `queue`, have labelen `rediacc.park: none` for at starte.

`rdc repo policy set orders:test --workers run` lader dem køre i netop den fork fra dens næste start, og `--workers held` holder dem tilbage igen. Netværket forbliver, som politikken siger, så en mailtjeneste, der kører under `registry`, når stadig ingen mailserver. Kun et menneske ved en terminal kan beordre `run`. Kommandoen afviser en AI-agent, et script og `--yes`.

På en Kubernetes-klynge genoptager den næste start de CronJobs og workers, som Rediacc havde stoppet. Et CronJob, som en anden har suspenderet, forbliver suspenderet, og kommandoen nævner det. En forks netværkspolitik dækker ikke en klynge: `--egress` har ingen virkning på dens pods.

| Hvad der sker med forken | Dens netværkspolitik og dens workers |
|---|---|
| Forket igen eller pushet til en anden maskine | Den nye kopi starter med `registry` og `held` |
| Flyttet med `rdc repo migrate` | Begge dele følger med. Når intet menneske beordrer flytningen, bliver workers holdt tilbage, og et åbent netværk følger ikke med. Har et menneske sat en af dem på hver af de to maskiner, gælder den snævreste indstilling |
| Forfremmet | Appen er en original og kører sine workers. Dens gamle data bliver en fork med `registry` og `held` |

## Forks oprettet med en ældre version

En fork, der er oprettet med en ældre version, har endnu ingen politik, og nogen arbejder måske med den hver dag. Når en maskine opdateres, ses der én gang på hver fork:

| Forken på det tidspunkt | Hvad der sker |
|---|---|
| Den kører | Den forbliver, som den er: åben, med sine workers |
| Et nedbrud eller en genstart stoppede den, og den har autostart | Det samme |
| Den er nede | Den får `registry` og `held` ved næste start, som fortæller, at den var åben før |
| Den er nede, og dens egen licens eller registreringen af den på maskinen siger, at den er en app | Intet, medmindre dens image viser, at den er kopieret fra appen. `rdc` nævner den og spørger ved dens næste start i en terminal |

En maskine, der genstarter, ser ikke på noget. En fork, der starter af sig selv, kører som før, indtil `rdc` arbejder med den maskine igen.

Indtil et menneske har afgjort sagen om sådan en fork, nævner `rdc machine status` og `rdc repo list` den. Afgør det én gang:

- `rdc repo policy set orders:test --egress open --workers run` holder den åben.
- `rdc repo policy set orders:test --egress registry --workers held` lukker den af.

## Fork eller gendannet app

Et repository, der er oprettet med `rdc repo fork`, vides at være en fork. En sikkerhedskopi ser ens ud, uanset om den bliver til en kopi eller til selve appen. En kopi starter begrænset, ligesom en fork, og sikkerhedskopien af en fork bliver altid til en kopi. For sikkerhedskopien af en app ser `rdc backup restore` først efter, om appen stadig er på sin maskine:

| Appen er | I en terminal | I et script |
|---|---|---|
| Stadig på sin maskine | Du bliver spurgt. Enter betyder en kopi | En kopi, så intet sender sine mails to gange |
| Væk fra den | Du bliver spurgt. Enter betyder selve appen | Selve appen |
| På en maskine, der ikke svarer | Du bliver spurgt. Enter betyder selve appen | Selve appen, med en advarsel |

`--lineage fork` eller `--lineage original` siger det på forhånd. Når maskinen ikke svarer, beder webkonsollen om det valg, og en AI-agent afvises. En AI-agent kan kun sige `fork`. Selve appen starter med åbent netværk og med alle sine workers.

Et repository, der tidligere er gendannet eller uploadet til et tag på en eksisterende app, for eksempel `orders:old`, kan være begge dele. Indtil nogen siger, hvad det er, beholder det sit netværk og sine workers, og hver start udskriver en advarsel. Sig det én gang:

- `rdc repo policy set orders:old --lineage original` for en rigtig app.
- `rdc repo policy set orders:old --lineage fork` for en kopi.

Kun et menneske ved en terminal kan sige det. Kommandoen afviser en AI-agent, et script og `--yes` og ændrer i så fald intet. Kaldes det en kopi, kan AI-agenter også ændre eller slette det som enhver anden fork, så kommandoen spørger, før den gør det.

Inden da kan et menneske også begrænse dets netværk med `--egress`. Det, der er sat for en fork, gælder fortsat, når en maskine mister sin registrering af det: en fork, der holdt sine workers tilbage, bliver ved med at holde dem tilbage.

`rdc machine status <machine>` viser hver forks politik, om dens workers kører, og hvem der har sagt det og hvornår. Den nævner hvert repository, der stadig venter på et svar. Disse regler gælder for det, der beordres gennem `rdc`. Den, der er root på maskinen, er ikke bundet af dem, så root-adgang bør kun gives til personer, der må afgøre dette.

## Relateret

- [Repositories](/da/docs/repositories)
- [Lagerplads og størrelse](/da/docs/repositories-storage)
- [Tjenester](/da/docs/services)
