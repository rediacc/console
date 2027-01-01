---
title: "A Rediacc elhagyása"
description: "Vigye ki minden alkalmazását, annak adatait, kulcsait és konfigurációját, és futtassa hagyományos Dockerrel."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: hu
sourceHash: "631e4f2935303e6f"
---

# A Rediacc elhagyása

Ezekkel a lépésekkel egy alkalmazást olyan Linux-kiszolgálóra helyezhet át, amelyen nem fut Rediacc. Az alkalmazások közben tovább futnak a gépeiken. Az 1. és a 2. lépést a fizetős csomag lejárta előtt végezze el. A lépések az alapértelmezett helyi tárhelyen lévő Docker-adattárakra vonatkoznak, a Kubernetes-adattárakra és a Cephre nem. A saját bucketben lévő pillanatképek csak nyitott Rediacc-fiókkal olvashatók, ezért előbb töltse le őket.

- Az új kiszolgálón Docker (Compose-zal) és `cryptsetup` szükséges. Vigye oda a lemezképet külső meghajtón, vagy másolja át az `rsync --sparse` paranccsal.
- A meghajtón legyen hely a lemezképnek, amely elérheti az adattár teljes méretét. Az új kiszolgálón a kicsomagolt fájloknak is kell hely.
- A parancsok a `latest` címkét és a `rediacc` konfigurációt használják. Más címke esetén az kerül a `latest` helyére a mutatókban és a fájlnevekben. Más konfigurációhoz adja meg a `--config <name>` kapcsolót; a fájlja `<name>.json`.

## 1. Mentse el a konfigurációt és a kulcsokat

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. Az `rdc vault disable` lekéri a legfrissebb konfigurációt, és ezen az eszközön tartja meg. Hagyja ki, ha a konfiguráció soha nem volt a [konfigurációtárban](/hu/docs/config-storage).
2. Másolja a `~/.config/rediacc/rediacc.json` fájlt biztonságos helyre. Titkosítatlanul tartalmazza az SSH-kulcsokat, minden adattár lemezkulcsát és a tárolt titkokat.
3. A másik két parancs kiírja egy adattár lemezkulcsát, vagyis a `credential` mezőt, valamint a titkait. Mindkettőt jelszókezelőben tárolja. Interaktív terminált igényelnek.
4. Mesterjelszó esetén a fájlban lévő titkok titkosítva maradnak, és a fenti parancsok bekérik a jelszót. Az `rdc config master-password remove` a fájlt titkosítatlan szöveggé alakítja.

## 2. Másolja le az alkalmazást és adatait

Az alkalmazás csak a lemezképe másolása alatt áll.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Indítsa el újra az alkalmazást az `rdc repo up my-app` paranccsal (ez a fenti utolsó parancs). A másolat a meghajtón a `server-1/my-app.latest.<time>.img` fájl, az utána történt változások nincsenek benne. A végleges átköltöztetéskor futtassa még egyszer az első két parancsot, és hagyja leállítva az alkalmazást. Minden futás saját fájlt ír. Az `--update` kapcsolóval csak a különbségeket küldi el, és az új másolat felváltja a régebbit.

Régebbi állapotokhoz töltse le az üzemeltetett mentéseket is. Az `rdc backup manifests -o json` felsorolja az azonosítókat, mindegyiket az adattárával és a gépével:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Minden pillanatkép saját fájlt kap (`my-app.latest.<snapshot>.img`), így egy mappában mind elfér. A token és a kapcsolók leírása a [Biztonsági mentés letöltése](/hu/docs/backup-download) oldalon található.

## 3. Nyissa meg a másolatot Rediacc nélkül

A lemezkép szabványos titkosított Linux-lemez. Bármely `cryptsetup` eszközzel rendelkező Linux-kiszolgálón nyissa meg a legújabb fájlt, és adja meg az 1. lépésben mentett lemezkulcsot:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

A `cp -a` megtartja a fájlok tulajdonosait, amire az adatbázisoknak szükségük van. A `--store` kapcsolóval letöltött lemezkép közvetlenül a `--to` után megadott mappába kerül, a gép mappája nélkül.

## 4. Indítsa el hagyományos Dockerrel

Előbb módosítsa a compose-fájlt:

1. Adjon `ports:` bejegyzést minden szolgáltatáshoz, amelynek elérhetőnek kell lennie. Ezt korábban a Rediacc proxyja végezte.
2. Cserélje le a Rediacc által beállított változókat, például a `SERVICE_IP`, a `DB_IP` és más `<SERVICE>_IP` neveket, valamint a `REDIACC_*` változókat. Csatlakozáshoz a szolgáltatás nevét használja, figyeléshez pedig a `0.0.0.0` címet.
3. Cseréljen le minden `REDIACC_SECRET_<KEY>` változót, és a `secrets:` alatt minden olyan fájlútvonalat, amelyet a Rediacc biztosít, az alkalmazás saját `.env` vagy titokfájljára.
4. Helyezze át a névvel ellátott köteteket. Az adataik a `.rediacc/docker/data/volumes/<volume>/_data` mappában vannak.
5. Futtassa le kézzel azt, amit a Rediaccfile `up()` függvénye a konténerek indítása előtt végez.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Indítás előtt olvassa el a `docker compose config` kimenetét. Figyelmeztet minden be nem állított változóra. A Compose ettől még elindul, és üres értéket használ, elfelejtett titok esetén is.

A szolgáltatásnevek a konténerek között továbbra is működnek. Ezután irányítsa a domaint az új kiszolgálóra, a HTTPS-hez bármilyen fordított proxyval.

## Mi történik a csomag lejárta után

| Mi | A lejárat után |
|---|---|
| Futó alkalmazások | Tovább futnak, és újraindíthatók. Lásd [Mi kell az egyes műveletekhez](/hu/docs/subscription-licensing-operations) |
| Licencmegújítások | Folytatódnak, a gépek számától függetlenül |
| Üzemeltetett mentések | Újak nem készülnek. A visszaállítás és a letöltés 30 napig működik, utána a mentések törlődnek. Emlékeztetők érkeznek e-mailben |
| Mentések az ügyfél saját bucketjében | A fájlok a bucketben maradnak, de csak nyitott Rediacc-fiók tudja olvasni őket. Töltse le őket a 2. lépés szerint, a `--from <store-id>` kapcsolóval |
| Bezárt fiók | A tulajdonos 30 napig visszaállíthatja. Utána a fiók és adatai törlődnek, a konfigurációtárral együtt |
