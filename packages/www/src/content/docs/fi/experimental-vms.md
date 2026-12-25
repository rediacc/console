---
title: "Kokeelliset virtuaalikoneet"
description: "Luo paikallinen virtuaalikoneklusteri kehitystä ja testausta varten komennolla rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: fi
sourceHash: "5b77a05c88b42191"
---

# Kokeelliset virtuaalikoneet

`rdc ops` luo pienen virtuaalikoneiden klusterin työasemalle. Se ei tarvitse pilvipalveluntarjoajaa ja käyttää samaa infrastruktuuria kuin CI:n integraatiotestit. Tavallisia käyttötapoja ovat alustan kokeileminen eristettynä, säilön konfiguraation vianetsintä ja testien ajaminen paikallisesti.

## Alustatuki

| Alusta | Taustajärjestelmä | Tila |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testattu CI:ssä |
| macOS Intel | QEMU ja HVF | Testattu CI:ssä |
| Linux ARM64 | KVM (libvirt) | Tuettu, ei testattu CI:ssä |
| macOS Apple Silicon | QEMU ja HVF | Tuettu, ei testattu CI:ssä |
| Windows | Hyper-V | Suunnitteilla |

KVM-virtuaalikoneet käyttävät siltaverkkoa ja saavat suorat IP-osoitteet alueelta `192.168.111.x`. macOS:ssä QEMU käyttää käyttäjätilan verkkoa, ja SSH kulkee välitettyjen localhost-porttien kautta.

## Käyttöönotto

1. Asenna tarvittavat ohjelmat tai tee alla olevat vaiheet käsin:

   ```bash
   rdc ops setup
   ```

   Käsin Linuxissa: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, sitten `sudo systemctl enable --now libvirtd`. macOS:ssä: `brew install qemu cdrtools`.

2. Tarkista ne. Komento ilmoittaa jokaisesta vaatimuksesta, täyttyykö se:

   ```bash
   rdc ops check
   ```

## Luo ja käytä klusteria

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Täysi `rdc ops up` luo siltakoneen (ID 1) ja kaksi työntekijäkonetta (ID:t 11 ja 12). `--basic` luo vain siltakoneen ja ensimmäisen työntekijäkoneen.

## Komennon `rdc ops up` valitsimet

| Valitsin | Vaikutus |
|---|---|
| `--basic` | Siltakone ja yksi työntekijäkone |
| `--lite` | Ohita virtuaalikoneiden pystytys, määritä vain SSH-avaimet |
| `--force` | Luo olemassa olevat virtuaalikoneet uudelleen |
| `--parallel` | Pystytä virtuaalikoneet rinnakkain |
| `--skip-orchestration` | Vain virtuaalikoneet, ilman Rediaccin palveluja |
| `--backend <kvm\|qemu>` | Ohita tunnistettu taustajärjestelmä |
| `--os <name>` | Käyttöjärjestelmän levykuva, oletus `ubuntu-24.04` |
| `--debug` | Yksityiskohtainen tuloste |

## Virtuaalikoneen koko

Siltakoneella on 1 suoritin, 1024 Mt muistia ja 8 Gt:n levy. Työntekijäkoneiden oletus on 2 suoritinta, 4096 Mt ja 16 Gt. Näillä muuttujilla voit muuttaa työntekijäkoneiden kokoa:

| Muuttuja | Oletus | Merkitys |
|---|---|---|
| `VM_CPU` | 2 | Suoritinytimiä työntekijäkonetta kohti |
| `VM_RAM` | 4096 | Muistia (Mt) työntekijäkonetta kohti |
| `VM_DSK` | 16 | Levytilaa (Gt) työntekijäkonetta kohti |
| `VM_NET_BASE` | `192.168.111` | Verkon etuliite (vain KVM) |
| `RENET_DATA_DIR` | Piilotettu kansio kotihakemistossa | Virtuaalikoneiden levyjen ja konfiguraation sijainti |

## Vianmääritys

Lisää `--debug` mihin tahansa komentoon, niin saat yksityiskohtaisen tulosteen.

- **KVM ei ole käytettävissä:** tarkista, että `/dev/kvm` on olemassa, ota virtualisointi käyttöön laiteohjelmistossa ja lataa `kvm_intel` tai `kvm_amd` komennolla `modprobe`.
- **libvirtd ei ole käynnissä:** `sudo systemctl enable --now libvirtd`.
- **QEMU puuttuu macOS:stä:** `brew install qemu cdrtools`.
- **Virtuaalikoneet eivät käynnisty:** tarkista vapaa tila levyltä, jolla virtuaalikoneiden levyt ovat (oletuksena kotihakemiston levy), aja `rdc ops check` ja sitten `rdc ops down` ja `rdc ops up --force`.

## Aiheeseen liittyvää

- [Vaatimukset](/fi/docs/requirements)
- [CLI ja palvelinagentti](/fi/docs/cli-and-server-agent)
- [Kubernetes-klusterit](/fi/docs/kubernetes-clusters)
