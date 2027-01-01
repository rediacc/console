---
title: "Probleemide lahendamine"
description: "Parandused levinud SSH-, seadistus-, hoidla-, teenuse-, Dockeri- ja terminaliprobleemidele ning kuidas toega ühendust võtta."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: et
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# Probleemide lahendamine

Enamik probleeme ilmneb ühes mõnest kohast: SSH-ühendus, masina seadistus, hoidla teenused või selle Dockeri deemon. Alusta käsuga `rdc doctor`, mis kontrollib CLI-d, Rediacci agenti, Dockerit ja aktiivset konfiguratsiooni ning väljub koodiga `0`, `1` (hoiatused) või `2` (vead).

## SSH-ühendus ebaõnnestub

1. Testi ühendust käsuga `rdc term connect server-1 -c "hostname"`. See kontrollib DNS-i, SSH-porti ja võtmega autentimist ühes sammus.
2. Kinnita aadress, kasutaja ja port käsuga `rdc machine list`.
3. Ühendu käsitsi käsuga `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, et eraldada CLI probleem võrguprobleemist.
4. Värskenda hostivõtmeid käsuga `rdc machine scan-keys server-1`.

## Hostivõtme mittesobivus

Uuesti paigaldatud server või muutunud SSH-võtmed tekitavad teate „host key verification failed“. Too värsked võtmed, mis uuendab konfiguratsiooni:

```bash
rdc machine scan-keys server-1
```

## Masina seadistus ebaõnnestub

- SSH-kasutaja vajab paroolita `sudo`.
- Server vajab vaba kettaruumi.
- Käivita uuesti lipuga `--debug` sõnaohtliku väljundi jaoks: `rdc machine setup server-1 --debug`.

Distributsioonipõhised põhjused (SELinux, AppArmor, paketihaldurid, puuduv tuumamoodul) on lehel [Probleemide lahendamine: distributsioonid](/et/docs/troubleshooting-distributions).

## Hoidla loomine ebaõnnestub

- Kinnita, et masina seadistus lõppes, nii et andmehoidla on olemas.
- Kontrolli vaba kettaruumi.
- Käivita seadistus uuesti, et Rediacci agent uuesti paigaldada, kui see puudub.

## Teenused ei käivitu

1. Kontrolli, et Rediaccfile on kehtiv Bash.
2. Kontrolli, et see kutsub `renet compose --`, mitte `docker compose` ([Teenused](/et/docs/services)).
3. Kontrolli, et tõmmiseid saab tõmmata, näiteks käsuga `renet compose -- pull` funktsioonis `up()`.
4. Loe konteineri logisid:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Luba keelatud

- Hoidlatoimingud töötavad serveris käsu `sudo` kaudu, seega peab SSH-kasutajal olema selle kasutamise luba.
- Kontrolli andmehoidla kataloogi õigusi.

## Dockeri probleemid

Konteinerid hosti Dockeris hoidla oma asemel, võrk puudub käsu `docker run` sees ja deemon, mis ebaõnnestub Rediacci agendi uuenduse järel, on kaetud lehel [Probleemide lahendamine: Docker](/et/docs/troubleshooting-docker).

## VS Code'i õigusvead

Viga, näiteks `scp: ... Permission denied` käsul `rdc vscode connect`, tuleb failidest, mille vanema Rediacci agendi versiooni seanss maha jättis. Praegused versioonid parandavad omandi ühendumisel. Kui viga püsib, [taaskäivita hoidla deemon](/et/docs/troubleshooting-docker) ja ühendu uuesti.

## Terminal ei avane

- Käivita käsud otse käsuga `rdc term connect server-1 -c "ls -la"`.
- Lisa `--external`, et sundida eraldi terminaliakent.
- Linuxis paigalda `gnome-terminal`, `xterm` või mõni muu terminaliemulaator.

## Toega ühenduse võtmine

Kui need parandused ei aita, saadab portaali leht Support (`/account/support`) sõnumi Rediacci meeskonnale. Vastuseid oodatakse 48 tunni jooksul.

1. Käivita `rdc doctor` ja hoia selle väljund alles.
2. Vali teema: General Inquiry, Technical Support, Partnership, Disaster Recovery või Other.
3. Kirjelda probleemi koos käsu, veateksti ja asjaomase masinaga.
4. Vali **Send Message**.

## Seotud

- [Jälgimine](/et/docs/monitoring)
- [Probleemide lahendamine: Docker](/et/docs/troubleshooting-docker)
- [Teenused](/et/docs/services)
- [Nõuded](/et/docs/requirements)
