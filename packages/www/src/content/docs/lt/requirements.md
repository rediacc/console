---
title: Reikalavimai
description: Palaikomos darbo kompiuterių ir serverių platformos Rediacc naudoti.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: lt
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Reikalavimai

Dalyvauja dviejų rūšių kompiuteriai: darbo kompiuteris, kuriame veikia `rdc` CLI, ir vienas ar keli serveriai, kuriuose laikomos saugyklos. Darbo kompiuteris valdo serverius per SSH, todėl reikalavimai kiekvienai pusei skiriasi.

## Darbo kompiuteris

| Platforma | Minimali versija |
|----------|---------|
| macOS | 12 (Monterey), Intel arba Apple Silicon |
| Linux x86_64 | glibc 2.31 ar naujesnė (Ubuntu 20.04, Debian 11, Fedora 34 ar naujesnės) |
| Windows | 10, per PowerShell diegimo programą |

Darbo kompiuteriui taip pat reikia SSH raktų poros ir tinklo prieigos prie kiekvieno serverio SSH prievado (pagal numatytuosius nustatymus 22). CLI galima įdiegti ir Alpine 3.19+ bei Arch Linux sistemose, bet serveriais jos būti negali. Žr. [Diegimas](/lt/docs/installation).

## Serveris

Serveryje Rediacc agentas veikia root teisėmis. Jis laiko kiekvieną saugyklą užšifruotą ir kiekvienai suteikia atskirą izoliuotą Docker demoną. Kuris įrankis kur veikia, žr. [CLI ir serverio agentas](/lt/docs/cli-and-server-agent).

### Palaikomos operacinės sistemos

Penkios distribucijos testuojamos su kiekvienu kodo pakeitimu (pull request), ir tik jos palaikomos. Visos veikia `x86_64` architektūroje.

| OS | Versija | Branduolys | Privalomoji prieigos kontrolė |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (rekomenduojama) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor prieinama |
| Fedora | 43 | 6.12 | SELinux, priverstinis režimas |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, su UEK | UEK | SELinux, priverstinis režimas |

Kitos systemd distribucijos su Docker gali veikti, bet po atnaujinimo gali be įspėjimo nustoti veikti.

Rediacc šifruotai duomenų saugyklai reikia branduolio saugojimo modulio, kurio standartinis RHEL 10 branduolys neturi, todėl Rocky Linux 10, AlmaLinux 10 ir RHEL 10 negali būti serveriais. Oracle Linux 10 gali, nes jos Unbreakable Enterprise Kernel (UEK) šį modulį turi.

### Oracle Linux 10: įjunkite Landlock

Landlock įtaisytas į UEK, bet jo nėra numatytajame įkrovos sąraše, o jo reikia saugyklų komandų apvalkalams ir perdavimams. Pridėkite jį ir paleiskite serverį iš naujo:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Saugumo politikos

Sąranka neįdiegia jokios savos SELinux politikos ar AppArmor profilio. Visose palaikomose OS saugyklų konteineriai veikia pagal pagrindinio kompiuterio numatytąją konteinerių politiką. Paslauga veikia be AppArmor profilio apribojimų tik tada, kai jos compose faile nurodyta `security_opt: [apparmor=unconfined]`. Serveriuose, kuriems reikia griežtesnio konteinerių apribojimo, jį reikia sukonfigūruoti prieš diegiant. Jei per sąranką prieiga atmetama, žr. [Rediacc taisyklės](/lt/docs/rules-of-rediacc) ir [Trikčių šalinimas](/lt/docs/troubleshooting).

### Paskyra ir ištekliai

- Naudotojas su `sudo` teisėmis, geriausia be slaptažodžio
- Darbo kompiuterio viešasis raktas faile `~/.ssh/authorized_keys`
- Bent 20 GB laisvos vietos diske, didesniems darbo krūviams daugiau
- Interneto prieiga Docker atvaizdams atsisiųsti arba privatus registras

### Įdiegiama per sąranką

`rdc machine setup` įdiegia Docker, containerd, disko šifravimo įrankius ir Rediacc agentą. Nė vieno iš jų nereikia diegti rankiniu būdu. Su `--offline` Docker ir jo įrankiai jau turi būti įdiegti.

**Daugiau nei vienas įrenginys.** Pradžiai pakanka vieno serverio. Plečiantis galima žengti iki keturių žingsnių, kiekvienas jų neprivalomas:

1. **Vienas serveris.** `rdc machine setup` sukuria vietinę duomenų talpyklą paties serverio diske. Žr. [Duomenų talpyklos](/lt/docs/setup-datastore).
2. **Keli serveriai.** `rdc repo push <repo> --to <machine>` nukopijuoja saugyklą į kitą serverį, o `rdc repo migrate <repo> --to <machine>` perkelia ją ten tik trumpam sustabdydama. Žr. [Kopijos tarp įrenginių](/lt/docs/backup-restore-machine-copy) ir [Saugyklos perkėlimas](/lt/docs/repositories-migrate).
3. **Bendra duomenų saugykla.** Duomenų talpykla išoriniame Ceph klasteryje paskirsto savo duomenis per daug diskų ir įrenginių. Vienu metu ją laiko vienas įrenginys, o `rdc datastore attach <datastore> --to <machine>` perkelia ją į kitą, todėl sugedusio įrenginio duomenų saugyklą galima perimti (`--force` atkerta turėtoją, kuris jos tvarkingai neatidavė). Žr. [Ceph naudojimas bendrai duomenų saugyklai](/lt/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Klasteriai.** `rdc cluster create` sukuria Kubernetes (k3s) klasterį. Kai jo tomai yra Ceph, `rdc cluster fork` ir `rdc cluster migrate` nukopijuoja arba perkelia visą veikiantį klasterį į kitus įrenginius, naudojančius tą pačią Ceph duomenų saugyklą. Žr. [Kubernetes](/lt/docs/kubernetes) ir [Kubernetes klasteriai](/lt/docs/kubernetes-clusters).

Kiekvienas klasterio mazgas skaičiuojamas kaip vienas įrenginys. Žr. [Įrenginiai ir klasteriai](/lt/docs/subscription-licensing-slots#clusters).

## Vietinės virtualiosios mašinos

Diegimams vietoje bandyti su `rdc ops` reikia KVM sistemoje Linux arba QEMU sistemoje macOS. Žr. [Eksperimentinės virtualiosios mašinos](/lt/docs/experimental-vms).

## Susiję puslapiai

- [Diegimas](/lt/docs/installation)
- [Įrenginio sąranka](/lt/docs/setup)
- [Greita pradžia](/lt/docs/quick-start)
- [Ribos ir kvotos](/lt/docs/limits) ir [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing) apie planų įrenginių ribas
