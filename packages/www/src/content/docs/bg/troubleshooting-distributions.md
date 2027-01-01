---
title: "Отстраняване на проблеми: дистрибуции"
description: "Поправете откази от SELinux и AppArmor, грешки на пакетния мениджър и липсващ модул на ядрото в поддържаните сървърни операционни системи."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: bg
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Отстраняване на проблеми: дистрибуции

Поддържаните сървърни операционни системи са Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 и Oracle Linux 10 ([Изисквания](/bg/docs/requirements)). Те се различават по политиките за сигурност и пакетния мениджър. Повечето инсталации работят без промяна, а случаите по-долу са изключенията.

## Откази от SELinux

Fedora 43 и Oracle Linux 10 използват SELinux в режим enforcing. Инсталацията не добавя собствена политика. Когато инсталацията спре с отказ на достъп, намерете отказите в одитния дневник:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Ако отказът посочва път на файл, поставете му отново етикета с `restorecon -v /path`, вместо да изключвате SELinux. За да проверите временно дали причината е в SELinux, изпълнете `sudo setenforce 0`, а след това `sudo setenforce 1`, щом новият етикет е в сила.

## Откази от AppArmor

Ubuntu 24.04 и openSUSE Leap 16.0 използват AppArmor. Когато контейнер е блокиран, потърсете отказа:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Услуга, която профилът блокира, може да посочи `security_opt: [apparmor=unconfined]` в своя compose файл. Тогава тя работи без тази защита, затова го правете само когато нищо друго не помага. Вижте [Правилата на Rediacc](/bg/docs/rules-of-rediacc).

## Грешки на пакетния мениджър

| Операционна система | Грешка | Решение |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Някой кеш временно изостава. Повторете `apt-get update` след около 15 секунди |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Остарели метаданни на хранилището с пакети. Изпълнете `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Изпълнете веднъж `sudo zypper refresh rediacc` |

## Липсва модул на ядрото

На RHEL 10, Rocky Linux 10 и AlmaLinux 10 `rdc machine setup` спира със съобщение, което съдържа `failed to load` и `module`. Липсва модул на ядрото, от който Rediacc се нуждае за своето съхранение на данни.

Стандартното ядро на RHEL 10 се доставя без този модул. Това е решение на дистрибуцията, а не грешка на Rediacc. Използвайте вместо това Oracle Linux 10: неговото Unbreakable Enterprise Kernel по подразбиране го включва. Вижте [Изисквания](/bg/docs/requirements).

## Свързани теми

- [Отстраняване на проблеми](/bg/docs/troubleshooting)
- [Изисквания](/bg/docs/requirements)
