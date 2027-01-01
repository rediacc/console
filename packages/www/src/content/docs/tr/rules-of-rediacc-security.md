---
title: "Güvenlik Kuralları"
description: "Rediacc depoları için şifreleme, kimlik bilgileri, sandbox ve ana makine güvenlik politikaları."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: tr
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Güvenlik Kuralları

Depolar durağan halde şifrelenir ve birbirinden yalıtılır. Birkaç sonuç, uygulamaların ve operatörlerin nasıl çalıştığını etkiler ve burada toplanmıştır.

## Şifreleme ve kimlik bilgileri

- **Şifreleme standart depolar için zorunludur** ve her deponun kendi anahtarı vardır.
- **Kimlik bilgileri CLI yapılandırmasında durur**; varsayılan yapılandırma için `~/.config/rediacc/rediacc.json`. Yapılandırmayı kaybetmek şifreli birimlere erişimi kaybetmek demektir; bu yüzden yedekleyin.
- **Kimlik bilgilerini asla sürüm denetimine eklemeyin.** `env_file`, depo başına gizli değerler (bkz. [Depolar](/tr/docs/repositories-secrets)) ve `up()` içinde üretilen gizli değerler kullanın.
- **Yalıtım.** Her deponun Docker daemon'u, ağı ve depolaması, makinedeki diğer her depodan ayrıdır.

## Sandbox

Yapay zekâ ajanları varsayılan olarak yalnızca fork modunda çalışır. Her deponun kendi SSH anahtarı vardır ve her bağlantı sandbox içindedir: diğer depolar okunamaz, ev dizini yazmaları depo başınadır ve sınırı çekirdek uygular.

`sudo`, bir sandbox içinde `no new privileges flag is set` ile başarısız olur. Bu kasıtlıdır: sandbox ayrıcalık yükseltmeyi yasaklar ve depo sahibi depo içinde ihtiyaç duyduğu her izne zaten sahiptir. Ayrıcalıklı ana makine işlerini sandbox'ın dışında ya da `rdc repo up` ile dağıtılan bir Rediaccfile'daki `up()` içinden çalıştırın.

## Ana makine güvenlik politikaları

`rdc machine setup` özel bir SELinux politikası veya AppArmor profili yüklemez. Konteynerler, desteklenen her işletim sisteminde ana makinenin varsayılan politikası altında çalışır. Konteyner katmanında daha sıkı kısıtlama gereken ana makineler bunu dağıtımdan önce yapılandırmalıdır.

| İşletim sistemi | Varsayılan politika |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | Standart Docker konteyner profiliyle AppArmor |
| Fedora 43, Oracle Linux 10 | SELinux enforcing, standart konteyner bağlamı; ek politika yok |
| Debian 13 | AppArmor mevcut ama tüm alanlarda zorlanmaz; Docker profili yine de uygulanır |

Bir servis, yalnızca compose dosyası `security_opt: [apparmor=unconfined]` belirttiğinde AppArmor profilinden çıkar. Kurulum SELinux reddetmeleriyle başarısız olursa bkz. [Sorun Giderme](/tr/docs/troubleshooting).

## İlgili sayfalar

- [Rediacc Kuralları](/tr/docs/rules-of-rediacc)
- [Gereksinimler](/tr/docs/requirements)
- [Güvenlik Modeli](/tr/docs/security-model)
