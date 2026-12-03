---
title: التثبيت
description: ثبّت CLI المسمّى rdc وحدّثه وتراجع عنه على Linux وmacOS وWindows.
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: ar
sourceHash: "eb7deb7b51ab8f8d"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# التثبيت

`rdc` هو الأداة الوحيدة التي تُثبَّت يدوياً، ويعمل على محطة العمل. أما الملف التنفيذي على الخادم، `renet`، فيرفعه `rdc machine setup`. اختر طريقة تثبيت واحدة أدناه، ثم تحقق منها بالأمر `rdc --version`.

## سكربت التثبيت

Linux وmacOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

يستقر الملف التنفيذي في `$HOME/.local/bin`. أضف ذلك المجلد إلى `PATH` في ملف تعريف الصدفة إن كان مفقوداً.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

يستقر الملف التنفيذي في `%LOCALAPPDATA%\rediacc\bin`، ويعرض المثبّت إضافته إلى `PATH`.

## مديرو الحزم

كل المستودعات تحت `releases.rediacc.com/<format>/<channel>/`. استبدل `stable` بـ `edge` لقناة edge.

**APT (Debian وUbuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora والتوزيعات المتوافقة مع RHEL)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** يحتاج إلى Node.js 24.15 أو أحدث:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

لا تثبّت مديرات الحزم هذه سوى CLI. أنظمة تشغيل الخوادم مدرجة في [المتطلبات](/ar/docs/requirements)؛ ويشغّل Rocky وAlma 10 الـ CLI لكن ليس كخوادم.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

الوسوم: `:stable` (و`:latest` أيضاً) و`:edge` و`:<version>` لتثبيت لا يتغير.

## التحديث والتراجع

| المهمة | الأمر |
|------|---------|
| التحديث | `rdc update` |
| الفحص دون تثبيت | `rdc update --check-only` |
| عرض الإصدار والقناة والحالة | `rdc update --status` |
| العودة إلى الإصدار السابق | `rdc update --rollback` |

## قنوات الإصدار

تتلقى `stable` إصداراً بعد سبعة أيام على `edge`؛ وتتلقى `edge` كل دمج في main. تستخدم بنى المعاينة قناة `pr-N`. تنطبق القناة على سكربتات التثبيت ومستودعات الحزم ووسوم Docker و`rdc update` معاً. راجع [قنوات الإصدار](/ar/docs/release-channels) للمفاضلات.

تعتمد سكربتات التثبيت `edge` افتراضياً، أو القناة المخزّنة أصلاً في إعداد موجود. اختر قناة أخرى بضبط المتغير على الصدفة التي تشغّل السكربت:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

الـ CLI المثبَّت من موقع معاينة طلب سحب يُضبط لتلك المعاينة تلقائياً: تتبع التحديثات وأوامر الحساب قناة `pr-N` وخادمها.

## تحديثات الملف التنفيذي البعيد

الأوامر التي تغيّر جهازاً، مثل عمليات النشر والنسخ الاحتياطي و`rdc machine setup`، تثبّت عليه `renet` المطابق أولاً. عندما يتغير الملف التنفيذي، يعاد تشغيل خادم التوجيه خلال ثانية إلى ثانيتين. تواصل المسارات الخدمة من آخر إعداد لها، ولا تتأثر الاتصالات القائمة، ولا تُمسّ حاويات التطبيقات. والأوامر للقراءة فقط لا تستبدل الملف التنفيذي أبداً وتطبع تحذيراً عندما تختلف الإصدارات.

تخطَّ إعادة التشغيل بـ `--skip-router-restart` أو `REDIACC_SKIP_ROUTER_RESTART=1`.

## ذات صلة

- [المتطلبات](/ar/docs/requirements)
- [البدء السريع](/ar/docs/quick-start)
- [قنوات الإصدار](/ar/docs/release-channels)
- [الأدوات](/ar/docs/tools)
