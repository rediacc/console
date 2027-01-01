---
title: أسرار المستودع
description: احقن بيانات اعتماد وقت النشر في الحاويات دون كتابتها إلى صورة المستودع، وأبقِها خارج النسخ المتفرعة.
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: ar
sourceHash: "f0f7cffdf2673779"
sourceCommit: "8a6c49a43d4fee1fa44aa4e2ccea0ba31c3ca8c0"
---

# أسرار المستودع

أسرار كل مستودع بيانات اعتماد وقت النشر تُسلَّم إلى الحاويات دون كتابتها إلى صورة المستودع المشفّرة. تعيش بمعزل عن بيانات المستودع، فلا ترثها النسخة المتفرعة أبداً. تبدأ النسخة المتفرعة بخريطة أسرار فارغة ولا تستطيع التصرف كجهة الإنتاج أمام الخدمات الخارجية.

الأسرار للكتابة فقط. يعيد `get` تجزئة SHA-256، لا القيمة أبداً، للبشر والوكلاء على السواء. القيمة المنسية تُبحث في مدير كلمات المرور وتُدوَّر.

لجولة موجّهة في الضبط والنشر والتحقق والتدوير، راجع [شرح إدارة الأسرار](/ar/docs/tutorial-managing-secrets).

## إدارة الأسرار

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **اضبط** مفتاحاً جديداً بـ `--current ""`.
2. **ألغِ ضبط** مفتاح موجود بالخيار `--current -` مع قيمته الحالية عبر stdin، إثباتًا لمعرفتك بها. و**للكتابة فوق** مفتاح، ألغِ ضبطه أولاً، ثم اضبط القيمة الجديدة.
3. **دوّر** دون معرفة القيمة السابقة بتمرير `--rotate-secret` بدلاً من ذلك. يُدقَّق كتدوير. و`--current` و`--rotate-secret` متنافيان.

يقرأ `-` القيمة من stdin، فلا تظهر في سجل الصدفة ولا في قائمة العمليات. ويقرأ الاستدعاء الواحد قيمة واحدة، ولهذا تتطلب الكتابة فوق مفتاح أمرين. ولا يُكتب السر أبدًا في سطر الأوامر. أما `DB_HOST` أعلاه فعنوان وليس سرًا، لذا يمكن أن تُكتب قيمته هناك.

## طرق التسليم

| الطريقة | التسليم | تُستخدم لـ |
|---|---|---|
| `env` | تُصدَّر باسم `REDIACC_SECRET_<KEY>`، ويُشار إليها في compose بـ `${REDIACC_SECRET_<KEY>}` | سلاسل الاتصال التي يقرؤها التطبيق أصلاً من البيئة |
| `file` | تُكتب إلى ملف مدعوم بالذاكرة على المضيف، وتُركَّب عبر `secrets:` في compose، وتُقرأ في `/run/secrets/<name>` | أي شيء حساس. لا تظهر القيمة في `docker inspect` ولا في بيئة العملية |

ملف compose يستخدم الطريقتين:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

الاسم بأحرف صغيرة (`stripe_live_key`) هو اسم الملف داخل الحاوية. والذيل بأحرف كبيرة من مسار المضيف يطابق `--key` الممرَّر إلى `secret set`. ويملأ `renet compose` القيمة `${REDIACC_NETWORK_ID}`.

## قواعد العزل

- يُرفض مسار `secrets:` أو `configs:` أو `env_file:` في compose يشير إلى مجلد أسرار مستودع آخر، ولا يتجاوزه `--unsafe`.
- لا يقرأ صندوق رمل Rediaccfile إلا أسرار مستودعه.
- لا ينسخ `rdc repo fork` الأسرار. شغّل `rdc repo secret set` على النسخة المتفرعة لمنحها أسرارها الخاصة.

## الوكلاء

يتاح `repo secret list` و`repo secret get` لوكلاء الذكاء الاصطناعي كأدوات MCP ويعيدان الأسماء والتجزئات فقط. ويبقى `set` و`unset` في CLI، حيث يواجه الوكلاء بوابة `--current` نفسها كالبشر. وعندما ترفض البوابة، يحمل خطأ JSON أوامر في `errors[].next.options[].run` ينقلها الوكيل حرفياً إلى المستخدم. راجع [سلامة وكلاء الذكاء الاصطناعي](/ar/docs/ai-agents-safety).

## ذات صلة

- [المستودعات](/ar/docs/repositories)
- [الخدمات](/ar/docs/services)
- [الورقة المرجعية للأوامر](/ar/docs/rdc-cheat-sheet#per-repo-secrets)
