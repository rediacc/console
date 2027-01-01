---
title: "Koude snapshots"
description: "Stop een repository rond het bevriezen, zodat de opgeslagen image applicatieconsistent is, en lees wat een koude uitvoering weigert."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: nl
sourceHash: "2836918c2216fdac"
---

# Koude snapshots

Een hot snapshot is crashconsistent: de toestand na een stroomuitval, zonder downtime. De meeste databases en wachtrijen herstellen zich daarvan. Een koude snapshot stopt de containers van de repository vóór het bevriezen, zodat de applicatie de image opent zonder eerst te herstellen. Koud ruilt een korte onderbreking in voor die garantie.

```bash
rdc backup snapshot my-app --cold
```

## Wat een koude uitvoering doet

Voor elke geselecteerde repository:

1. De containers stoppen via de `down()`-hook van de Rediaccfile.
2. Nog niet weggeschreven gegevens van de repository naar schijf schrijven.
3. Controleren dat de containers zijn gestopt.
4. Direct een momentopname van de repository maken.
5. De containers weer starten.

Het uploaden begint pas nadat elke repository weer draait. De onderbreking bestaat uit het stoppen en starten, en groeit niet mee met de grootte van de repository, omdat het kopiëren bij elke grootte even kort duurt. Van een repository zonder draaiende containers wordt zonder onderbreking een snapshot gemaakt.

Gebruikelijke tijd voor stoppen en starten per repository: 5-15 s voor een kleine, 20-45 s voor een webapp met cache, 60-120 s voor een database met wachtrijen en mail. Repository's starten tegelijk opnieuw, dus de totale duur van de uitvoering hangt af van de host.

## Wat een koude uitvoering weigert

Een koude uitvoering wordt nooit stilzwijgend omgezet in een hot uitvoering.

- **Containers die niet zijn gestopt.** De repository wordt geweigerd. Als niet kan worden bevestigd dat ze zijn gestopt, geldt dat als niet gestopt.
- **Een onleesbare licentie.** Zo'n repository wordt overgeslagen zonder te worden gestopt. Als geen enkele licentie leesbaar is, wordt de uitvoering geweigerd voordat er iets stopt.
- **Een tweede koude uitvoering op dezelfde datastore.** De vergrendeling is dan bezet en de uitvoering wordt direct geweigerd.

Als een uitvoering wordt onderbroken terwijl containers stilstaan, worden ze weer gestart voordat de uitvoering eindigt, en het machineherstel start ze opnieuw als de uitvoering niet meer bestaat.

## Het resultaat controleren

Als `up()` na de snapshot mislukt, worden de containers rechtstreeks opnieuw gestart en blijft een watchdog het proberen tot ze draaien, ongeacht hun herstartbeleid.

1. Voer `rdc machine status <machine> --containers` uit en vergelijk met de verwachte set.
2. Lees de laatste logregel van de uitvoering, `Cold backup: post-snapshot restart summary`. Een niet-lege `failed_repos` noemt de repository's die u moet nakijken.

## Overlappende planningen

Een uitvoering die langer duurt dan het interval van het schema, zet geen volgende in de wachtrij. Timers die tijdens de uitvoering afgaan, vervallen, zonder waarschuwing en zonder dat ze worden ingehaald, en `Persistent=true` voert ze niet alsnog uit. Controleer met `systemctl show <unit> -p ActiveEnterTimestamp` of een service al langer dan verwacht aan het activeren is. Wilt u elke cyclus uitvoeren, gebruik dan `OnUnitInactiveSec` in plaats van `OnCalendar`. Daarmee start elke uitvoering nadat de vorige is geëindigd en verschuift het tijdstip van de dag.

## Kiezen tussen hot en koud

| | Hot | Koud |
|---|-----|------|
| Consistentie | Crashconsistent | Applicatieconsistent |
| Downtime | Geen | Stoppen en starten per repository |
| Frequentie | Elk uur of vaker | Dagelijks of wekelijks |

Beide schrijven naar dezelfde chunkopslag, en gegevens die in beide voorkomen, worden één keer opgeslagen. Een repository kan een hot strategie per uur en een koude per week hebben. Strategieën staan bij [Geplande back-ups](/nl/docs/backup-restore-schedules).

## Gerelateerd

- [Back-upsnapshots](/nl/docs/backup-restore-snapshots)
- [Autostart en herstel](/nl/docs/autostart-recovery)
