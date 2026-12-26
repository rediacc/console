---
title: Yürütücü Erişimi ve Makine Geçişleri
description: İnsanların ve komut servisinin makinelere nasıl eriştiği ve SSH anahtarlarının bağlanabileceği adreslerin nasıl kısıtlanacağı
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: tr
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Yürütücü erişimi ve makine geçişleri

İnsanlar ve komut servisi makinelere kısa ömürlü geçişlerle erişir ve bir kuruluş, her SSH anahtarının bağlanabileceği ağ adreslerini kısıtlayabilir. Yürütme modeli için bkz. [Vekil ve Yürütücü](/tr/docs/proxy-and-executor).

## Makine geçişleri

Makine geçişi, kuruluşun yöneticilerinin tuttuğu bir otorite tarafından imzalanan, yaklaşık 8 saat geçerli bir SSH sertifikasıdır. Makineler tek tek anahtarlara değil, otoriteye güvenir. Çıkarılan bir üye, geçiş sona erdiğinde ya da acil durum kesmesiyle hemen makine erişimini kaybeder.

## Ana makine kimliğini kaydetme

Komut servisi yalnızca kayıtlı bir ana makine anahtarı olan makinelere bağlanır. Değişen bir ana makine anahtarı, bir yönetici yenisini onaylayana kadar reddedilir.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` taramayı kaydetmeden gösterir. Web konsolu aynı adımı sunar ve onay için parmak izini gösterir.

## Kaynak adreslerini kısıtlama

Yapılandırmanın `access` bölümü, SSH anahtarları için izin verilen IPv4 ve IPv6 aralıklarını tutar; yapılandırma genelinde, anahtar başına veya makine başına ayarlanır. Makine bu durumda bir anahtarı yalnızca yürütücüsünün bağlandığı adreslerden kabul eder.

1. Bir anahtarı barındırılan yürütücünün aralıklarıyla kaydedin:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   İki aralık, yayımlanmış bir liste değil, barındırılan yürütücünün gözlemlenen çıkış aralıklarıdır; bu yüzden değişebilirler.

2. Anahtarı bir makineye atayın:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` ve `--clear-ranges` o makine için aralıkları ayarlar.

3. Önizleyin, ardından erişim satırlarını makineye yazın:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Yürürlükteki satırları `rdc machine access show <machine>` ile okuyun.

`machine setup` erişim satırlarını yeniden uygular; bu yüzden yeniden kurulan bir makine kısıtlamalarını geri kazanır.

## Reddedilen push'lar

| Hata | Anlamı | Eylem |
|---|---|---|
| `ACCESS_LOCKOUT` | Push, kullanımdaki anahtarın aralıklarının dışında bir adresten bağlı olan mevcut SSH oturumunu kilitleyecekti. Hiçbir şey yazılmaz. | Mevcut adresi aralıklara ekleyin ya da izin verilen bir adresten push edin |
| `ACCESS_FILE_CHANGED` | Dosya bu sırada makinede değişti. Hiçbir şey uygulanmadı. | Push'u yeniden deneyin |

## İlgili sayfalar

- [Vekil ve Yürütücü](/tr/docs/proxy-and-executor)
- [Güvenlik Modeli](/tr/docs/security-model)
- [Web Konsolu](/tr/docs/web-console)
