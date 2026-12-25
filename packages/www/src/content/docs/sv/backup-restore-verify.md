---
title: "Verifiera och reparera säkerhetskopior"
description: "Kontrollera att ögonblicksbilder går att återställa, pröva disknyckeln, reparera skadade block, rädda det som finns kvar och läs felvarningar."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: sv
sourceHash: "c85e91efbd4a61a6"
---

# Verifiera och reparera säkerhetskopior

Att en ögonblicksbild har laddats upp betyder inte att den går att återställa. Varje ögonblicksbild har en verifieringsstatus, och kontrollerna nedan ändrar den.

| Status | Sätts av | Visar |
|-------|--------|--------|
| `unverified` | Varje ny ögonblicksbild | Ingenting ännu |
| `verified` | Stickprovet efter en körning, `--deep` eller en felfri `--store`-genomgång | Hashvärdena för ankaret eller de lagrade blocken stämmer |
| `proven` | `rdc backup check` eller `--restore-test` | Disknyckeln öppnar verkligt innehåll |
| `failed` | En kontroll som hittade ett problem | Går inte att lita på |

En ögonblicksbild med `failed` förblir underkänd tills en kontroll som läste samma data godkänns. Gallringen behåller också den nyaste `verified` och den nyaste `proven` ögonblicksbilden i varje ström, och det går inte att ta bort någon av dem.

## Kör en kontroll

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` beräknar om hashvärdet för varje cell på maskinen.
- `--store` låter servern beräkna om hashvärdet för varje lagrat block och namnge de som saknas eller är skadade. Kontrollen omfattar repositoryt med dess forkar och dess kopior på andra maskiner, eftersom de delar block.
- `--restore-test` återställer ankarets ögonblicksbild från lagret under ett tillfälligt namn, jämför den och tar bort kopian. `--restore-to <machine>` kör testet på en annan maskin när källan saknar ledigt utrymme.
- `rdc backup check` tar den nyaste ögonblicksbilden av det här repositoryt som kommer från dess maskin, öppnar innehållsförteckningen med disknyckeln och återställer en fil till en tillfällig katalog. Kontrollera en fork som `name:tag`. `--path <file>` väljer filen. En ögonblicksbild utan lagrad förteckning blir inte `proven`.

De tre första kan inte kombineras. Schemalagda körningar har ingen disknyckel, så `check` och `--restore-test` körs från CLI:t. En `check` varje månad och ett `--restore-test` varje kvartal är rimliga intervall.

## Schemalagd verifiering

`rdc backup schedule` lägger till ett stickprov på slumpvisa celler efter varje körning och en daglig timer som verifierar ett helt repository per körning och går igenom alla i tur och ordning. Blocket `verify` i en strategi ställer in detta.

## Pröva återställningen på varje maskin

En maskin där en återställning aldrig har provats är inte säkerhetskopierad.

1. Kör `rdc backup snapshot my-app`.
2. Bekräfta den med `rdc backup manifests my-app -o json`.
3. Kör `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Jämför kopian och kör sedan `rdc repo delete my-app-drill --yes`.

Repositoryt i drift rörs inte. Låt en eventuell äldre lösning för säkerhetskopiering fortsätta tills detta har lyckats.

## Reparera och rädda

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` låter servern läsa om varje skadat objekt, ta bort det bara om det fortfarande är fel och ladda upp cellen på nytt från maskinens ankare. Kommandot körs inte medan en säkerhetskopiering av repositoryt eller dess forkar pågår. Det markerar berörda ögonblicksbilder som `failed` och avslutas med en felkod när ankaret saknar ett block. `--dry-run` ändrar ingenting.

`--salvage` är för ögonblicksbilder som inte går att reparera. Återställningen sker bara under ett nytt namn, skriver skadade celler som hål, listar dem med byteintervall och avslutas med en felkod och `restored-damaged`. Ett hål i repositoryts krypteringshuvud gör att avbildningen inte går att öppna, men en enskild fil som ligger utanför en skadad cell kan fortfarande återställas med `--path`.

## Nycklar för förteckningar

Ögonblicksbildernas förteckningar förseglas mot en publik nyckel som CLI:t installerar när schemat driftsätts. `rdc backup toc-key sync my-app --dry-run` kontrollerar den, och `--replace` byter ut en avvikande nyckel. En ögonblicksbild utan förteckning går fortfarande att återställa i sin helhet.

## Felvarningar

En misslyckad ögonblicksbild eller verifiering, eller en ström som slutar rapportera, rapporteras till kontot i ett dagligt sammanfattningsmejl per abonnemang. Det styrs av inställningen för säkerhetskopiornas status på sidan Aviseringar i portalen. `rdc machine health` visar en misslyckad verifiering och avslutas med en felkod. Repositoryn med skyddsmål har dessutom egna varningar, se [Säkerhetskopior på kritisk nivå](/sv/docs/backup-restore-critical).

## Relaterat

- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Ögonblicksbilder](/sv/docs/backup-restore-snapshots)
