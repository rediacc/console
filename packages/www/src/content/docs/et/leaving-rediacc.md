---
title: "Rediaccist lahkumine"
description: "Võta iga rakendus koos andmete, võtmete ja konfiguratsiooniga kaasa ning käita seda tavalise Dockeriga."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: et
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Rediaccist lahkumine

Need sammud viivad rakenduse Linuxi serverisse, kus Rediaccit ei ole. Rakendused töötavad seni oma masinates edasi. Tee sammud 1 ja 2 enne tasulise paketi lõppu. Need kehtivad vaikimisi kohalikus salvestuses olevatele Dockeri hoidlatele, mitte Kubernetese hoidlatele ega Cephile. Sinu enda bucket'is olevaid hetktõmmiseid saab lugeda ainult avatud Rediacci kontoga, seega laadi need enne alla.

- Uus server vajab Dockerit koos Compose'iga ja tööriista `cryptsetup`. Vii tõmmis sinna välisel kettal või kopeeri see käsuga `rsync --sparse`.
- Kettal peab olema ruumi tõmmisele, mis võib ulatuda hoidla täissuuruseni. Uues serveris peab ruumi olema ka lahtipakitud failidele.
- Käsud kasutavad silti `latest` ja konfiguratsiooni `rediacc`. Muu silt asendab viitades ja failinimedes sõna `latest`. Muu konfiguratsiooni jaoks lisa `--config <name>`; selle fail on `<name>.json`.

## 1. Salvesta konfiguratsioon ja võtmed

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` toob uusima konfiguratsiooni ja jätab selle sellesse seadmesse. Jäta käsk vahele, kui konfiguratsioon pole kunagi [konfiguratsioonisalves](/et/docs/config-storage) olnud.
2. Kopeeri `~/.config/rediacc/rediacc.json` turvalisse kohta. Failis on lihttekstina SSH-võtmed, iga hoidla kettavõti ja salvestatud saladused.
3. Ülejäänud kaks käsku näitavad ühe hoidla kettavõtit, mis on väli `credential`, ja selle saladusi. Hoia mõlemat paroolihalduris. Käsud vajavad interaktiivset terminali.
4. Ülemparooli korral jäävad saladused failis krüptituks ja ülalolevad käsud küsivad parooli. `rdc config master-password remove` muudab faili lihttekstiks.

## 2. Kopeeri rakendus ja selle andmed

Rakendus seisab ainult tõmmise kopeerimise ajal.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Käivita rakendus uuesti käsuga `rdc repo up my-app`, mis on ülal viimane käsk. Koopia on kettal failina `server-1/my-app.latest.<time>.img` ja hilisemaid muudatusi selles pole. Lõplikuks kolimiseks käivita kaks esimest käsku veel kord ja jäta rakendus seisma. Iga käivitus kirjutab oma faili. Valikuga `--update` saadetakse ainult erinevused ja uus koopia asendab vanema.

Varasemate seisude jaoks laadi alla ka majutatud varukoopiad. Tunnuseid näitab `rdc backup manifests -o json`, igaüht koos hoidla ja masinaga:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Iga hetktõmmis saab oma faili, `my-app.latest.<snapshot>.img`, nii et kõik mahuvad ühte kausta. Token ja valikud on lehel [Varukoopia allalaadimine](/et/docs/backup-download).

## 3. Ava koopia ilma Rediaccita

Tõmmis on tavaline krüpteeritud Linuxi ketas. Ava uusim fail mis tahes Linuxi serveris, kus on `cryptsetup`, ja sisesta sammu 1 kettavõti:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` säilitab failide omanikud, mida andmebaasid vajavad. Valikuga `--store` toodud tõmmis on otse kaustas, mille annab `--to`, ilma masina kaustata.

## 4. Käivita see tavalise Dockeriga

Kohanda kõigepealt compose-faili:

1. Lisa `ports:` igale teenusele, mis peab olema kättesaadav. Seni tegi seda Rediacci puhverserver.
2. Asenda muutujad, mille määrab Rediacc, näiteks `SERVICE_IP`, `DB_IP` ja muud nimed kujul `<SERVICE>_IP` ning `REDIACC_*`. Kasuta ühendumiseks teenuse nime ja kuulamiseks aadressi `0.0.0.0`.
3. Asenda iga muutuja `REDIACC_SECRET_<KEY>` ja jaotises `secrets:` iga failitee, mille annab Rediacc, rakenduse enda `.env`- või saladusefailiga.
4. Vii üle nimega köited. Nende andmed on kataloogis `.rediacc/docker/data/volumes/<volume>/_data`.
5. Tee käsitsi see, mida `up()` Rediaccfile'is enne konteinerite käivitamist teeb.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Loe enne käivitamist käsu `docker compose config` väljundit. See hoiatab iga määramata muutuja eest. Compose käivitub siiski ja kasutab tühja väärtust, ka unustatud saladuse korral.

Teenusenimed toimivad konteinerite vahel edasi. Seejärel suuna domeen uude serverisse, HTTPS-i jaoks sinu valitud pöördproksiga.

## Mis juhtub pärast paketi lõppu

| Mis | Pärast lõppu |
|---|---|
| Töötavad rakendused | Töötavad edasi ja neid saab taaskäivitada. Vaata [Mida iga toiming vajab](/et/docs/subscription-licensing-operations) |
| Litsentside uuendused | Jätkuvad masinate arvust olenemata |
| Majutatud varukoopiad | Uusi ei teki. Taastamine ja allalaadimine toimivad 30 päeva, seejärel varukoopiad kustutatakse. Meeldetuletused tulevad e-postiga |
| Varukoopiad sinu enda bucket'is | Failid jäävad bucket'isse, kuid neid saab lugeda ainult avatud Rediacci kontoga. Laadi need alla nagu sammus 2, valikuga `--from <store-id>` |
| Suletud konto | Omanik saab selle 30 päeva jooksul taastada. Seejärel kustutatakse konto ja selle andmed, ka konfiguratsioonisalv |
