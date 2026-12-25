---
title: "Biztonsági mentés letöltése"
description: "Egy adattár titkosított lemezképének másolása helyi könyvtárba vagy külső meghajtóra, pillanatképenként egy fájl megtartása, vagy a lemezkép újraépítése a mentési tárból, gép nélkül."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: hu
sourceHash: "081d4435f059ca03"
---

# Biztonsági mentés letöltése

Az `rdc backup download` egy adattár titkosított lemezképének másolatát tartja meg egy helyi könyvtárban vagy külső meghajtón. A másolat ugyanaz a titkosított adat, amely a gépen van, és az azt megnyitó lemezkulcs a konfigurációban marad, ezért úgy őrizheti meg biztonságosan, ha a konfigurációt regisztrálja a [konfigurációtárban](/hu/docs/config-storage). A lemezkulcs nélkül a lemezkép nem nyitható meg.

## Letöltés egy gépről

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Csatolja a meghajtót. A `--to` csak létező, írható könyvtár lehet; a parancs soha nem hozza létre.
2. Futtassa a parancsot. Minden futás ideiglenes pillanatképet készít az adattárról, rsynckel elküldi a különbségeket, és a sha256 értéket összeveti a gép pillanatképével.
3. A lemezképet itt találja: `<machine>/<name>.<tag>.<time>.img`, mellette egy `.state.json` fájllal.

Minden futás saját fájlt ír, ezért a korábbi másolatok megmaradnak. Az átvitel és a hely megtakarításához adja hozzá az `--update` kapcsolót: a futás ekkor a legújabb korábbi másolatot rsync-delta segítségével az új pillanatképpé alakítja, és a célhelyen csak egy másolatnyi hely kell, nem kettő. A régebbi másolat utána már nem létezik, a kimenet pedig mindkét pillanatképet megnevezi. Az `--update <file>` másik másolatot választ. A szabad helyet a parancs előbb ellenőrzi.

Hasznos kapcsolók: az `--all -m <machine>` a gép minden grand adattárát lemásolja (az `--include-forks` a forkokat is hozzáveszi), a `--bwlimit <rate>` korlátozza a sávszélességet (`100Mbps`, `12.5M`), a `--checkpoint` előbb befagyasztja az adattárat, a `--retries <n>` a hálózati hiba utáni újrapróbálkozások számát állítja be (alapértelmezés szerint 3), a `--skip-verify` kihagyja a sha256-összehasonlítást, a `--skip-space-check` pedig elutasítás helyett figyelmeztet, ha a szabad hely esetleg kevés.

### Megszakított futások

Az állapotfájl rögzíti a `status` értéket, amely `incomplete` (nem használható) marad, amíg egy futás ellenőrzése meg nem történik. Megszakítás után futtassa újra ugyanazt a parancsot. Ez csak a különbségeket küldi el, és 0 kóddal lép ki, amint az állapot `complete`.

### Követelmények és meghajtók

Az átvitelhez helyben rsync 3.1.3 vagy újabb szükséges, SFTP-tartalékmegoldás nincs. macOS-en futtassa a `brew install rsync` parancsot, mert a rendszerrel szállított openrsync nem képes erre. Windowson telepítse az MSYS2-t rsynckel, vagy használja az asztali alkalmazást. A FAT32 nem tud 4 GiB-nál nagyobb fájlt tárolni, ezért a parancs elutasítja a futást. A ritka fájlokat (sparse file) nem támogató exFAT a teljes látszólagos méretet tárolja.

## Letöltés a mentési tárból

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

A `--store` a lemezképet a darabtárból (chunk store) építi újra, gép bevonása nélkül. Pontosan egy adattárnevet fogad el, és a fenti, gépről letöltéshez tartozó kapcsolók egyikét sem, mert a tárból való letöltés minden darabot ellenőriz, és magától folytatódik.

- **Token.** A `REDIACC_TOKEN` számára a `backup:read` és a `backup:restore` hatókör szükséges. A CLI-bejelentkezés soha nem tartalmazza a `backup:restore` hatókört, ezért a tokent a portál API-tokenek oldalán hozza létre, egy csapatra, a szervezet tulajdonosaként vagy adminisztrátoraként.
- **Pillanatkép.** A megnevezett adattár legújabb pillanatképe töltődik le. A forknak saját pillanatképei vannak, ezért `name:tag` alakban nevezze meg. Az `--at <time|snapshot>` másikat választ, a `--from <storeId>` pedig egy megnevezett [tárból](/hu/docs/backup-destinations) olvas.
- **Szkript.** Ha az adattár mentései két gépről származnak, és az `rdc` nem tudja eldönteni, melyik gépről van szó, a szkriptből indított parancsot elutasítja. Nevezze meg egyszer a gépet `mail@<machine>` alakban, és ugyanaz a parancs minden éjjel működik. Ha a gép nem szerepel a konfigurációban, az elutasítás kiír egy kódot, amelyet a neve helyett használhat.
- **Folytatás.** A megszakított letöltés megtartja a részleges másolatot, és ugyanaz a parancs folytatja.

A lemezkép helye: `<dir>/<name>.<tag>.<snapshot>.img`. A `<snapshot>` a pillanatkép UTC szerinti ideje és rövid azonosítója, így minden pillanatkép saját fájlt kap, és egy letöltés soha nem módosít egy másikat. Linuxon kívül titkosítva marad, és helyben nem nyitható meg, ezért küldje el egy Linux-gépre az `rdc backup upload` paranccsal.

Az átvitel és a hely megtakarításához az `--update <file>` az ugyanabban a könyvtárban lévő régebbi lemezképet alakítja a letöltött pillanatképpé. A régebbi lemezkép utána már nem létezik, a kimenet pedig mindkét pillanatképet megnevezi.

## Másolat visszatöltése

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

Az `rdc backup upload` egy letöltött lemezképet küld egy gépre, és új adattárként regisztrálja. Megszakítás után az átvitel folytatódik, a gép pedig ellenőrzi a sha256 értéket, és elhelyezés előtt megerősíti, hogy a lemezkép érvényes titkosított adattár. A lemezkulcsot a lemezkép melletti állapotfájl adja, vagy ha a fájl elveszett, a `--from-repo <name>` nevezi meg azt az adattárat, amelyik adja. További kapcsolók: az `--as <name>` elnevezi az adattárat, a `--datastore <name>` kiválasztja a datastore-t, az `--up` elindítja, a `--bwlimit` és a `--retries` a letöltéssel megegyező, a `--skip-verify` pedig kihagyja a sha256-összehasonlítást.

A feltöltött lemezkép az ügyfél saját, visszatérő adata. Az első licencének kiadását a gépek száma soha nem késlelteti, még akkor sem, ha az adattár napokkal később vagy egy másik, ugyanazzal a konfigurációval rendelkező számítógépről indul. Ha a fiók nem ismeri azt az adattárat, amelyről a lemezkép készült, a licenc új műveletnek számít, és az `rdc` ezt még az átvitel előtt közli. Egy régebbi `rdc`, amely az első licenc előtt módosítja a konfigurációt, elveszíti az eredetet, és a licenc ekkor új műveletnek számít: ezért előbb frissítsen minden `rdc`-t, amely ezt a konfigurációt használja.

## Elárvult átviteli pillanatképek

Egy erőszakosan leállított átvitel hátrahagyhatja a pillanatképét. Az `rdc machine prune <machine>` eltávolítja (a `--dry-run` előbb felsorolja).

## Kapcsolódó oldalak

- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Gépek közötti másolás](/hu/docs/backup-restore-machine-copy)
- [Takarítás](/hu/docs/pruning)
