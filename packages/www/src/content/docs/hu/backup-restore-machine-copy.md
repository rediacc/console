---
title: "Gépek közötti másolás"
description: "Küldjön adattárat másik gépre, kérje le onnan, nézze meg, mit hagyott ott a küldés, és költöztessen adattárat gépek között."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: hu
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Gépek közötti másolás

Az `rdc repo push` és az `rdc repo pull` SSH-n keresztül másol titkosított adattárat két, a konfigurációban már szereplő gép között. A másolásban sem a fiókkiszolgáló, sem felhőtárhely nem vesz részt. Mindkét parancshoz érvényes adattárlicenc kell, a Free licenc is elegendő ([Mi kell az egyes műveletekhez](/hu/docs/subscription-licensing-operations)). Időpont szerinti előzményekhez inkább a [pillanatképeket](/hu/docs/backup-restore-snapshots) használja.

Mindegyik parancs egyetlen adattárra hat, amelyet hivatkozással címez meg (`name`, `name:tag` vagy `name@machine`). Nincs olyan formája, amely az összes adattárra vonatkozna.

## Fork egy másik gépen

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

A parancs ideiglenes forkot készít, elküldi a `server-1` gépre, eltávolítja az ideiglenes forkot az első gépről, és a másik gépen elindítja a másolatot. A konfiguráció `my-app-server-1:staging` néven rögzíti. `--up` nélkül a másolat nem indul el.

- Az eredeti tovább fut, és nem változik.
- Az alkalmazás minden adata átkerül, a tárolt jelszavak is. Az erőforráskorlátok nem kerülnek át.
- Megszakadás után futtassa újra ugyanazt a parancsot. Onnan folytatja, ahol abbamaradt.

Ha a `server-1` gépnek nincs domainje, a másolatnak nincs nyilvános címe. Így adhat neki címet:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Küldés

```bash
rdc repo push my-app --to server-1
```

A lemezkép azonos GUID-dal másolódik, tehát ez biztonsági mentés vagy költöztetés, nem fork. Független másolathoz [készítsen forkot a másik gépen](#a-fork-on-another-machine). Az első küldés a teljes lemezképet viszi át. A későbbi küldések csak a megváltozott blokkokat küldik egy megtartott alaplemezképhez képest, kapcsolók nélkül. A másolat mentési artefaktumként érkezik meg, nem futó adattárként. Futó adattár így lesz belőle:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Kapcsoló | Hatás |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Cél. A tárhelynevet a parancs elutasítja |
| `--provision <provider>` | A célgép létrehozása felhőszolgáltatón keresztül, ha hiányzik |
| `--checkpoint` | Ez a verzió nem fogadja el. Az alkalmazás a saját lemezéről indul |
| `--force` | Meglévő mentés felülírása |
| `--bwlimit <limit>` | Átviteli korlát, például `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Az alaplemezkép vagy a blokkszintű delta stratégia kifejezett megadása |

## Lekérés

```bash
rdc repo pull my-app --from server-1 --up
```

1. Ha az adattár csatolva van, válassza le. A lekérés nem hajlandó lecserélni a használatban lévő adattárat, a könyvtáralapút sem.
2. Futtassa a lekérést. A `--from-machine`, a `--force`, a `--bwlimit`, a `--delta-base` és a `--strategy` ugyanúgy működik, mint a küldésnél.
3. Az `--up` kapcsolóval egy paranccsal csatolhatja és telepítheti, vagy futtassa utána az `rdc repo up` parancsot.

## Amikor a célhelyen lévő másolat újabb lehet

A küldés vagy a lekérés csak akkor cseréli le a célhelyén lévő másolatot, ha az a küldött tartalom egy korábbi állapota. Minden szokásos frissítés ilyen, és a rendszer semmit sem kérdez.

| A célhelyen lévő másolat | Mi történik |
|-----------------------------|--------------|
| Az, amit egy innen indított korábbi átvitel hagyott ott | Lecserélődik |
| Azóta használták ott, vagy valami mást tettek a helyére | Az átvitel még bármi elküldése előtt elutasításra kerül, `--force` mellett is |
| Semmi nem bizonyítja, melyik a régebbi | Félre lesz téve, és az átvitel folytatódik |

Az átvitel eredménye megnevezi a félretett másolatot, a méretével és az utolsó írásával együtt. Megmarad, amíg egy ember nem törli. Az `rdc machine health` jelzi, és az elutasított átviteleket is jelzi, 1-es kilépési kóddal, amíg valaki nem dönt. A másolatot tároló gépen ez a parancs mindegyiket megmutatja, azokkal a parancsokkal együtt, amelyek visszahozzák vagy törlik:

```bash
sudo renet repository put-aside --list
```

Frissítés után az első átvitel egyszer félretehet egy másolatot, mert korábbi átvitel nem hagyott bejegyzést. Adattáranként egy másolat marad meg. Ha egy második válik kétségessé, az átvitel elutasításra kerül.

Egy tartalék másolat (standby) elindítása használatnak számít, és a következő rá irányuló küldés elutasításra kerül. Tartalék másolat kipróbálásához forkolja ott a másolatot, és a forkot indítsa el.

Az írás az időpontja alapján számít. Az rdc nem veszi észre azt az írást, amely egy könyvtáralapú adattárban lévő fájlnak pontosan a régi időpontját adja vissza, ahogyan az `rsync --inplace -t` vagy egy VeraCrypt-konténer teheti.

A lekérés nem ellenőrzi előre a szabad helyet. A lekérő gépen legfeljebb az adattár méretének megfelelő helyre van szüksége. Ha a lemez megtelik, a lekérés sikertelen, a letöltött adatok törlődnek, és az ott lévő másolat változatlan marad.

Erről az átvitelt indító rdc dönt, ezért minden számítógépen és minden küldő feladatban naprakész rdc szükséges.

## Mit hagyott ott a küldés

```bash
rdc repo list --machine server-1
```

A másolat a saját neve alatt jelenik meg. A nyers GUID-ot mutató második sor a megtartott alap, amely a következő küldést növekményessé teszi. Az `rdc backup list --machine <machine>` csak az ütemezett futások `hot/` és `cold/` mappáit olvassa, ezért az elküldött másolatot nem mutatja.

## Költöztetés

```bash
rdc repo migrate my-app@server-1 --to server-2
```

A költöztetés két fázisban visz át adatot: tömeges másolás, miközben az adattár fut, majd rövid leállás a különbség átviteléhez. Az adattár átköltözik: utána a régi gépen semmi nem fut. A lemeze ott legalább 7 napig megmarad, a `--keep-source` kapcsolóval pedig addig, amíg egy ember nem törli. Lásd: [a régi lemez](/hu/docs/repositories-migrate#the-old-disk). A küldés érintetlenül hagyja a forrást.

| Kapcsoló | Hatás |
|--------|--------|
| `--provision <provider>` | A célgép létrehozása szolgáltatón keresztül, például `hetzner` vagy `linode` |
| `--checkpoint` | Ez a verzió nem fogadja el. Az alkalmazás a saját lemezéről indul |
| `--skip-dns` | A DNS-rekordok frissítésének kihagyása |
| `--bwlimit`, `--delta-base`, `--strategy` | Ugyanaz, mint a küldésnél |

## Kapcsolódó oldalak

- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Biztonsági mentés letöltése](/hu/docs/backup-download)
- [Adattárak](/hu/docs/repositories)
