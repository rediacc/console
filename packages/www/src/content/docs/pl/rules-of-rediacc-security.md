---
title: "Zasady bezpieczeństwa"
description: "Szyfrowanie, dane uwierzytelniające, piaskownica i zasady bezpieczeństwa hosta dla repozytoriów Rediacc."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: pl
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Zasady bezpieczeństwa

Repozytoria są szyfrowane w spoczynku i odizolowane od siebie. Ma to kilka konsekwencji dla działania aplikacji i pracy operatorów. Ta strona je zbiera.

## Szyfrowanie i dane uwierzytelniające

- **Szyfrowanie jest obowiązkowe** dla standardowych repozytoriów, a każde repozytorium ma własny klucz.
- **Dane uwierzytelniające znajdują się w konfiguracji CLI**, dla domyślnej konfiguracji w `~/.config/rediacc/rediacc.json`. Utrata konfiguracji oznacza utratę dostępu do zaszyfrowanych woluminów, więc utwórz jej kopię zapasową.
- **Nigdy nie umieszczaj danych uwierzytelniających w commitach.** Używaj `env_file`, sekretów repozytorium (zobacz [Sekrety repozytorium](/pl/docs/repositories-secrets)) i sekretów generowanych w `up()`.
- **Izolacja.** Demon Docker, sieć i magazyn każdego repozytorium są oddzielone od wszystkich innych repozytoriów na maszynie.

## Piaskownica

Agenci AI domyślnie pracują tylko na forkach. Każde repozytorium ma własny klucz SSH, a każde połączenie działa w piaskownicy: innych repozytoriów nie da się odczytać, zapisy w katalogu domowym są osobne dla każdego repozytorium, a granicę egzekwuje jądro.

`sudo` w piaskownicy kończy się błędem `no new privileges flag is set`. To celowe: piaskownica zabrania podnoszenia uprawnień, a właściciel repozytorium ma już wewnątrz niego wszystkie potrzebne uprawnienia. Uprzywilejowane prace na hoście wykonuj poza piaskownicą albo z `up()` w Rediaccfile wdrażanym przez `rdc repo up`.

## Zasady bezpieczeństwa hosta

`rdc machine setup` nie instaluje własnej polityki SELinux ani profilu AppArmor. Na każdym obsługiwanym systemie kontenery działają w ramach domyślnej polityki hosta. Jeśli host wymaga ostrzejszych ograniczeń na poziomie kontenerów, trzeba je skonfigurować przed wdrożeniem.

| System | Domyślna polityka |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor ze standardowym profilem kontenerów Dockera |
| Fedora 43, Oracle Linux 10 | SELinux w trybie enforcing, standardowy kontekst kontenerów; bez dodatkowej polityki |
| Debian 13 | AppArmor dostępny, ale niewymuszany we wszystkich domenach; profil Dockera nadal obowiązuje |

Usługa przestaje podlegać profilowi AppArmor tylko wtedy, gdy jej plik compose zawiera `security_opt: [apparmor=unconfined]`. Jeśli konfiguracja maszyny kończy się odmowami SELinux, zobacz [Rozwiązywanie problemów](/pl/docs/troubleshooting).

## Powiązane

- [Zasady Rediacc](/pl/docs/rules-of-rediacc)
- [Wymagania](/pl/docs/requirements)
- [Model bezpieczeństwa](/pl/docs/security-model)
