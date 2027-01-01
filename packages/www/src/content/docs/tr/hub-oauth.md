---
title: "Hub OAuth"
description: "Hub'ı Nextcloud, Keycloak veya GitHub gibi bir OAuth2 sağlayıcısına bağlayın."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: tr
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Hub OAuth

Hub, standart herhangi bir OAuth2 sağlayıcısıyla çalışır. Ayarlar, Hub servisinin yanındaki `hub/.env` dosyasında ortam değişkenleridir. Kurulum için bkz. [Hub](/tr/docs/hub).

## Değişkenler

| Değişken | Anlamı | Zorunlu |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 istemci kimliği | Evet |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 istemci gizli değeri | Evet |
| `HUB_OAUTH_AUTHORIZE_URL` | Sağlayıcının yetkilendirme uç noktası | Evet |
| `HUB_OAUTH_TOKEN_URL` | Sağlayıcının token uç noktası | Evet |
| `HUB_OAUTH_USERINFO_URL` | Sağlayıcının kullanıcı bilgisi uç noktası | Evet |
| `HUB_OAUTH_USERINFO_PATH` | Kullanıcı bilgisi JSON'undaki kullanıcı adına giden nokta yolu | Evet |
| `HUB_OAUTH_REDIRECT_URI` | Geri çağırma URL'sini geçersiz kılar, boşsa hesaplanır | Hayır |
| `HUB_OAUTH_SCOPES` | Boşlukla ayrılmış ek kapsamlar | Hayır |
| `HUB_SESSION_SECRET` | Oturum çerezlerini imzalamak için onaltılık dize, 32 bayt veya daha fazla | Önerilir |
| `HUB_ALLOWED_GROUPS` | Üyeleri oturum açabilen gruplar, virgülle ayrılır; herkes için tek başına `*` | Evet |
| `HUB_OAUTH_GROUPS_PATH` | Kullanıcı bilgisi JSON'undaki gruplara giden nokta yolu; varsayılan olarak kullanıcı adının yanındaki `groups` | Hayır |
| `HUB_ADMIN_USERS` | Yöneticilerin kullanıcı adları, virgülle ayrılır | Hayır |

Kullanıcı bilgisi yolu, JSON yanıtına giden noktayla ayrılmış bir yoldur. `{"ocs":{"data":{"id":"alice"}}}` için `ocs.data.id` kullanın.

## Sağlayıcı ayarları

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

Sağlayıcıda oturum açmak yeterli değildir. Hub bir kullanıcıyı yalnızca kullanıcının gruplarından biri `HUB_ALLOWED_GROUPS` içindeyse içeri alır. Grupları kullanıcı bilgisi yanıtından, varsayılan olarak kullanıcı adının yanındaki `groups` alanından okur. `HUB_ALLOWED_GROUPS` olmadan her oturum açma reddedilir. Tek başına `*` değeri, sağlayıcıda oturum açabilen herkesi içeri alır.

GitHub bu yanıtta grup göndermez; bu yüzden grup adları onunla çalışmaz ve `*` her GitHub hesabını içeri alır. Erişimin sınırlanması gerekiyorsa grup gönderen bir sağlayıcı kullanın.

Bir oturum en fazla 24 saat sürer. Çıkış yapıldığında, `sudo renet hub signout <username>` veya `--all` ile ya da Hub değiştirilmiş oturum açma ayarlarıyla yeniden başlatıldığında daha erken sona erer. Başka hiçbir yeniden başlatma kimsenin oturumunu kapatmaz.

Bir kullanıcıyı sağlayıcıdan kaldırmak bir sonraki oturum açmada geçerli olur. Erişimin hemen nasıl sonlandırılacağı [Hub işletimi](/tr/docs/hub-operations) sayfasında gösterilir.

Önce `hub/.env` içinde `HUB_ALLOWED_GROUPS` değerini ayarlayın, ardından ajanı `rdc machine setup <machine>` ile güncelleyin.

## İlgili sayfalar

- [Hub](/tr/docs/hub)
- [Hub yapılandırması](/tr/docs/hub-configuration)
- [Hub işletimi](/tr/docs/hub-operations)
