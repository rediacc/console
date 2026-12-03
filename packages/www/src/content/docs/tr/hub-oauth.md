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
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub OAuth

Hub, standart herhangi bir OAuth2 sağlayıcısıyla çalışır. Ayarlar, Hub servisinin yanındaki `hub/.env` dosyasında ortam değişkenleridir. Kurulum için bkz. [Hub](/en/docs/hub).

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

Yapılandırılan sağlayıcıyla kimlik doğrulayabilen herhangi bir kullanıcı bir ortam açabilir. Erişimi sağlayıcıda kısıtlayın; örneğin ayrılmış bir OAuth uygulaması veya grup politikasıyla.

## İlgili sayfalar

- [Hub](/en/docs/hub)
- [Hub yapılandırması](/en/docs/hub-configuration)
- [Hub işletimi](/en/docs/hub-operations)
