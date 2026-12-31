---
title: "Limity zdrojov repozitára"
description: "Obmedzte pamäť, CPU, diskové I/O a počet procesov repozitára a pridajte mu zväzok v RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: sk
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Limity zdrojov repozitára

Repozitár predvolene nemá žiadny limit pamäte, CPU ani I/O, takže jeden vyťažený repozitár môže uberať zdroje hostiteľovi aj všetkým ostatným repozitárom na ňom. Limit obmedzuje repozitár ako celok: jeho kontajnery, funkcie `up()` a `down()` v súbore Rediaccfile a jeho zväzok v RAM.

## Nastavenie limitov

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Prepínač | Význam |
|---|---|
| `--memory-max` | Strop pamäte (`10G`). Pri dosiahnutí stropu sa jeden z kontajnerov repozitára ukončí pre nedostatok pamäte (OOM) a nič mimo repozitára sa neukončí |
| `--memory-high` | Bod spomaľovania pod stropom, nad ktorým sa pamäť uvoľňuje dôraznejšie |
| `--cpu-max` | Strop CPU v jadrách (`4`, `2.5`) alebo v percentách (`250%`) |
| `--io-max` | Strop pre disk: ľubovoľná podmnožina `rbps=`, `wbps=` (bajty za sekundu), `riops=`, `wiops=` (operácie za sekundu) |
| `--pids-max` | Strop počtu procesov |
| `--ram-volume` | Veľkosť zväzku v RAM (pozrite nižšie) |
| `--clear-limits` | Odstráni všetky limity aj zväzok v RAM |
| `--force` | Povolí strop pamäte pod aktuálnou spotrebou repozitára |

- Hodnota `max` odstráni jeden limit, napríklad `--memory-max max` alebo `--io-max wbps=max`.
- Zmena sa prejaví na bežiacom repozitári bez reštartu.
- Pri dosiahnutí stropu sa ukončí iba kontajner s najväčším procesom. Ostatné kontajnery a všetky ostatné repozitáre bežia ďalej.
- `rdc machine status` zobrazuje využitie pamäte voči stropu, ukončenia pre OOM a zväzok v RAM a menuje každý repozitár bez stropu pamäte.

## Kto môže meniť limity

Kontajnery repozitára, súbor Rediaccfile ani terminálové relácie nemôžu jeho limity čítať ani meniť. AI agent, ktorý mení limity hlavného (grand) repozitára, potrebuje `REDIACC_ALLOW_GRAND_REPO`, rovnako ako pri povolení cesty. Pri forku netreba nič.

Fork dedí limity a zväzok v RAM od rodiča, takže fork obmedzeného repozitára nikdy nebeží bez stropu.

## Zväzok v RAM

`--ram-volume 8G` pridá repozitáru disk v RAM v priečinku `.ram` vnútri jeho bodu pripojenia. Kontajnery pripájajú cestu v ňom rovnako ako ktorúkoľvek inú cestu repozitára, napríklad `./.ram/data:/var/lib/data`.

Jeho stránky sa počítajú do stropu pamäte, preto musí byť strop aspoň o 1 GB väčší ako zväzok. `--memory-max 10G --ram-volume 8G` sa prijme a `--memory-max 8G --ram-volume 8G` sa odmietne.

| Udalosť | Čo sa stratí |
|---|---|
| `repo down --unmount`, plánovaný reštart | Všetko, čo `down()` neuloží |
| Pád, výpadok napájania, neplánovaný reštart | Všetko od posledného `down()` |
| Záloha alebo fork | Zväzok nie je súčasťou obrazu. Funkcia `up()` forku obnovuje z posledného uloženia rodiča |

Kým je zväzok pripojený, `up()` a `down()` dostávajú `REDIACC_RAM_DIR`. Postup: v `up()` obnovte uložené údaje do `$REDIACC_RAM_DIR` iba vtedy, keď chýba `$REDIACC_RAM_DIR/.restored`, a potom túto značku vytvorte. V `down()` zastavte služby a potom skopírujte údaje do priečinka na uloženie v repozitári.

## Odchádzajúca prevádzka forku

`--egress <policy>` určuje, kam sa fork môže v sieti dostať: `none`, `registry`, `open` alebo zoznam hostiteľov oddelených čiarkami. Obrazy forku sťahuje jeho vlastný démon Docker zo známych registrov kontajnerov pri každej politike okrem `none`. `--egress-shells bound|exempt` určuje, či sa touto politikou riadia aj shelly terminálu a VS Code.

Fork, ktorému nikto nenastavil politiku, má `registry`: samotný fork sa nedostane k ničomu vonku a iba jeho démon Docker sťahuje obrazy. Ak chcete forku povoliť spojenie von, vymenujte adresy, ktoré potrebuje: `rdc repo policy set orders:test --egress api.example.com`. Program vo forku, ktorý sa sám obracia na register, potrebuje mať medzi nimi aj hostiteľa tohto registra. Fork aj tak môže prekladať mená hostiteľov cez menné servery svojho stroja a s tokenom môže čítať metriky stroja. `--egress none` ukončí aj preklad mien.

Fork obsahuje skutočné údaje a heslá aplikácie, preto záleží na tom, kto mu smie otvoriť sieť:

| Čo | Človek pri termináli | AI agent, skript |
|---|---|---|
| Jednotlivé mená a jednotlivé adresy pre kontajnery | Áno | Áno, najviac 16, ak človek nenastavil `none` |
| Celý internet (`open`) alebo rozsah, napríklad `10.0.0.0/8` | Áno | Nie |
| Internet pre vlastný terminál forku (`--egress-shells exempt`) | Áno | Áno |
| Povoliť beh mailerov, plánovačov a workerov (`--workers run`) | Áno | Nie |
| Uzavrieť sieť, zadržať workery | Áno | Áno |

Agent môže uviesť aj adresu skutočnej poštovej služby. `rdc repo policy get orders:test` a `rdc machine status <machine>` ukazujú, kto ktorú adresu uviedol a kedy.

Meno musí byť menom jedného hostiteľa: `com`, `github.io` alebo `127.1` sa agentovi odmietnu. Meno, ktoré uviedol agent, otvorí najviac 32 verejných adries a každých niekoľko minút sa vyhľadáva znova. Politika funguje podľa adries. Meno za zdieľaným front endom, napríklad CDN, otvára aj ostatné weby, ktoré tam sú.

Fork sa nedostane ani k zvyšku vlastného stroja: ani k inému repozitáru, ani k routeru, ani k poštovému serveru hostiteľa. Aplikácia, ktorá volá svoje vlastné verejné meno, napríklad prihlasovaciu stránku na `auth-test.example.com`, potrebuje toto meno v politike. Ak meno vedie na tento stroj a uviedol ho agent, otvoria sa iba porty 80 a 443. Stroj za vlastným routerom (NAT) nepozná svoju verejnú adresu, takže tam sa otvoria všetky porty tej adresy. Fork potom môže používať všetko, čo ktorákoľvek aplikácia na tomto stroji ponúka verejnosti na webe, vrátane skutočnej aplikácie.

Politika platí pre kontajnery. Terminál forku má vlastné nastavenie: `--egress-shells bound`, ktoré je predvolené, ho drží pod rovnakou politikou. Nechajte ho tak, keď vo forku pracuje AI agent.

Kontajner vo forku používa `--network host` alebo `none`. Iné siete Docker sa odmietnu, kým je sieť forku obmedzená.

## Workery vo forku

Fork zadržiava služby, ktoré posielajú poštu, spúšťajú úlohy podľa plánu alebo spracúvajú front. `renet compose up` ich vynechá a Docker odmietne aj každé iné ich spustenie. Ak niektorú z nich potrebuje `up()`, napríklad cez `renet compose exec worker`, skončí sa chybou a službu pomenuje. Vlastný príkaz sa v obraze workera spustiť dá, napríklad migrácia: `renet compose run worker bin/migrate`. Služba sa rozpozná dvoma spôsobmi:

- Má štítok `rediacc.park`.
- Jej názov obsahuje ako celé slovo niektoré z týchto: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Ráta sa aj množné číslo alebo číslo za slovom, ako v `mail-worker-2` alebo `webhooks`. Rovnako aj `mail`, po ktorom nasleduje ďalšie slovo, ako v `mail-sender`. Časť slova sa neráta: `micronaut` beží ďalej.

Služba, ktorá nie je rozpoznaná, sa nezadrží, ani keď sama posiela poštu. Dajte jej štítok `rediacc.park`, a tým ju označíte. Naopak služba, ktorá má iba názov workera, napríklad message broker s názvom `queue`, potrebuje štítok `rediacc.park: none`, aby sa spustila.

`rdc repo policy set orders:test --workers run` ich v tomto jednom forku nechá bežať od jeho ďalšieho spustenia a `--workers held` ich opäť zadrží. Sieť forku zostáva taká, ako určuje jeho politika, takže mailer bežiaci pod `registry` sa stále nedostane k žiadnemu poštovému serveru. `run` môže nariadiť iba človek pri termináli. Príkaz odmietne AI agenta, skript aj `--yes`.

Na klastri Kubernetes ďalšie spustenie obnoví CronJoby a workery, ktoré zastavil Rediacc. CronJob, ktorý pozastavil niekto iný, zostane pozastavený a príkaz ho pomenuje. Sieťová politika forku sa na klaster nevzťahuje: `--egress` nemá na jeho pody žiadny vplyv.

| Čo sa s forkom stane | Jeho sieťová politika a jeho workery |
|---|---|
| Znova forkovaný alebo odoslaný cez push na iný stroj | Nová kópia začína s `registry` a `held` |
| Presunutý cez `rdc repo migrate` | Oboje ide s ním. Keď presun nenariadi človek, workery zostanú zadržané a otvorená sieť s ním neprejde. Ak človek na každom z oboch strojov nastavil jedno z toho, platí to užšie nastavenie |
| Povýšený | Aplikácia je originál a spúšťa svoje workery. Jej staré údaje sa stanú forkom s `registry` a `held` |

## Forky vytvorené staršou verziou

Fork vytvorený staršou verziou ešte nemá žiadnu politiku a niekto s ním možno pracuje každý deň. Keď sa stroj aktualizuje, každý fork sa raz posúdi:

| Fork v tej chvíli | Čo sa stane |
|---|---|
| Beží | Zostane tak, ako je: otvorený, so svojimi workermi |
| Zastavil ho pád alebo reštart a má automatické spúšťanie | To isté |
| Nebeží | Pri ďalšom spustení dostane `registry` a `held` a spustenie oznámi, že predtým bol otvorený |
| Nebeží a jeho vlastná licencia alebo záznam o ňom na stroji hovorí, že je to aplikácia | Nič, ak jeho obraz neukazuje, že bol skopírovaný z aplikácie. `rdc` ho pomenuje a pri jeho ďalšom spustení z terminálu sa opýta |

Stroj, ktorý sa reštartuje, neposudzuje nič. Fork, ktorý sa spúšťa sám, beží ako doteraz, kým `rdc` s týmto strojom znova nezačne pracovať.

Kým o takomto forku človek nerozhodne, `rdc machine status` a `rdc repo list` ho menujú. Rozhodnite o ňom raz:

- `rdc repo policy set orders:test --egress open --workers run` ho ponechá otvorený.
- `rdc repo policy set orders:test --egress registry --workers held` ho uzavrie.

## Fork alebo obnovená aplikácia

O repozitári vytvorenom cez `rdc repo fork` sa vie, že je to fork. Záloha vyzerá rovnako, či sa z nej stane kópia, alebo samotná aplikácia. Kópia začína s obmedzeniami ako fork a zo zálohy forku vznikne vždy kópia. Pri zálohe aplikácie `rdc backup restore` najprv zistí, či je aplikácia stále na svojom stroji:

| Aplikácia | V termináli | V skripte |
|---|---|---|
| Je stále na svojom stroji | Opýta sa. Enter znamená kópiu | Kópia, aby nič neposlalo svoju poštu dvakrát |
| Už na ňom nie je | Opýta sa. Enter znamená samotnú aplikáciu | Samotná aplikácia |
| Je na stroji, ktorý neodpovedá | Opýta sa. Enter znamená samotnú aplikáciu | Samotná aplikácia, s varovaním |

`--lineage fork` alebo `--lineage original` to určí vopred. Keď stroj neodpovedá, webová konzola si túto voľbu vyžiada a AI agent je odmietnutý. AI agent môže uviesť iba `fork`. Samotná aplikácia sa spustí s otvorenou sieťou a so všetkými svojimi workermi.

Repozitár, ktorý bol predtým obnovený alebo nahraný do tagu existujúcej aplikácie, napríklad `orders:old`, môže byť jedno alebo druhé. Kým niekto nepovie, čo to je, ponechá si svoju sieť aj svoje workery a každé spustenie vypíše varovanie. Povedzte to raz:

- `rdc repo policy set orders:old --lineage original` pre skutočnú aplikáciu.
- `rdc repo policy set orders:old --lineage fork` pre kópiu.

Povedať to môže iba človek pri termináli. Príkaz odmietne AI agenta, skript aj `--yes` a vtedy nič nezmení. Ak ho označíte za kópiu, AI agenti ho môžu aj meniť alebo odstrániť ako každý iný fork, preto sa príkaz predtým opýta.

Ešte predtým môže človek aj obmedziť jeho sieť cez `--egress`. Čo bolo nastavené pre fork, platí ďalej, aj keď stroj svoj záznam o tom stratí: fork, ktorý zadržiaval svoje workery, ich zadržiava ďalej.

`rdc machine status <machine>` ukazuje politiku každého forku, či bežia jeho workery a kto to určil a kedy. Menuje každý repozitár, ktorý ešte čaká na odpoveď. Tieto pravidlá platia pre to, čo sa zadáva cez `rdc`. Kto je na stroji rootom, nie je nimi viazaný, preto prístup root patrí iba ľuďom, ktorí o tom smú rozhodovať.

## Súvisiace

- [Repozitáre](/sk/docs/repositories)
- [Úložisko a veľkosť repozitára](/sk/docs/repositories-storage)
- [Služby](/sk/docs/services)
