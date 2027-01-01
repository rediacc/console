---
title: MCP Araç Başvurusu
description: Rediacc MCP sunucularının sunduğu her araç; açıklaması ve yıkıcı olup olmadığıyla birlikte, ayrıca örnek ajan konuşmaları.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: tr
sourceHash: "29e1f8d19087e3c9"
sourceCommit: "ffb012586945d893086c052ed863d3c99466c185"
---

İki MCP sunucusu da araçlarını tek bir kayıt defterinden alır. Uzak sunucu, yalnızca yerel olanlar dışındaki her aracı sunar; yerel sunucu hepsini sunar. Yıkıcı bir araç veriyi değiştirir veya siler. Grand bir depo için yerel sunucu önce insandan onay ister. Uzak sunucu, bu özellik açıksa insanın onayını portalda ister; değilse insanın çalıştıracağı komutu belirtir. Salt okunur bir grant, yıkıcı araçları tamamen gizler.

## Örnek konuşmalar

- **Bir makineyi kontrol etme.** "Üretim makinesinin durumu nedir?" Ajan `machine_status` çağırır ve bağlantı ayrıntılarını, konteynerleri, servisleri, depoları ve kaynak kullanımını alır.
- **Dağıtım.** "Staging makinesine gitlab'ı dağıt." Ajan, depo ve makine adlarıyla `repo_up` çağırır.
- **Uzun bir işi izleme.** "nextcloud'un dün geceki yedeğini geri yükle." Ajan `backup_restore` çağırır, ardından iş bitene kadar `job_wait` (çağrı başına en fazla 50 saniye) ve `job_logs` çağırır.
- **Hata ayıklama.** "nextcloud deposu yavaş." Ajan `machine_health`, `machine_containers` ve `repo_logs` çağırır, ardından bir çözüm önerir.

## Uzak ve yerel araçlar

<!-- >>> translated-table: mcp-tools -->

| Araç | Yıkıcı | Açıklama |
|---|---|---|
| `advisory_check` | hayır | Bir bültenin sondasını adı verilen depoların çalışan her konteynerinde çalıştırır (hiçbiri verilmezse yapılandırmadaki tüm depolarda) ve konteyner başına bir karar yazdırır: `exposed`, `vulnerable-unreachable`, `unaffected` ya da `unknown`. |
| `advisory_list` | hayır | Hesap sunucusunun imzalı akışındaki ve rdc advisory import ile içe aktarılan akış dosyalarındaki seçilmiş bültenleri listeler. |
| `advisory_show` | hayır | Seçilmiş bir bülteni gösterir: önem derecesi, KEV işareti, kaynak kimlikleri, bileşenler, sonda tanımı ve yayımlanma bilgisi. |
| `backup_browse` | hayır | Bir deponun içerdiği dosyaları listeler. |
| `backup_cancel` | hayır | Uzak bir makinede çalışan yedeklemeyi iptal eder. |
| `backup_check` | hayır | Bu deponun kendi makinesinden alınmış en yeni anlık görüntüsünün parola ile açıldığını, bir dosyayı geri yükleyerek kanıtlar. |
| `backup_immutability_show` | hayır | Geçerli gecikmeli silme penceresini gösterir. |
| `backup_list` | hayır | Bir makinedeki yedekleme çıktılarını listeler. |
| `backup_manifests` | hayır | Sunucuda kayıtlı yedek anlık görüntü bildirimlerini, her birini geldiği depo ve makineyle birlikte listeler. |
| `backup_reconcile` | evet | Bir deponun saklanan bayt defterini depolamanın tuttuğu değere sıfırlar (yedek verilerini asla silmez). |
| `backup_repair` | evet | Depolamanın kaybettiği veya hatalı tuttuğu yedek verilerini, bu makinedeki kopyadan yeniden yükler. |
| `backup_restore` | evet | Bir yedekleme çıktısını canlı bir depoya dönüştürür. |
| `backup_retention` | hayır | Sunucunun uyguladığı anlık görüntü saklama ilkesini gösterir. |
| `backup_retention_preview` | hayır | Bir sonraki temizliğin hangi anlık görüntüleri sileceğini ve ne kadar alan açacağını gösterir. |
| `backup_run` | hayır | Yedeklemeyi hemen çalıştırır. |
| `backup_snapshot` | hayır | Bir yedek anlık görüntüsü yükler: ilk seferde her şeyi, sonrasında yalnızca değişenleri. |
| `backup_status` | hayır | Uzak bir makinedeki yedekleme durumunu ve zamanlayıcı durumunu gösterir. |
| `backup_strategy_list` | hayır | Tüm yedekleme stratejilerini listeler. |
| `backup_strategy_show` | hayır | Bir yedekleme stratejisinin ayrıntılarını gösterir. |
| `backup_toc-key_sync` | evet | Deponun listeleme anahtarını makinesine kurar veya farklı olanı değiştirir. |
| `backup_undelete` | hayır | Gecikmeli bir anlık görüntü silme işlemini yürürlüğe girmeden önce iptal eder. |
| `backup_usage` | hayır | Yedekleme depolama kotasını, saklanan baytları ve depo başına kullanımı gösterir. |
| `backup_verify` | hayır | Bir deponun yedekleme çapasını yedek deposuna karşı doğrular. |
| `blueprint_list` | hayır | Kurulabilecek uygulamaları, her birinin ne yaptığı ve neye ihtiyaç duyduğuyla birlikte listeler. |
| `blueprint_show` | hayır | Bir uygulamanın neye ihtiyaç duyduğunu, hangi soruları sorduğunu ve onu kuran komutu gösterir. |
| `cluster_snapshot_list` | hayır | Kümenin grup anlık görüntülerini listeler. |
| `cluster_status` | hayır | Tüm kümeleri listeler veya bir küme adı verilirse o kümenin tam yapılandırmasını gösterir. |
| `config_access_list` | hayır | Yapılandırmanın erişim anahtarlarını listeler. |
| `config_prune` | evet | Yerel yapılandırma dosyasındaki `~/.config/rediacc/<config>.json` gereksiz yükü temizler. |
| `config_reconcile` | evet | Yerel durum kovasını makinenin bildirdiklerinden yeniden oluşturur. |
| `config_show` | hayır | Geçerli yapılandırmanın ayrıntılarını gösterir. |
| `datastore_list` | hayır | Adlandırılmış veri depolarını, nerelere bağlı olduklarını ve neler içerdiklerini listeler. |
| `datastore_snapshot_list` | hayır | Bir veri deposunun anlık görüntülerini listeler. |
| `datastore_status` | hayır | Bir veri deposunu gösterir: arka ucu, bağlantısı, kullanımı, depoları ve anlık görüntüleri. |
| `feedback_list` | hayır | Bu makinenin görebildiği geri bildirim raporlarını listeler: kimlik, kısa parmak izi, durum ve tarihler. |
| `feedback_report` | hayır | Son başarısız komuttan (--last), kayıtlı bir komuttan (`--command <n>`) veya yalnızca bir mesajdan rapor oluşturur, tam olarak nelerin gönderileceğini yazdırır ve onaydan sonra gönderir. |
| `feedback_show` | hayır | Bir geri bildirim raporunu kimliğiyle (veya benzersiz bir önekiyle) durumu, görülme sayısı ve tarihleriyle gösterir. |
| `incident_status` | hayır | Kuruluşun olaylarını listeler veya birini kapsamı, zaman aralığı, makine adımları ile erken uyarı, bildirim ve nihai rapor süre saatleriyle birlikte gösterir. |
| `job_cancel` | evet | Çalışan bir ayrık işi iptal eder. |
| `job_dismiss` | evet | İş biletlerinden yerelde vazgeçer: bekleyen adımları bırakılır ve bilet artık görünmez. |
| `job_gc` | evet | Biten işleri ve günlüklerini kaldırır. |
| `job_list` | hayır | Bir makinedeki ayrık işleri en yeniden başlayarak listeler. |
| `job_logs` | hayır | Bir ayrık işin olay günlüğünü yeniden oynatır veya canlı izler. |
| `job_status` | hayır | Bir ayrık işin durumunu gösterir. |
| `job_wait` | hayır | Bir işin bitmesi için en fazla 50 sn bekler. |
| `legal_credits` | hayır | Bu hesabın kalan kredi bakiyesini gösterir. |
| `legal_terms` | hayır | Yasal belgelerin bağlantılarını onay metinlerinin dilinde, bağlayıcı İngilizce bağlantılarla birlikte yazdırır; ayrıca güncel Hizmet Koşulları sürümünü sağlama toplamı ve arşiv URL'siyle, kayıtlı kabulü (oturum açıkken hesap sunucusundan, anonimken bu yapılandırmadan) ve sözleşme tarafını gösterir. |
| `machine_access_show` | hayır | Bir makineye bağlı erişim anahtarlarını ve her birinin orada çözümlediği aralıkları gösterir. |
| `machine_add` | hayır | SSH ile ulaşılabilen mevcut bir makineyi kaydeder. |
| `machine_containers` | hayır | Bir makinedeki Docker konteynerlerini listeler. |
| `machine_converge` | evet | Hâlâ eski bir çalışma zamanı düzeninde çalışan her depo arka plan hizmetini, güncel düzene geçmesi için tek tek yeniden başlatır. |
| `machine_deprovision` | evet | Bulutta sağlanmış bir makineyi yok eder ve yapılandırmadan kaldırır. |
| `machine_gpu_list` | hayır | Bir makinede algılanan GPU'ları, belirtimlerinin tanımladığı CDI aygıt adlarını ve her aygıtın verildiği depoları listeler. |
| `machine_health` | hayır | CI/CD işlem hatları için bir makinenin sağlığını denetler. |
| `machine_infra_show` | hayır | Bir makinenin altyapı yapılandırmasını (temel alan adı, genel IP'ler, portlar) ve paylaşılan TLS ayarlarını (sertifika e-postası, CF DNS belirteci) gösterir. |
| `machine_infra_tls_status` | hayır | Önbellekteki sertifika envanterini gösterir. |
| `machine_list` | hayır | Makineleri listeler. |
| `machine_provision` | evet | OpenTofu ile bir bulut sağlayıcıda yeni bir makine sağlar. |
| `machine_prune` | evet | Bir makineden sahipsiz veri deposu kaynaklarını ve eskimiş anlık görüntüleri kaldırır. |
| `machine_remove` | evet | Bir makineyi yapılandırmadan kaldırır. |
| `machine_repos` | hayır | Bir makineye dağıtılmış depoları listeler. |
| `machine_restart-services` | evet | Bir makinede hâlâ değiştirilmiş bir sürümü çalıştıran Rediacc hizmetlerini, bir sonrakine geçmeden önce her birinin yeni sürümle çalıştığını doğrulayarak tek tek yeniden başlatır. |
| `machine_scan-keys` | evet | Makinenin SSH ana makine anahtarlarını yapılandırmaya kaydeder ve oradakilerin yerine geçirir. |
| `machine_services` | hayır | Bir makinedeki Rediacc tarafından yönetilen hizmetleri listeler (ad, durum, alt durum, yeniden başlatma sayısı, bellek, ada çözülmüş depo ve özgün değer repository_guid içinde). |
| `machine_setup` | evet | Bir makinenin kurulumunu tamamlar: Rediacc sunucu aracısını kurar ve makineyi depo barındırmaya hazırlar. |
| `machine_status` | hayır | Bir makinenin bağlantı ayrıntılarını (IP, kullanıcı, port, veri deposu), sistem bilgisini, konteynerlerini (ada çözülmüş depo, özgün değer repository_guid içinde, alan adı, autoRoute), hizmetlerini (ada çözülmüş depo), depolarını (GUID'den çözülmüş ad, özgün değer guid içinde) ve kaynak kullanımını getirir. |
| `provider_add` | hayır | Bir bulut sağlayıcısı ekler. |
| `provider_list` | hayır | Makine sağlama için yapılandırılmış bulut sağlayıcılarını listeler. |
| `provider_remove` | evet | Bir bulut sağlayıcı yapılandırmasını kaldırır. |
| `repo_admin_fsck` | hayır | Yapılandırma başvurularını (dallar/HEAD) bir makinede bulunan nesnelere karşı doğrular; boşta kalan başvuruları ve sahipsiz commit'leri bildirir. |
| `repo_cat` | hayır | Bir depodaki dosyanın sınırlı bir bölümünü stdout'a okur (tanılar stderr'e gider). |
| `repo_checkout` | evet | Değişmez bir commit'i (veya dal ucunu) anında yeni, yazılabilir bir çalışma çatalına kopyalar ve HEAD'i oraya yönlendirir. |
| `repo_commit` | hayır | Bağlı bir çalışma çatalını yeni, değişmez bir commit'e dondurur (git benzeri). |
| `repo_create` | evet | Yeni bir depo oluşturur. |
| `repo_delete` | evet | Bir depoyu siler: asıl depo en az yedi gün saklanır ve geri getirilebilir; çatal ise hemen silinir. |
| `repo_deleted_list` | hayır | Makinelerin hâlâ sakladığı silinmiş depoları; makine, ad, GUID, boyut ve her birinin kalıcı olarak silineceği en erken zamanla birlikte listeler. |
| `repo_diff` | hayır | İki çatallanmış depo arasında git tarzı dosya düzeyinde fark. |
| `repo_down` | evet | Bir deponun Docker konteynerlerini durdurur (Rediaccfile down çalıştırır). |
| `repo_exec` | evet | Bir depo konteynerinin içinde komut çalıştırır. |
| `repo_flows` | hayır | Bir depo için zaman aralığında kaydedilen ağ akışlarını listeler: zaman, süreç, hedef, giden ve gelen bayt ile biliniyorsa hedefin ASN'si ve ülkesi. |
| `repo_fork` | evet | Bir deponun YENİ bir GUID ve kendi ağına sahip, neredeyse anlık bir çatalını oluşturur (tamamen bağımsız kopya). |
| `repo_gc` | evet | Erişilebilirliğe dayalı çöp toplama: bir makinede hiçbir dal/HEAD'in erişmediği değişmez commit nesnelerini siler. |
| `repo_health` | hayır | Bir deponun Rediaccfile health() denetimlerini çalıştırır ve 0 (tamam), 1 (uyarı) veya 2 (hata) koduyla çıkar. |
| `repo_list` | hayır | Bir makinedeki depoları listeler. |
| `repo_log` | hayır | Bir çalışma çatalının geçerli commit'inden (veya bir commit başvurusundan) erişilebilen commit geçmişini, 'rdc repo commit' tarafından kaydedilen üst zincirini izleyerek yazdırır. |
| `repo_logs` | hayır | Bir deponun konteynerlerinden uygulama günlüklerini gösterir. |
| `repo_merge` | evet | Bir kaynak commit'i/çatalı, yaşam döngüsünü bozmadan hedef çalışma çatalına birleştirir. |
| `repo_migrate` | evet | Bir depoyu ve çatallarını kısa bir duraklamayla başka bir makineye taşır; eski makine eski diskleri en az yedi gün saklar. |
| `repo_opens` | hayır | Bir depo için zaman aralığında kaydedilen dosya açmalarını listeler: zaman, süreç ve yol; hassas yollar işaretlenir. |
| `repo_own-port` | hayır | Bir uygulamanın bir portuna makinede kendi numarasını verir. |
| `repo_pull` | evet | Bir depoyu başka bir makineden çeker. |
| `repo_push` | evet | Bir deponun yedeğini depolamaya veya doğrudan başka bir makineye gönderir. |
| `repo_replicate` | hayır | Bir deponun salt okunur kopyalarını sağlar. |
| `repo_replicate_remove` | evet | Bir deponun tüm kopya kümelerini kaldırır: oluşturulan k8s nesnelerini (etiketle sınırlı) siler, çatal veri depolarını atar, anlık görüntüsünü bırakır ve durumu unutur. |
| `repo_replicate_status` | hayır | Yönetilen kopya kümelerini gösterir: kopyalar, barındıran düğümler, çatal veri depoları, anlık görüntü ve yenileme zamanları. |
| `repo_secret_get` | hayır | Bir sırrın SHA-256 özetini gösterir. |
| `repo_secret_list` | hayır | Sır anahtarlarını ve kiplerini listeler (değerleri veya özetleri asla göstermez). |
| `repo_status` | hayır | Bir deponun durumunu getirir (bağlama durumu, Docker arka plan hizmetinin çalışıp çalışmadığı, konteyner sayısı, disk kullanımı). |
| `repo_trim` | evet | Bağlı depolardan veri deposu havuzu alanını geri kazanır (çevrimiçi, kesintisiz). |
| `repo_undelete` | hayır | Diski makinesinde hâlâ saklanan silinmiş bir depoyu adıyla veya GUID'iyle geri getirir; birden fazla makine saklıyorsa @machine eklenir. |
| `repo_up` | evet | Bir depoyu dağıtır veya günceller (Rediaccfile'ın up() adımlarını çalıştırır, çalışmayanları başlatır). |

<!-- <<< translated-table -->

## Yalnızca yerel araçlar

Bu araçlar çağıranın kendi diskini okur; bu yüzden yalnızca `rdc mcp serve` bunları sunar.

<!-- >>> translated-table: mcp-tools-local -->

| Araç | Yıkıcı | Açıklama |
|---|---|---|
| `cluster_kubeconfig` | hayır | Kümenin kontrol düğümünden kubeconfig dosyasını SSH ile alır ve kubectl için yerelde (0600) önbelleğe yazar. |
| `config_audit_log` | hayır | Bu yapılandırma üzerinden yapılan değişikliklerin denetim günlüğünü okur. |
| `config_audit_verify` | hayır | Denetim günlüğünün karma zincirinin kurcalanmadığını doğrular. |
| `config_current` | hayır | Etkin yapılandırmayı gösterir: ad, dosya, çözümlenen sunucu ve kanal, belirteç durumu. |
| `config_list` | hayır | Tüm yapılandırma dosyalarını listeler. |
| `forensics_verify` | hayır | Bir kanıt dizininin (rdc incident dışa aktarım dizini) denetim günlük dosyalarının hash zincirini ve imzalı adli bilişim toplu iş zincirlerini yeniden hesaplar, her boşluğu ve her düzenlemeyi listeler. |
| `incident_export` | hayır | Olayın zaman aralığını bir dizine yazar: saat bilgileriyle olay kaydını, birleştirilmiş zaman çizelgesini, giden bayt toplamlarını, ham zincir manifestosunu ve manifestonun listelediği ham dosyaları manifest anahtarları altında. |
| `server_status` | hayır | Kurulu bir sunucunun sağlığını, katmanını, sertifikasını ve imajını gösterir. |
| `version` | hayır | CLI sürümünü, platformu, güncelleme kanalını ve etkin lisansı yazdırır: oturum açıkken plan, oturumsuzken "anonymous (FREE per repository)", hesap sunucusuna ulaşılamıyorsa "unknown (server unreachable)". |

<!-- <<< translated-table -->

## İlgili sayfalar

- [MCP sunucusu kurulumu](/tr/docs/ai-agents-mcp)
- [Uzak MCP sunucusu](/tr/docs/ai-agents-mcp-remote)
- [Yapay Zekâ Ajanı Güvenliği](/tr/docs/ai-agents-safety)
