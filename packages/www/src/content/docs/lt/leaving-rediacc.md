---
title: "Pasitraukimas iš Rediacc"
description: "Išsineškite kiekvieną programą, jos duomenis, raktus bei konfigūraciją ir paleiskite su įprastu Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: lt
sourceHash: "631e4f2935303e6f"
---

# Pasitraukimas iš Rediacc

Šiais žingsniais programa perkeliama į Linux serverį, kuriame neveikia Rediacc. Tuo metu programos toliau veikia savo įrenginiuose. 1 ir 2 žingsnius atlikite prieš pasibaigiant mokamam planui. Jie skirti Docker saugykloms numatytojoje vietinėje duomenų saugykloje, o ne Kubernetes saugykloms ar Ceph. Momentines kopijas, esančias paties kliento talpykloje (bucket), galima perskaityti tik su atvira Rediacc paskyra, todėl pirmiausia jas atsisiųskite.

- Naujame serveryje reikia Docker su Compose ir `cryptsetup`. Atvaizdą ten atgabenkite išoriniu disku arba nukopijuokite komanda `rsync --sparse`.
- Diske turi pakakti vietos atvaizdui, kuris gali siekti visą saugyklos dydį. Naujame serveryje taip pat reikia vietos išpakuotiems failams.
- Komandose naudojama žyma `latest` ir konfigūracija `rediacc`. Jei žyma kita, rodyklėse ir failų pavadinimuose vietoj `latest` rašykite ją. Kitai konfigūracijai pridėkite `--config <name>`; jos failas yra `<name>.json`.

## 1. Įrašykite konfigūraciją ir raktus

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` paima naujausią konfigūraciją ir palieka ją šiame įrenginyje. Praleiskite šią komandą, jei konfigūracija niekada nebuvo [konfigūracijų duomenų saugykloje](/lt/docs/config-storage).
2. Nukopijuokite `~/.config/rediacc/rediacc.json` į saugią vietą. Jame atviru tekstu laikomi SSH raktai, kiekvienos saugyklos disko raktas ir išsaugotos paslaptys.
3. Kitos dvi komandos išveda vienos saugyklos disko raktą, t. y. lauką `credential`, ir jos paslaptis. Viską įrašykite į slaptažodžių tvarkytuvę. Šioms komandoms reikia interaktyvaus terminalo.
4. Jei nustatytas pagrindinis slaptažodis, paslaptys faile lieka užšifruotos, o aukščiau nurodytos komandos paprašo slaptažodžio. `rdc config master-password remove` paverčia failą atviru tekstu.

## 2. Nukopijuokite programą ir jos duomenis

Programa sustabdoma tik tol, kol kopijuojamas jos atvaizdas.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Programą vėl paleiskite komanda `rdc repo up my-app`, tai paskutinė aukščiau nurodyta komanda. Kopija diske yra `server-1/my-app.latest.<time>.img`, o vėliau atliktų pakeitimų joje nėra. Galutiniam perkėlimui dar kartą paleiskite pirmąsias dvi komandas ir palikite programą sustabdytą. Kiekvienas paleidimas įrašo atskirą failą. Su `--update` siunčiami tik skirtumai, o nauja kopija pakeičia senesnę.

Jei reikia senesnių būsenų, atsisiųskite ir Rediacc debesijoje saugomas atsargines kopijas. `rdc backup manifests -o json` išvardija jų ID, prie kiekvieno nurodydama saugyklą ir įrenginį:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Kiekviena momentinė kopija gauna atskirą failą `my-app.latest.<snapshot>.img`, todėl visos telpa viename aplanke. Apie žetoną ir parinktis skaitykite puslapyje [Atsarginės kopijos atsisiuntimas](/lt/docs/backup-download).

## 3. Atverkite kopiją be Rediacc

Atvaizdas yra standartinis šifruotas Linux diskas. Bet kuriame Linux serveryje su `cryptsetup` atverkite naujausią failą ir įveskite saugyklos disko raktą iš 1 žingsnio:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` išsaugo failų savininkus, kurių reikia duomenų bazėms. Su `--store` paimtas atvaizdas yra tiesiai aplanke, nurodytame su `--to`, be įrenginio aplanko.

## 4. Paleiskite su įprastu Docker

Pirmiausia pakeiskite compose failą:

1. Pridėkite `ports:` kiekvienai paslaugai, kuri turi būti pasiekiama. Anksčiau tai darė Rediacc tarpinis serveris.
2. Pakeiskite Rediacc nustatomus kintamuosius, pavyzdžiui, `SERVICE_IP`, `DB_IP` ir kitus `<SERVICE>_IP` pavadinimus bei `REDIACC_*`. Jungdamiesi naudokite paslaugos pavadinimą, o klausymuisi `0.0.0.0`.
3. Kiekvieną `REDIACC_SECRET_<KEY>` kintamąjį ir, skiltyje `secrets:`, kiekvieną Rediacc teikiamą failo kelią pakeiskite programos `.env` arba paslapties failu.
4. Perkelkite pavadintus tomus (volumes). Jų duomenys yra `.rediacc/docker/data/volumes/<volume>/_data`.
5. Rankiniu būdu įvykdykite tai, ką Rediaccfile funkcija `up()` daro prieš paleisdama konteinerius.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Prieš paleisdami perskaitykite `docker compose config` išvestį. Ji įspėja apie kiekvieną nenustatytą kintamąjį. Compose vis tiek paleidžia ir naudoja tuščią reikšmę, taip pat ir pamirštai paslapčiai.

Paslaugų pavadinimai tarp konteinerių veikia toliau. Tada nukreipkite domeną į naują serverį, HTTPS naudodami bet kurį atvirkštinį tarpinį serverį.

## Kas nutinka pasibaigus planui

| Kas | Po pabaigos |
|---|---|
| Veikiančios programos | Veikia toliau ir gali būti paleistos iš naujo. Žr. [Ko reikia kiekvienai operacijai](/lt/docs/subscription-licensing-operations) |
| Licencijų pratęsimai | Tęsiasi, kad ir kiek būtų įrenginių |
| Rediacc debesijoje saugomos atsarginės kopijos | Naujų nedaroma. Atkūrimas ir atsisiuntimas veikia 30 dienų, tada atsarginės kopijos ištrinamos. Priminimai siunčiami el. paštu |
| Atsarginės kopijos paties kliento talpykloje (bucket) | Failai lieka talpykloje, bet juos perskaityti gali tik atvira Rediacc paskyra. Atsisiųskite juos kaip 2 žingsnyje, su `--from <store-id>` |
| Uždaryta paskyra | Savininkas gali ją atkurti per 30 dienų. Po to paskyra ir jos duomenys ištrinami, įskaitant konfigūracijų duomenų saugyklą |
