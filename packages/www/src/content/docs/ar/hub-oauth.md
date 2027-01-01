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
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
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
| `HUB_ALLOWED_GROUPS` | المجموعات التي يجوز لأعضائها تسجيل الدخول، مفصولة بفواصل؛ و`*` وحدها للجميع | نعم |
| `HUB_OAUTH_GROUPS_PATH` | المسار النقطي إلى المجموعات في JSON معلومات المستخدم، وافتراضياً `groups` بجانب اسم المستخدم | لا |
| `HUB_ADMIN_USERS` | أسماء المستخدمين للمسؤولين، مفصولة بفواصل | لا |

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

تسجيل الدخول لدى المزوّد لا يكفي. لا يسمح Hub بدخول المستخدم إلا إذا كانت إحدى مجموعاته ضمن `HUB_ALLOWED_GROUPS`. ويقرأ المجموعات من استجابة معلومات المستخدم، وافتراضياً من الحقل `groups` بجانب اسم المستخدم. وبدون `HUB_ALLOWED_GROUPS` يُرفض كل تسجيل دخول. أما القيمة `*` وحدها فتسمح بدخول كل من يستطيع تسجيل الدخول لدى المزوّد.

لا يرسل GitHub أي مجموعات في هذه الاستجابة، لذا لا تعمل أسماء المجموعات معه، وتسمح `*` بدخول كل حساب على GitHub. استخدم مزوّداً يرسل المجموعات عندما يجب تقييد الوصول.

تدوم جلسة تسجيل الدخول 24 ساعة على الأكثر. وتنتهي قبل ذلك عند تسجيل الخروج، أو باستخدام `sudo renet hub signout <username>` أو `--all`، أو عند إعادة تشغيل Hub بإعدادات تسجيل دخول متغيرة. أي إعادة تشغيل أخرى لا تسجّل خروج أحد.

تسري إزالة مستخدم لدى المزوّد عند تسجيل الدخول التالي. وتبيّن صفحة [عمليات Hub](/ar/docs/hub-operations) كيفية إنهاء الوصول فوراً.

اضبط `HUB_ALLOWED_GROUPS` في `hub/.env` أولاً، ثم حدّث الوكيل بالأمر `rdc machine setup <machine>`.

## ذات صلة

- [Hub](/ar/docs/hub)
- [إعداد Hub](/ar/docs/hub-configuration)
- [عمليات Hub](/ar/docs/hub-operations)
