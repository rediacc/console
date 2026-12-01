---
title: "GDPR Uyumluluğu"
description: "Rediacc'ın kendi sunucunuzda barındırma mimarisi GDPR veri koruma ve gizlilik gereksinimlerine nasıl uyum sağlar."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: tr
sourceHash: "a5a25eb29510be7b"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

Genel Veri Koruma Yönetmeliği (GDPR), Mayıs 2018'den bu yana yürürlükte olan Avrupa Birliği'nin veri koruma yasasıdır. Kuruluşların AB'deki bireylerin kişisel verilerini nasıl topladığını, işlediğini ve sakladığını düzenler.

Tam metin: [Yönetmelik (AB) 2016/679](https://gdpr-info.eu/)

## Madde Eşlemesi

Aşağıdaki tablo, belirli GDPR maddelerini Rediacc'ın teknik yetenekleriyle eşleştirir.

| Madde | Gereksinim | Rediacc Yeteneği |
|-------|-----------|-----------------|
| [Md. 5](https://gdpr-info.eu/art-5-gdpr/), İlkeler | Veri minimizasyonu, bütünlük, gizlilik | CoW klonları (`cp --reflink=always`) verileri ağ transferi olmadan aynı makinede çoğaltır. LUKS2 AES-256 durağan haldeki tüm verileri şifreler. |
| [Md. 17](https://gdpr-info.eu/art-17-gdpr/), Silme hakkı | Talep üzerine kişisel verileri silme | `rdc repo delete` LUKS birimini kriptografik olarak siler. Bir fork'un silinmesi klonlanmış kopyayı tamamen kaldırır. |
| [Md. 25](https://gdpr-info.eu/art-25-gdpr/), Tasarım yoluyla veri koruma | Varsayılan olarak gizlilik | Şifreleme zorunludur, isteğe bağlı değildir. Her depo izole bir Docker daemon ve özel ağ alır. Depolar arasında veri paylaşımı yoktur. Yapılandırma deposu sıfır bilgi şifrelemesi kullanır: yapılandırmalar yüklenmeden önce istemci tarafında AES-256-GCM ile şifrelenir, böylece sunucu düz metin veri okuyamaz. |
| [Md. 28](https://gdpr-info.eu/art-28-gdpr/), İşleyici | Üçüncü taraf veri işleme yükümlülükleri | Kendi sunucunuzda barındırma: Rediacc sizin altyapınızda çalışır. Fork, klonlama veya yedekleme işlemleri sırasında hiçbir veri makinenizi terk etmez. Hiçbir SaaS bileşeni kişisel verileri işlemez. |
| [Md. 30](https://gdpr-info.eu/art-30-gdpr/), İşleme kayıtları | İşleme faaliyetlerinin kayıtlarını tutma | Denetim günlüğü hesap düzeyinde 40'tan fazla olay türünü takip eder: kimlik doğrulama, API token'ları, yapılandırma deposu işlemleri ve lisanslama. Yönetici paneli veya portal aktivite sayfası üzerinden dışa aktarım (JSON dışa aktarma seçeneği mevcuttur). |
| [Md. 32](https://gdpr-info.eu/art-32-gdpr/), İşleme güvenliği | Uygun teknik önlemler | Durağan halde LUKS2 AES-256 şifreleme, iptables ve ayrı Docker daemon'ları ile ağ izolasyonu, depo başına loopback IP alt ağları (/26). Yapılandırma deposu üç katmanlı şifreleme kullanır: zaman pencereli SDK anahtarları, bölünmüş anahtar CEK türetme (passkey + sunucu sırrı) ve kuruluş parola ifadesi şifrelemesi. |
| [Md. 33](https://gdpr-info.eu/art-33-gdpr/), İhlal bildirimi | Denetim makamına 72 saat içinde bildirim | Aşamalı olay raporu, her rapor alanından Md. 33(3)'ün içerik listesine giden bir alan haritası taşır; olay sayaçları 72 saati farkındalıktan itibaren sayar. Ağ akış kayıtları (yakalama açıkken, ücretli planlar) ve denetim günlüğü, olanlara dair kanıt sağlar; akış kayıtları hacmi ve hedefi gösterir, içeriği değil. Bir ihlalin bildirime tabi olup olmadığı ve neyin sunulacağı veri sorumlusunun takdirinde kalır. Kendi sunucunuzda barındırma mimarisi etki alanını bireysel depolarla sınırlar. |

## Veri Yerleşimi

CoW klonları kaynak makineyi asla terk etmez. `rdc repo fork` komutu reflink'ler kullanarak dosya sistemi düzeyinde bir kopya oluşturur. Ağ üzerinden hiçbir veri aktarılmaz.

Makineler arası işlemler için `rdc repo push/pull` verileri SSH üzerinden aktarır. Yedekleme hedefi, operatörün kimlik bilgileri olmadan okunamayan LUKS ile şifrelenmiş birimler alır.

## Ortam Klonlama ve Veri Maskeleme

Üretim ortamlarını geliştirme veya test için klonlarken, Rediaccfile `up()` yaşam döngüsü kancası fork oluşturulduktan sonra temizlik betiklerini çalıştırır: veritabanlarından kişisel verileri kaldırma, gerçek e-posta adreslerini test adresleriyle değiştirme, API token'larını ve oturum verilerini kaldırma, günlük dosyalarını anonimleştirme. Geliştirme ortamı üretim kimlikleri olmadan üretim yapısını alır ve veri minimizasyonu ilkesini karşılar ([Md. 5(1)(c)](https://gdpr-info.eu/art-5-gdpr/)).

## Sıfır Bilgi Yapılandırma Deposu

İsteğe bağlı yapılandırma deposu, CLI yapılandırmalarının cihazlar arasında senkronizasyonuna olanak tanır. Sunucunun yapılandırma içerikleri hakkında sıfır bilgiye sahip olacak şekilde tasarlanmıştır:

- **İstemci tarafında şifreleme**: Yapılandırmalar yüklenmeden önce AES-256-GCM ile, sunucunun hiç sahip olmadığı tek bir kuruluş anahtarı (CEK) altında şifrelenir.
- **Sunucu yalnızca opak blob'lar görür**: SSH anahtarları, kimlik bilgileri, IP adresleri, ağ topolojisi. Bunların hiçbiri sunucuya görünmez. Yalnızca meta veriler (yapılandırma kimlikleri, sürümler, zaman damgaları) düz metin olarak saklanır.
- **X25519 ile üye erişimi**: Her üyenin, kendi passkey'leri veya kurtarma koduyla açılan kişisel bir X25519 anahtar çifti vardır. CEK her üyenin genel anahtarına mühürlenir ve sunucu tarafından iletilir; sunucu onu hiçbir zaman düz metin olarak görmez.
- **Anında iptal**: Bir üyeyi kaldırmak anahtarlarını siler ve token'larını iptal eder. Anahtar değişikliği yeni CEK'i yalnızca kalan üyeler için mühürler.
- **Dönen token'lar**: CLI kimlik doğrulaması, tek kullanımlık dönen token'lar kullanır (3 istekli tolerans penceresi); token ilk kullanımda IP'ye bağlanır ve 7 gün sonra sona erer.

Sunucunun tamamen ele geçirilmesi bile yapılandırma içeriklerini açığa çıkaramaz. Sunucu anahtara asla sahip değildir.

Ayrıntılar için [Yapılandırma Depolama](/tr/docs/config-storage) sayfasına bakın.

## Veri Sorumlusu ve İşleyici

Rediacc kendi sunucunuzda barındırılan bir yazılım olduğundan, kuruluşunuz hem veri sorumlusu hem de veri işleyicidir. Rediacc (şirket) verilerinize erişmez, işlemez veya depolamaz. Kendi sunucunuzda barındırılan ürün için Rediacc ile veri işleme sözleşmesi gerekmez, çünkü hiçbir kişisel veri Rediacc'ın altyapısına akmaz.

Yapılandırma deposu, Rediacc'ın sunucularına dokunan tek bileşendir (senkronizasyon için), ancak sıfır bilgi tasarımı, sunucunun yalnızca çözemediği şifreli blob'ları sakladığı anlamına gelir.
