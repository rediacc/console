---
title: "Mentési célhelyek"
description: "Mentsen minden mentési stratégiával egynél több tárba, állítsa vissza az adatokat abból a tárból, amelyikben a legjobb pillanatkép van, és nézze meg célhelyenként egy-egy sorban az állapotot."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: hu
sourceHash: "b01b885de3164b32"
---

# Mentési célhelyek

Egy mentési stratégia egynél több tárba is írhat. Minden célhely külön helyreállítási pont saját pillanatképpel és állapotsorral, így egy hibás tár soha nem rontja el a másikat. Minden tár egy fiókhoz tartozik.

## Mentési tárak

Minden előfizetéshez tartozik egy `home` nevű tár, ide ír az a célhely, amely nem nevez meg tárat. Ezen kívül két további fajta regisztrálható.

- `hosted-r2`: egy második üzemeltetett régió. A regisztrációhoz azonosító és régió kell.
- `customer-s3`: egy bucket S3-on, RustFS-en vagy bármely S3-kompatibilis szolgáltatásban. A regisztrációhoz azonosító, a HTTPS végpont, a bucket, az aláírási régió (alapértelmezés: `us-east-1`) és egy hozzáférési kulcspár kell.

A gépen soha nincsenek meg az ügyfél bucketjének kulcsai, csak egyetlen tárra szóló, rövid élettartamú URL-ek.

A regisztráció a fiók API-hívása, nem `rdc` parancs: a `POST /backups/stores` regisztrál, a `GET /backups/stores` listáz, a `DELETE /backups/stores/<id>` pedig kivon a használatból. A módosításokhoz `backup:manage` hatókörű API-token kell, amelyet a szervezet jelenlegi tulajdonosa vagy adminisztrátora hozott létre, a listázáshoz pedig `backup:read`. Minden módosítás bekerül az auditnaplóba, és egyetlen lista sem jelenít meg titkot.

A kiszolgáló ellenőrzi a tárat, mielőtt elfogadná. Az ellenőrzőösszegeket ki nem kényszerítő tárakat elutasítja, a végpontnak HTTPS-t kell használnia a 443-as porton, és nem lehet belső hálózatban, a törlést elutasító tárat pedig kikapcsolt takarítással regisztrálja. Egy meglévő azonosító újbóli regisztrálása lecseréli a hitelesítő adatait. A tár nem vonható ki, amíg egy engedélyezett célhely megnevezi, a `home` pedig egyáltalán nem vonható ki.

A csomag korlátozza a tárak számát, a `home` tárat is beleértve: a Free licenccel 1, a Free csomagban 2, a Professional csomagban 3, a Business csomagban 5, az Enterprise csomagban 10.

## A célhely tárának megadása

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

A `--target <storeId>` csak `--destination` mellett használható, alapértelmezése `home`. Egy stratégia két engedélyezett célhelye nem nevezheti meg ugyanazt a tárat, a nem regisztrált tárat pedig a parancs elutasítja, és felsorolja a regisztrált azonosítókat.

Minden ütemezett futás engedélyezett célhelyenként egy pillanatképet készít, a megadás sorrendjében. Egy sikertelen célhely miatt a következő nem marad ki, a futás pedig akkor is nullától eltérő kóddal fejeződik be. A `--replicate-from <storeId>` a célhelyet olyan másolattá teszi, amelyet a fiókkiszolgáló tölt fel egy másik tárból, így a gép nem tölt fel oda semmit.

## Visszaállítás egy tárból

A `backup restore`, a `backup browse --at` és a `backup download --store` elfogadja a `--from <storeId>` kapcsolót.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

`--from` nélkül a fiókkiszolgáló rangsorolja a leszármazási vonalat tartalmazó tárakat, elsőként azt, amelynek legújabb pillanatképe átment a legutóbbi ellenőrzésen. A parancs ott kezdi, és akkor lép tovább, ha a hiba a tárhoz tartozik: kiszolgálóhiba, elutasított engedély vagy nem válaszoló végpont. A hiányzó, lejárt vagy sérült pillanatkép mindenhol egyformán viselkedik, ezért ilyenkor ez a hiba jelenik meg. `--from` esetén a parancs csak azt a tárat olvassa. Ha a rangsor nem olvasható, a parancs a `home` tárat használja.

## Állapot célhelyenként

Az `rdc backup status` célhelyenként egy sort ír ki: a tárat, a legutóbbi futást és eredményét, a legújabb pillanatképet, a legutóbbi ellenőrzés eredményét, és azt, hogy a takarítás be van-e kapcsolva. A legújabb pillanatkép a gép bármelyik adattáráé lehet, ezért további két oszlop nevez meg egyes adattárakat: a `stopped` azokat sorolja fel, amelyek saját mentése késésben van, a `noBackup` pedig azokat, amelyeknek nincs saját mentésük. Egy leállt mentés esetén a parancs 1-es kilépési kóddal ér véget. Egy hiányzó mentés esetén nem, mert egy ütemezés szándékosan is kihagyhat egy adattárat. Az olyan tár, amelyről a fiók nem tud jelentést adni, `-` jelet mutat, a kimaradt futások ellenőrzése pedig táranként történik.

## Kvóta és takarítás

Az üzemeltetett tárak a fizikailag egyedi tárolt bájtok alapján számítanak bele a csomag kvótájába, ezt az `rdc backup usage` mutatja. Az ügyfél bucketjében lévő bájtok nem számítanak bele, de a hozzá tárolt metaadatokat ugyanúgy mérjük, mint egy üzemeltetett tár esetében.

A kikapcsolt takarítású tár minden objektumot megtart. A rendszer a lejárt pillanatképeket már nem ajánlja fel visszaállításra, a bucket pedig addig növekszik, amíg ugyanazt az azonosítót törlési jogú kulcsokkal újra nem regisztrálják.

## Kapcsolódó oldalak

- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Megőrzés és tárhely](/hu/docs/backup-restore-retention)
- [Ütemezett biztonsági mentések](/hu/docs/backup-restore-schedules)
