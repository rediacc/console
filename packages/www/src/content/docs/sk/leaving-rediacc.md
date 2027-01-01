---
title: "Odchod od Rediacc"
description: "Odneste si každú aplikáciu, jej údaje, kľúče a konfiguráciu a prevádzkujte ju cez bežný Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: sk
sourceHash: "631e4f2935303e6f"
---

# Odchod od Rediacc

Tieto kroky presunú aplikáciu na server so systémom Linux, na ktorom nebeží Rediacc. Aplikácie medzitým bežia na svojich strojoch ďalej. Kroky 1 a 2 urobte pred koncom plateného balíka. Týkajú sa repozitárov Docker na predvolenom lokálnom úložisku, nie repozitárov Kubernetes ani Ceph. Snímky vo vlastnom buckete zákazníka sa dajú čítať iba s otvoreným účtom Rediacc, preto si ich stiahnite najprv.

- Nový server potrebuje Docker s Compose a `cryptsetup`. Preneste naň obraz na externom disku alebo ho skopírujte pomocou `rsync --sparse`.
- Na disku musí byť miesto pre obraz, ktorý môže dosiahnuť plnú veľkosť repozitára. Nový server potrebuje miesto aj pre rozbalené súbory.
- Príkazy používajú tag `latest` a konfiguráciu `rediacc`. Iný tag nahradí `latest` v ukazovateľoch a názvoch súborov. Pri inej konfigurácii pridajte `--config <name>`. Jej súbor je `<name>.json`.

## 1. Uloženie konfigurácie a kľúčov

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` stiahne najnovšiu konfiguráciu a ponechá ju v tomto zariadení. Ak konfigurácia nikdy nebola v [úložisku konfigurácií](/sk/docs/config-storage), tento krok preskočte.
2. Skopírujte `~/.config/rediacc/rediacc.json` na bezpečné miesto. Obsahuje kľúče SSH, kľúč disku každého repozitára a uložené tajomstvá ako čistý text.
3. Ďalšie dva príkazy vypíšu kľúč disku jedného repozitára, čiže pole `credential`, a jeho tajomstvá. Obe si uložte do správcu hesiel. Príkazy potrebujú interaktívny terminál.
4. Ak používate hlavné heslo, tajomstvá v súbore zostávajú zašifrované a uvedené príkazy si heslo vypýtajú. `rdc config master-password remove` zmení súbor na čistý text.

## 2. Kopírovanie aplikácie a jej údajov

Aplikácia je zastavená iba počas kopírovania jej obrazu.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Aplikáciu znova spustíte príkazom `rdc repo up my-app`, teda posledným z uvedených príkazov. Kópia je na disku ako `server-1/my-app.latest.<time>.img` a neobsahuje zmeny urobené po jej vytvorení. Pri konečnom presune spustite prvé dva príkazy ešte raz a aplikáciu nechajte zastavenú. Každé spustenie zapíše vlastný súbor. S prepínačom `--update` sa odošlú iba rozdiely a nová kópia nahradí staršiu.

Ak chcete staršie stavy, stiahnite aj hosťované zálohy. `rdc backup manifests -o json` vypíše ich ID, každé s jeho repozitárom a strojom:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Každá snímka dostane vlastný súbor `my-app.latest.<snapshot>.img`, takže sa všetky zmestia do jedného priečinka. Token a voľby opisuje [Stiahnutie zálohy](/sk/docs/backup-download).

## 3. Otvorenie kópie bez Rediacc

Obraz je štandardný šifrovaný disk systému Linux. Na ľubovoľnom serveri so systémom Linux a nástrojom `cryptsetup` otvorte najnovší súbor a zadajte kľúč disku z kroku 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` zachová vlastníkov súborov, ktorých databázy potrebujú. Obraz stiahnutý s prepínačom `--store` leží priamo v priečinku zadanom cez `--to`, bez priečinka stroja.

## 4. Spustenie cez bežný Docker

Najprv upravte súbor compose:

1. Pridajte `ports:` pre každú službu, ktorá musí byť dostupná. Predtým to robil proxy server Rediacc.
2. Nahraďte premenné, ktoré nastavuje Rediacc, napríklad `SERVICE_IP`, `DB_IP` a ďalšie názvy `<SERVICE>_IP`, a tiež `REDIACC_*`. Na pripojenie používajte názov služby a na počúvanie `0.0.0.0`.
3. Nahraďte každú premennú `REDIACC_SECRET_<KEY>` a v časti `secrets:` každú cestu k súboru, ktorú poskytuje Rediacc, vlastným súborom aplikácie `.env` alebo súborom s tajomstvom.
4. Presuňte pomenované zväzky. Ich údaje sú v `.rediacc/docker/data/volumes/<volume>/_data`.
5. To, čo robí funkcia `up()` v súbore Rediaccfile pred spustením kontajnerov, vykonajte ručne.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Pred spustením si prečítajte výstup `docker compose config`. Upozorní na každú premennú, ktorá nie je nastavená. Compose sa aj tak spustí a použije prázdnu hodnotu, a to aj pri zabudnutom tajomstve.

Názvy služieb medzi kontajnermi fungujú ďalej. Potom nasmerujte doménu na nový server s ľubovoľným reverzným proxy serverom pre HTTPS.

## Čo sa stane po skončení balíka

| Čo | Po skončení |
|---|---|
| Bežiace aplikácie | Bežia ďalej a dajú sa reštartovať. Pozrite si [Čo ktorá operácia vyžaduje](/sk/docs/subscription-licensing-operations) |
| Predlžovanie licencií | Pokračuje, bez ohľadu na počet strojov |
| Hosťované zálohy | Nové sa nevytvárajú. Obnovenie a stiahnutie fungujú 30 dní, potom sa zálohy odstránia. Pripomienky chodia e-mailom |
| Zálohy vo vlastnom buckete zákazníka | Súbory zostávajú v buckete, ale prečítať ich vie iba otvorený účet Rediacc. Stiahnite ich ako v kroku 2, s prepínačom `--from <store-id>` |
| Zatvorený účet | Vlastník ho môže 30 dní obnoviť. Potom sa účet a jeho údaje odstránia, vrátane úložiska konfigurácií |
