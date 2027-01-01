---
title: "Rediacc lietošanas izbeigšana"
description: "Izņemiet katru lietotni, tās datus, atslēgas un konfigurāciju un darbiniet to ar parastu Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: lv
sourceHash: "631e4f2935303e6f"
---

# Rediacc lietošanas izbeigšana

Šie soļi pārceļ lietotni uz Linux serveri, kurā nedarbojas Rediacc. Pa to laiku lietotnes turpina darboties savās ierīcēs. Izpildiet 1. un 2. soli, pirms beidzas maksas plāns. Tie attiecas uz Docker repozitorijiem noklusējuma lokālajā krātuvē, nevis uz Kubernetes repozitorijiem vai Ceph. Momentuzņēmumus paša klienta krātuvē (bucket) var nolasīt tikai ar atvērtu Rediacc kontu, tāpēc vispirms tos lejupielādējiet.

- Jaunajam serverim vajadzīgs Docker ar Compose un `cryptsetup`. Pārnesiet attēlu uz turieni ārējā diskā vai nokopējiet to ar `rsync --sparse`.
- Diskā jābūt vietai attēlam, kas var sasniegt pilnu repozitorija izmēru. Jaunajā serverī jābūt vietai arī atpakotajiem failiem.
- Komandās izmantota birka `latest` un konfigurācija `rediacc`. Cita birka aizstāj `latest` norādēs un failu nosaukumos. Ja izmantojat citu konfigurāciju, pievienojiet `--config <name>`; tās fails ir `<name>.json`.

## 1. Saglabājiet konfigurāciju un atslēgas

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` iegūst jaunāko konfigurāciju un saglabā to šajā ierīcē. Izlaidiet to, ja konfigurācija nekad nav bijusi [konfigurāciju krātuvē](/lv/docs/config-storage).
2. Nokopējiet `~/.config/rediacc/rediacc.json` drošā vietā. Tajā atklātā tekstā ir SSH atslēgas, katra repozitorija diska atslēga un saglabātie noslēpumi.
3. Pārējās divas komandas izdrukā viena repozitorija diska atslēgu, kas ir lauks `credential`, un tā noslēpumus. Saglabājiet abus paroļu pārvaldniekā. Šīm komandām vajadzīgs interaktīvs terminālis.
4. Ja ir galvenā parole, noslēpumi failā paliek šifrēti, un iepriekš minētās komandas prasa paroli. `rdc config master-password remove` pārvērš failu atklātā tekstā.

## 2. Nokopējiet lietotni un tās datus

Lietotne ir apturēta tikai tik ilgi, kamēr tiek kopēts tās attēls.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Palaidiet lietotni vēlreiz ar `rdc repo up my-app`, pēdējo no iepriekš minētajām komandām. Kopija diskā ir `server-1/my-app.latest.<time>.img`, un pēc tās veiktās izmaiņas tajā nav. Galīgajai pārcelšanai izpildiet pirmās divas komandas vēlreiz un atstājiet lietotni apturētu. Katra izpilde ieraksta savu failu. Ar `--update` tiek nosūtītas tikai atšķirības, un jaunā kopija aizstāj vecāko.

Vecākiem stāvokļiem lejupielādējiet arī mitinātās rezerves kopijas. `rdc backup manifests -o json` uzskaita identifikatorus, katru ar savu repozitoriju un ierīci:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Katrs momentuzņēmums saņem savu failu, `my-app.latest.<snapshot>.img`, tāpēc vienā mapē var būt tie visi. Pilnvara un opcijas aprakstītas lapā [Rezerves kopijas lejupielāde](/lv/docs/backup-download).

## 3. Atveriet kopiju bez Rediacc

Attēls ir standarta šifrēts Linux disks. Jebkurā Linux serverī ar `cryptsetup` atveriet jaunāko failu un ievadiet 1. solī iegūto diska atslēgu:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` saglabā failu īpašniekus, kas datubāzēm ir vajadzīgi. Ar `--store` iegūts attēls atrodas tieši mapē, kas norādīta ar `--to`, bez ierīces mapes.

## 4. Palaidiet to ar parastu Docker

Vispirms pielāgojiet compose failu:

1. Pievienojiet `ports:` katram pakalpojumam, kam jābūt sasniedzamam. Agrāk to darīja Rediacc starpniekserveris.
2. Aizstājiet mainīgos, ko iestata Rediacc, piemēram, `SERVICE_IP`, `DB_IP` un citus `<SERVICE>_IP` nosaukumus, kā arī `REDIACC_*`. Savienojumam lietojiet pakalpojuma nosaukumu, bet klausīšanai `0.0.0.0`.
3. Aizstājiet katru mainīgo `REDIACC_SECRET_<KEY>` un sadaļā `secrets:` katru Rediacc nodrošinātu faila ceļu ar lietotnes pašas `.env` vai noslēpuma failu.
4. Pārvietojiet nosauktos sējumus. To dati ir mapē `.rediacc/docker/data/volumes/<volume>/_data`.
5. Izpildiet ar roku to, ko Rediaccfile funkcija `up()` dara pirms konteineru palaišanas.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Pirms palaišanas izlasiet `docker compose config` izvadi. Tā brīdina par katru mainīgo, kas nav iestatīts. Compose startē tik un tā un izmanto tukšu vērtību, arī aizmirsta noslēpuma gadījumā.

Pakalpojumu nosaukumi starp konteineriem turpina darboties. Pēc tam novirziet domēnu uz jauno serveri, HTTPS nodrošināšanai izmantojot jebkuru reverso starpniekserveri.

## Kas notiek pēc plāna beigām

| Kas | Pēc beigām |
|---|---|
| Palaistās lietotnes | Turpina darboties, un tās var restartēt. Skatiet [Kas vajadzīgs katrai darbībai](/lv/docs/subscription-licensing-operations) |
| Licenču pagarināšana | Turpinās, lai cik daudz būtu ierīču |
| Mitinātās rezerves kopijas | Jaunas netiek veidotas. Atjaunošana un lejupielāde darbojas 30 dienas, pēc tam rezerves kopijas tiek dzēstas. Atgādinājumi pienāk e-pastā |
| Rezerves kopijas paša klienta krātuvē (bucket) | Faili paliek krātuvē, bet nolasīt tos var tikai ar atvērtu Rediacc kontu. Lejupielādējiet tos kā 2. solī, ar `--from <store-id>` |
| Slēgts konts | Īpašnieks to var atjaunot 30 dienu laikā. Pēc tam konts un tā dati tiek dzēsti, arī konfigurāciju krātuve |
