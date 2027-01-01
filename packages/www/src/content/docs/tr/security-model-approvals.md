---
title: "Güvenlik Modeli: Onaylar, Anahtar Değişikliği ve Kurtarma"
description: "Bazı komutlar neden passkey dokunuşu ister, bunlara 8 saate kadar nasıl izin verilir, anahtar değişikliği ne yapar ve neler kurtarılabilir."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: tr
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Güvenlik modeli: onaylar, anahtar değişikliği ve kurtarma

Bu sayfa kilidi açan ve onaylayan passkey'leri, tehlikeli komutlar için onay modlarını, anahtar değişikliğini ve kurtarmayı kapsar. Daha geniş model [Güvenlik modeli](/tr/docs/security-model) sayfasındadır.

## Passkey rolleri

| Rol | Passkey | Amaç |
|---|---|---|
| Kilit açma anahtarı | PRF'li bir passkey: bir güvenlik anahtarı, bir telefon, iCloud Keychain, Google Password Manager, 1Password | Yapılandırmayı açar |
| Onay anahtarı | Bitwarden dahil herhangi bir passkey | Onayları imzalar; yapılandırmayı asla açmaz |

Kilit açabildiğinde varsayılan olarak tek bir passkey ikisini de yapar. Bir üye veya kuruluş ayrı bir onay anahtarı zorunlu kılabilir. Her üye kurtarma kodunu tutar. Başka bir cihazda ayrı bir onay anahtarı bulundurulması önerilir.

## Onaylar

- **Güvenli mod (varsayılan).** Tehlikeli komut başına bir dokunuş. Her onay tam olarak o komutu imzalar ve bir kez geçerlidir.
- **Riskli izin.** Kuruluş etkinleştirir (varsayılan olarak kapalıdır). Bir üye onu 15 dakika ile 8 saat arasında açar. Bu süre içinde tehlikeli komutlar, aşağıdaki istisnalar dışında, dokunuş olmadan çalışır. Açıkken bir başlık gösterilir ve yapılandırma kilitlendiğinde sona erer.
- **Kapsam dışı.** Grand depolar ve tüm depo silmeleri, Riskli izin açıkken de sorar; Riskli izin, bir yapay zekânın önerdiği komutları kapsamaz. Yapay zekâ bazı adımlardan önce size sorar, diğer adımlar ise soru sorulmadan çalışabilir.
- **Zamanlanmış rutinler.** Güvenlik denetimleri, yedekler ve sağlık denetimleri yalnızca bir yöneticinin önceden onayladığı düzeltme türlerini, onaylanan makinelerde ve depolarda uygular. Diğer her şey bir kişiyi bekler.

## Hangi komutlar passkey ister

Web konsolunda bu komutlar passkey ister. Diğer tüm komutlar passkey olmadan çalışır. Önizleme (`--dry-run` veya `--apply` verilene kadar yalnızca önizleme yapan bir komut) hiçbir şeyi değiştirmez ve passkey gerektirmez.

| Alan | Komutlar |
|---|---|
| Depolar | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Yedekler | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Makineler | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Kümeler ve veri depoları | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Yapılandırma ve kasa | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Diğer | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Bazı komutlar yalnızca belirli durumlarda ister:

- **Kopyada değil, özgün bir depoda:** `repo merge` ve `repo pull`.
- **Makine satın alan bir seçenekle:** `repo push --provision` ve `repo migrate --provision`.
- **Veri atan bir seçenekle:** `ops up --discard-snapshots` ve `ops up --discard-disks`.
- **Bir makine komutunun daha fazlasını yapmasını sağlayan bir seçenekle:** `machine repair --with-backup`, `machine repair --window-override` ve `machine restart-services --include-docker`.
- **Bir makinede ilk oturum açma için parolayla:** `machine add --password`.

Liste bir komutun nasıl onaylandığını söyler; her komutun web konsolunda çalıştırılabileceğini söylemez.

### Terminalde rdc

Bir kuruluş, `rdc`'nin terminalde de passkey istemesini sağlayabilir. Ayar, Kuruluş güvenliği sayfasındaki **Terminalde geçiş anahtarı iste** seçeneğidir. 5.0.0 sürümünden itibaren oluşturulan kuruluşlarda bu ayar açık, daha eski kuruluşlarda kapalı başlar. Bir sahip veya yönetici, ayarı kimliğini doğruladıktan sonra açar, passkey ile kapatır.

Ayar açıkken:

- `rdc`, web konsolundakiyle aynı komutlarda passkey ister; ayrıca bir komut gizli bir değeri gösterdiğinde (`--reveal`) veya bir yapılandırmayı bir makine gizli değerine bağladığında (`vault enable --machine-secret`) da ister.
- `rdc` bir bağlantı ve bir eşleşme kodu yazdırır. Bağlantıyı bir tarayıcıda veya telefonda açın, kodu karşılaştırın ve passkey ile onaylayın. Ardından komut devam eder.
- Yalnızca kasadan gelen bir yapılandırma passkey ister. Yalnızca bilgisayarda duran bir dosya olan yapılandırma hiçbir zaman istemez.
- Bir betik, bir zamanlanmış görev ve makine gizli değeriyle bağlanmış bir bilgisayar bu komutları çalıştıramaz, çünkü yanıt verecek kimse yoktur. `rdc` hemen bir hata vererek durur. Bunlar için tek yol, ayarı tüm kuruluş için kapatmaktır.
- Passkey'i olmayan bir kişi hemen bir hata alır. Kasa sayfasında bir passkey ekler ve komutu yeniden çalıştırır. Kuruluşun tek sahibi olan ve passkey'i olmayan kişi de, ayarı kapatmak için bile, önce aynısını yapar.

Bu ayar hatalara karşı korur. Çalınmış bir cihazı elinde bulunduran birini durdurmaz: 5.0.0 sürümünden önceki `rdc` sormaz, değiştirilmiş bir rdc ise soruyu atlayabilir. Cihazları disk şifreleme ve ekran kilidiyle koruyun ve kaybolan bir cihazı hemen kaldırın.

## Anahtar değişikliği

Kuruluş anahtarını değiştirmenin dört etkisi vardır:

1. Kodunu yöneticinin karşılaştırdığı her mevcut üye yeni anahtarı alır.
2. Her yapılandırma ve geçmişi yeniden anahtarlanır.
3. Sunucunun kendi gizli değeri değiştirilir.
4. Kaldırılan üyeler hiçbir şey almaz.

İki kod telefonda ya da yüz yüze karşılaştırılır: yönetici her üyenin kodunu yazar ve her üye, yeni anahtar kullanılmadan önce kasa kodunu yazar. Sunucu bu kodların hiçbirini göstermez. Bir kuruluş bunun yerine anahtar değişikliğinden sonra tüm üyeleri yeniden davet edebilir.

## Nelerin kurtarılabilir olduğu

![Kilit açma ve kurtarma yolları](/img/security-unlock-recovery.svg)

| Durum | Kurtarma |
|---|---|
| Kayıp kilit açma anahtarı, ayrı onay anahtarı elinizde | Kurtarma kitiyle kilidi açın, kayıp anahtarı onay anahtarıyla kaldırın, ardından yeni bir kilit açma anahtarı ekleyin |
| Kayıp kilit açma anahtarı, onay anahtarı yok | Kurtarma kitiyle kilidi açın ve anahtarı **Anahtar yuvaları** sayfasında kayıp olarak bildirin. Anahtar 3 ila 7 gün sonra kaldırılabilir, ardından yeni bir kilit açma anahtarı ekleyin |
| Kaybolan kit | Çalışan bir kilit açma anahtarından yeniden üretin; eski çıktı çalışmaz |
| Her şey kayıp | Bir sahip veya yönetici üyeyi yeniden ekler |
| Son anahtar sahibi her şeyi kaybeder | Kurtarılamaz; bu yüzden kurtarma kiti ve ikinci bir anahtar sahibi istenir |
| Üye kaldırıldı | Anahtarları ve token'ları hemen gider |

Sunucu, iki anahtar sahibinden azını ve hiç kurtarma kodu bırakmayacak bir kilit açma anahtarı silmeyi, üye kaldırmayı veya üye ayrılmasını reddeder.

## İlgili sayfalar

- [Güvenlik modeli](/tr/docs/security-model)
- [Güvenlik duyuruları](/tr/docs/security-advisories#approvals)
- [Yapay zekâ ajanı güvenliği](/tr/docs/ai-agents-safety)
