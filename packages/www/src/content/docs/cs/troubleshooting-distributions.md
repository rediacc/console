---
title: "Řešení potíží: distribuce"
description: "Opravte zamítnutí od SELinux a AppArmor, chyby správce balíčků a chybějící modul jádra na podporovaných serverových operačních systémech."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: cs
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Řešení potíží: distribuce

Podporované serverové operační systémy jsou Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 a Oracle Linux 10 ([Požadavky](/cs/docs/requirements)). Liší se bezpečnostními pravidly a správcem balíčků. Většina sestav funguje beze změn; výjimky popisují případy níže.

## Zamítnutí od SELinux

Fedora 43 a Oracle Linux 10 mají SELinux v režimu enforcing. Nastavení stroje neinstaluje žádné vlastní zásady. Když nastavení selže kvůli zamítnutému přístupu, najděte zamítnutí v auditním logu:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Pokud zamítnutí uvádí cestu k souboru, raději než vypínat SELinux opravte její kontext pomocí `restorecon -v /path`. Chcete-li dočasně ověřit, zda za problém může SELinux, spusťte `sudo setenforce 0` a po opravě kontextu znovu `sudo setenforce 1`.

## Zamítnutí od AppArmor

Ubuntu 24.04 a openSUSE Leap 16.0 používají AppArmor. Když je kontejner zablokovaný, vyhledejte zamítnutí:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Služba, kterou profil blokuje, může ve svém souboru compose uvést `security_opt: [apparmor=unconfined]`. Pak běží bez této ochrany, proto to udělejte jen tam, kde nic jiného nepomůže. Viz [Pravidla Rediacc](/cs/docs/rules-of-rediacc).

## Chyby správce balíčků

| Operační systém | Chyba | Oprava |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Mezipaměť je na chvíli pozadu. Přibližně po 15 sekundách zopakujte `apt-get update` |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Zastaralá metadata repozitáře. Spusťte `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Jednou spusťte `sudo zypper refresh rediacc` |

## Chybí modul jádra

V RHEL 10, Rocky Linux 10 a AlmaLinux 10 se `rdc machine setup` zastaví s hlášením, které obsahuje `failed to load` a `module`. Chybí modul jádra, který Rediacc potřebuje pro své úložiště.

Standardní jádro RHEL 10 se dodává bez tohoto modulu. Je to rozhodnutí distribuce, ne chyba Rediacc. Použijte místo toho Oracle Linux 10: jeho výchozí Unbreakable Enterprise Kernel modul obsahuje. Viz [Požadavky](/cs/docs/requirements).

## Související

- [Řešení potíží](/cs/docs/troubleshooting)
- [Požadavky](/cs/docs/requirements)
