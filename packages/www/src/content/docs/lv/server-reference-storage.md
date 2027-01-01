---
title: "Servera uzziņa: krātuve"
description: "Datu krātuves aizmugursistēmas serverī: lokālais disks vai Ceph, cik katrā maksā atzarojumi, un izvietošanas komanda klasteru mezgliem."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: lv
sourceHash: "fbbb0debae14fc8c"
---

# Servera uzziņa: krātuve

Datu krātuvē glabājas ierīces repozitoriji. Tā ir vai nu lokāla, ierīces paša diskā (noklusējums), vai balstīta uz ārēju Ceph klasteri. Aizmugursistēmu izvēlas, veidojot datu krātuvi. Repozitoriju komandas abās darbojas vienādi. Komandu pārskats ir lapā [Servera uzziņa: komandas](/lv/docs/server-reference-commands).

## Datu krātuves inicializēšana

```bash
# Vietējā aizmugursistēma (noklusējums)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph aizmugursistēma: datu krātuve atrodas attēlā ārējā Ceph klasterī
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Opcijas un pārcelšanas un izņemšanas komandas ir lapā [Datu krātuves](/lv/docs/setup-datastore).

## Kā atšķiras atzarojumi

- **Lokālā:** katru repozitoriju atzaro atsevišķi ar `rdc repo fork`.
- **Ceph:** repozitorijus atzaro tāpat, un var arī uzreiz atzarot visu datu krātuvi ar `rdc datastore fork {datastore} --tag {tag}`.

Abās atzarojums koplieto nemainītos datus ar savu avotu, tāpēc ir gatavs dažās sekundēs neatkarīgi no lieluma un aizņem papildu vietu diskā tikai tik, cik mainās. Modeli skatiet lapā [Arhitektūra](/lv/docs/architecture).

Abās aizmugursistēmās katrs repozitorijs ir šifrēts ar savu atslēgu. Ceph sējums zem tiem netiek šifrēts otrreiz. Ceph aizmugursistēmā mezgla atmiņu nosaka paša Ceph klastera pielāgojumi. Otra ierīce var pievienot to pašu datu krātuvi tikai lasīšanai. Tas noder, ja jāmērogo galvenokārt lasīšana.

## Ceph pakotnes openSUSE Leap

openSUSE Leap 16.0 sistēmā Rediacc instalē fiksētu `ceph-common` un `cephadm` būvējumu no oriģinālā OBS repozitorija. OBS glabā tikai jaunāko būvējumu, tāpēc fiksētais pazūd, kad OBS izveido jaunu. Lai instalētu no kopijas, ierakstiet vienu URL faila `/etc/rediacc/ceph-zypper-mirror` pirmajā rindā:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Spogulim jāpiedāvā nemainīts OBS repozitorijs, jo parakstu pārbaudes paliek ieslēgtas. Atkārtoti parakstīts repozitorijs tiek noraidīts. Vides mainīgais `REDIACC_CEPH_ZYPPER_MIRROR` ir svarīgāks par failu, un nederīgu vērtību ignorē, ierakstot rindu žurnālā.

## Klastera mezgli

Klastera mezglā nekas nav jāraksta. `rdc repo up` piemēro repozitorija mapes `manifests/` failus tā nosaukumvietai. Lai lietotu `kubectl`, izpildiet to darbstacijā ar klastera kubeconfig:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Lietotāja darba gaita aprakstīta lapā [Kubernetes](/lv/docs/kubernetes), un to vada ar `rdc cluster` un repozitoriju komandām.

## Saistītās lapas

- [Servera uzziņa](/lv/docs/server-reference)
- [Kubernetes platforma](/lv/docs/kubernetes-platform)
- [Ierīces iestatīšana](/lv/docs/setup)
