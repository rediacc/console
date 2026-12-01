---
title: Proxy ve Executor
description: Tarayıcıdan ve ince istemcilerden gelen komutların, kimliğini kanıtlayan ve yalnızca her komutun ihtiyaç duyduğunu gören bir komut servisi üzerinden nasıl çalıştığı
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: tr
sourceHash: "0d448b1249e0eae7"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Proxy ve Executor

`rdc` varsayılan olarak operatörün makinesinde, onun yapılandırması ve SSH anahtarlarıyla çalışır ve sunuculara doğrudan bağlanır. Proxy modeli bunu ikiye böler: bir ince istemci ve işi yapan bir **komut servisi** (executor). [Web konsolunun](/tr/docs/web-console) Çalıştır düğmesi ile CLI'nin `--proxy` bayrağı birer ince istemcidir ve aynı iletişim protokolünü konuşur.

## Komut niyeti

İnce istemci komut niyetini gönderir: komutun bir tanımlayıcısı (CLI sözleşmesindeki yolu, örneğin `repo up`) ve parametreler. Komut servisi komutu aynı sözleşmede bulur, sunucu tarafındaki ilgili işleve çözer ve kendi SSH bağlantısı üzerinden çalıştırır. Çıktı istemciye akıtılarak geri döner.

Komut servisi, `rdc serve` ile sunucu olarak başlatılan CLI'nin kendisidir. İki yerleşimi vardır:

- **`--mode daemon`**: kuruluşun denetlediği bir ana makinede çalışır ve her CLI gibi başsız (headless) olarak kaydedilir (bkz. [Yapılandırma Depolama](/tr/docs/config-storage)); yani yapılandırma anahtarını kendisi türetir. SSH kuruluşun ağından hiç çıkmaz ve hiçbir Rediacc sistemi bir gizli bilgiyi görmez.
- **`--mode container`**: bölge başına barındırılan, kuruluş anahtarlı bir konteynerde çalışır. Hiçbir yapılandırma anahtarı tutmaz ve yalnızca her komutun ihtiyaç duyduğunu alır.

## Barındırılan servisle oturumlar

Barındırılan komut servisi kuruluş anahtarını hiçbir zaman almaz. Her oturum şöyle işler:

1. **Kanıtlanmış kimlik.** Servis oturumu, kimlik anahtarıyla imzalanmış bir teklifle açar. Tarayıcı ve CLI imzayı kendi kodlarına sabitlenmiş anahtarlara göre doğrular; oturumu, kuruluşu, hedef bölgeyi ve son kullanma zamanını kontrol eder. Yeniden yazılmış bir teklif kontrolden geçemez ve ona hiçbir şey mühürlenmez.
2. **Bağlı oturum anahtarı.** İstemci ve servis; oturuma, kuruluşa ve hedefe bağlı bir oturum anahtarı üzerinde anlaşır; böylece bir oturum için mühürlenen hiçbir şey başka bir oturumda açılmaz.
3. **Komut başına materyal.** Her komut için tarayıcı; komutu, onayını ve yalnızca o komutun ihtiyaç duyduğu gizli bilgileri (hedef makinenin adresi ve SSH anahtarı, depo kimlik bilgisi) mühürler. Servis, komut bittiğinde bunları atar.
4. **Mühürlü çıktı.** Çıktı aynı oturum anahtarıyla mühürlenmiş olarak geri döner. Hesap sunucusu ve edge yalnızca şifreli metin taşır.
5. **Sınırlar.** Oturum 30 dakika boşta kalınca, en geç 8 saat sonra ve tarayıcıda yapılandırma kilitlendiğinde biter.

Tehlikeli komutlar, üyenin onay anahtarıyla tam olarak o komut için imzalanmış bir onay taşır ve servis her onayı yalnızca bir kez çalıştırır. Zamanlanmış rutinler ve ajan izinleri gibi gözetimsiz işler, yalnızca kendileri için onaylanmış makineleri ve depoları alır.

Aynı kullanıcı kimliği her aşamayı kapsar (oturumu açma, materyali mühürleme, komutları çalıştırma). Hesap sunucusu kendi kimlik bilgisini servise hiçbir zaman iletmez. Her aşama için gerçek kullanıcıya atfedilen kısa ömürlü bir token üretir ve o kullanıcının üyeliğini her seferinde yeniden denetler.

Bir yapılandırmanın `state` yarısı (ana makineye özgü çalışma zamanı verileri) servise asla ulaşmaz.

## Yalnızca bilinen makineler

Komut servisi, ana makine kimliği kayıtlı olmayan bir makineyi reddeder (`SSH_HOST_KEY_UNPINNED`). Bir yönetici bunu bir kez kaydeder: web konsolu makinenin ana makine anahtarını tarar ve yönetici parmak izini onaylar ya da `rdc machine scan-keys <machine>` CLI'den kaydeder. Değişen bir ana makine anahtarı, yönetici yenisini onaylayana kadar reddedilir.

## Makine geçişleri

İnsanlar ve komut servisi makinelere makine geçişleriyle ulaşır: kuruluş yöneticilerinin elinde bulunan bir otorite tarafından imzalanan, yaklaşık 8 saatlik SSH sertifikaları. Makineler tek tek anahtarlara değil, otoriteye güvenir. Kaldırılan bir üye, geçişi sona erdiğinde ya da acil kesme yoluyla anında makine erişimini kaybeder.

## Proxy üzerinden ne çalıştırılabilir

Her komut uzaktan çalışmaya uygun değildir. Sözleşmedeki her komut bir `proxyCapable` bayrağı taşır ve komut servisi bunu, herhangi bir ilke yapılandırmasından bağımsız olarak sunucu tarafında zorunlu kılar:

- **Makine düzlemi, etkileşimsiz komutlar** (dağıtım, yedekleme, durum, günlükler ve benzerleri) proxy'ye uygundur.
- **Yapılandırma düzlemi komutları** uygun değildir: bunlar yapılandırmayı düzenler, bu yol üzerinde bu işin sahibi tarayıcıdır (web konsolu bunları kendi yapılandırma düzenleyicisine yönlendirir).
- **Etkileşimli komutlar** (terminaller, VS Code oturumları) uygun değildir: bu hat üzerinde TTY yoktur.
- **İstemci tarafı aktarım komutları** (`rdc repo sync`) uygun değildir: bunlar veriyi *istemcinin* dosya sistemi ile bir makine arasında taşır ve executor'ın istemcinin dosyalarına erişimi yoktur.

Web konsolu, bir komutun Çalıştır düğmesi alıp almayacağına karar vermek için aynı bayrağı okur, ancak executor, istemci ne gönderirse göndersin uygun olmayan komutları reddeder.

## Sahte (mock) executor

Geliştirme ortamında, gerçek bir executor yapılandırılmadığında, hesap sunucusu komut isteklerini kendisi, sahte akışlar ve açıkça uydurma verilerle (kaynak adları `mock-` önekiyle) yanıtlar. Bu, bir makine veya kilit açma olmadan konsolun tamamının, formlar, akış ve sonuç render'ı dahil, denenebilir olmasını sağlar. Gerçek çalıştırma gerçek bir executor gerektirir.

## Executor'ın hangi adreslerden bağlanacağını kısıtlama

Yapılandırmanın `access` bölümü, SSH anahtarları için izin verilen IPv4 ve IPv6 kaynak aralıklarını tutar. Aralıklar yapılandırma genelinde, anahtar başına ve makine başına belirlenebilir; böylece bir makine bir anahtarı yalnızca kendi executor'ının bağlandığı adreslerden kabul eder.

- `rdc config access add <key> --public-key ... --hosted-executor` bir anahtarı kaydeder ve barındırılan executor'ın iki aralığını ekler: `104.28.0.0/16` ve `2a09:bac0::/29`. İkisi de gözlemlenmiş Cloudflare çıkış aralıklarıdır; Cloudflare'in yayımladığı bir liste değildir, bu yüzden değişebilirler.
- `rdc machine access set <machine> --key <key>` bir makineye anahtar atar; `--ipv4`, `--ipv6` ve `--clear-ranges` o makinenin aralıklarını ayarlar.
- `rdc machine access push <machine>` erişim satırlarını makineye yazar; `--dry-run` hiçbir şeyi değiştirmeden sonucu gösterir.
- `rdc machine access show <machine>` geçerli erişim satırlarını yazdırır.

`machine setup` erişim satırlarını yeniden uygular, böylece yeniden kurulan bir makine kısıtlamalarına geri kavuşur.

Mevcut SSH oturumunu dışarıda bırakacak bir push, adresi kullanılan anahtarın aralıklarının dışında kaldığı için `ACCESS_LOCKOUT` ile reddedilir ve hiçbir şey yazılmaz. Dosya makinede bu arada değiştiyse push `ACCESS_FILE_CHANGED` ile reddedilir; hiçbir şey uygulanmadığından push güvenle yeniden denenebilir.

## İşler, biletler ve yoklama

Makine düzlemindeki her komut, makinede bir iş olarak çalışır: renet'in yönettiği bir systemd birimi; durumu ve olay günlüğü makinedeki bir spool'da tutulur. Bağlantının kopması bu yüzden işi hiçbir zaman durdurmaz ve herhangi bir istemci işi kimliğiyle yeniden devralabilir.

- **Bağlanma penceresi.** Yürütücü bir işin olaylarını en fazla 20 saniye boyunca akıtır; akış sessizken her 10 saniyede bir heartbeat satırı gönderir. Pencere içinde biten bir iş sonucunu aynı istekte döndürür. Daha uzun süren bir iş, makineyi ve çakışan işleri taşıyan bir `job` satırından sonra `state: running` ve iş kimliğiyle bir sonuç döndürür.
- **Yoklama.** İstemci bundan sonra `GET /v1/jobs/<id>/poll` ile son gördüğü satırdan sonraki olayları işin durumuyla birlikte ister ve cevaplar boş geldikçe aralıkları açar. `POST /v1/jobs/<id>/cancel` işi iptal eder. Her iki yol da işi başlatan komutla aynı ilkeyi uygular ve bir uç durumu ilk gören yoklama denetim olayını yalnızca bir kez yazar.
- **Biletler.** Her çağrı ayrıca CLI'ın yapılandırma dizinine bir bilet yazar (`jobs/<config>.jsonl`). `rdc job wait <id>` bir işi bekler ve işin çıkış koduyla biter; `rdc job list`, `status`, `logs`, `cancel` ve `gc` gerisini yönetir. İzleme sırasında Ctrl-C iptal etmeden ayrılır ve 130 ile çıkar. Bağlantısı yeniden kurulamayan bir izleme 16 ile çıkar ve bileti korur.
- **Adımlar.** Bir işi izleyen çalışma, örneğin bir sonucu yapılandırmaya kaydetmek veya bir listeyi göstermek, bilete ve spool'a yazılan bir adımdır. Bir adım, işin bittiğini ilk gören yerde bir kez çalışır: komutun kendisi, `rdc job wait`, sonraki komutun yazdığı bildirim ya da yürütücünün yoklaması. Hak makinede alınır; böylece iki gözlemci aynı adımı asla çalıştırmaz.
- **Çakışmalar.** Aynı depoda veya aynı makinede canlı bir işle çakışan bir başlatma, canlı işe bağlanan komutu içeren bir uyarı yazdırır. Çakışma ilkesi başlatmayı reddettiğinde komut 15 (`BUSY`) ile çıkar ve ret, çakışan işleri `overlaps` içinde taşır.
- **İstemci yokken adımlar.** Başarı adımı yalnızca iş `succeeded` olduğunda, geri alma gibi bir başarısızlık adımı ise yalnızca iş `failed` olduğunda ya da iptal edildiğinde çalışır. Bir iş bağlanma penceresi içinde bittiğinde yürütücü, istemcisi ayrılsa bile bağlantıyı sürdürür ve adımları çalıştırır; böylece yanıtı kaybeden istemcinin kısa komutu adımlarını yine de tamamlar. Adımlar yalnızca yapılandırması işi başlatan yapılandırmayla eşleşen bir gözlemci için çalışır (bağlantıyı sürdüren yürütücü onları bu yapılandırmayla çalıştırır, dolayısıyla koşul sağlanır); başka her yapılandırma `N steps pending for config <name>` gösterir. Sonraki komutun yazdığı bildirim, bekleyen adımları o komutun kendi çıktısından sonra en fazla 20 saniye çalıştırır ve bunu yalnızca etkileşimli bir metin çalıştırmasında yapar. `-o json`, `-q` veya MCP altında hiçbir şey çalıştırmaz ve stderr'e `steps pending: rdc job wait <id>` yazar. İşin bittiğini hiçbir gözlemci görmediği sürece hizmet çalışmayı sürdürür, ancak adımlar bekler: `repo up` sonrasında DNS adları, sertifika eşitleme ve URL listesi, bir fork, taşıma veya geri yüklemenin yedekleme zamanlamaları ve sonraki push'u delta yapan taban kaydı. `rdc job list`, adımlar çalışana kadar `steps pending` gösterir.
- **İstisnalar.** Etkileşimli komutlar (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i` ve `repo logs -f`), istemci tarafı aktarımlar (`repo sync upload`, `download` ve `status` ile `backup upload` ve `download`), `job` komutları, `serve`, `vscode serve status` ve `stop` ile `cluster kubeconfig` ve `machine access push` gibi hiç renet çağrısı yapmayan komutlar iş olarak çalışmaz. `machine provision` ve `deprovision` komutlarının yerel OpenTofu aşamaları eskisi gibi istemcide çalışır. Makine düzlemindeki diğer her komut bir işdir.
- **Saklama.** Bitmiş salt okunur bir iş bir saat, bitmiş diğer her iş yedi gün saklanır. Hiç kimsenin sahiplenmediği bir adımı olan iş, sınıfı ne olursa olsun yedi gün saklanır; çalışan iş ise asla silinmez. Spool en çok 2000 bitmiş iş ve 256 MiB tutar, en eski bitmiş işler önce gider; sınırlar, sahiplenilmemiş adımı olan işi yedi günü dolana kadar atlar. Temizlik bir iş başlarken, saatte en fazla bir kez çalışır. İşin systemd birimi, işi bitmiş gören ilk durum okumasında ya da temizlik geçişinde durdurulur.

## İlgili

- [Web Konsolu](/tr/docs/web-console), bu model üzerine kurulu tarayıcı istemcisi
- [Yapılandırma Depolama](/tr/docs/config-storage), şifreli depo ve anahtarları
- [Güvenlik Modeli](/tr/docs/security-model), komut servisinin neyi görebildiği ve neyi göremediği
