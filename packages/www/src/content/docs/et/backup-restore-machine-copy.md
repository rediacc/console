---
title: "Masinatevahelised koopiad"
description: "Push hoidla teise masinasse, pull see tagasi, vaata, mida push jättis, ja migreeri hoidla masinate vahel."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: et
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Masinatevahelised koopiad

`rdc repo push` ja `rdc repo pull` kopeerivad krüptitud hoidla kahe seadistuses juba oleva masina vahel SSH kaudu. Kopeerimine ise ei kasuta kontoserverit ega pilvesalvestust. Mõlemad käsud vajavad kehtivat hoidla litsentsi ja Tasuta litsentsist piisab ([Mida iga toiming vajab](/et/docs/subscription-licensing-operations)). Ajalise ajaloo jaoks kasuta selle asemel [hetktõmmiseid](/et/docs/backup-restore-snapshots).

Iga käsk töötab ühe hoidlaga, mida adresseeritakse viitega (`name`, `name:tag` või `name@machine`). Kõigi hoidlate vormi pole.

## Hargnemine teises masinas

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

See teeb ajutise hargnemise, saadab selle masinasse `server-1`, eemaldab ajutise hargnemise esimesest masinast ja käivitab koopia teises masinas. Seadistuses on see kirjas nimega `my-app-server-1:staging`. Ilma liputa `--up` koopiat ei käivitata.

- Originaal töötab edasi ja seda ei muudeta.
- Kaasa lähevad kõik rakenduse andmed, ka salvestatud paroolid. Kaasa lähevad ka ressursipiirangud.
- Kui töö katkeb, käivita sama käsk uuesti. See jätkab sealt, kus pooleli jäi.

Kui masinal `server-1` pole domeeni, pole koopial avalikku aadressi. Nii saad sellele aadressi anda:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

Tõmmis kopeeritakse sama GUID-iga, seega on see varukoopia või migratsioon, mitte hargnemine. Sõltumatu koopia saamiseks [tee hargnemine teise masinasse](#a-fork-on-another-machine). Esimene push kannab kogu tõmmist. Hilisemad pushid saadavad ainult muutunud plokid säilitatud aluse suhtes, ilma lippudeta. Koopia maandub varukoopia artefaktina, mitte töötava hoidlana. Muuda see selliseks käsuga:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Valik | Mõju |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Sihtkoht. Salvestuse nimest keeldutakse |
| `--provision <provider>` | Loo sihtmärk pilveteenuse pakkuja kaudu, kui see puudub |
| `--checkpoint` | Selles versioonis seda vastu ei võeta. Rakendus käivitub oma kettalt |
| `--force` | Kirjuta olemasolev varukoopia üle |
| `--bwlimit <limit>` | Ülekande ülempiir, näiteks `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Vali alustõmmis või plokkdelta strateegia selgesõnaliselt |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Eemalda hoidla haakimine, kui see on haagitud. Pull keeldub asendamast kasutusel olevat hoidlat, sealhulgas kataloogipõhist.
2. Käivita pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` ja `--strategy` vastavad pushile.
3. Anna `--up`, et haakida ja juurutada samas käsus, või käivita pärast `rdc repo up`.

## Kui sihtkohas olev koopia võib olla uuem

Push või pull asendab sihtkohas oleva koopia ainult siis, kui see koopia on saadetava varasem olek. Iga tavaline värskendamine on just selline ja midagi ei küsita.

| Sihtkohas olev koopia | Mis juhtub |
|-----------------------------|--------------|
| On see, mille varasem ülekanne siit sinna jättis | Asendatakse |
| Seda on seal vahepeal kasutatud või selle asemele on pandud midagi muud | Ülekanne lükatakse tagasi enne, kui midagi saadetakse, ka lipuga `--force` |
| Miski ei tõesta, kumb on vanem | Tõstetakse kõrvale ja ülekanne jätkub |

Ülekande tulemus nimetab kõrvale tõstetud koopia koos selle suuruse ja viimase kirjutamisega. See jääb alles, kuni inimene selle kustutab. `rdc machine health` teatab sellest ja teatab ka tagasi lükatud ülekannetest, väljumiskoodiga 1, kuni keegi otsustab. Masinas, mis koopiat hoiab, näitab see iga koopiat koos käskudega, mis selle tagasi toovad või kustutavad:

```bash
sudo renet repository put-aside --list
```

Esimene ülekanne pärast uuendust võib ühe korra koopia kõrvale tõsta, sest ükski varasem ülekanne ei jätnud kirjet. Iga hoidla kohta hoitakse alles üks koopia. Kui ka teine on kahtluse all, lükatakse ülekanne tagasi.

Ootekoopia käivitamine loetakse selle kasutamiseks ja järgmine push sellele lükatakse tagasi. Ootekoopia proovimiseks tee seal koopiast hargnemine ja käivita hargnemine.

Kirjutamist arvestatakse selle aja järgi. rdc ei näe kirjutamist, mis annab kataloogipõhise hoidla failile tagasi täpselt selle vana ajatempli, nagu võivad teha `rsync --inplace -t` või VeraCrypti konteiner.

Pull ei kontrolli enne vaba ruumi. See vajab tõmbavas masinas kuni hoidla suuruse jagu ruumi. Kui ketas saab täis, pull ebaõnnestub, allalaaditu eemaldatakse ja seal olev koopia jääb endiseks.

Selle üle otsustab see rdc, mis ülekande alustab, seega vajab iga arvuti ja iga pushi tegev töö ajakohast rdc-d.

## Vaata, mida push jättis

```bash
rdc repo list --machine server-1
```

Koopia ilmub oma nime all. Teine rida toore GUID-iga on säilitatud alus, mis teeb järgmise pushi inkrementaalseks. `rdc backup list --machine <machine>` loeb ainult ajastatud käivituste kaustu `hot/` ja `cold/`, seega ei näita see pushitud koopiat.

## Migreerimine

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migratsioon kannab üle kahes faasis: hulgikopeerimine, kuni hoidla töötab, ja lühike peatus deltale. See liigutab hoidla: pärast seda ei tööta vanas masinas midagi. Hoidla ketast hoitakse seal vähemalt 7 päeva või lipuga `--keep-source` seni, kuni inimene selle kustutab. Vaata jaotist [Vana ketas](/et/docs/repositories-migrate#the-old-disk). Push jätab allika puutumata.

| Valik | Mõju |
|--------|--------|
| `--provision <provider>` | Loo sihtmärk pakkuja kaudu, näiteks `hetzner` või `linode` |
| `--checkpoint` | Selles versioonis seda vastu ei võeta. Rakendus käivitub oma kettalt |
| `--skip-dns` | Jäta DNS-kirjete uuendamine vahele |
| `--bwlimit`, `--delta-base`, `--strategy` | Nagu pushil |

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Varukoopia allalaadimine](/et/docs/backup-download)
- [Repositooriumid](/et/docs/repositories)
