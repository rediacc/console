---
title: "Cíle záloh"
description: "Ukládejte zálohy každé strategie do více úložišť, obnovujte z úložiště, které má nejlepší snímek, a čtěte jeden stavový řádek pro každý cíl."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: cs
sourceHash: "b01b885de3164b32"
---

# Cíle záloh

Zálohovací strategie může zapisovat do více než jednoho úložiště. Každý cíl je samostatný bod obnovy s vlastním snímkem a stavovým řádkem, takže porucha jednoho úložiště nikdy neohrozí jiné. Všechna úložiště patří k jednomu účtu.

## Úložiště

Každé předplatné má úložiště s názvem `home`, do kterého zapisuje cíl bez uvedeného úložiště. Registrovat lze další dva druhy.

- `hosted-r2`: druhý hostovaný region. Registrace vyžaduje id a region.
- `customer-s3`: bucket na S3, RustFS nebo jakékoli službě kompatibilní s S3. Registrace vyžaduje id, HTTPS endpoint, bucket, podpisový region (výchozí `us-east-1`) a jeden pár přístupových klíčů.

Stroj nikdy nedrží klíče k bucketu zákazníka, jen krátkodobé URL pro jedno úložiště.

Registrace probíhá voláním API účtu, ne příkazem `rdc`: `POST /backups/stores` registruje, `GET /backups/stores` vypisuje a `DELETE /backups/stores/<id>` úložiště vyřazuje. Změny vyžadují API token s oprávněním `backup:manage`, který vytvořil současný vlastník nebo správce organizace, a výpis vyžaduje `backup:read`. Každá změna se zapisuje do auditu a žádný výpis neukazuje tajný údaj.

Server úložiště před přijetím zkontroluje. Úložiště, která nevynucují kontrolní součty, jsou odmítnuta, endpoint musí používat HTTPS na portu 443 a nesmí být ve vnitřní síti a úložiště, které odmítne odstranění, se zaregistruje s vypnutým úklidem. Registrací existujícího id se vymění jeho přihlašovací údaje. Úložiště nelze vyřadit, dokud ho uvádí zapnutý cíl, a `home` vyřadit nelze.

Počet úložišť včetně `home` omezuje tarif: 1 s licencí Free, 2 v tarifu Free, 3 v tarifu Professional, 5 v tarifu Business a 10 v tarifu Enterprise.

## Určete úložiště cíle

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` vyžaduje `--destination` a jeho výchozí hodnota je `home`. Dva zapnuté cíle jedné strategie nemohou uvádět stejné úložiště a neregistrované úložiště je odmítnuto se seznamem registrovaných id.

Každé plánované spuštění pořídí jeden snímek pro každý zapnutý cíl, v pořadí, v jakém jsou cíle deklarované. Když jeden cíl selže, další se přesto zpracuje, ale běh skončí s nenulovým kódem. `--replicate-from <storeId>` udělá z cíle repliku, kterou server účtů plní z jiného úložiště, takže stroj do ní nic nenahrává.

## Obnovení z úložiště

`backup restore`, `backup browse --at` a `backup download --store` přijímají `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Bez `--from` seřadí server účtů úložiště, která obsahují danou linii. První je to, jehož nejnovější snímek prošel posledním ověřením. Příkaz začne tam a přejde na další, když je chyba na straně úložiště: chyba serveru, odmítnuté oprávnění nebo nereagující endpoint. Chybějící, prošlý nebo poškozený snímek vypadá všude stejně, proto se místo toho zobrazí tato chyba. S `--from` se čte jen dané úložiště. Pokud pořadí nelze načíst, použije se `home`.

## Stav podle cíle

`rdc backup status` vypíše jeden řádek pro každý cíl: úložiště, jeho poslední běh a výsledek, nejnovější snímek, výsledek posledního ověření a to, zda je zapnutý úklid. Nejnovější snímek může být z kteréhokoli repozitáře na stroji, proto další dva sloupce jmenují jednotlivé repozitáře: `stopped` uvádí ty, jejichž vlastní záloha je opožděná, a `noBackup` ty, které vlastní zálohu nemají. Při zastavené záloze skončí příkaz s návratovým kódem 1. Při chybějící ne, protože plán může repozitář vynechat záměrně. Úložiště, o kterém účet nemůže nic sdělit, ukazuje `-`. Kontrola zmeškaných běhů probíhá pro každé úložiště zvlášť.

## Kvóta a úklid

Hostovaná úložiště se započítávají do kvóty tarifu podle fyzicky uložených jedinečných bajtů, které ukazuje `rdc backup usage`. Bajty v bucketu zákazníka se nepočítají, ale metadata, která se k němu uchovávají, se měří stejně jako u hostovaného úložiště.

Úložiště s vypnutým úklidem uchovává všechny objekty. Prošlé snímky se přestanou nabízet k obnovení a bucket roste, dokud se stejné id znovu nezaregistruje s klíči, které smějí odstraňovat.

## Související

- [Zálohování a obnova](/cs/docs/backup-restore)
- [Uchovávání a úložiště](/cs/docs/backup-restore-retention)
- [Plánované zálohy](/cs/docs/backup-restore-schedules)
