---
title: Kiirjuhend
description: Paigalda rdc, lisa server ja käivita konteineriseeritud teenus krüptitud hoidlas.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: et
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kiirjuhend

Rediacc käitab krüptitud, eraldatud konteinerikeskkondi serverites, mis kuuluvad kliendile. Hoidla on üks krüptitud fail kettal; haagituna muutub see kaustaks oma Dockeri deemoni ja rakenduse andmetega. See leht viib värskest töökohast töötava teenuse ja selle hargnemiseni.

Kasutusel on kaks tööriista. `rdc` on CLI töökohas. Rediacci agent töötab serveris ja selle paigaldab `rdc machine setup`, seega serverisse ei paigaldata midagi käsitsi.

## CLI paigaldamine

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` kontrollib tööriistaketti ja SSH-võtit. Windows, paketihaldurid ja Docker on kaetud lehel [Installimine](/et/docs/installation); serveri nõuded on lehel [Nõuded](/et/docs/requirements).

## SSH-võtme andmine rdc-le

Server peab usaldama töökoha avalikku võtit.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Serveri lisamine ja seadistamine

Kui sul on konto, käivita enne serveri lisamist `rdc auth login` ja seejärel [`rdc vault enable`](/et/docs/config-storage-sync). Siis näitab kontoportaal selle arvuti servereid ja rakendusi.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Seadistus skannib hostivõtmed, paigaldab Rediacci agendi ja loob krüptitud andmehoidla. Valikud on lehel [Masina ülesseadmine](/et/docs/setup).

## Hoidla loomine ja käivitamine

1. Loo 2 GB hoidla. See haagitakse ja selle Dockeri deemon käivitub:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Loetle mallid ja rakenda üks. Hoidla vajab `docker-compose.yml` ja `Rediaccfile`, enne kui midagi käivituda saab:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Käivita teenused ja kontrolli seejärel olekut:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` haagib hoidla vajaduse korral.

## Töö hoidla sees

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code ja terminal avanevad hoidla liivakasti sees, kus `docker ps` loetleb ainult selle hoidla konteinerid. Tunnel edastab konteineri pordi aadressile `localhost`. Failiülekanne ja rohkem valikuid on lehel [Tööriistad](/et/docs/tools).

## Hoidla hargnemine

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Hargnemine on eraldatud koopia, mis jagab muutmata andmeid originaaliga, nii et see on valmis sekunditega, olenemata hoidla suurusest. See on ohutu koht migratsiooni või uuenduse testimiseks. Hargnemise kustutamine jätab originaali puutumata.

## Varundamine ja liigutamine

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Hetktõmmised lähevad tükihoidlasse ja vajavad kontoserverit ning litsentsitud hoidlat. `repo push` kopeerib hoidla teise masinasse. Ajakavade, säilituse ja taastamiste kohta vaata [Varundamine ja taastamine](/et/docs/backup-restore).

## Seotud

- [Repositooriumid](/et/docs/repositories) suuruse muutmiseks, hargnemiseks ja edendamiseks
- [Teenused](/et/docs/services) Rediaccfile'i jaoks
- [Võrgundus](/et/docs/networking) domeenide ja TLS-i jaoks
- [Arhitektuur](/et/docs/architecture) eraldatuse mudeli jaoks
- [Migratsioonijuhend](/et/docs/migration) olemasoleva projekti toomiseks
- [Rediacci reeglid](/et/docs/rules-of-rediacc) enne esimest tootmisjuurutust
- [Probleemide lahendamine](/et/docs/troubleshooting)
