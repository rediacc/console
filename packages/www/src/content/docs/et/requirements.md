---
title: Nõuded
description: Toetatud töökoha- ja serveriplatvormid Rediacci käitamiseks.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: et
sourceHash: "73c335819c2ec181"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Nõuded

Kasutusel on kaks masinat: töökoht, mis käitab CLI-d `rdc`, ja üks või mitu serverit, mis hoidlaid majutavad. Töökoht juhib servereid SSH kaudu, seega erinevad nõuded mõlemal poolel.

## Töökoht

| Platvorm | Miinimum |
|----------|---------|
| macOS | 12 (Monterey), Intel või Apple Silicon |
| Linux x86_64 | glibc 2.31 või uuem (Ubuntu 20.04, Debian 11, Fedora 34 või uuem) |
| Windows | 10, PowerShelli paigaldaja kaudu |

Töökoht vajab ka SSH-võtmepaari ja võrguligipääsu iga serveri SSH-pordile (vaikimisi 22). Alpine 3.19+ ja Arch Linux saavad samuti CLI-d paigaldada, kuid mitte serveritena. Vaata [Installimine](/et/docs/installation).

## Server

Server käitab Rediacci agenti juurena. See hoiab iga hoidla krüpteerituna ja annab igaühele oma eraldatud Dockeri deemoni. Selle kohta, milline tööriist kus töötab, vaata [CLI ja serveriagent](/et/docs/rdc-vs-renet).

### Toetatud operatsioonisüsteemid

Viit distributsiooni testitakse igal pull-requestil ja need on ainsad toetatud. Kõik töötavad arhitektuuril `x86_64`.

| OS | Versioon | Tuum | Kohustuslik ligipääsukontroll |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (soovitatav) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor saadaval |
| Fedora | 43 | 6.12 | SELinux jõustav |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, koos UEK-ga | UEK | SELinux jõustav |

Teised systemd distributsioonid koos Dockeriga võivad töötada, kuid võivad uuendusel märkamatult katki minna.

Rediacci krüptitud salvestus vajab tuuma salvestusmoodulit, mida RHEL 10 tavaline tuum ei sisalda, seega ei saa Rocky Linux 10, AlmaLinux 10 ja RHEL 10 olla serverid. Oracle Linux 10 saab, sest selle Unbreakable Enterprise Kernel (UEK) sisaldab seda.

### Oracle Linux 10: Landlocki lubamine

Landlock on UEK-sse sisse ehitatud, kuid puudub vaike-alglaadimisloendist ning hoidla kestad ja ülekanded vajavad seda. Lisa see ja taaskäivita:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Turvapoliitikad

Seadistus ei paigalda kohandatud SELinuxi poliitikat ega AppArmori profiili. Hoidla konteinerid töötavad hosti vaikekonteineripoliitika all igas toetatud OS-is. Ainus erand on kontrollpunkti ja taastamise jaoks märgitud konteiner, mis töötab ilma AppArmori piiramiseta. Hostid, mis vajavad konteineri rangemat piiramist, peavad selle seadistama enne juurutamist. Seadistuse ajal ilmnevate keeldude kohta vaata [Rediacci reeglid](/et/docs/rules-of-rediacc) ja [Probleemide lahendamine](/et/docs/troubleshooting).

### Konto ja ressursid

- Kasutaja `sudo` õigustega, eelistatavalt paroolita
- Töökoha avalik võti failis `~/.ssh/authorized_keys`
- Vähemalt 20 GB vaba ketast, suuremate töökoormuste jaoks rohkem
- Internetiligipääs Dockeri tõmmiste toomiseks või privaatne register

### Seadistusega paigaldatu

`rdc machine setup` paigaldab Dockeri, containerd'i, ketta krüpteerimise tööriistad ja Rediacci agendi. Ühtegi neist pole vaja käsitsi paigaldada. Lipuga `--offline` peavad Docker ja selle tööriistad juba olemas olema.

**Rohkem kui üks masin.** Alustamiseks piisab ühest serverist. Sellest kaugemale kasvamine võtab kuni neli sammu, kõik valikulised:

1. **Üks server.** `rdc machine setup` loob kohaliku andmehoidla serveri enda kettale. Vaata [Andmehoidlad](/et/docs/setup-datastore).
2. **Mitu serverit.** `rdc repo push <repo> --to <machine>` kopeerib hoidla teise serverisse ja `rdc repo migrate <repo> --to <machine>` viib selle sinna, samal ajal kui see töötab edasi. Vaata [Masinatevahelised koopiad](/et/docs/backup-restore-machine-copy) ja [Hoidla migreerimine](/et/docs/repositories-migrate).
3. **Jagatud salvestus.** Välise Cephi klastri andmehoidla jaotab oma andmed paljude ketaste ja masinate vahel. Seda hoiab korraga üks masin ning `rdc datastore attach <datastore> --to <machine>` viib selle teisele, nii et rikkis masina salvestuse saab üle võtta (`--force` blokeerib hoidja, kes seda puhtalt ei loovutanud). Vaata [Cephi kasutamine jagatud salvestuseks](/et/docs/setup-datastore#cephi-kasutamine-jagatud-salvestuseks).
4. **Klastrid.** `rdc cluster create` ehitab Kubernetese (k3s) klastri. Kui selle köited on Cephis, kopeerivad `rdc cluster fork` ja `rdc cluster migrate` terve töötava klastri teistele samas Cephi salvestuses olevatele masinatele või viivad selle sinna. Vaata [Kubernetes](/et/docs/kubernetes) ja [Kubernetese klastrid](/et/docs/kubernetes-clusters).

Iga klastri masin kasutab ühte ujuvat litsentsi. Vaata [Masinapesad ja klastrid](/et/docs/subscription-licensing-slots#klastrid).

## Kohalikud virtuaalmasinad

Juurutuste kohalik testimine käsuga `rdc ops` vajab KVM-i Linuxis või QEMU-d macOS-is. Vaata [Eksperimentaalsed VM-id](/et/docs/experimental-vms).

## Seotud

- [Installimine](/et/docs/installation)
- [Masina ülesseadmine](/et/docs/setup)
- [Kiirjuhend](/et/docs/quick-start)
- [Piirangud ja kvoodid](/et/docs/limits) ja [Tellimus ja litsentsid](/et/docs/subscription-licensing) plaani masinapiirangute jaoks
