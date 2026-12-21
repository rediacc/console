---
title: إدارة الحساب
description: المؤسسات والأعضاء والأدوار والفرق في Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: ar
sourceHash: "39ff740996bdce8e"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# إدارة الحساب

يُنشئ تسجيل الحساب مؤسسة تلقائياً. المؤسسة هي الحاوية العليا للأجهزة والمستودعات والاشتراكات والأشخاص المدعوين للعمل عليها. هناك مؤسسة واحدة بالضبط لكل حساب، وتنتمي إليها كل الفرق والموارد. تغطي صفحة [الاشتراك والترخيص](/ar/docs/subscription-licensing) الخطط والفوترة والترخيص.

![Registration Flow](/img/account-registration-flow.svg)

## المؤسسات

لكل مؤسسة اسم فريد، يكون افتراضياً بريد المالك الإلكتروني، واشتراك وفريق افتراضي ينضم إليه كل عضو تلقائياً. تبدأ الحسابات الجديدة بفترة تجريبية مدتها 14 يوماً. منطقة البيانات المختارة عند التسجيل دائمة، وتعرضها شارة المنطقة في البوابة. راجع [مناطق البيانات](/ar/docs/data-regions). تعرض الحسابات على قناة Edge شارة Edge في الشريط الجانبي. راجع [قنوات الإصدار](/ar/docs/release-channels).

## حدود الخطة

تحدد كل خطة التراخيص العائمة التي يشملها الاشتراك والحدود التي تنتج عنها. يفعّل الترخيص العائم الواحد جهازًا واحدًا في كل مرة. راجع [خانات الأجهزة والعناقيد](/ar/docs/subscription-licensing-slots) لمعرفة كيف يُحتسب الجهاز.

| الخطة | التراخيص العائمة | الأجهزة لكل ترخيص | حجم المستودع (GB) | عمليات الإعداد شهريًا | المستخدمون | المستودعات | المعالجات لكل جهاز | السعر الشهري لكل ترخيص (USD) |
|---|---|---|---|---|---|---|---|---|
| ترخيص مجاني | 1 | 1 | 3 | 0 | 1 | 1 | 16 | مجانًا |
| مجاني | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | مجانًا |
| Professional | من 1 إلى {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | من 1 إلى {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | بلا حدود | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} فأكثر | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | بلا حدود | بلا حدود | بلا حدود | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

حجم المستودع وعمليات الإعداد شهريًا في Enterprise قيم افتراضية يمكن أن يرفعها عرض سعر Enterprise.

## الأعضاء والأدوار

![Role Hierarchy](/img/account-role-hierarchy.svg)

| الدور | الصلاحيات |
|---|---|
| Owner | تحكم كامل: الفوترة ونقل الملكية وكل الأعضاء والفرق |
| Admin | دعوة الأعضاء وإزالتهم وإدارة الفرق وإلغاء رموز API |
| Member | عرض بيانات المؤسسة وإنشاء رموز API واستخدام الفرق المعيَّنة |

المالك وحده يدير الفوترة: بدء خطة وتغيير وسيلة الدفع والترقية أو الإلغاء. يعيد الإلغاء الحساب إلى الخطة المجانية.

### دعوة عضو

1. افتح **Organization > Members** في البوابة.
2. اختر **Invite** وأدخل البريد الإلكتروني للعمل.
3. أرسل الدعوة. تبقى معلّقة حتى تُقبل.

تُحتسب الدعوات المعلّقة ضمن حد المستخدمين في الخطة. ويلغي حذف عضو رموز API ورموز تخزين الإعدادات الخاصة به فوراً.

## الفرق

تحدد الفرق نطاق الموارد داخل المؤسسة. تبدأ كل مؤسسة بفريق افتراضي.

![Team Structure](/img/account-team-structure.svg)

| دور الفريق | الصلاحيات |
|---|---|
| Team Admin | إضافة أعضاء الفريق وإزالتهم |
| Member | استخدام موارد الفريق |

يصل مالكو المؤسسة ومسؤولوها إلى كل فريق دون أن يكونوا أعضاء فيه.

## ذات صلة

- [أمان الحساب وواجهة API](/ar/docs/account-security)
- [الاشتراك والترخيص](/ar/docs/subscription-licensing)
- [شهادات التفويض](/ar/docs/license-chain-delegation)
- [إشعارات البوابة والبريد الإلكتروني](/ar/docs/portal-notifications)
