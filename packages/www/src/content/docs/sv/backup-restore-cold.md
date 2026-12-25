---
title: "Kalla ögonblicksbilder"
description: "Stoppa ett repository runt frysningen så att den sparade avbildningen är applikationskonsistent, och vad en kall körning avvisar."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: sv
sourceHash: "2836918c2216fdac"
---

# Kalla ögonblicksbilder

En varm ögonblicksbild är kraschkonsistent: den motsvarar läget efter ett strömavbrott, utan driftstopp. De flesta databaser och köer återhämtar sig från den. En kall ögonblicksbild stoppar repositoryts containrar före frysningen, så att applikationen öppnar avbildningen utan att behöva återhämta sig först. Priset för den garantin är ett kort avbrott.

```bash
rdc backup snapshot my-app --cold
```

## Vad en kall körning gör

För varje valt repository:

1. Stoppar dess containrar via hooken `down()` i Rediaccfile.
2. Skriver ut repositoryt till disk.
3. Bekräftar att containrarna har stoppats.
4. Tar en omedelbar kopia av repositoryt vid den tidpunkten.
5. Startar containrarna igen.

Uppladdningen börjar först när alla repositoryn är igång igen. Avbrottet består av stoppet och starten och blir inte längre när repositoryt är större, eftersom kopian tar lika kort tid oavsett storlek. Ett repository utan containrar som körs får en ögonblicksbild utan avbrott.

Typisk tid för stopp och start per repository: 5-15 s för ett litet, 20-45 s för en webbapp med cache, 60-120 s för en databas med köer och e-post. Repositoryn startas om parallellt, så den totala körtiden beror på värdmaskinen.

## Vad en kall körning avvisar

En kall körning nedgraderas aldrig tyst till varm.

- **Containrar som inte stoppades.** Repositoryt avvisas. Om stoppet inte kan bekräftas räknas det som att containrarna inte har stoppats.
- **En licens som inte går att läsa.** Ett sådant repository hoppas över utan att stoppas. Om ingen licens går att läsa avvisas körningen innan något stoppas.
- **En andra kall körning på samma datalager.** Ett upptaget lås avvisar den direkt.

Om en körning avbryts medan containrarna är nere startas de igen innan den avslutas, och maskinens återställningsfunktion startar om dem om körningen har försvunnit.

## Kontrollera resultatet

Om `up()` misslyckas efter ögonblicksbilden startas containrarna om direkt, och en vakthund fortsätter att försöka tills de körs, oavsett deras omstartspolicy.

1. Kör `rdc machine status <machine> --containers` och jämför med den förväntade uppsättningen.
2. Läs körningens sista loggrad, `Cold backup: post-snapshot restart summary`. Om `failed_repos` inte är tomt anger det vilka repositoryn du ska undersöka.

## Överlappande scheman

En körning som tar längre tid än schemats intervall ställer inte någon ny i kö. När timern löser ut under körningen hoppas det tillfället över, utan larm och utan att tas igen, och `Persistent=true` kör det inte i efterhand. Kontrollera `systemctl show <unit> -p ActiveEnterTimestamp` för en tjänst som har varit i uppstartsläge längre än väntat. Vill du att varje cykel körs använder du `OnUnitInactiveSec` i stället för `OnCalendar`. Då startar varje körning efter att den förra har avslutats, och klockslaget förskjuts med tiden.

## Välja varm eller kall

| | Varm | Kall |
|---|-----|------|
| Konsistens | Kraschkonsistent | Applikationskonsistent |
| Driftstopp | Inget | Stopp och start per repository |
| Frekvens | Varje timme eller oftare | Dagligen eller varje vecka |

Båda skriver till samma lager för datablock, och data som finns i båda lagras en gång. Ett repository kan ha en varm strategi varje timme och en kall varje vecka. Strategierna beskrivs under [Schemalagda säkerhetskopior](/sv/docs/backup-restore-schedules).

## Relaterat

- [Ögonblicksbilder](/sv/docs/backup-restore-snapshots)
- [Autostart och återhämtning](/sv/docs/autostart-recovery)
