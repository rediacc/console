---
title: إدارة الحساب
description: المنظمات والأعضاء والأدوار والفرق في Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: ar
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# إدارة الحساب

يُنشئ تسجيل الحساب منظمة تلقائياً. المنظمة هي الحاوية العليا للأجهزة والمستودعات والاشتراكات والأشخاص المدعوين للعمل عليها. هناك منظمة واحدة بالضبط لكل حساب، وتنتمي إليها كل الفرق والموارد. تغطي صفحة [الاشتراك والترخيص](/ar/docs/subscription-licensing) الخطط والفوترة والترخيص.

![Registration Flow](/img/account-registration-flow.svg)

## المنظمات

لكل منظمة اسم فريد، يكون افتراضياً بريد المالك الإلكتروني، واشتراك وفريق افتراضي ينضم إليه كل عضو تلقائياً. تبدأ الحسابات الجديدة على الخطة المجانية. منطقة البيانات المختارة عند التسجيل دائمة، وتعرضها شارة المنطقة في البوابة. راجع [مناطق البيانات](/ar/docs/data-regions).

## حدود الخطة

تحدد كل خطة عدد التراخيص التي يشملها الاشتراك والحدود التي تنتج عنها. ويغطي الترخيص الواحد حتى 5 أجهزة. راجع [الأجهزة والعناقيد](/ar/docs/subscription-licensing-slots) لمعرفة كيف يُحتسب الجهاز.

| الخطة | التراخيص | الأجهزة | حجم المستودع (GB) | عمليات الإعداد شهريًا | المستخدمون | المستودعات | المعالجات لكل جهاز |
|---|---|---|---|---|---|---|---|
| ترخيص مجاني | 1 | أي عدد | 3 | 0 | 1 | 1 | 16 |
| مجاني | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | من 1 إلى {{limit:PROFESSIONAL.floatingMax}} | 5 لكل ترخيص | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} لكل ترخيص | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | من 1 إلى {{limit:BUSINESS.floatingMax}} | 5 لكل ترخيص | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} لكل ترخيص | بلا حدود | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} فأكثر | 5 لكل ترخيص | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} لكل ترخيص | بلا حدود | بلا حدود | بلا حدود |

حجم المستودع وعمليات الإعداد شهريًا في Enterprise قيم افتراضية يمكن أن يرفعها عرض سعر Enterprise. الأسعار في [صفحة الأسعار](/ar/pricing).

## الأعضاء والأدوار

![Role Hierarchy](/img/account-role-hierarchy.svg)

| الدور | الصلاحيات |
|---|---|
| Owner | تحكم كامل: الفوترة ونقل الملكية وكل الأعضاء والفرق |
| Admin | دعوة الأعضاء وإزالتهم وإدارة الفرق وإلغاء رموز API |
| Member | عرض بيانات المنظمة وإنشاء رموز API واستخدام الفرق المعيَّنة |

المالك وحده يدير الفوترة: بدء خطة وتغيير ملف الفوترة والترقية أو الإلغاء. تستمر الخطة الملغاة حتى نهاية الفترة المدفوعة، ثم ينتقل الحساب إلى الخطة المجانية. راجع [الإلغاء والعدول](/ar/docs/subscription-licensing#cancelling-and-withdrawing).

### دعوة عضو

1. افتح **Organization > Members** في البوابة.
2. أدخل البريد الإلكتروني للعمل تحت **دعوة عضو**.
3. اختر **إرسال دعوة**. تبقى الدعوة معلّقة حتى تُقبل.

تُحتسب الدعوات المعلّقة ضمن حد المستخدمين في الخطة. ويلغي حذف عضو رموز API ورموز تخزين الإعدادات الخاصة به فوراً.

## الفرق

تحدد الفرق نطاق الموارد داخل المنظمة. تبدأ كل منظمة بفريق افتراضي.

![Team Structure](/img/account-team-structure.svg)

| دور الفريق | الصلاحيات |
|---|---|
| Team Admin | إضافة أعضاء الفريق وإزالتهم |
| Member | استخدام موارد الفريق |

يصل مالكو المنظمة ومسؤولوها إلى كل فريق دون أن يكونوا أعضاء فيه.

## ذات صلة

- [أمان الحساب وواجهة API](/ar/docs/account-security)
- [الاشتراك والترخيص](/ar/docs/subscription-licensing)
- [شهادات التفويض](/ar/docs/license-chain-delegation)
- [إشعارات البوابة والبريد الإلكتروني](/ar/docs/portal-notifications)
