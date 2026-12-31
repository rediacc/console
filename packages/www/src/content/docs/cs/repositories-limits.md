---
title: "Limity prostředků repozitáře"
description: "Omezte paměť, CPU, diskové I/O a počet procesů repozitáře a přidělte mu svazek v paměti RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: cs
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Limity prostředků repozitáře

Repozitář nemá ve výchozím stavu žádný limit paměti, CPU ani I/O, takže jeden vytížený repozitář může ubírat prostředky hostiteli i všem ostatním repozitářům na něm. Limit omezuje repozitář jako celek: jeho kontejnery, `up()` a `down()` z jeho Rediaccfile a jeho svazek v paměti RAM.

## Nastavení limitů

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Přepínač | Význam |
|---|---|
| `--memory-max` | Strop paměti (`10G`). Při jeho dosažení ukončí mechanismus OOM jeden z kontejnerů repozitáře a nic mimo repozitář |
| `--memory-high` | Hranice pod stropem, nad kterou se paměť uvolňuje důrazněji |
| `--cpu-max` | Strop CPU v jádrech (`4`, `2.5`) nebo v procentech (`250%`) |
| `--io-max` | Strop disku: libovolná podmnožina `rbps=`, `wbps=` (bajty za sekundu), `riops=`, `wiops=` (operace za sekundu) |
| `--pids-max` | Strop počtu procesů |
| `--ram-volume` | Velikost svazku v paměti RAM (viz níže) |
| `--clear-limits` | Odstraní všechny limity a svazek v paměti RAM |
| `--force` | Povolí strop paměti pod aktuální spotřebou repozitáře |

- Hodnota `max` odstraní jeden limit, například `--memory-max max` nebo `--io-max wbps=max`.
- Změna se na běžící repozitář uplatní bez restartu.
- Při dosažení stropu se ukončí jen kontejner s největším procesem. Ostatní kontejnery a všechny ostatní repozitáře běží dál.
- `rdc machine status` ukazuje spotřebu paměti vůči stropu, ukončení kvůli OOM a svazek v paměti RAM a jmenuje každý repozitář bez stropu paměti.

## Kdo smí limity měnit

Kontejnery repozitáře, jeho Rediaccfile ani terminálové relace nemohou limity číst ani měnit. AI agent, který mění limity grand repozitáře, potřebuje `REDIACC_ALLOW_GRAND_REPO`, stejně jako u udělení přístupu k cestě. Fork nepotřebuje nic.

Fork dědí limity a svazek v paměti RAM od původního repozitáře, takže fork omezeného repozitáře nikdy neběží bez omezení.

## Svazek v paměti RAM

`--ram-volume 8G` dá repozitáři disk v paměti RAM v adresáři `.ram` uvnitř jeho přípojného bodu. Kontejnery připojují cestu v něm stejně jako kteroukoli jinou cestu repozitáře, například `./.ram/data:/var/lib/data`.

Jeho stránky se počítají do stropu paměti, proto musí být strop alespoň o 1 GB vyšší než velikost svazku. `--memory-max 10G --ram-volume 8G` se přijme a `--memory-max 8G --ram-volume 8G` se odmítne.

| Událost | Co se ztratí |
|---|---|
| `repo down --unmount`, plánovaný restart | Všechno, co `down()` neuloží |
| Pád, výpadek napájení, neplánovaný restart | Všechno od posledního `down()` |
| Záloha nebo fork | Svazek není součástí obrazu. `up()` forku obnovuje data z posledního uložení původního repozitáře |

Dokud je svazek připojený, dostávají `up()` a `down()` proměnnou `REDIACC_RAM_DIR`. Postup: v `up()` obnovte uložená data do `$REDIACC_RAM_DIR` jen tehdy, když chybí `$REDIACC_RAM_DIR/.restored`, a potom tuto značku vytvořte. V `down()` zastavte služby a potom zkopírujte data do adresáře v repozitáři, který je pro uložená data určený.

## Odchozí provoz forku

`--egress <policy>` určuje, kam smí fork po síti: `none`, `registry`, `open` nebo seznam hostitelů oddělených čárkami. Obrazy forku stahuje jeho vlastní Docker démon ze známých registrů kontejnerů, a to při všech pravidlech kromě `none`. `--egress-shells bound|exempt` volí, zda se těmito pravidly řídí i terminálové shelly a shelly ve VS Code.

Fork, kterému nikdo nenastavil pravidla, má `registry`: sám fork se nedostane nikam ven a jen jeho Docker démon stahuje obrazy. Chcete-li forku povolit spojení ven, vyjmenujte adresy, které potřebuje: `rdc repo policy set orders:test --egress api.example.com`. Program ve forku, který se sám obrací na registr, tam potřebuje i hostitele tohoto registru. Fork i tak může překládat jména hostitelů přes jmenné servery svého stroje a s tokenem může číst metriky stroje. `--egress none` ukončí i překlad jmen.

Fork obsahuje skutečná data a hesla aplikace, proto záleží na tom, kdo mu smí otevřít síť:

| Co | Člověk u terminálu | AI agent, skript |
|---|---|---|
| Jednotlivá jména a jednotlivé adresy pro kontejnery | Ano | Ano, nejvýše 16, pokud člověk nenastavil `none` |
| Celý internet (`open`) nebo rozsah, například `10.0.0.0/8` | Ano | Ne |
| Internet pro vlastní terminál forku (`--egress-shells exempt`) | Ano | Ano |
| Povolit běh mailerů, plánovačů a workerů (`--workers run`) | Ano | Ne |
| Uzavřít síť, zadržet workery | Ano | Ano |

Agent může uvést i adresu skutečné poštovní služby. `rdc repo policy get orders:test` a `rdc machine status <machine>` ukazují, kdo kterou adresu uvedl a kdy.

Jméno musí být jménem jednoho hostitele: `com`, `github.io` nebo `127.1` se agentovi odmítnou. Jméno, které uvedl agent, otevře nejvýše 32 veřejných adres a každých několik minut se vyhledává znovu. Pravidla fungují podle adres. Jméno za sdíleným front endem, například CDN, otevírá i ostatní weby, které tam jsou.

Fork se nedostane ani ke zbytku vlastního stroje: ani k jinému repozitáři, ani k routeru, ani k poštovnímu serveru hostitele. Aplikace, která volá své vlastní veřejné jméno, například přihlašovací stránku na `auth-test.example.com`, potřebuje toto jméno v pravidlech. Pokud jméno vede na tento stroj a uvedl ho agent, otevřou se jen porty 80 a 443. Stroj za vlastním routerem (NAT) nezná svou veřejnou adresu, takže tam se otevřou všechny porty té adresy. Fork pak může používat všechno, co kterákoli aplikace na tomto stroji nabízí veřejnosti na webu, včetně skutečné aplikace.

Pravidla platí pro kontejnery. Terminál forku má vlastní nastavení: `--egress-shells bound`, které je výchozí, ho drží pod stejnými pravidly. Nechte ho tak, když ve forku pracuje AI agent.

Kontejner ve forku používá `--network host` nebo `none`. Jiné sítě Dockeru se odmítnou, dokud je síť forku omezená.

## Workery ve forku

Fork zadržuje služby, které posílají poštu, spouštějí úlohy podle plánu nebo zpracovávají frontu. `renet compose up` je vynechá a Docker odmítne i každé jiné jejich spuštění. Pokud některou z nich potřebuje `up()`, například přes `renet compose exec worker`, skončí chybou a službu pojmenuje. Vlastní příkaz se v obrazu workeru spustit dá, například migrace: `renet compose run worker bin/migrate`. Služba se rozpozná dvěma způsoby:

- Má štítek `rediacc.park`.
- Její název obsahuje jako celé slovo některé z těchto: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Počítá se i množné číslo nebo číslo za slovem, jako v `mail-worker-2` nebo `webhooks`. Stejně tak `mail`, po kterém následuje další slovo, jako v `mail-sender`. Část slova se nepočítá: `micronaut` běží dál.

Služba, která není rozpoznána, se nezadrží, ani když sama posílá poštu. Dejte jí štítek `rediacc.park`, a tím ji označíte. Naopak služba, která má jen název workeru, například message broker pojmenovaný `queue`, potřebuje štítek `rediacc.park: none`, aby se spustila.

`rdc repo policy set orders:test --workers run` je v tomto jednom forku nechá běžet od jeho příštího spuštění a `--workers held` je zase zadrží. Síť forku zůstává taková, jak určují jeho pravidla, takže mailer běžící pod `registry` se stále nedostane k žádnému poštovnímu serveru. `run` může nařídit jen člověk u terminálu. Příkaz odmítne AI agenta, skript i `--yes`.

Na clusteru Kubernetes příští spuštění obnoví CronJoby a workery, které zastavil Rediacc. CronJob, který pozastavil někdo jiný, zůstane pozastavený a příkaz ho pojmenuje. Síťová pravidla forku se na cluster nevztahují: `--egress` nemá na jeho pody žádný vliv.

| Co se s forkem stane | Jeho síťová pravidla a jeho workery |
|---|---|
| Znovu forkován nebo odeslán pomocí push na jiný stroj | Nová kopie začíná s `registry` a `held` |
| Přesunut pomocí `rdc repo migrate` | Obojí jde s ním. Když přesun nenařídí člověk, workery zůstanou zadržené a otevřená síť s ním nepřejde. Pokud člověk na každém z obou strojů nastavil jedno z toho, platí to užší nastavení |
| Povýšen | Aplikace je originál a spouští své workery. Její stará data se stanou forkem s `registry` a `held` |

## Forky vytvořené starší verzí

Fork vytvořený starší verzí ještě nemá žádná pravidla a někdo s ním možná pracuje každý den. Když se stroj aktualizuje, každý fork se jednou posoudí:

| Fork v tu chvíli | Co se stane |
|---|---|
| Běží | Zůstane, jak je: otevřený, se svými workery |
| Zastavil ho pád nebo restart a má automatické spouštění | Totéž |
| Neběží | Při příštím spuštění dostane `registry` a `held` a spuštění oznámí, že předtím byl otevřený |
| Neběží a jeho vlastní licence nebo záznam o něm na stroji říká, že je to aplikace | Nic, pokud jeho obraz neukazuje, že byl zkopírován z aplikace. `rdc` ho pojmenuje a při jeho příštím spuštění z terminálu se zeptá |

Stroj, který se restartuje, neposuzuje nic. Fork, který se spouští sám, běží jako dosud, dokud `rdc` s tímto strojem zase nezačne pracovat.

Dokud o takovém forku člověk nerozhodne, `rdc machine status` a `rdc repo list` ho jmenují. Rozhodněte o něm jednou:

- `rdc repo policy set orders:test --egress open --workers run` ho ponechá otevřený.
- `rdc repo policy set orders:test --egress registry --workers held` ho uzavře.

## Fork, nebo obnovená aplikace

O repozitáři vytvořeném pomocí `rdc repo fork` se ví, že je to fork. Záloha vypadá stejně, ať se z ní stane kopie, nebo samotná aplikace. Kopie začíná s omezeními jako fork a ze zálohy forku vznikne vždy kopie. U zálohy aplikace `rdc backup restore` nejdřív zjistí, zda je aplikace stále na svém stroji:

| Aplikace | V terminálu | Ve skriptu |
|---|---|---|
| Je stále na svém stroji | Zeptá se. Enter znamená kopii | Kopie, aby nic neposlalo svou poštu dvakrát |
| Už na něm není | Zeptá se. Enter znamená samotnou aplikaci | Samotná aplikace |
| Je na stroji, který neodpovídá | Zeptá se. Enter znamená samotnou aplikaci | Samotná aplikace, s varováním |

`--lineage fork` nebo `--lineage original` to určí předem. Když stroj neodpovídá, webová konzole si tuto volbu vyžádá a AI agent je odmítnut. AI agent může uvést jen `fork`. Samotná aplikace se spustí s otevřenou sítí a se všemi svými workery.

Repozitář, který byl dříve obnoven nebo nahrán do tagu existující aplikace, například `orders:old`, může být jedno, nebo druhé. Dokud někdo neřekne, co to je, ponechá si svou síť i své workery a každé spuštění vypíše varování. Řekněte to jednou:

- `rdc repo policy set orders:old --lineage original` pro skutečnou aplikaci.
- `rdc repo policy set orders:old --lineage fork` pro kopii.

Říct to může jen člověk u terminálu. Příkaz odmítne AI agenta, skript i `--yes` a v tom případě nic nezmění. Když ho označíte za kopii, mohou ho AI agenti také měnit nebo odstranit jako každý jiný fork, proto se příkaz předtím zeptá.

Ještě předtím může člověk také omezit jeho síť pomocí `--egress`. Co bylo nastaveno pro fork, platí dál, i když stroj svůj záznam o tom ztratí: fork, který zadržoval své workery, je zadržuje dál.

`rdc machine status <machine>` ukazuje pravidla každého forku, zda běží jeho workery a kdo to určil a kdy. Jmenuje každý repozitář, který ještě čeká na odpověď. Tato pravidla platí pro to, co se zadává přes `rdc`. Kdo je na stroji rootem, není jimi vázán, proto přístup root patří jen lidem, kteří o tom smějí rozhodovat.

## Související

- [Repozitáře](/cs/docs/repositories)
- [Úložiště a velikost repozitáře](/cs/docs/repositories-storage)
- [Služby](/cs/docs/services)
