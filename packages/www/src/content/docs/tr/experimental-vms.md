---
title: "Deneysel VM'ler"
description: "rdc ops ile geliştirme ve test için yerel bir VM kümesi oluşturun."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: tr
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Deneysel VM'ler

`rdc ops`, bir iş istasyonunda küçük bir sanal makine kümesi oluşturur. Bulut sağlayıcısı gerektirmez ve CI'daki entegrasyon testleriyle aynı altyapıyı kullanır. Tipik kullanımlar platformu yalıtılmış olarak denemek, depo yapılandırmasında hata ayıklamak ve testleri yerelde çalıştırmaktır.

## Platform desteği

| Platform | Arka uç | Durum |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | CI'da test edilir |
| macOS Intel | HVF'li QEMU | CI'da test edilir |
| Linux ARM64 | KVM (libvirt) | Desteklenir, CI'da test edilmez |
| macOS Apple Silicon | HVF'li QEMU | Desteklenir, CI'da test edilmez |
| Windows | Hyper-V | Planlanıyor |

KVM VM'leri köprülü ağ kullanır ve `192.168.111.x` üzerinde doğrudan IP alır. macOS'ta QEMU kullanıcı modu ağı kullanır ve SSH, yönlendirilmiş localhost bağlantı noktalarından geçer.

## Kurulum

1. Ön koşulları kurun ya da aşağıdaki elle kurulum adımlarını izleyin:

   ```bash
   rdc ops setup
   ```

   Linux'ta elle: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, ardından `sudo systemctl enable --now libvirtd`. macOS'ta: `brew install qemu cdrtools`.

2. Doğrulayın. Komut her ön koşul için geçti veya kaldı bildirir:

   ```bash
   rdc ops check
   ```

## Küme oluşturma ve kullanma

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Tam bir `rdc ops up`, köprüyü (kimlik 1) ve iki işçiyi (kimlik 11 ve 12) oluşturur. `--basic` yalnızca köprüyü ve ilk işçiyi oluşturur.

## `rdc ops up` seçenekleri

| Seçenek | Etki |
|---|---|
| `--basic` | Köprü ve bir işçi |
| `--lite` | VM sağlamayı atlar, yalnızca SSH anahtarlarını kurar |
| `--force` | Mevcut VM'leri yeniden oluşturur |
| `--parallel` | VM'leri paralel sağlar |
| `--skip-orchestration` | Rediacc servisleri olmadan yalnızca VM'ler |
| `--backend <kvm\|qemu>` | Algılanan arka ucu geçersiz kılar |
| `--os <name>` | İşletim sistemi imajı, varsayılan `ubuntu-24.04` |
| `--debug` | Ayrıntılı çıktı |

## VM boyutu

Köprüde 1 CPU, 1024 MB RAM ve 8 GB disk bulunur. İşçilerin varsayılanı 2 CPU, 4096 MB ve 16 GB'tır. Bu değişkenler işçi boyutunu geçersiz kılar:

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `VM_CPU` | 2 | İşçi başına CPU çekirdeği |
| `VM_RAM` | 4096 | İşçi başına MB cinsinden RAM |
| `VM_DSK` | 16 | İşçi başına GB cinsinden disk |
| `VM_NET_BASE` | `192.168.111` | Ağ öneki (yalnızca KVM) |
| `RENET_DATA_DIR` | Ana dizindeki gizli bir klasör | VM disklerinin ve yapılandırmanın konumu |

## Sorun giderme

Ayrıntılı çıktı için herhangi bir komuta `--debug` ekleyin.

- **KVM kullanılamıyor:** `/dev/kvm` dosyasının var olduğunu denetleyin, bellenimde sanallaştırmayı etkinleştirin ve `modprobe` ile `kvm_intel` veya `kvm_amd` yükleyin.
- **libvirtd çalışmıyor:** `sudo systemctl enable --now libvirtd`.
- **macOS'ta QEMU eksik:** `brew install qemu cdrtools`.
- **VM'ler başlamıyor:** VM disklerini barındıran diskteki (varsayılan olarak ana dizinin bulunduğu disk) boş alanı denetleyin, `rdc ops check` çalıştırın, ardından `rdc ops down` ve `rdc ops up --force` çalıştırın.

## İlgili sayfalar

- [Gereksinimler](/en/docs/requirements)
- [CLI ve sunucu ajanı](/en/docs/cli-and-server-agent)
- [Kubernetes kümeleri](/en/docs/kubernetes-clusters)
