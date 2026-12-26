---
title: "Sorun Giderme: Dağıtımlar"
description: "Desteklenen sunucu işletim sistemlerinde SELinux ve AppArmor reddetmelerini, paket yöneticisi hatalarını ve eksik bir çekirdek modülünü düzeltin."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: tr
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Sorun giderme: dağıtımlar

Desteklenen sunucu işletim sistemleri Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 ve Oracle Linux 10'dur ([Gereksinimler](/tr/docs/requirements)). Güvenlik politikası ve paket yöneticisi bakımından farklılaşırlar. Çoğu kurulum değişmeden çalışır; aşağıdaki durumlar istisnaları kapsar.

## SELinux reddetmeleri

Fedora 43 ve Oracle Linux 10, SELinux'u enforcing modunda çalıştırır. Kurulum özel bir politika yüklemez. Kurulum erişim reddetmeleriyle başarısız olduğunda bunları denetim günlüğünde bulun:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Bir reddetme bir dosya yolunu adlandırıyorsa SELinux'u devre dışı bırakmak yerine `restorecon -v /path` ile yeniden etiketleyin. SELinux'u geçici olarak elemek veya doğrulamak için `sudo setenforce 0` çalıştırın, ardından yeniden etiketleme tuttuğunda `sudo setenforce 1` çalıştırın.

## AppArmor reddetmeleri

Ubuntu 24.04 ve openSUSE Leap 16.0, AppArmor çalıştırır. Bir konteyner engellendiğinde reddetmeyi arayın:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Profilin engellediği bir servis, compose dosyasında `security_opt: [apparmor=unconfined]` belirtebilir. O zaman bu koruma olmadan çalışır; bu yüzden bunu yalnızca başka hiçbir şey işe yaramadığında yapın. Bkz. [Rediacc Kuralları](/tr/docs/rules-of-rediacc).

## Paket yöneticisi hataları

| İşletim sistemi | Hata | Çözüm |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Bir önbellek kısa süreliğine geride. Yaklaşık 15 saniye sonra `apt-get update` komutunu yeniden deneyin |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Eski depo üst verisi. `sudo dnf clean all && sudo dnf makecache` çalıştırın |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | `sudo zypper refresh rediacc` komutunu bir kez çalıştırın |

## Bir çekirdek modülü eksik

RHEL 10, Rocky Linux 10 ve AlmaLinux 10 üzerinde `rdc machine setup`, `failed to load` ve `module` ifadelerini içeren bir iletiyle durur. Rediacc'ın depolama için ihtiyaç duyduğu bir çekirdek modülü eksiktir.

Stok RHEL 10 çekirdeği bu modül olmadan gelir; bu bir dağıtım kararıdır, Rediacc hatası değildir. Bunun yerine Oracle Linux 10 kullanın: varsayılan Unbreakable Enterprise Kernel'i bu modülü içerir. Bkz. [Gereksinimler](/tr/docs/requirements).

## İlgili sayfalar

- [Sorun Giderme](/tr/docs/troubleshooting)
- [Gereksinimler](/tr/docs/requirements)
