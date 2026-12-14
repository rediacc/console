---
title: Gereksinimler
description: Rediacc'ı çalıştırmak için desteklenen iş istasyonu ve sunucu platformları.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: tr
sourceHash: "b8b4753d2bab81c4"
sourceCommit: "c069840acb0ffb53e2cd02b1e09f1d7bfd502425"
---

# Gereksinimler

İki makine söz konusudur: `rdc` CLI'ı çalıştıran bir iş istasyonu ve depoları barındıran bir veya daha fazla sunucu. İş istasyonu sunucuları SSH üzerinden yönetir; bu yüzden her iki tarafın gereksinimleri farklıdır.

## İş istasyonu

| Platform | En düşük |
|----------|---------|
| macOS | 12 (Monterey), Intel veya Apple Silicon |
| Linux x86_64 | glibc 2.31 veya üstü (Ubuntu 20.04, Debian 11, Fedora 34 veya daha yeni) |
| Windows | 10, PowerShell yükleyicisi üzerinden |

İş istasyonunun ayrıca bir SSH anahtar çiftine ve her sunucunun SSH bağlantı noktasına (varsayılan 22) ağ erişimine ihtiyacı vardır. Alpine 3.19+ ve Arch Linux da CLI'ı kurabilir, ancak sunucu olarak kullanılamaz. Bkz. [Kurulum](/en/docs/installation).

## Sunucu

Sunucu `renet`'i root olarak çalıştırır. Şifreli disk imajlarını ve depo başına bir yalıtılmış Docker daemon'unu yönetir. İki ikili dosya arasındaki seçim için bkz. [rdc vs renet](/en/docs/rdc-vs-renet).

### Desteklenen işletim sistemleri

Beş dağıtım her çekme isteğinde test edilir ve desteklenen tek dağıtımlardır. Hepsi `x86_64` üzerinde çalışır.

| İşletim sistemi | Sürüm | Çekirdek | Zorunlu erişim denetimi |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (önerilir) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor mevcut |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, UEK ile | UEK | SELinux enforcing |

Docker ve cryptsetup içeren diğer systemd dağıtımları çalışabilir, ancak bir yükseltmede haber verilmeden bozulabilir.

Rediacc'ın şifreli depolaması `btrfs` çekirdek modülüne ihtiyaç duyar. Stok RHEL 10 çekirdeği onsuz gelir; bu yüzden Rocky Linux 10, AlmaLinux 10 ve RHEL 10 sunucu olamaz. Oracle Linux 10 olabilir; çünkü Unbreakable Enterprise Kernel'i (UEK) btrfs içerir.

### Oracle Linux 10: Landlock'u etkinleştirme

Landlock UEK'e yerleşiktir ancak varsayılan önyükleme listesinde eksiktir ve depo kabukları ile aktarımlar ona ihtiyaç duyar. Ekleyin, ardından yeniden başlatın:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Güvenlik politikaları

Kurulum özel bir SELinux politikası veya AppArmor profili yüklemez. Depo konteynerleri, desteklenen her işletim sisteminde ana makinenin varsayılan konteyner politikası altında çalışır. Tek istisna, kontrol noktası ve geri yükleme için etiketlenmiş ve AppArmor kısıtlaması olmadan çalışan bir konteynerdir. Daha sıkı konteyner kısıtlaması gereken ana makineler bunu dağıtımdan önce yapılandırmalıdır. Kurulum sırasındaki reddetmeler için bkz. [Rediacc Kuralları](/en/docs/rules-of-rediacc) ve [Sorun Giderme](/en/docs/troubleshooting).

### Hesap ve kaynaklar

- `sudo` hakları olan, tercihen parolasız bir kullanıcı
- İş istasyonunun açık anahtarı `~/.ssh/authorized_keys` içinde
- En az 20 GB boş disk, daha büyük iş yükleri için daha fazlası
- Docker imajlarını çekmek için internet erişimi veya özel bir kayıt defteri

### Kurulum tarafından yüklenenler

`rdc machine setup`, Docker'ı, containerd'yi, cryptsetup'ı ve `renet` ikili dosyasını yükler. Hiçbirinin elle kurulması gerekmez. `--offline` ile Docker ve araçları zaten mevcut olmalıdır.

**Birden fazla makine.** Başlamak için tek sunucu yeterlidir. Bunun ötesine geçmek, her biri isteğe bağlı en fazla dört adım gerektirir:

1. **Tek sunucu.** `rdc machine setup`, sunucunun kendi diskinde dosya tabanlı bir btrfs dosya sistemi olan yerel bir datastore oluşturur. Bkz. [Datastore'lar](/en/docs/setup-datastore).
2. **Birkaç sunucu.** `rdc repo push <repo> --to <machine>` bir depoyu başka bir sunucuya kopyalar, `rdc repo migrate <repo> --to <machine>` ise depoyu çalışmaya devam ederken oraya taşır. Bkz. [Makineden Makineye Kopyalar](/en/docs/backup-restore-machine-copy) ve [Bir depoyu taşıma](/en/docs/repositories-migrate).
3. **Paylaşılan depolama.** Harici bir Ceph kümesindeki datastore, verisini birçok diske ve makineye yayar. Onu aynı anda tek makine tutar ve `rdc datastore attach <datastore> --to <machine>` onu başka bir makineye taşır; böylece arızalanan bir makinenin depolaması devralınabilir (`--force`, onu temiz biçimde bırakmayan bir tutucuyu devre dışı bırakır). Bkz. [Paylaşılan depolama için Ceph kullanma](/en/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Kümeler.** `rdc cluster create` bir Kubernetes (k3s) kümesi oluşturur. Birimleri Ceph üzerindeyse `rdc cluster fork` ve `rdc cluster migrate`, çalışan bir kümenin tamamını aynı Ceph depolamasındaki başka makinelere kopyalar veya taşır. Bkz. [Kubernetes](/en/docs/kubernetes) ve [Kubernetes kümeleri](/en/docs/kubernetes-clusters).

Bir kümedeki her makine bir yüzer lisans kullanır. Bkz. [Makine Slotları ve Kümeler](/en/docs/subscription-licensing-slots#clusters).

## Yerel sanal makineler

Dağıtımları `rdc ops` ile yerelde test etmek için Linux'ta KVM veya macOS'ta QEMU gerekir. Bkz. [Deneysel VM'ler](/en/docs/experimental-vms).

## İlgili sayfalar

- [Kurulum](/en/docs/installation)
- [Makine Kurulumu](/en/docs/setup)
- [Hızlı Başlangıç](/en/docs/quick-start)
- Plan makine limitleri için [Sınırlar ve Kotalar](/en/docs/limits) ve [Abonelik ve Lisanslama](/en/docs/subscription-licensing)
