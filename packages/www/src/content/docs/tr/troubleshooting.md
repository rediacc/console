---
title: "Sorun Giderme"
description: "Yaygın SSH, kurulum, depo, servis, Docker ve terminal sorunları için çözümler ve desteğe nasıl ulaşılacağı."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: tr
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# Sorun Giderme

Sorunların çoğu birkaç yerde ortaya çıkar: SSH bağlantısı, makine kurulumu, bir deponun servisleri veya Docker daemon'u. CLI'ı, Rediacc ajanını, Docker'ı ve etkin yapılandırmayı denetleyen ve `0`, `1` (uyarılar) veya `2` (hatalar) ile çıkan `rdc doctor` ile başlayın.

## SSH bağlantısı başarısız

1. Bağlantıyı `rdc term connect server-1 -c "hostname"` ile sınayın. DNS'i, SSH bağlantı noktasını ve anahtarla kimlik doğrulamayı tek adımda doğrular.
2. Adresi, kullanıcıyı ve bağlantı noktasını `rdc machine list` ile doğrulayın.
3. Bir CLI sorununu ağ sorunundan ayırmak için `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` ile elle bağlanın.
4. Ana makine anahtarlarını `rdc machine scan-keys server-1` ile yenileyin.

## Ana makine anahtarı uyuşmazlığı

Yeniden kurulan bir sunucu veya değişen SSH anahtarları "host key verification failed" üretir. Yapılandırmayı güncelleyen yeni anahtarları getirin:

```bash
rdc machine scan-keys server-1
```

## Makine kurulumu başarısız

- SSH kullanıcısı parolasız `sudo` gerektirir.
- Sunucunun boş disk alanına ihtiyacı vardır.
- Ayrıntılı çıktı için `--debug` ile yeniden çalıştırın: `rdc machine setup server-1 --debug`.

Dağıtıma özgü nedenler (SELinux, AppArmor, paket yöneticileri, eksik bir çekirdek modülü) [Sorun giderme: dağıtımlar](/en/docs/troubleshooting-distributions) sayfasındadır.

## Depo oluşturma başarısız

- Makine kurulumunun tamamlandığını, yani veri deposunun var olduğunu doğrulayın.
- Boş disk alanını denetleyin.
- Rediacc ajanı eksikse yeniden kurmak için kurulumu yeniden çalıştırın.

## Servisler başlamıyor

1. Rediaccfile'ın geçerli Bash olduğunu denetleyin.
2. `docker compose` değil, `renet compose --` çağırdığını denetleyin ([Servisler](/en/docs/services)).
3. İmajların çekilebildiğini denetleyin; örneğin `up()` içinde `renet compose -- pull` ile.
4. Konteyner günlüklerini okuyun:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## İzin reddedildi

- Depo işlemleri sunucuda `sudo` üzerinden çalışır; bu yüzden SSH kullanıcısının onu kullanmasına izin verilmelidir.
- Veri deposu dizini izinlerini denetleyin.

## Docker sorunları

Deponun yerine ana makinenin Docker'ındaki konteynerler, `docker run` içinde ağın olmaması ve bir Rediacc ajanı yükseltmesinden sonra başarısız olan bir daemon [Sorun Giderme: Docker](/en/docs/troubleshooting-docker) sayfasında ele alınır.

## VS Code izin hataları

`rdc vscode connect` üzerinde `scp: ... Permission denied` gibi bir hata, Rediacc ajanının daha eski bir sürümündeki bir oturumun bıraktığı dosyalardan gelir. Güncel sürümler bağlanırken sahipliği onarır. Hata sürerse [depo daemon'unu yeniden başlatın](/tr/docs/troubleshooting-docker) ve yeniden bağlanın.

## Terminal açılmıyor

- Komutları `rdc term connect server-1 -c "ls -la"` ile satır içinde çalıştırın.
- Ayrı bir terminal penceresi zorlamak için `--external` ekleyin.
- Linux'ta `gnome-terminal`, `xterm` veya başka bir terminal öykünücüsü kurun.

## Destekle iletişime geçme

Bu çözümler yardımcı olmadığında, portaldaki Support sayfası (`/account/support`) Rediacc ekibine bir mesaj gönderir. Yanıtların 48 saat içinde gelmesi beklenir.

1. `rdc doctor` çalıştırın ve çıktısını saklayın.
2. Bir konu seçin: General Inquiry, Technical Support, Partnership, Disaster Recovery veya Other.
3. Sorunu komutla, hata metniyle ve ilgili makineyle açıklayın.
4. **Send Message**'ı seçin.

## İlgili sayfalar

- [İzleme](/en/docs/monitoring)
- [Sorun Giderme: Docker](/en/docs/troubleshooting-docker)
- [Servisler](/en/docs/services)
- [Gereksinimler](/en/docs/requirements)
