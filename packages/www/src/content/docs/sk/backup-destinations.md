---
title: "Ciele zálohovania"
description: "Posielajte každú stratégiu zálohovania do viacerých úložísk, obnovujte z úložiska s najlepšou snímkou a čítajte jeden riadok stavu pre každý cieľ."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: sk
sourceHash: "b01b885de3164b32"
---

# Ciele zálohovania

Stratégia zálohovania môže zapisovať do viacerých úložísk. Každý cieľ je samostatný bod obnovy s vlastnou snímkou a riadkom stavu, takže zlyhávajúce úložisko nikdy nepoškodí iné. Všetky úložiská patria jednému účtu.

## Úložiská

Každé predplatné má úložisko s názvom `home`, do ktorého zapisuje cieľ, ktorý žiadne úložisko neuvádza. Zaregistrovať možno ešte dva ďalšie druhy.

- `hosted-r2`: druhý hosťovaný región. Registrácia vyžaduje ID a región.
- `customer-s3`: bucket na S3, RustFS alebo ľubovoľnej službe kompatibilnej s S3. Registrácia vyžaduje ID, koncový bod HTTPS, bucket, podpisový región (predvolene `us-east-1`) a jednu dvojicu kľúčov S3 (access key).

Stroj nikdy nedrží kľúče k bucketu zákazníka, iba krátkodobé URL pre jedno úložisko.

Registrácia je volanie API účtu, nie príkaz `rdc`: `POST /backups/stores` registruje, `GET /backups/stores` vypisuje a `DELETE /backups/stores/<id>` vyraďuje. Zmeny vyžadujú token API s rozsahom `backup:manage`, ktorý vytvoril aktuálny vlastník alebo správca organizácie, a výpis vyžaduje `backup:read`. Každá zmena sa zapisuje do auditu a žiadny výpis neukazuje tajný údaj.

Server úložisko pred prijatím skontroluje. Úložiská, ktoré nevynucujú kontrolné súčty, odmietne, koncové body musia používať HTTPS na porte 443 a nesmú byť v internej sieti. Úložisko, ktoré odmietne mazanie, sa zaregistruje s vypnutým čistením. Registrácia existujúceho ID vymení jeho prihlasovacie údaje. Úložisko nemožno vyradiť, kým ho uvádza zapnutý cieľ, a `home` nemožno vyradiť vôbec.

Balík obmedzuje počet úložísk vrátane `home`: 1 s licenciou Free, 2 v balíku Free, 3 v balíku Professional, 5 v balíku Business a 10 v balíku Enterprise.

## Určenie úložiska pre cieľ

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` vyžaduje `--destination` a predvolene je `home`. Dva zapnuté ciele jednej stratégie nemôžu uvádzať to isté úložisko a nezaregistrované úložisko sa odmietne so zoznamom zaregistrovaných ID.

Každý plánovaný beh urobí jednu snímku pre každý zapnutý cieľ v poradí, v akom sú uvedené. Zlyhanie jedného cieľa nezastaví ďalší a beh sa aj tak skončí s nenulovým kódom. `--replicate-from <storeId>` urobí z cieľa repliku, ktorú server účtov napĺňa z iného úložiska, takže stroj do nej nič nenahráva.

## Obnovenie z úložiska

`backup restore`, `backup browse --at` a `backup download --store` prijímajú `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Bez `--from` server účtov zoradí úložiská, ktoré obsahujú danú líniu, pričom prvé je to, ktorého najnovšia snímka prešla poslednou kontrolou. Príkaz začne tam a pokračuje ďalej, ak je chyba na strane úložiska: chyba servera, odmietnuté oprávnenie alebo nereagujúci koncový bod. Chýbajúca, vypršaná alebo poškodená snímka vyzerá všade rovnako, preto sa namiesto toho zobrazí táto chyba. S `--from` sa číta iba dané úložisko. Ak sa poradie nedá prečítať, použije sa `home`.

## Stav podľa cieľa

`rdc backup status` vypíše jeden riadok pre každý cieľ: úložisko, jeho posledný beh a výsledok, najnovšiu snímku, výsledok poslednej kontroly a to, či je zapnuté čistenie. Najnovšia snímka môže byť z ktoréhokoľvek repozitára na stroji, preto dva ďalšie stĺpce uvádzajú jednotlivé repozitáre: `stopped` tie, ktorých vlastná záloha mešká, a `noBackup` tie, ktoré nemajú žiadnu vlastnú zálohu. Zastavená záloha ukončí príkaz s návratovým kódom 1. Chýbajúca nie, pretože plán môže repozitár vynechať zámerne. Úložisko, o ktorom účet nevie podať správu, ukazuje `-` a kontrola zmeškaných behov prebieha pre každé úložisko.

## Kvóta a čistenie

Hosťované úložiská sa do kvóty balíka započítavajú podľa fyzicky uložených jedinečných bajtov, ktoré zobrazuje `rdc backup usage`. Bajty v buckete zákazníka sa nepočítajú, ale metadáta, ktoré sa preň uchovávajú, sa merajú rovnako ako pri hosťovanom úložisku.

Úložisko s vypnutým čistením si ponechá každý objekt. Vypršané snímky sa prestanú ponúkať na obnovenie a bucket rastie, kým sa to isté ID znova nezaregistruje s kľúčmi, ktoré môžu mazať.

## Súvisiace

- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Uchovávanie záloh a úložisko](/sk/docs/backup-restore-retention)
- [Plánované zálohy](/sk/docs/backup-restore-schedules)
