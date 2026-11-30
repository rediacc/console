---
title: Yönetici Portalı
description: Rediacc yönetici portalının her sayfasının ne işe yaradığı, panodan aboneliklere, iş ortaklarından fiyat tekliflerine ve soru bankasına kadar.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: tr
sourceHash: "bc5fd4d3fe00da96"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Yönetici Portalı

Yönetici portalı, web portalının yalnızca root'a açık, **/account/admin** altındaki bölümüdür. Bir hesap sunucusunun işletmecisi içindir: barındırılan hizmet için Rediacc'in kendisi, ya da aynı sayfaları sunan şirket içi kurulumun root'u. Müşteriler ve iş ortakları burayı hiç görmez.

Aşağıdaki her bölüm tek bir sayfadır; ne işe yaradığı ve başlıca eylemleri anlatılır. Yetki devri sertifikalarının, şirket içi sertifikaların, güvenlik olaylarının, yapılandırma depolama yönetiminin ve sürüm ilkesinin kendi belgeleri vardır: bkz. [Lisans Zinciri](/tr/docs/license-chain), [On-Premise](/tr/docs/on-premise), [Güvenlik Olayı Müdahalesi](/tr/docs/security-incident-response), [Yapılandırma Depolama](/tr/docs/config-storage) ve [Sürüm Kanalları](/tr/docs/release-channels).

## Yönetici Panosu

**/account/admin** adresindeki pano kurulumun durumunu bir bakışta verir: toplam müşteri, abonelik ve makine sayısı, tasarım ortakları, plana ve duruma göre abonelikler ve en son makine etkinleştirmeleri. Hizmetin sağlıklı olduğunu denetlerken ilk durak burasıdır.

## Etkinlik

**/account/admin/activity** adresindeki etkinlik sayfası, kurulumun tamamının olay günlüğüdür. Süzgeçler günlüğü kategori, tür, müşteri kimliği ve abonelik kimliğine göre daraltır. Her satır müşteriyi, aboneliği, işlemi yapanı ve kaynağı gösterir; **Ayrıntıları gör** olayın tamamını açar. Kimin ne zaman ne yaptığını öğrenmek içindir.

## Abonelikler

**/account/admin/subscriptions** adresindeki abonelik sayfası, tüm abonelikleri müşteri, kuruluş, plan, durum, makine sayısı ve sona erme tarihiyle listeler. E-posta veya kimliğe göre arayın, plana ve duruma göre süzün. **Görüntüle** bir aboneliği açar, **Yeni oluştur** elle bir abonelik başlatır ve bir abonelik listeden silinebilir.

## Abonelik Oluştur

**/account/admin/subscriptions/new** adresindeki form, self servis ödeme akışının dışında kapanan anlaşmalar için elle abonelik düzenler. Müşterinin e-postasını veya kimliğini, bir türü (abonelik, deneme veya süresiz), en fazla etkinleştirme sayısını ve isteğe bağlı bir sona erme tarihini ister.

## Abonelik Ayrıntısı

**/account/admin/subscriptions/:id** sayfası bir aboneliği gösterir: plan bilgisi, özellikler ve kaynak sınırları, aylık depo lisansı düzenleme sayaçları ve son bağlantı zamanlarıyla etkinleştirilmiş makineler. **Düzenle** sınırları değiştirir, **Sil** aboneliği kaldırır.

## Müşteri Ayrıntısı

**/account/admin/customers/:id** sayfası bir müşterinin kayıt bilgilerini, rolünü ve aboneliklerini gösterir. Ayrıca iki destek eylemini kapsar. **Hesabın kilidini aç** oturum açma kilidini kaldırır; konsol denetim ayarı ise plandan bağımsız olarak bir müşterinin denetim geçmişini seçilen tarihten itibaren görünür kılar.

## Yapay Zeka Kredileri

**/account/admin/ai-credits** sayfası Rediacc AI hizmetini denetler. Genel anahtar, yapay zekayı tüm kuruluşlar için duraklatır veya sürdürür. Sayfa her kuruluş için bakiyeyi gösterir, **Yapay zekayı engelle** ve **Yapay zeka engelini kaldır** erişimi denetler, **Kredi tanımla** ise tutar, ödeme referansı ve ay cinsinden sona erme süresiyle bir paket ekler. Bir paket iade edilebilir.

## Faturalar

**/account/admin/invoices** sayfası tüm müşterilerin faturalarını arşivler. Toplamlar fatura sayısını, ödenen faturaları ve geliri gösterir. Fatura numarasına göre arayın, duruma göre (ödenmiş, açık, geçersiz veya tahsil edilemez) süzün; **PDF'yi yeniden oluştur** bir fatura belgesini yeniden üretir.

## İletişim Özeti

**/account/admin/contact** sayfası iletişim formu gönderimlerini sayar: toplam, son yedi gün ve konuya göre döküm. Gönderim listesinin üstündeki özettir.

## İletişim Gönderimleri

**/account/admin/contact/submissions** sayfası, web sitesindeki iletişim formundan gelen her iletiyi ad, konu, kaynak ve dille listeler. Süzgeçler durumu (yeni, okundu, yanıtlandı, arşivlendi) ve konuyu kapsar; bir gönderim durumuyla işaretlenebilir veya silinebilir.

## Geri Bildirim Özeti

**/account/admin/feedback** sayfası `rdc feedback` komutuyla gönderilen raporları özetler: ayrı parmak izlerinin sayısı ve toplam görülme sayısı, raporlara bir bağlantıyla birlikte.

## Geri Bildirim Raporları

**/account/admin/feedback/reports** sayfası raporları parmak izine göre gruplanmış olarak komut, hata, görülme sayısı, bildirenler, kuruluşlar, sürümler ile ilk ve son görülme zamanıyla listeler. Bir grubun durumu burada değiştirilir ve düzeltilmiş bir grup, hatayı gideren sürümü kaydeder.

## Bülten

**/account/admin/newsletter** sayfası bülten büyümesini bildirir: kaynağa göre aboneler, dönüşüm oranı ve lead magnet indirmeleri.

## Bülten Aboneleri

**/account/admin/newsletter/subscribers** sayfası aboneleri kaynak, dil ve durumla (beklemede, onaylandı veya abonelikten çıktı) listeler. Duruma veya kaynağa göre süzün ve bir aboneyi silin.

## Lead Magnet'ler

**/account/admin/newsletter/lead-magnets** sayfası web sitesindeki kayıt gerektiren kaynakların indirmelerini, kaynak ve tarihle birlikte listeler.

## Root API Jetonları

**/account/admin/root-tokens** sayfası, bir ajanın TOTP oturumunun ardından tek bir bağlı IP'den root olarak çalışmasını sağlayan root kapsamlı jetonlar üretir. Jetonun bir adı ve gün cinsinden sona erme süresi vardır. Gizli anahtar oluşturulurken yalnızca bir kez gösterilir; etkin jeton sayısına konan sınır nedeniyle yenisini üretmeden önce biri iptal edilmelidir. Tablo bağlı IP'yi, son kullanımı ve sona erme tarihini gösterir; **İptal et** bir jetonu sona erdirir.

## İş Ortakları

**/account/admin/partners** sayfası, şirket, seviye ve katılım tarihiyle etkin iş ortaklarının listesidir; seviyeye ve duruma göre süzülebilir. Bir satırı açmak iş ortağı ayrıntısına götürür.

## İş Ortağı Ayrıntısı

**/account/admin/partners/:id** sayfası tek bir iş ortağını yönetir. **Seviyeyi güncelle** bir seviye tanımlar; Silver veya üstü seviyede iki geçerli sertifika yoksa fiili seviye Kayıtlı'ya düşer. Sayfa ayrıca askıya alma ve yeniden etkinleştirmeyi, herkese açık dizin için liste onayını, değerlendirme lisansı sınırlarına yönelik istisnaları, uyumluluk kontrol listesini, üyeleri, sertifikaları (iptal seçeneğiyle) ve anlaşmaları barındırır.

## İş Ortağı Başvuruları

**/account/admin/partner-applications** sayfası, programa katılma başvurularının kuyruğudur. **İncele** başvuranın bilgilerini gösterir. **Onayla** iş ortağı kuruluşunu oluşturur ve başvurana e-postayla bir oturum açma bağlantısı yollar; **Reddet** ise başvuranın göreceği bir gerekçe ister.

## İş Ortağı Anlaşmaları

**/account/admin/partner-deals** sayfası kayıtlı anlaşma kuyruğudur. Birden fazla iş ortağınca kaydedilen bir alan adı çakışma olarak işaretlenir. **Onayla** 90 günlük koruma penceresini başlatır, **Reddet** bir gerekçe ister; düzenlenmiş bir fiyat teklifi lisans tanımlama durumunu gösterir ve gerektiğinde **Elle tanımla** düğmesi bulunur.

## İş Ortağı Fiyat Teklifleri

**/account/admin/partner-quotes** sayfası, tüm iş ortaklarının düzenlediği fiyat tekliflerini müşteri, toplam sözleşme değeri, marj ve geçerlilikle listeler; iş ortağına ve lisansın tanımlanıp tanımlanmadığına göre süzülebilir.

## İş Ortağı Fiyat Teklifi Ayrıntısı

**/account/admin/partner-quotes/:id** sayfası teklif özetini, iş ortağının ekonomisini, bağlı anlaşmayı ve müşteriyi gösterir. **Ödemeyi kaydet ve lisansı tanımla**, ödeme geldiğinde müşterinin aboneliğini tekliften gelen sürüme yükseltir. Tanımlama geri alınamaz ve etkin bir değerlendirme lisansının yerini alır.

## Soru Bankası

**/account/admin/question-bank** sayfası sertifika sınavı sorularını parkur, konu ve zorluğa göre yönetir. Sorular seçenekleri, doğru cevabı ve açıklamasıyla oluşturulur ve düzenlenir. **Devre dışı bırak** bir soruyu silmeden yeni sınavlardan çıkarır, böylece önceki denemeler çözülmeye devam eder.

## İş Ortağı Sertifikaları

**/account/admin/certificates** sayfası tüm iş ortaklarının sahip olduğu sertifikaları listeler; iş ortağına göre süzülebilir. **İptal et** bir sertifikayı sahibinden hemen alır.

## Katalog Sürümleri

**/account/admin/catalog-versions** sayfası yayımlanmış teklif oluşturucu kataloglarını listeler. **Görüntüle** bir sürümün içeriğini gösterir; yeni bir katalog, JSON'unu yapıştırarak yayımlanır ve JSON kaydedilmeden önce doğrulanır.

## Değerlendirme Denetimi

**/account/admin/evals** sayfası iş ortaklarının düzenlediği değerlendirme lisanslarını iş ortağı, müşteri, plan ile veriliş ve sona erme tarihleriyle denetler. Süzgeçler durumu ve yedi gün içinde sona erecek lisansları kapsar. **İptal et** bir değerlendirmeyi sona erdirir, müşterinin deneme aboneliğini askıya alır ve iş ortağının değerlendirme kotalarından birini boşa çıkarır.

## Ad Değişikliği Talepleri

**/account/admin/name-changes** sayfası üyelerin talep ettiği görünen ad değişikliklerini inceler. **Onayla** adı hemen günceller, **Reddet** ise nedenini açıklayan bir not ister.
