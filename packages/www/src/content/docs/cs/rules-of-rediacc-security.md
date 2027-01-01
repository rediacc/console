---
title: "Bezpečnostní pravidla"
description: "Šifrování, přihlašovací údaje, sandbox a bezpečnostní zásady hostitele pro repozitáře Rediacc."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: cs
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Bezpečnostní pravidla

Repozitáře jsou v klidu šifrované a navzájem izolované. Několik důsledků ovlivňuje, jak fungují aplikace a jak pracují provozovatelé, a ty jsou shrnuty zde.

## Šifrování a přihlašovací údaje

- **Šifrování je povinné** u standardních repozitářů a každý repozitář má vlastní klíč.
- **Přihlašovací údaje jsou v konfiguraci CLI**, pro výchozí konfiguraci v `~/.config/rediacc/rediacc.json`. Ztráta konfigurace znamená ztrátu přístupu k šifrovaným svazkům, proto ji zálohujte.
- **Přihlašovací údaje nikdy necommitujte.** Použijte `env_file`, tajné údaje jednotlivých repozitářů (viz [Tajné údaje repozitáře](/cs/docs/repositories-secrets)) a tajné údaje generované v `up()`.
- **Izolace.** Démon Dockeru, síť a úložiště každého repozitáře jsou oddělené od všech ostatních repozitářů na stroji.

## Sandbox

AI agenti ve výchozím nastavení pracují v režimu, kdy smějí měnit jen forky. Každý repozitář má vlastní klíč SSH a každé připojení běží v sandboxu: ostatní repozitáře nelze číst, zápisy do domovského adresáře jsou oddělené pro každý repozitář a hranici vynucuje jádro.

`sudo` v sandboxu skončí chybou `no new privileges flag is set`. Je to záměr: sandbox zakazuje zvýšení oprávnění a vlastník repozitáře už uvnitř repozitáře má všechna potřebná oprávnění. Privilegovanou práci na hostiteli spouštějte mimo sandbox nebo z `up()` v souboru Rediaccfile nasazeném přes `rdc repo up`.

## Bezpečnostní zásady hostitele

`rdc machine setup` neinstaluje žádné vlastní zásady SELinux ani profil AppArmor. Na všech podporovaných operačních systémech běží kontejnery pod výchozími zásadami hostitele. Pokud hostitel potřebuje přísnější omezení na úrovni kontejnerů, je nutné ho nastavit před nasazením.

| OS | Výchozí zásady |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor se standardním profilem kontejnerů Dockeru |
| Fedora 43, Oracle Linux 10 | SELinux v režimu enforcing, standardní kontext kontejnerů; žádné další zásady |
| Debian 13 | AppArmor je k dispozici, ale nevynucuje se na všech doménách; profil Dockeru platí i tak |

Služba přestane podléhat profilu AppArmor jen tehdy, když její soubor compose uvádí `security_opt: [apparmor=unconfined]`. Pokud nastavení stroje selže kvůli odmítnutí ze strany SELinux, podívejte se na [Řešení potíží](/cs/docs/troubleshooting).

## Související

- [Pravidla Rediacc](/cs/docs/rules-of-rediacc)
- [Požadavky](/cs/docs/requirements)
- [Model zabezpečení](/cs/docs/security-model)
