---
title: "Güvenlik Modeli: Konsol, Makineler ve Tarayıcı"
description: "Komut servisinin, makine geçişlerinin ve tarayıcının gizli değerleri nasıl koruduğu ve hiçbir tasarımın neleri durduramadığı."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: tr
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Güvenlik modeli: konsol, makineler ve tarayıcı

Bu sayfa, web konsolundan çalıştırılan bir komutu neyin koruduğunu, insanların makinelere nasıl eriştiğini ve tarayıcının neyi koruduğunu kapsar. Daha geniş model [Güvenlik modeli](/tr/docs/security-model) sayfasındadır.

## Komut servisi

Komut servisi, [web konsolu](/tr/docs/web-console) için komutları çalıştırır ([Vekil ve Yürütücü](/tr/docs/proxy-and-executor)).

- Tarayıcı, ona bir şey mühürlemeden önce, web uygulamasına ve CLI'a sabitlenmiş servisin imzalı anahtarını doğrular.
- Tarayıcının mühürlediği şey oturuma, kuruluşa ve hedefe bağlıdır.
- Oturumlar 30 dakika boşta kalınca ve en fazla 8 saat sonra sona erer.
- Her komut ve çıktısı tarayıcı ile komut hizmeti arasında mühürlü olarak gider gelir; böylece aralarındaki hesap sunucusu yalnızca şifreli veri taşır.
- [Sonraki kısım](#what-the-hosted-command-service-opens-and-for-how-long), barındırılan komut hizmetinin neyi açtığını anlatır.
- Kayıtlı ana makine kimliği olmayan bir makine, bir yönetici onu bir kez kaydedene kadar reddedilir: tara, ardından onayla.

## Barındırılan komut hizmeti neyi açar ve ne kadar süreyle

Bir yapılandırma, ayrı bölümler halinde şifreli olarak saklanır. Tarayıcı veya `rdc`, bir çalışmanın açtığı bölümlerin anahtarlarını, o hizmete mühürlenmiş olarak barındırılan komut hizmetine verir. Hizmet bu bölümleri çalışma belleğinde açar. Açık oldukları sürece hizmetin içinde okunabilirler. Barındırılan komut hizmeti kuruluş anahtarını asla almaz.

| Çalışma | Hizmetin açtığı | Ne zamana kadar |
|---|---|---|
| Bir makine veya depo üzerinde komut | O makine veya depo ve bağlı olduğu şeyler; bunların arasındaki depoların kimlik bilgileri ve gizli değerleriyle birlikte. Ayrıca her zaman temel bölümler: hesap girdisi, varsayılanlar, yapılandırmanın SSH anahtarı, altyapı ayarları ve durum bölümü (ağ kimlikleri; sertifika verisi de içerebilir) ve rdc'nin makinelerde bıraktığı kopyaların listesi | Komut sona erdi ve ilerlemesini izlediği her iş de sona erdi |
| `repo list` komutunun tüm makinelerde çalışması gibi, hiçbir makine veya depo belirtmeyen komut | Tüm makineler, gizli değerleriyle birlikte tüm depolar, datastore'lar, kümeler, yedekleme planları, bulut sağlayıcı token'ları ve temel bölümler. Cloudflare DNS token'ı ve yapay zekâ sağlayıcılarının anahtarları açılmaz | Yukarıdakiyle aynı |
| `config show` veya `config set` gibi, yapılandırmanın kendisi üzerinde komut | Tüm yapay zekâ sağlayıcılarının anahtarları dahil yapılandırmanın tamamı. Bu komutlardan birkaçı daha azını açar. `backup store key set` ve `backup store key remove` yalnızca adını verdikleri deponun anahtarını açar | Yukarıdakiyle aynı |
| Yapay zekâ sohbeti | Sohbetin birlikte çalıştığı yapılandırmanın tamamı: SSH anahtarları, tüm depoların kimlik bilgileri ve gizli değerleri, bulut sağlayıcı token'ları ve Cloudflare DNS token'ı. Silinmiş depoların kaydı tarayıcıda kalır. Müşterinin kendi yedek depolarında silme yapabilen anahtarlar da tarayıcıda kalır. Yapay zekâ sağlayıcılarının anahtarlarından yalnızca kullanılan; Rediacc'ın sağladığı bir modelde ise hiçbiri | Yanıt sona erdi ve başlattığı her iş ve arka plan görevi sona erdi |
| Bir yapay zekâ sağlayıcısının testi, model listesi ve sesle girişi | Yalnızca bu sağlayıcı: anahtarı, adresi ve ayarları | Yanıt sona erdi |
| Zamanlanmış çalıştırma, gözetimsiz pencere veya makine anahtarı | Onaylanan makineler ve depolar ve temel bölümler. Bulut sağlayıcı token'ları ve yapay zekâ sağlayıcılarının anahtarları açılmaz | Çalıştırma sona erdi. Çalışan bir görev, pencereyi açan kişi bunu seçerse pencereden sonra devam edebilir, ancak onayın süresi dolduktan sonra asla |
| Uzak MCP üzerinden bağlanan yapay zekâ | Grant'in makineleri ve depoları, gizli değerleriyle birlikte (grant sınır koymuyorsa hepsi) ve temel bölümler. Bulut sağlayıcı token'ları ve yapay zekâ sağlayıcılarının anahtarları açılmaz | Grant sona erdi, daha yeni bir sürüm onun yerini aldı veya hizmet uykuya geçti. Bölümler çağrılar arasında açık kalır |
| Kendi barındırdığınız komut hizmeti veya `--proxy` olmadan `rdc` | Barındırılan komut hizmeti kullanılmaz ve hiçbir şey açmaz. Rediacc, yapılandırmanın okunabilir hiçbir anahtarını veya gizli değerini almaz | Geçerli değil |

- Bazı komutlar, belirttikleri makine, datastore veya kümeyi yapılandırmanın geri kalanıyla karşılaştırdıkları için daha fazlasını açar:
  - Gizli değerleriyle birlikte tüm depolar: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Hâlâ saklanan silinmiş depolar: `machine prune`, `repo deleted list`, `repo delete --purge-backups` ve bunlardan birini geri getiren `repo undelete`
  - Tüm makineler: `cluster create`, `cluster scale`, `cluster destroy`
  - Tüm datastore'lar: `datastore delete`, `config reconcile`, `cluster destroy`
  - Cloudflare DNS token'ı: `cluster create`, `cluster destroy`, `machine infra push`
- Hizmet ayrıca yapılandırmanın ve kuruluşun politikasını açan anahtarları ve hangi adımın onaylandığını denetleyen bir anahtarı alır. Bunların hiçbiri yapılandırmanın başka bir bölümünü açmaz.
- Hizmet, bir yapılandırmayı kaydedebilecek hiçbir anahtar tutmaz. Her değişikliği geri döndürür; tarayıcı veya `rdc` onu denetleyip kaydeder. Uzak MCP üzerinden yapılan bir değişiklik, bir kişi tarayıcıda onaylayana kadar mühürlü olarak bekler.
- Barındırılan komut hizmeti üzerinden oluşturulan bir deponun anahtarı orada üretilir; hizmet onu mühürlü olarak geri döndürür ve kopyasını saklamaz.
- Onay bekleyen bir yapay zekâ sohbeti, başlattığı bir iş hâlâ çalışmıyorsa hiçbir şey tutmaz. Bekleyen bir arka plan görevi, sona erene kadar yapılandırmayı tutar.
- Bir ekibin sohbeti, paylaşılan kuruluş yapılandırmasını açmaz; sohbetin oradan kullandığı tek yapay zekâ sağlayıcısı bunun dışındadır.
- Tablodaki süreden sonra açılan bölümleri artık hiçbir şey kullanmaz. O anda belleğin üzerine yazılmaz.
- Bazı komutlar bağlanırken bir SSH anahtarını geçici bir dosyaya yazar ve ardından dosyayı siler.
- Hiçbir konteyner iki kuruluşa hizmet vermez.
- Zamanlanmış bir çalıştırmanın onayı, süresi dolana kadar hesap sunucusunda mühürlü olarak durur.
- `--proxy` ile `rdc`, yönlendirildiği komut hizmeti üzerinden çalışır; bu hizmet barındırılan veya kendi barındırdığınız olabilir.

Bu kısım yapılandırmayla ilgilidir. Rediacc'ın hangi sohbetleri, komut sonuçlarını ve etkinlik raporlarını işlediğini [Gizlilik Politikası](/tr/privacy-policy) belirtir.

## Makine erişimi

İnsanlar makinelere kısa ömürlü makine geçişleriyle erişir: yöneticilerin tuttuğu bir otorite altında düzenlenen, yaklaşık 8 saat geçerli SSH sertifikaları. Çıkarılan bir üye, geçiş sona erdiğinde ya da acil durum kesmesiyle hemen makine erişimini kaybeder.

## Tarayıcıda

- Kuruluş anahtarı tek bir arka plan çalışanı içinde kalır ve dışa aktarılamaz.
- Sayfalar gizli değerleri maskeli gösterir ve bir seferde bir değeri 2 dakika boyunca gösterir.
- Katı bir içerik güvenlik politikası, betiklere yalnızca web uygulamasının kendi kaynağından izin verir.

## Hiçbir tasarımın durduramadıkları

- Kişinin kendi kilidi açık tarayıcısındaki geliştirici araçları.
- Kilit açıkken sayfada çalışan bir betik.
- Güvenilmeyen bir sunucunun sunduğu kötü amaçlı bir web uygulaması.
- Sayfaya erişimi olan tarayıcı uzantıları.

## İlgili sayfalar

- [Güvenlik modeli](/tr/docs/security-model)
- [Web konsolu](/tr/docs/web-console)
- [Vekil ve Yürütücü](/tr/docs/proxy-and-executor)
