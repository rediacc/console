---
title: "Rozwiązywanie problemów: dystrybucje"
description: "Napraw blokady SELinux i AppArmor, błędy menedżera pakietów i brakujący moduł jądra w obsługiwanych systemach serwerowych."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: pl
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Rozwiązywanie problemów: dystrybucje

Obsługiwane systemy serwerowe to Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 i Oracle Linux 10 ([Wymagania](/pl/docs/requirements)). Różnią się polityką bezpieczeństwa i menedżerem pakietów. Większość instalacji działa bez zmian; poniższe przypadki to wyjątki.

## Blokady SELinux

Fedora 43 i Oracle Linux 10 uruchamiają SELinux w trybie wymuszania. Konfiguracja nie instaluje własnej polityki. Gdy kończy się błędami odmowy dostępu, znajdź je w dzienniku audytu:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Jeśli odmowa wskazuje ścieżkę pliku, nadaj mu etykietę ponownie poleceniem `restorecon -v /path`, zamiast wyłączać SELinux. Aby tymczasowo potwierdzić lub wykluczyć udział SELinux, uruchom `sudo setenforce 0`, a gdy nowa etykieta zadziała, `sudo setenforce 1`.

## Blokady AppArmor

Ubuntu 24.04 i openSUSE Leap 16.0 używają AppArmor. Gdy kontener jest blokowany, poszukaj odmowy:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Usługa, którą profil blokuje, może wpisać `security_opt: [apparmor=unconfined]` w swoim pliku compose. Działa wtedy bez tej ochrony, więc rób to tylko tam, gdzie nic innego nie pomaga. Zobacz [Zasady Rediacc](/pl/docs/rules-of-rediacc).

## Błędy menedżera pakietów

| System | Błąd | Rozwiązanie |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Pamięć podręczna jest przez chwilę nieaktualna. Ponów `apt-get update` po około 15 sekundach |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Nieaktualne metadane repozytorium. Uruchom `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Uruchom raz `sudo zypper refresh rediacc` |

## Brakuje modułu jądra

W systemach RHEL 10, Rocky Linux 10 i AlmaLinux 10 `rdc machine setup` zatrzymuje się z komunikatem zawierającym `failed to load` i `module`. Brakuje modułu jądra, którego Rediacc potrzebuje do swojej pamięci masowej.

Standardowe jądro RHEL 10 nie zawiera tego modułu. To decyzja dystrybucji, a nie błąd Rediacc. Użyj zamiast tego Oracle Linux 10: jego domyślny Unbreakable Enterprise Kernel zawiera ten moduł. Zobacz [Wymagania](/pl/docs/requirements).

## Powiązane

- [Rozwiązywanie problemów](/pl/docs/troubleshooting)
- [Wymagania](/pl/docs/requirements)
