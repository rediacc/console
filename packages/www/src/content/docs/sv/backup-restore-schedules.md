---
title: "Schemalagda säkerhetskopior"
description: "Definiera namngivna strategier för säkerhetskopiering, koppla dem till maskiner, driftsätt dem som scheman på maskinen och kör, granska eller avbryt säkerhetskopior."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: sv
sourceHash: "936f111711ac67ed"
---

# Schemalagda säkerhetskopior

En strategi är ett namngivet schema med ett säkerhetskopieringsläge, en valfri bandbreddsgräns, filter för repositoryn och en regel för lagringstid. Strategier kopplas till maskiner, och en driftsättning gör de kopplade strategierna till schemalagda timrar på maskinen.

En vanlig uppsättning är en varm strategi varje timme för alla originalrepositoryn plus en kall en gång i veckan för repositoryn som behöver [applikationskonsistenta ögonblicksbilder](/sv/docs/backup-restore-cold). Delade celler lagras en gång.

## Definiera en strategi

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Alternativ | Effekt |
|--------|--------|
| `--destination <name>` | En etikett för målet. Lägg till `--target <storeId>` för att välja ett lager, se [Mål för säkerhetskopior](/sv/docs/backup-destinations) |
| `--cron <expression>` | Schema, till exempel `"0 2 * * *"` |
| `--mode <hot\|cold>` | Säkerhetskopieringsläge |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Tak för uppladdning, diskläsning och CPU. `none` tar bort de två sista |
| `--include <repos>`, `--exclude <repos>` | Kommaseparerade filter. Sätter du det ena rensas det andra, och `none` rensar ett filter |
| `--include-forks`, `--no-include-forks` | Säkerhetskopiera även forkarna till varje repository som strategin omfattar. Avstängt som standard |
| `--retention <spec>` | Till exempel `last=7,daily=7,weekly=4,monthly=6`. `none` tar bort regeln. Se [Ange en policy](/sv/docs/backup-restore-retention#declare-a-policy) för vilka appar den når |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Se [Säkerhetskopior på kritisk nivå](/sv/docs/backup-restore-critical) |
| `--enable`, `--disable` | Slå på eller av strategin |

Okända namn nekas när strategin sparas.

Lista och granska med `rdc backup strategy list` och `rdc backup strategy show <name>`. Ta bort med `rdc backup strategy remove <name>`, lägg till `--unbind` för att koppla bort den från alla maskiner, eller `--destination <name>` för att bara ta bort ett mål.

## Original och forkar

En strategi säkerhetskopierar original. En fork är en kopia att arbeta i, så det är valfritt att säkerhetskopiera den. Utan `--include` omfattar en strategi allt i datalagret utom de forkar som finns registrerade i konfigurationen. Ett repository som konfigurationen inte känner till omfattas fortfarande.

| Att säkerhetskopiera | Använd |
|------------|-----|
| Ett original | `--include orders` |
| En fork | `--include orders:test` |
| Ett original och dess forkar | `--include 'orders:*'` |
| Alla forkar | `--include-forks` |

`--include` begränsar en strategi till de namn som listas. Vill du lägga till en enda fork i en strategi som omfattar allt ger du forken ett RPO-mål med `--repo-rpo orders:test=24h`, eller använder en andra strategi. `--exclude orders` utelämnar originalet, och `--exclude 'orders:*'` även dess forkar.

När du skapar, tar bort eller befordrar en fork med rdc på en dator uppdateras det driftsatta schemat. Det förblir som det är efter ett kommando som har körts via den hostade tjänsten, medan en säkerhetskopiering pågår och när timrarna inte anger någon kontoserver. rdc säger då till, och `rdc backup schedule -m server-1` uppdaterar schemat. Efter en befordran behåller originalet sina säkerhetskopior, nu med de befordrade data.

När originalet raderas eller en fork byter namn i konfigurationen kan forken bli ett original som timrarna fortfarande utelämnar. `rdc backup status` namnger en sådan app och avslutas med kod 1.

Ett schema som har driftsatts med rdc 4.0.1 säkerhetskopierar även forkar. Kör `rdc backup schedule -m server-1` en gång efter uppdateringen, med den konfiguration som driftsatte schemat. Körningen skriver först ut de original som blir kvar och de forkar som utelämnas, och `--dry-run` skriver ut detsamma utan att ändra något. Forkar som har säkerhetskopierats fram till dess namnges i en varning, med sina ID:n, eftersom en annan konfiguration kan ha någon av dem som original. Ögonblicksbilder som redan har lagrats raderas inte.

Uppdatera rdc på alla datorer som delar konfigurationen innan du använder `--include-forks`: rdc 4.0.1 tappar den inställningen när det sparar konfigurationen.

## Koppla och driftsätt

En strategi som inte är kopplad till någon maskin driftsätts aldrig. Kopplingen ändrar bara den lokala konfigurationen, så maskinen är orörd fram till en driftsättning.

1. Koppla: `rdc backup strategy bind hourly-hot --machine server-1`. Ångra med `unbind`.
2. Förhandsgranska: `rdc backup schedule -m server-1 --dry-run`. Varje strategi listas som `created`, `updated`, `unchanged` eller `removed`.
3. Driftsätt: `rdc backup schedule -m server-1`. Kör om efter varje ändring av en strategi eller koppling. När den sista strategin har inaktiverats eller kopplats bort tar kommandot bort timrarna från maskinen. Tills du kör det fortsätter de att gå. Kommandot frågar först, eftersom detta stoppar varje schemalagd säkerhetskopiering där, och timrar från en annan konfiguration kan se likadana ut. Ett skript bekräftar det med `--adopt-origin`.

Driftsättningen rör bara scheman vars innehåll har ändrats, så en upprepning gör ingenting. Om en säkerhetskopiering körs för en strategi som ska ändras stoppar driftsättningen med ett tips om att avbryta den eller ange `--force`, som inför ändringen vid nästa schemalagda start utan att avbryta körningen. `--reset-failed` rensar maskinens register över tidigare misslyckade körningar efter en lyckad driftsättning. Det är avstängt som standard, så att tidigare misslyckanden fortsätter att synas för larmen.

Driftsättningen jämför de nya timrarna med dem på maskinen. Den namnger varje original som skulle säkerhetskopieras mer sällan, med det längsta uppehållet eller antalet säkerhetskopior per vecka, före och efter. Flera säkerhetskopior inom en timme räknas som en. En människa får besked och driftsättningen fortsätter, och en AI-agent nekas. En tid som har ställts in på själva maskinen med `systemctl edit` fortsätter att gälla och jämförs inte.


## Kör, granska och avbryt

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` startar en säkerhetskopiering direkt, även när inga timrar är driftsatta. `status` visar timrar, senaste resultat och en rad per mål, och namnger varje repository vars egen säkerhetskopiering har stoppat. En fork som inget schema omfattar listas som valfri och räknas inte som ett fynd. Utelämna strategins namn om kommandot ska gälla alla.

## Håll stora repositoryn utanför strategier som körs ofta

Ett stort repository som går att skapa om helt, eller ett vars säkerhetskopiering skulle ta längre tid än intervallet, hör hemma i en strategi som körs varje vecka, via `--include`, eftersom alla schemalagda starter uteblir medan en för lång körning pågår ([Kalla ögonblicksbilder](/sv/docs/backup-restore-cold)). Ofta räcker det att säkerhetskopiera bara de ursprungliga källorna.

## Utrymme i poolen och avbrott

Varje körning arbetar från en tillfällig ögonblicksbild av datalagret, så data är konsistenta medan repositoryna fortsätter att skriva. Tills körningen är klar låser ögonblicksbilden delade block, så borttagningar och [trimningar](/sv/docs/repositories-storage#reclaim-space-with-trim) frigör mindre utrymme. [Rapporten om lagringens hälsa](/sv/docs/monitoring#storage-health) visar hur mycket som är låst. Ett stopp eller en omstart avbryter överföringen, och nästa körning fortsätter från de celler som redan har lagrats.

## Relaterat

- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Mål för säkerhetskopior](/sv/docs/backup-destinations)
- [Lagringstid och lagring](/sv/docs/backup-restore-retention)
