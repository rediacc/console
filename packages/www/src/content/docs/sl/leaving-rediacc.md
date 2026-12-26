---
title: "Odhod iz Rediacc"
description: "Vzemite vsako aplikacijo, njene podatke, ključe in konfiguracijo s seboj in jo poganjajte z običajnim orodjem Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: sl
sourceHash: "631e4f2935303e6f"
---

# Odhod iz Rediacc

Ti koraki preselijo aplikacijo na strežnik Linux brez Rediacc. Aplikacije medtem še naprej tečejo na svojih strojih. Koraka 1 in 2 opravite, preden plačljivi paket poteče. Koraki veljajo za repozitorije Docker na privzeti lokalni shrambi, ne za repozitorije Kubernetes ali Ceph. Posnetke stanja v lastni shrambi S3 stranke je mogoče brati samo z odprtim uporabniškim računom Rediacc, zato jih najprej prenesite.

- Novi strežnik potrebuje Docker s Compose in `cryptsetup`. Sliko prenesite nanj na zunanjem disku ali jo kopirajte z `rsync --sparse`.
- Na disku mora biti prostora za sliko, ki lahko doseže polno velikost repozitorija. Novi strežnik potrebuje prostor tudi za razpakirane datoteke.
- Ukazi uporabljajo oznako `latest` in konfiguracijo `rediacc`. Druga oznaka nadomesti `latest` v kazalcih in imenih datotek. Za drugo konfiguracijo dodajte `--config <name>`; njena datoteka je `<name>.json`.

## 1. Shranite konfiguracijo in ključe

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` pridobi najnovejšo konfiguracijo in jo obdrži na tej napravi. Ta korak preskočite, če konfiguracija nikoli ni bila v [shrambi konfiguracij](/sl/docs/config-storage).
2. Datoteko `~/.config/rediacc/rediacc.json` kopirajte na varno mesto. V njej so nešifrirani ključi SSH, ključ diska vsakega repozitorija in shranjene skrivnosti.
3. Druga dva ukaza izpišeta ključ diska enega repozitorija, to je polje `credential`, in njegove skrivnosti. Oboje shranite v upravljalnik gesel. Ukaza potrebujeta interaktivni terminal.
4. Če uporabljate glavno geslo, ostanejo skrivnosti v datoteki šifrirane in zgornja ukaza zahtevata geslo. `rdc config master-password remove` datoteko spremeni v nešifrirano besedilo.

## 2. Kopirajte aplikacijo in njene podatke

Aplikacija je ustavljena samo, dokler se kopira njena slika.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Aplikacijo znova zaženite z `rdc repo up my-app`, zadnjim zgornjim ukazom. Kopija je na disku kot `server-1/my-app.latest.<time>.img` in ne vsebuje poznejših sprememb. Za končno selitev prva dva ukaza zaženite še enkrat in aplikacijo pustite ustavljeno. Vsak zagon zapiše svojo datoteko. Z `--update` se pošljejo samo razlike, nova kopija pa nadomesti starejšo.

Za starejša stanja prenesite tudi gostovane varnostne kopije. `rdc backup manifests -o json` izpiše ID-je, vsakega z njegovim repozitorijem in strojem:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Vsak posnetek stanja dobi svojo datoteko, `my-app.latest.<snapshot>.img`, zato so lahko vsi v isti mapi. Žeton in možnosti so opisani na strani [Prenos varnostnih kopij](/sl/docs/backup-download).

## 3. Odprite kopijo brez Rediacc

Slika je standardni šifrirani disk Linux. Na katerem koli strežniku Linux z `cryptsetup` odprite najnovejšo datoteko in vnesite ključ diska iz koraka 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` ohrani lastništvo datotek, ki ga podatkovne zbirke potrebujejo. Slika, pridobljena s `--store`, leži neposredno v mapi, navedeni s `--to`, brez mape stroja.

## 4. Zaženite jo z običajnim orodjem Docker

Najprej spremenite datoteko compose:

1. Dodajte `ports:` za vsako storitev, ki mora biti dosegljiva. Prej je to opravljal posredniški strežnik Rediacc.
2. Nadomestite spremenljivke, ki jih nastavlja Rediacc, kot so `SERVICE_IP`, `DB_IP` in druga imena `<SERVICE>_IP`, ter `REDIACC_*`. Za povezovanje uporabite ime storitve, za poslušanje pa `0.0.0.0`.
3. Vsako spremenljivko `REDIACC_SECRET_<KEY>` in, pod `secrets:`, vsako pot do datoteke, ki jo zagotavlja Rediacc, nadomestite z lastno datoteko `.env` ali datoteko skrivnosti aplikacije.
4. Preselite poimenovane nosilce. Njihovi podatki so v `.rediacc/docker/data/volumes/<volume>/_data`.
5. Ročno zaženite, kar `up()` v datoteki Rediaccfile naredi, preden zažene vsebnike.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Pred zagonom preberite izpis ukaza `docker compose config`. Opozori na vsako spremenljivko, ki ni nastavljena. Compose se kljub temu zažene in uporabi prazno vrednost, tudi za pozabljeno skrivnost.

Imena storitev med vsebniki še naprej delujejo. Nato domeno usmerite na novi strežnik, s katerim koli povratnim posredniškim strežnikom za HTTPS.

## Kaj se zgodi, ko paket poteče

| Kaj | Po poteku |
|---|---|
| Aplikacije, ki tečejo | Tečejo naprej in jih je mogoče znova zagnati. Glejte [Kaj potrebuje posamezna operacija](/sl/docs/subscription-licensing-operations) |
| Podaljšanja licenc | Se nadaljujejo ne glede na število strojev |
| Gostovane varnostne kopije | Novih ni. Obnovitev in prenos delujeta 30 dni, nato se varnostne kopije izbrišejo. Opomniki prispejo po e-pošti |
| Varnostne kopije v lastni shrambi S3 stranke | Datoteke ostanejo v shrambi S3, vendar jih lahko bere samo odprt uporabniški račun Rediacc. Prenesite jih kot v koraku 2 z `--from <store-id>` |
| Zaprt uporabniški račun | Lastnik ga lahko obnovi 30 dni. Nato se uporabniški račun in njegovi podatki izbrišejo, vključno s shrambo konfiguracij |
