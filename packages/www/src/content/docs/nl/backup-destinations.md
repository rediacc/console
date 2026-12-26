---
title: "Back-upbestemmingen"
description: "Stuur elke back-upstrategie naar meer dan één opslag, herstel vanuit de opslag met de beste snapshot en lees per bestemming één statusregel."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: nl
sourceHash: "b01b885de3164b32"
---

# Back-upbestemmingen

Een back-upstrategie kan naar meer dan één opslag schrijven. Elke bestemming is een apart herstelpunt met een eigen snapshot en statusregel, dus een opslag die faalt, tast nooit een andere aan. Alle opslagen horen bij één account.

## Opslagen

Elk abonnement heeft een opslag met de naam `home`, waarnaar een bestemming schrijft die geen opslag noemt. Daarnaast kunt u twee soorten registreren.

- `hosted-r2`: een tweede gehoste regio. Voor de registratie geeft u een id en de regio op.
- `customer-s3`: een bucket op S3, RustFS of een andere S3-compatibele dienst. Voor de registratie geeft u een id, het HTTPS-eindpunt, de bucket, de ondertekeningsregio (standaard `us-east-1`) en één paar toegangssleutels op.

Een machine heeft nooit de sleutels van een bucket van een klant, alleen kortlevende URL's voor één opslag.

Registreren is een aanroep van de account-API, geen `rdc`-opdracht: `POST /backups/stores` registreert, `GET /backups/stores` toont de lijst en `DELETE /backups/stores/<id>` stelt buiten gebruik. Voor wijzigingen is een API-token met het recht `backup:manage` nodig, aangemaakt door een huidige eigenaar of beheerder van de organisatie, en voor het tonen van de lijst `backup:read`. Elke wijziging komt in het auditlogboek, en geen lijst toont een geheim.

De server controleert een opslag voordat hij die accepteert. Opslagen die geen checksums afdwingen, worden geweigerd, een eindpunt moet HTTPS op poort 443 gebruiken en mag niet in een intern netwerk staan, en een opslag die verwijderen weigert, wordt geregistreerd met opschonen uitgeschakeld. Als u een bestaand id opnieuw registreert, vervangt u de inloggegevens ervan. Een opslag kan niet buiten gebruik worden gesteld zolang een ingeschakelde bestemming die noemt, en `home` kan niet buiten gebruik worden gesteld.

Het abonnement beperkt het aantal opslagen, `home` meegeteld: 1 met de gratis licentie, 2 met het Free-abonnement, 3 met Professional, 5 met Business en 10 met Enterprise.

## De opslag van een bestemming opgeven

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

Bij `--target <storeId>` is `--destination` nodig, en de standaardwaarde is `home`. Twee ingeschakelde bestemmingen van één strategie kunnen niet dezelfde opslag noemen, en een niet-geregistreerde opslag wordt geweigerd met de lijst van geregistreerde id's.

Elke geplande uitvoering maakt per ingeschakelde bestemming één snapshot, in de volgorde waarin ze zijn opgegeven. Mislukt een bestemming, dan komt de volgende toch aan de beurt, en de uitvoering eindigt met een exitcode die niet nul is. `--replicate-from <storeId>` maakt van een bestemming een replica die de accountserver uit een andere opslag vult, dus de machine uploadt er niets naartoe.

## Herstellen vanuit een opslag

`backup restore`, `backup browse --at` en `backup download --store` accepteren `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Zonder `--from` rangschikt de accountserver de opslagen die de afstammingslijn bevatten, met als eerste de opslag waarvan de nieuwste snapshot de laatste verificatie heeft doorstaan. De opdracht begint daar en gaat door naar de volgende als de fout bij de opslag ligt: een serverfout, een geweigerde toegang of een eindpunt dat niet reageert. Een ontbrekende, verlopen of beschadigde snapshot ziet er overal hetzelfde uit, dus in dat geval ziet u meteen de fout. Met `--from` wordt alleen die opslag gelezen. Als de rangschikking niet kan worden gelezen, wordt `home` gebruikt.

## Status per bestemming

`rdc backup status` toont één regel per bestemming: de opslag, de laatste uitvoering en het resultaat, de nieuwste snapshot, het laatste verificatieresultaat en of opschonen is ingeschakeld. De nieuwste snapshot kan van elke repository op de machine zijn, daarom noemen twee extra kolommen afzonderlijke repository's: `stopped` somt de repository's op waarvan de eigen back-up achterstallig is, en `noBackup` die zonder eigen back-up. Bij een gestopte back-up eindigt de opdracht met afsluitcode 1. Bij een ontbrekende niet, omdat een planning een repository bewust kan overslaan. Een opslag waarover het account niets kan melden, toont `-`, en de controle op gemiste uitvoeringen loopt per opslag.

## Quotum en opschonen

Gehoste opslagen tellen mee voor het quotum van het abonnement op basis van fysiek unieke opgeslagen bytes, zoals `rdc backup usage` die toont. De bytes in een bucket van een klant tellen niet mee, maar de metadata die ervoor worden bewaard, worden gemeten zoals die van een gehoste opslag.

Een opslag met opschonen uitgeschakeld bewaart elk object. Verlopen snapshots worden niet meer voor herstel aangeboden, en de bucket blijft groeien totdat hetzelfde id opnieuw wordt geregistreerd met sleutels die mogen verwijderen.

## Gerelateerd

- [Back-up en herstel](/nl/docs/backup-restore)
- [Bewaarbeleid en opslag](/nl/docs/backup-restore-retention)
- [Geplande back-ups](/nl/docs/backup-restore-schedules)
