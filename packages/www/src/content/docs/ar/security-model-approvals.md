---
title: "نموذج الأمان: الموافقات وتغيير المفتاح والاسترداد"
description: أدوار مفاتيح المرور، وكيف تُوافَق الأوامر الخطرة، وما يحدث عند تغيير مفتاح المنظمة، وما هو قابل للاسترداد.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: ar
sourceHash: "ed66a23f2d519ccb"
sourceCommit: "5bbb7a8901ea687511414fefd623064bf57d00b6"
---

# نموذج الأمان: الموافقات وتغيير المفتاح والاسترداد

تغطي هذه الصفحة مفاتيح المرور التي تفتح وتوافق، وأوضاع الموافقة للأوامر الخطرة، وتغيير المفتاح والاسترداد. النموذج الأوسع في [نموذج الأمان](/ar/docs/security-model).

## أدوار مفاتيح المرور

| الدور | مفتاح المرور | الغرض |
|---|---|---|
| مفتاح الفتح | مفتاح مرور يدعم PRF: مفتاح أمان أو هاتف أو iCloud Keychain أو Google Password Manager أو 1Password | يفتح الإعدادات |
| مفتاح الموافقة | أي مفتاح مرور، بما فيه Bitwarden | يوقّع الموافقات؛ ولا يفتح الإعدادات أبداً |

يؤدي مفتاح مرور واحد المهمتين افتراضياً عندما يستطيع الفتح. ويستطيع عضو أو المنظمة اشتراط مفتاح موافقة منفصل. ويحتفظ كل عضو برمز الاسترداد ومفتاح فتح ثانٍ.

## الموافقات

- **الوضع الآمن (الافتراضي).** نقرة واحدة لكل أمر خطر. توقّع كل موافقة ذلك الأمر بالضبط وتصلح مرة واحدة.
- **السماح بالمخاطرة.** تفعّله المنظمة (معطّل افتراضياً). يشغّله عضو لمدة من 15 دقيقة إلى 8 ساعات، ويظهر شريط ما دام مفعّلاً، وينتهي عند قفل الإعدادات.
- **غير مشمولة.** تسأل المستودعات الأصلية وعمليات حذف مستودع كاملة أثناء تفعيل «السماح بالمخاطرة» أيضاً، ولا يشمل «السماح بالمخاطرة» الأوامر التي يقترحها الذكاء الاصطناعي. يسألك الذكاء الاصطناعي قبل بعض الخطوات، ويمكن أن تُنفَّذ خطوات أخرى دون سؤال.
- **الروتينات المجدولة.** تطبّق الفحوص الأمنية والنسخ الاحتياطية وفحوص الصحة أنواع الإصلاح التي وافق عليها مسؤول مسبقاً فقط، على الأجهزة والمستودعات الموافَق عليها. وأي شيء آخر ينتظر شخصاً.

## ما الأوامر التي تطلب مفتاح مرور

في وحدة تحكم الويب، تطلب هذه الأوامر مفتاح مرور. وكل أمر آخر يعمل بدونه. أما المعاينة (`--dry-run`، أو أمر يكتفي بالمعاينة إلى أن يُعطى `--apply`) فلا تغيّر شيئًا ولا تحتاج إلى مفتاح مرور.

| المجال | الأوامر |
|---|---|
| المستودعات | `repo delete`, `repo down`, `repo gc`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete` |
| النسخ الاحتياطية | `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup strategy remove`, `backup toc-key sync` |
| الأجهزة | `machine access push`, `machine access remove`, `machine deprovision`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `plan machines remove`, `plan retire` |
| العناقيد ومخازن البيانات | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| الإعدادات والخزنة | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| أخرى | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

بعض الأوامر لا تطلبه إلا في حالات معينة:

- **على مستودع أصلي، لا على نسخة:** `repo merge` و`repo pull`.
- **مع خيار يشتري جهازًا:** `repo push --provision` و`repo migrate --provision`.
- **مع خيار يتخلّص من البيانات:** `ops up --discard-snapshots` و`ops up --discard-disks`.
- **مع كلمة مرور لأول تسجيل دخول إلى جهاز:** `machine add --password`.

تبيّن القائمة كيف يُؤكَّد الأمر، ولا تعني أن كل أمر يمكن تشغيله في وحدة تحكم الويب.

## تغيير المفتاح

لتغيير مفتاح المنظمة أربعة آثار:

1. كل عضو حالي قارن المسؤول رمزه يتلقى المفتاح الجديد.
2. يُعاد تشفير كل إعداد وسجله.
3. يُستبدل سر الخادم نفسه.
4. لا يتلقى الأعضاء المُزالون شيئاً.

تتم مقارنة رمزين عبر مكالمة أو وجهًا لوجه: يكتب المسؤول رمز كل عضو، ويكتب كل عضو رمز الخزنة قبل استخدام المفتاح الجديد. لا يعرض الخادم أيًا من الرمزين. ويمكن للمنظمة بدلًا من ذلك إعادة دعوة جميع الأعضاء بعد تغيير المفتاح.

## ما هو قابل للاسترداد

![مسارات الفتح والاستعادة](/img/security-unlock-recovery.svg)

| الحالة | الاسترداد |
|---|---|
| جهاز مفقود | افتح بمفتاح الفتح الثاني، ثم أضف بديلاً |
| مفاتيح فتح مفقودة | افتح بحزمة الاسترداد، ثم سجّل مفتاح فتح جديداً |
| حزمة مفقودة | أعد توليدها من مفتاح فتح عامل؛ وتتوقف النسخة المطبوعة القديمة عن العمل |
| كل شيء مفقود | يعيد مالك أو مسؤول إضافة العضو |
| آخر حامل مفتاح يفقد كل شيء | غير قابل للاسترداد، ولذلك يُطلب مفتاح فتح ثانٍ وحامل مفتاح ثانٍ |
| عضو مُزال | تذهب مفاتيحه ورموزه فوراً |

يرفض الخادم حذف مفتاح فتح أو إزالة عضو أو مغادرة عضو تترك أقل من حاملَي مفتاح ودون رمز استرداد.

## ذات صلة

- [نموذج الأمان](/ar/docs/security-model)
- [التنبيهات الأمنية](/ar/docs/security-advisories#approvals)
- [سلامة وكلاء الذكاء الاصطناعي](/ar/docs/ai-agents-safety)
