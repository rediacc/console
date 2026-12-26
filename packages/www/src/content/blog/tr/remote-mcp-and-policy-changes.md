---
title: "Uzak MCP: Yalnızca Sahibinin Okuyabildiğini Okuyabilen Bir Ajan"
description: "Bir yapay zekâ ajanına terminal yerine bir URL verin; ajan onu oluşturan kişiyle aynı haklarla hareket eder: tek bir yapılandırma, tek bir bölge, kısa ömürlü token'lar."
author: Rediacc
publishedDate: 2026-11-25
updatedDate: 2026-12-17
category: announcement
tags:
  - mcp
  - ai-agents
  - security
  - policy
featured: false
language: tr
audience: "Bir yapay zekâ ajanına kabuk ya da ana kimlik bilgisi vermeden sunucularını yönettirmek isteyen ekipler"
readerProblem: "Altyapıya bağlanan bir ajan genellikle işin gerektirdiğinden çok daha fazla erişim devralır ve sızan bir ajan kimlik bilgisi her şeyi açabilir."
benefit: "Ajan tek bir yapılandırmaya, oluşturan kişinin haklarıyla ve fazlası olmadan ulaşır ve erişim kendiliğinden sona erer."
proofSource:
  - packages/www/src/content/docs/en/ai-agents-mcp-remote.md
  - packages/www/src/content/docs/en/ai-agents-safety.md
  - packages/www/src/content/docs/en/security-model.md
sourceHash: "d449abea6d55334a"
sourceCommit: "68b3981089cc7d0510c6f056c3e436bd850372b5"
translatedFrom: en
---

> **Özet.** Bir yapay zekâ ajanının sunucularında çalışmasını isteyen ekiplerin endişesi basittir: ajan bağlandıktan sonra neyi görebilir ve neyi değiştirebilir? Uzak MCP ile ajan, tek bir yapılandırmaya ulaşan bir URL alır, onu oluşturan kişinin haklarıyla hareket eder ve en fazla 1 saat geçerli token'lar taşır.
>
> - Bir grant **tek bir bölgede** **tek bir yapılandırmaya** ulaşır.
> - Erişim token'ları en fazla **1 saat**, yenileme token'ları en fazla **30 gün** geçerlidir ve hiçbiri grant'ten uzun yaşamaz.
> - Bir grant URL'si varsayılan olarak **7 gün**, en fazla **30 gün** yaşar.

## Sorun

Altyapıyı yöneten bir yapay zekâ ajanının bir kimlik bilgisine ihtiyacı vardır. Olağan seçenekler zayıftır: bir sunucuda kabuk hesabı ya da kapsamı işin gerektirdiğinden çok daha geniş bir API token'ı. Her iki durumda da ajan, operatörünün hiç paylaşmak istemediği şeyleri okuyabilir ve kopyalanan bir kimlik bilgisi biri fark edene kadar çalışmaya devam eder.

Bir güvenlik liderinin sorduğu soru ajanın nasıl bağlandığı değildir. Bağlandıktan sonra neye ulaşabildiği ve bir sızıntının neye mal olduğudur.

## Ne değişir

Ajan bir makineye değil, bir URL'ye bağlanır. İstekleri MCP (Model Context Protocol, yapay zekâ istemcilerinin araç çağırmasının standart yolu) taşır ve araç çağrıları bir dizüstü bilgisayarda değil, kuruluşun yürütücüsünde çalışır.

- **Ajan, sahibiymiş gibi değerlendirilir.** Takım politikasıyla daraltılan kuruluş politikası tavanı belirler. Ajan yalnızca hem o tavanın hem de bir insanın verdiği iznin olanak tanıdığı yerlerde hareket eder. Politikayı düzenleyemez, gizli anahtar değerlerini okuyamaz ya da kendi grant'ini genişletemez.
- **Erişim tek bir yapılandırmayla sınırlıdır.** Üç yapılandırması olan bir kullanıcı üç grant oluşturur. Başka bir yapılandırmayı adlandıran bir çağrı, herhangi bir şey çalışmadan önce reddedilir.
- **Erişim tek bir bölgeyle sınırlıdır.** Bir grant onu oluşturan bölgede yaşar. Başka bir bölgeye ulaşan bir istek doğru URL ile yanıtlanır ve iletilmez.
- **Erişim zamanında sona erer.** Token'ların süresi grant ile birlikte dolar, iptal edilen bir grant bir sonraki token yenilemesinde durur ve bir yenileme token'ını iki kez sunmak grant'i iptal eder.

Grant'in yapılandırmanın anahtarlarını nasıl koruduğu [güvenlik modelinde](/tr/docs/security-model) anlatılıyor.

## Nasıl görünür

1. Hesap portalında tek bir yapılandırma için bir grant oluşturun. Bir son kullanma süresi, salt okunur olup olmadığını, izin verilen araçları ve makine ile depo adı kalıplarını seçin.
2. Grant URL'sini MCP istemcisine yapıştırın.
3. claude.ai gibi etkileşimli istemciler OAuth ile oturum açar. Arayüzsüz ajanlar grant'in bearer token'ını kullanır.

Yerel sunucu `rdc mcp serve`, CLI'nın yanında çalışan bir ajan için kullanılabilir olmaya devam eder. Aynı politika tavanı içinde, üzerinde çalıştığı makinenin erişimiyle çalışır.

Bir grant'in süresi dolduğunda ya da bir anahtar döndürüldüğünde, ajanın çağrıları açık bir hata ve yeniden yetkilendirme bağlantısıyla başarısız olur; böylece eskimiş bir ajan yarım yamalak çalışmak yerine durur.

## Kanıt

Bu sınırlar servis tarafından uygulanır ve [uzak MCP başvurusunda](/tr/docs/ai-agents-mcp-remote) belgelenmiştir:

| Sınır | Değer |
|---|---|
| Grant başına yapılandırma | 1 |
| Grant başına bölge | 1 |
| Erişim token'ı ömrü | 1 saat ya da grant'in kalan süresi, hangisi kısaysa |
| Yenileme token'ı ömrü | 30 gün ya da grant'in kalan süresi, hangisi kısaysa |
| Grant ömrü | Varsayılan olarak 7 gün, en fazla 30 gün |
| Hız | Grant başına dakikada 60 çağrı, aynı anda 5 |

## Sınırlar

- **Sızan bir kimlik bilgisi sahibi gibi hareket eder.** URL tek başına hiçbir şey açmaz. Grant'in süresi dolana ya da grant iptal edilene kadar, sızan bir kimlik bilgisi oluşturan kişinin o tek yapılandırmada yapabildiği her şeyi yapabilir. Kuruluşun başka hiçbir yapılandırmasını ve kendi bölgesinin yürütücüsü dışında hiçbir şeyi açmaz.
- **Araç çıktısı model sağlayıcısına ulaşır.** Ajanın okuduğu her şey, kullanıcının bağladığı yapay zekâ sağlayıcısına gider. O sağlayıcıyı Rediacc seçmez.
- **Bu sürümden önce kaydedilen politika reddedilir.** Bir sahip ya da yönetici onu yeniden yazar. Barındırılan yürütücü üzerinden yapılan yapılandırma yazmaları, kaydedilmeden önce politika tavanına göre kontrol edilir.
- **Yerel ajanlar aynı tavanı korur.** `rdc config edit` her yerel ajan için reddedilir ve hiçbir ortam değişkeni bunu açmaz. Bu komutu bir insan terminalde çalıştırır. Tek tek alanlar `rdc config field set` ile değiştirilebilir, gizli bir alan ise yalnızca geçerli değeri verilirse.

## Sonraki adım

Kurulum birkaç dakika sürer ve [MCP Sunucusu Kurulumu](/tr/docs/ai-agents-mcp) sayfasından başlar.
