---
title: "Back-ups van het kritieke niveau"
description: "Leg een beschermingsdoel vast voor een repository die hooguit minuten mag verliezen in plaats van een dag, breng de applicatie tot rust met een hook en stem de celgrootte af."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: nl
sourceHash: "ee55e3ed023ec27a"
---

# Back-ups van het kritieke niveau

Een repository die hooguit minuten mag verliezen in plaats van een dag, krijgt een beschermingsdoel. Snapshots worden dan met een korte tussenpoos gemaakt, alleen gewijzigde cellen worden geüpload en het account bewaakt het doel.

## Een doel vastleggen

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Meet met `rdc backup churn` hoeveel de repository verandert. Het resultaat geeft een prognose en een advies voor de celgrootte.
2. Leg het doel vast voor één repository met `--repo-rpo <repo>=<duration>`, of voor elke repository die onder de strategie valt met `--rpo <duration>` (minimaal `5m`, `none` wist het).
3. Lees de schatting van de maandelijkse kosten die de opdracht toont. Een repository zonder meting wordt geweigerd totdat `churn` is uitgevoerd of `--no-estimate` is meegegeven. `--dry-run` toont de wijziging zonder die op te slaan.

Het doel is een verliesvenster: de tijd tussen de laatste wijziging die een herstel kan terughalen en een storing, inclusief de uploadtijd. Een uitvoering die later klaar is dan het doel, heeft het doel gemist, ook als de snapshot slaagt. `rdc machine health` toont de behaalde waarde naast het doel.

Een ongewijzigde repository legt een uitvoering `unchanged` vast in plaats van een nieuwe snapshot. Elke uitvoering heeft een deadline, dus een vastgelopen uitvoering wordt beëindigd en telt als gemist. Repository's van één machine delen één uitvoeringsslot.

## Meldingen bij een gemist doel

Een stroom met een doel stuurt een eigen melding wanneer de volgende uitvoering te laat is of de laatste drie uitvoeringen het doel misten, hooguit één keer per stroom per 6 uur. De melding noemt het doel, de behaalde waarde en de reden. De controle draait elk uur, dus een melding kan tot een uur na een gemist doel komen. Een stroom zonder doel blijft in de dagelijkse samenvatting.

## Hook vóór de back-up

Een repository kan zijn applicatie rond het bevriezen tot rust brengen met twee optionele Rediaccfile-functies.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Bij een hot uitvoering draait `backup_prepare`, wordt het bestandssysteem bevroren en draait daarna altijd `backup_finish`, ook na een mislukte voorbereiding. Het uploaden begint pas nadat `backup_finish` klaar is, dus de applicatie wordt tijdens het uploaden niet vastgehouden. Elke functie krijgt standaard na 30 seconden een time-out (maximaal 300) en wordt daarna beëindigd. Een snapshot waarbij de hook is gebruikt, wordt vastgelegd als `app-quiesced`, en een zonder hook als `crash-consistent`. Een koude uitvoering gebruikt de hook nooit.

De hook is code van de repository en draait zonder de inloggegevens voor back-ups. Een hook die mislukt of een time-out krijgt, wordt vastgelegd en gemeld, en een `backup_finish` met een time-out geeft meteen een melding, omdat de applicatie mogelijk nog tot rust is gebracht.

## Celgrootte

De standaardcel is 4 MiB. Een repository met kleine, verspreide schrijfacties, zoals een mailopslag, uploadt bij 1 MiB veel minder bytes, terwijl grote, geclusterde schrijfacties niets winnen bij een kleinere cel. `rdc backup churn` adviseert een grootte, en `--repo-cell-size mail=1M` past die toe bij `strategy set`.

Als u de celgrootte wijzigt, begint de repository weer met een volledige upload: elke cel wordt opnieuw geüpload en als actief in rekening gebracht totdat het bewaarbeleid de oude keten opruimt, en forks op het oude raster stoppen met ontdubbelen. Een geplande uitvoering wijzigt het raster nooit uit zichzelf. Een grootte die de image in meer dan 262.144 cellen zou verdelen, wordt geweigerd.

## Gerelateerd

- [Bewaarbeleid en opslag](/nl/docs/backup-restore-retention)
- [Geplande back-ups](/nl/docs/backup-restore-schedules)
- [Verifiëren en repareren](/nl/docs/backup-restore-verify)
