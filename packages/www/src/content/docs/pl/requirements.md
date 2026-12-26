---
title: "Wymagania"
description: "Obsługiwane platformy stacji roboczych i serwerów do uruchamiania Rediacc."
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: pl
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Wymagania

Potrzebne są dwie maszyny: stacja robocza z CLI `rdc` i co najmniej jeden serwer, na którym są repozytoria. Stacja robocza steruje serwerami przez SSH, więc wymagania po obu stronach są różne.

## Stacja robocza

| Platforma | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel lub Apple Silicon |
| Linux x86_64 | glibc 2.31 lub nowsze (Ubuntu 20.04, Debian 11, Fedora 34 lub nowsze) |
| Windows | 10, przez instalator PowerShell |

Stacja robocza potrzebuje też pary kluczy SSH i dostępu sieciowego do portu SSH każdego serwera (domyślnie 22). CLI można zainstalować także w Alpine 3.19+ i Arch Linux, ale nie mogą one być serwerami. Zobacz [Instalacja](/pl/docs/installation).

## Serwer

Na serwerze działa agent Rediacc z uprawnieniami użytkownika root. Agent utrzymuje każde repozytorium zaszyfrowane i daje każdemu osobny, odizolowany demon Docker. O tym, które narzędzie działa gdzie, mówi strona [CLI i agent na serwerze](/pl/docs/cli-and-server-agent).

### Obsługiwane systemy operacyjne

Przy każdym pull requeście testowanych jest pięć dystrybucji i tylko one są obsługiwane. Wszystkie działają na `x86_64`.

| System | Wersja | Jądro | Obowiązkowa kontrola dostępu |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (zalecany) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor dostępny |
| Fedora | 43 | 6.12 | SELinux w trybie wymuszania |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, z UEK | UEK | SELinux w trybie wymuszania |

Inne dystrybucje z systemd i Dockerem mogą działać, ale aktualizacja może je zepsuć bez ostrzeżenia.

Zaszyfrowana pamięć masowa Rediacc wymaga modułu pamięci masowej w jądrze, którego standardowe jądro RHEL 10 nie zawiera, więc Rocky Linux 10, AlmaLinux 10 i RHEL 10 nie mogą być serwerami. Oracle Linux 10 może, bo jego Unbreakable Enterprise Kernel (UEK) go zawiera.

### Oracle Linux 10: włącz Landlock

Landlock jest wbudowany w UEK, ale brakuje go na domyślnej liście rozruchowej, a potrzebują go powłoki repozytoriów i przesyłanie danych. Dodaj go, a potem uruchom ponownie:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Zasady bezpieczeństwa

Instalacja nie dodaje własnej polityki SELinux ani profilu AppArmor. Kontenery repozytoriów działają pod domyślną polityką kontenerów hosta w każdym obsługiwanym systemie. Usługa przestaje podlegać profilowi AppArmor tylko wtedy, gdy jej plik compose zawiera `security_opt: [apparmor=unconfined]`. Hosty wymagające ostrzejszej izolacji kontenerów muszą skonfigurować ją przed wdrożeniem. O odmowach podczas instalacji zobacz [Zasady Rediacc](/pl/docs/rules-of-rediacc) i [Rozwiązywanie problemów](/pl/docs/troubleshooting).

### Konto i zasoby

- Użytkownik z prawami `sudo`, najlepiej bez hasła
- Klucz publiczny stacji roboczej w `~/.ssh/authorized_keys`
- Co najmniej 20 GB wolnego miejsca na dysku, więcej przy większych obciążeniach
- Dostęp do internetu do pobierania obrazów Docker albo prywatny rejestr

### Instalowane przez konfigurację serwera

`rdc machine setup` instaluje Dockera, containerd, narzędzia do szyfrowania dysków i agenta Rediacc. Żadnego z nich nie trzeba instalować ręcznie. Z opcją `--offline` Docker i jego narzędzia muszą już być na miejscu.

**Więcej niż jedna maszyna.** Na początek wystarczy jeden serwer. Dalsza rozbudowa to maksymalnie cztery kroki, każdy opcjonalny:

1. **Jeden serwer.** `rdc machine setup` tworzy lokalny magazyn danych na dysku serwera. Zobacz [Magazyny danych](/pl/docs/setup-datastore).
2. **Kilka serwerów.** `rdc repo push <repo> --to <machine>` kopiuje repozytorium na inny serwer, a `rdc repo migrate <repo> --to <machine>` przenosi je tam tylko z krótką przerwą. Zobacz [Kopie między maszynami](/pl/docs/backup-restore-machine-copy) i [Migracja repozytorium](/pl/docs/repositories-migrate).
3. **Współdzielona pamięć masowa.** Magazyn danych w zewnętrznym klastrze Ceph rozkłada dane na wiele dysków i maszyn. W danej chwili ma go jedna maszyna, a `rdc datastore attach <datastore> --to <machine>` przenosi go na inną, więc można przejąć pamięć masową maszyny, która uległa awarii (`--force` odcina maszynę, która nie zwolniła go poprawnie). Zobacz [Ceph jako współdzielona pamięć masowa](/pl/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Klastry.** `rdc cluster create` tworzy klaster Kubernetes (k3s). Gdy jego woluminy są w Ceph, `rdc cluster fork` i `rdc cluster migrate` kopiują lub przenoszą cały działający klaster na inne maszyny z tą samą pamięcią Ceph. Zobacz [Kubernetes](/pl/docs/kubernetes) i [Klastry Kubernetes](/pl/docs/kubernetes-clusters).

Każdy węzeł klastra liczy się jako jedna maszyna. Zobacz [Maszyny i klastry](/pl/docs/subscription-licensing-slots#clusters).

## Lokalne maszyny wirtualne

Testowanie wdrożeń lokalnie przez `rdc ops` wymaga KVM w systemie Linux lub QEMU w systemie macOS. Zobacz [Eksperymentalne maszyny wirtualne](/pl/docs/experimental-vms).

## Powiązane

- [Instalacja](/pl/docs/installation)
- [Konfiguracja maszyny](/pl/docs/setup)
- [Szybki start](/pl/docs/quick-start)
- [Limity i przydziały](/pl/docs/limits) oraz [Subskrypcja i licencjonowanie](/pl/docs/subscription-licensing) w sprawie limitów maszyn w planach
