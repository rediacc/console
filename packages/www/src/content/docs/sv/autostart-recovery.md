---
title: Autostart och återhämtning
description: Hur autostart startar repositoryn vid uppstart, hur den periodiska avstämningen återställer repositoryn som stannar senare och hur du granskar återhämtningens tillstånd.
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: sv
sourceHash: "03b14ffb143cdc05"
---

# Autostart och återhämtning

Repositoryn med autostart aktiverad startar av sig själva när maskinen startar. Om ett repository stannar senare får en periodisk avstämning igång det igen, utan fråga och utan manuell omstart. Hur du aktiverar och inaktiverar autostart beskrivs i [Autostart vid uppstart](/sv/docs/services-autostart).

## Så fungerar autostart

När du aktiverar autostart läggs en slumpmässig nyckelfil till som en andra upplåsningsmetod på repositoryts krypterade volym, så att maskinen kan montera den utan disknyckeln. Disknyckeln fortsätter att fungera som förut. Vid uppstart monterar enheten `rediacc-autostart.service` varje repository med autostart, startar dess Docker-daemon och kör hooken `up()` i Rediaccfile. Vid avstängning kör den `down()`, stoppar Docker och stänger volymerna.

> **Säkerhetsnotering:** nyckelfilen öppnar repositoryt utan disknyckeln. Den som har root på maskinen kan montera repositoryn med autostart. Väg det mot din hotbild innan du aktiverar autostart för känsliga repositoryn.

Repositoryn som skapades innan den snabba upplåsningen med nyckelfil fanns kräver en nyckelhärledning på flera sekunder vid varje montering. Att konvertera dem är en operatörsuppgift på maskinen, med repositoryt avmonterat.

## Den periodiska avstämningen

Autostarten vid uppstart körs en gång per uppstart, och routerns vakthund startar bara om containrar i ett monterat repository med en Docker-daemon som körs. Avstämningen tar hand om resten. Enheten `rediacc-autostart-reconcile.timer` aktiveras ungefär var tredje minut och kontrollerar varje repository med autostart:

1. Är volymen monterad?
2. Körs dess Docker-daemon?
3. Är dess tjänster igång?

När en kontroll misslyckas monterar avstämningen volymen, startar daemonen och kör `up()` med nyckelfilen. Friska repositoryn, repositoryn som ägs av en pågående [kall ögonblicksbild](/sv/docs/backup-restore-cold) och repositoryn som befinner sig i sin väntetid hoppas över.

| Lager | Hanterar |
|-------|---------|
| Routerns vakthund | En container som har kraschat i ett friskt repository |
| Avstämningen | Ett repository vars volym eller Docker-daemon har försvunnit |

## Väntetid och felmarkörer

Ett repository som inte kan återställas provas igen med allt längre väntetider.

| Antal misslyckanden | Väntan före nästa försök |
|---------------|------------------------------|
| 1 | 1 minut |
| 2 | 2 minuter |
| 3 | 5 minuter |
| 4 | 15 minuter |
| 5 | 30 minuter |
| 6 och fler | 60 minuter |

Efter 5 misslyckanden i följd skriver avstämningen en markörfil och loggar ett fel. Markören överlever loggrotation och betyder att repositoryt behöver en operatörs uppmärksamhet. Den automatiska återhämtningen fortsätter med ett försök var 60:e minut. När ett repository har återhämtats tas markören bort.

Vanliga orsaker:

- En repositorylicens som inte är betrodd eller har gått ut.
- En borttagen nyckelfil, så att det inte går att montera utan disknyckeln.
- En trasig Rediaccfile, till exempel ett syntaxfel eller en `up()` som alltid misslyckas.

## Granska återhämtningen

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Varje markörfil har fått sitt namn efter ett repositorys GUID. Matcha det mot ett namn med `rdc repo list`. När du har åtgärdat orsaken kommer nästa försök inom 60 minuter. Vill du försöka igen redan vid nästa timerkörning tar du bort markören och den sparade väntetiden:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Relaterat

- [Autostart vid uppstart](/sv/docs/services-autostart)
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
