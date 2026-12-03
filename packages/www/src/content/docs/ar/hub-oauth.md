---
title: Hub OAuth
description: صِل Hub بمزوّد OAuth2 مثل Nextcloud أو Keycloak أو GitHub.
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: ar
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub OAuth

يعمل Hub مع أي مزوّد OAuth2 قياسي. الإعدادات متغيرات بيئة في `hub/.env`، بجانب خدمة Hub. وللإعداد، راجع [Hub](/ar/docs/hub).

## المتغيرات

| المتغير | المعنى | مطلوب |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | معرّف عميل OAuth2 | نعم |
| `HUB_OAUTH_CLIENT_SECRET` | سر عميل OAuth2 | نعم |
| `HUB_OAUTH_AUTHORIZE_URL` | نقطة نهاية التفويض لدى المزوّد | نعم |
| `HUB_OAUTH_TOKEN_URL` | نقطة نهاية الرمز لدى المزوّد | نعم |
| `HUB_OAUTH_USERINFO_URL` | نقطة نهاية معلومات المستخدم لدى المزوّد | نعم |
| `HUB_OAUTH_USERINFO_PATH` | المسار النقطي إلى اسم المستخدم في JSON معلومات المستخدم | نعم |
| `HUB_OAUTH_REDIRECT_URI` | تجاوز لعنوان رد النداء، يُحسب عند تركه فارغاً | لا |
| `HUB_OAUTH_SCOPES` | نطاقات إضافية، مفصولة بمسافات | لا |
| `HUB_SESSION_SECRET` | سلسلة سداسية عشرية لتوقيع ملفات تعريف ارتباط الجلسة، 32 بايتاً أو أكثر | موصى به |

مسار معلومات المستخدم مسار مفصول بنقاط داخل استجابة JSON. للاستجابة `{"ocs":{"data":{"id":"alice"}}}` استخدم `ocs.data.id`.

## إعدادات المزوّدين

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

أي مستخدم يستطيع المصادقة لدى المزوّد المضبوط يستطيع فتح بيئة. قيّد الوصول عند المزوّد، مثلاً بتطبيق OAuth مخصص أو سياسة مجموعات.

## ذات صلة

- [Hub](/ar/docs/hub)
- [إعداد Hub](/ar/docs/hub-configuration)
- [عمليات Hub](/ar/docs/hub-operations)
