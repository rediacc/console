---
title: "Resursgränser för repositoryn"
description: "Sätt tak för ett repositorys minne, CPU, disk-I/O och antal processer, och ge det en RAM-volym."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: sv
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Resursgränser för repositoryn

Ett repository har som standard ingen gräns för minne, CPU eller I/O, så ett hårt belastat repository kan ta resurser från värden och från alla andra repositoryn på den. En gräns sätter ett tak för repositoryt som helhet: dess containrar, `up()` och `down()` i dess Rediaccfile och dess RAM-volym.

## Ange gränser

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flagga | Betydelse |
|---|---|
| `--memory-max` | Minnestak (`10G`). Vid taket avslutas en av repositoryts containrar av OOM-mekanismen, och ingenting utanför repositoryt |
| `--memory-high` | Gräns under taket där strypningen börjar. Över den återvinns minne hårdare |
| `--cpu-max` | CPU-tak i kärnor (`4`, `2.5`) eller i procent (`250%`) |
| `--io-max` | Disktak: valfri kombination av `rbps=`, `wbps=` (byte per sekund), `riops=`, `wiops=` (operationer per sekund) |
| `--pids-max` | Tak för antalet processer |
| `--ram-volume` | RAM-volymens storlek (se nedan) |
| `--clear-limits` | Ta bort alla gränser och RAM-volymen |
| `--force` | Tillåt ett minnestak under repositoryts nuvarande användning |

- Värdet `max` tar bort en enskild gräns, till exempel `--memory-max max` eller `--io-max wbps=max`.
- En ändring gäller för det repository som körs, utan omstart.
- När taket nås avslutas bara den container som har den största processen. De andra containrarna och alla andra repositoryn fortsätter att köras.
- `rdc machine status` visar minnesanvändningen mot taket, OOM-avslutningar och RAM-volymen, och namnger varje repository utan minnestak.

## Vem kan ändra gränser

Repositoryts containrar, Rediaccfile och terminalsessioner kan varken läsa eller ändra dess gränser. En AI-agent som ändrar gränserna för ett grand-repository behöver `REDIACC_ALLOW_GRAND_REPO`, på samma sätt som för en sökvägsbehörighet. En fork behöver ingenting.

En fork ärver originalets gränser och RAM-volym, så en fork av ett repository med tak körs aldrig utan tak.

## RAM-volym

`--ram-volume 8G` ger repositoryt en RAM-disk på `.ram` inuti dess montering. Containrar binder en sökväg i den på samma sätt som andra sökvägar i repositoryt, till exempel `./.ram/data:/var/lib/data`.

Dess sidor räknas mot minnestaket, så taket måste ligga minst 1 GB över volymens storlek. `--memory-max 10G --ram-volume 8G` godtas, och `--memory-max 8G --ram-volume 8G` avvisas.

| Händelse | Vad som går förlorat |
|---|---|
| `repo down --unmount`, planerad omstart | Det som `down()` inte sparar |
| Krasch, strömavbrott, oplanerad omstart | Allt sedan senaste `down()` |
| Säkerhetskopiering eller fork | Volymen ingår inte i avbildningen. En forks `up()` återställer det som originalet senast sparade |

Medan volymen är monterad får `up()` och `down()` variabeln `REDIACC_RAM_DIR`. Mönstret är detta: återställ i `up()` sparade data till `$REDIACC_RAM_DIR` bara när `$REDIACC_RAM_DIR/.restored` saknas, och skapa sedan den markören. Stoppa i `down()` tjänsterna och kopiera sedan ut dessa data till en sparad katalog i repositoryt.

## Utgående trafik från forkar

`--egress <policy>` anger vad en fork får nå på nätverket: `none`, `registry`, `open` eller en kommaseparerad lista med värdar. En forks avbildningar hämtas av dess egen Docker-daemon, från kända containerregister, under alla policyer utom `none`. `--egress-shells bound|exempt` väljer om terminal- och VS Code-skal följer den policyn.

En fork som ingen har gett en policy har `registry`: själva forken når ingenting utanför, och bara dess Docker-daemon hämtar avbildningar. Vill du att forken ska kunna ansluta utåt anger du adresserna den behöver: `rdc repo policy set orders:test --egress api.example.com`. Ett program i forken som själv frågar ett register behöver ha det registrets värd där också. En fork kan fortfarande slå upp namn via namnservrarna på sin maskin, och den kan läsa maskinens mätvärden med en token. `--egress none` sätter stopp även för namnuppslagningen.

En fork innehåller appens riktiga data och lösenord, så det spelar roll vem som får öppna dess nätverk:

| Vad | En person vid en terminal | En AI-agent, ett skript |
|---|---|---|
| Enskilda namn och enskilda adresser för containrarna | Ja | Ja, upp till 16, om inte en person har angett `none` |
| Hela internet (`open`) eller ett intervall som `10.0.0.0/8` | Ja | Nej |
| Internet för dess egen terminal (`--egress-shells exempt`) | Ja | Ja |
| Låta tjänster som skickar e-post, scheman och workers köras (`--workers run`) | Ja | Nej |
| Stänga nätverket, hålla tillbaka workers | Ja | Ja |

En agent kan också ange adressen till en riktig e-posttjänst. `rdc repo policy get orders:test` och `rdc machine status <machine>` visar vem som angav vilken adress, och när.

Ett namn måste vara namnet på en enda värd: `com`, `github.io` eller `127.1` nekas för en agent. Ett namn som en agent har angett öppnar högst 32 offentliga adresser och slås upp på nytt med några minuters mellanrum. Policyn arbetar efter adress. Ett namn bakom en delad front, till exempel ett CDN, öppnar även de andra webbplatserna där.

En fork når inte heller resten av sin egen maskin: inte något annat repository, inte routern, inte någon e-postserver på värden. En app som anropar sitt eget offentliga namn, till exempel en inloggningssida på `auth-test.example.com`, behöver det namnet i policyn. Om namnet leder till den här maskinen och en agent har angett det öppnas bara portarna 80 och 443. En maskin bakom en egen router (NAT) känner inte till sin offentliga adress, så där öppnas varje port på den adressen. Forken kan då använda allt som någon app på den här maskinen erbjuder allmänheten på webben, den riktiga appen inräknad.

Policyn gäller containrarna. Forkens terminal har en egen inställning: `--egress-shells bound`, som är standard, håller den under samma policy. Låt den vara så när en AI-agent arbetar i forken.

En container i en fork använder `--network host` eller `none`. Andra Docker-nätverk nekas så länge dess nätverk är begränsat.

## Workers i en fork

En fork håller tillbaka de tjänster som skickar e-post, kör scheman eller arbetar av en kö. `renet compose up` utelämnar dem, och Docker nekar varje annan start av en sådan. Om en `up()` behöver en av dem, till exempel med `renet compose exec worker`, misslyckas den och namnger tjänsten. Ett eget kommando körs ändå i en workers avbildning, till exempel en migrering: `renet compose run worker bin/migrate`. En tjänst känns igen på två sätt:

- Den har etiketten `rediacc.park`.
- Dess namn innehåller ett av dessa som helt ord: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Även en pluralform eller ett tal efter ordet räknas, som i `mail-worker-2` eller `webhooks`. Detsamma gäller `mail` följt av ett annat ord, som i `mail-sender`. En del av ett ord räknas inte: `micronaut` fortsätter att köras.

En tjänst som inte känns igen hålls inte tillbaka, även om den själv skickar e-post. Ge den etiketten `rediacc.park` för att peka ut den. Omvänt behöver en tjänst som bara har namnet på en worker, till exempel en meddelandeförmedlare som heter `queue`, etiketten `rediacc.park: none` för att starta.

`rdc repo policy set orders:test --workers run` låter dem köras i just den forken från dess nästa start, och `--workers held` håller tillbaka dem igen. Dess nätverk förblir som policyn säger, så en tjänst som skickar e-post och körs under `registry` når fortfarande ingen e-postserver. Bara en person vid en terminal kan beordra `run`. Kommandot nekar en AI-agent, ett skript och `--yes`.

På ett Kubernetes-kluster återupptar nästa start de CronJobs och workers som Rediacc hade stoppat. En CronJob som någon annan har pausat förblir pausad, och kommandot namnger den. En forks nätverkspolicy omfattar inte ett kluster: `--egress` har ingen effekt på dess poddar.

| Vad som händer med forken | Dess nätverkspolicy och dess workers |
|---|---|
| Forkas igen, eller skickas med push till en annan maskin | Den nya kopian startar med `registry` och `held` |
| Flyttas med `rdc repo migrate` | Båda följer med. När ingen person beordrar flytten hålls workers fortsatt tillbaka, och ett öppet nätverk följer inte med. Om en person har angett en av dem på var och en av de två maskinerna gäller den snävaste inställningen |
| Befordras | Appen är ett original och kör sina workers. Dess gamla data blir en fork med `registry` och `held` |

## Forkar gjorda med en äldre version

En fork som gjorts med en äldre version har ännu ingen policy, och någon kanske arbetar med den varje dag. När en maskin uppdateras granskas varje fork en gång:

| Forken i det ögonblicket | Vad som händer |
|---|---|
| Den körs | Den förblir som den är: öppen, med sina workers |
| En krasch eller omstart stoppade den, och den har autostart | Detsamma |
| Den är nere | Den får `registry` och `held` vid nästa start, som säger att den var öppen förut |
| Den är nere, och dess egen licens eller anteckningen om den på maskinen säger att den är en app | Ingenting, om inte dess avbildning visar att den kopierades från appen. `rdc` namnger den och frågar vid dess nästa start vid en terminal |

En maskin som startar om granskar ingenting. En fork som startar av sig själv körs som förut tills `rdc` arbetar med den maskinen igen.

Tills en person har avgjort hur en sådan fork ska vara namnger `rdc machine status` och `rdc repo list` den. Avgör det en gång:

- `rdc repo policy set orders:test --egress open --workers run` håller den öppen.
- `rdc repo policy set orders:test --egress registry --workers held` förseglar den.

## Fork eller återställd app

Ett repository som gjorts med `rdc repo fork` är känt som en fork. En säkerhetskopia ser likadan ut oavsett om den blir en kopia eller själva appen. En kopia startar begränsad, som en fork, och säkerhetskopian av en fork blir alltid en kopia. För säkerhetskopian av en app undersöker `rdc backup restore` först om appen fortfarande finns på sin maskin:

| Appen är | Vid en terminal | I ett skript |
|---|---|---|
| Kvar på sin maskin | Du får frågan. Enter betyder en kopia | En kopia, så att ingenting skickar sin e-post två gånger |
| Borta från den | Du får frågan. Enter betyder själva appen | Själva appen |
| På en maskin som inte svarar | Du får frågan. Enter betyder själva appen | Själva appen, med en varning |

`--lineage fork` eller `--lineage original` säger det i förväg. När maskinen inte svarar begär webbkonsolen det valet, och en AI-agent nekas. En AI-agent kan bara säga `fork`. Själva appen startar med öppet nätverk och med alla sina workers.

Ett repository som tidigare har återställts eller laddats upp till en tagg för en befintlig app, till exempel `orders:old`, kan vara vilket som. Tills någon säger vad det är behåller det sitt nätverk och sina workers, och varje start skriver ut en varning. Säg det en gång:

- `rdc repo policy set orders:old --lineage original` för en riktig app.
- `rdc repo policy set orders:old --lineage fork` för en kopia.

Bara en person vid en terminal kan säga det. Kommandot nekar en AI-agent, ett skript och `--yes`, och ändrar då ingenting. Att kalla det en kopia låter också AI-agenter ändra eller ta bort det som vilken annan fork som helst, så kommandot frågar innan det gör det.

Innan dess kan en person även begränsa dess nätverk med `--egress`. Det som har angetts för en fork fortsätter att gälla när en maskin förlorar sin anteckning om det: en fork som höll tillbaka sina workers fortsätter att hålla tillbaka dem.

`rdc machine status <machine>` visar varje forks policy, om dess workers körs, och vem som har sagt det och när. Det namnger varje repository som fortfarande väntar på ett svar. Dessa regler gäller för det som beordras via `rdc`. Den som är root på maskinen är inte bunden av dem, så root-åtkomst ska bara ges till personer som får besluta om detta.

## Relaterat

- [Repositoryn](/sv/docs/repositories)
- [Lagring och storlek](/sv/docs/repositories-storage)
- [Tjänster](/sv/docs/services)
