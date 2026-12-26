---
title: "Uprawnienia i capabilities"
description: "Co mogą robić funkcje Rediaccfile, jak operator przyznaje więcej i o które etykiety capabilities mogą prosić kontenery."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: pl
sourceHash: "cdaecf96720e54a1"
---

# Uprawnienia i capabilities

`up()` i `down()` działają jako użytkownik uniwersalny (`rediacc`), a nie jako root, w piaskownicy, która ogranicza, skąd mogą czytać i gdzie zapisywać. Środowisko jest budowane dla funkcji: zmienne wymienione w [Usługach](/pl/docs/services), wartości `REDIACC_SECRET_*` repozytorium i minimalna `PATH`. `sudo` nie jest dostępne w żadnym przypadku. Maszyna, której jądro nie ma piaskownicy, odmawia wykonania `up()` i `down()`, zamiast uruchamiać je bez ograniczeń.

## Co się nie udaje i jak to naprawić

Gdy jakiś wiersz wymaga więcej niż domyślne uprawnienia, kończy się błędem piaskownicy. Dziennik i CLI wypisują odpowiedni wiersz Rediaccfile razem z poleceniem przyznania uprawnień.

| Rediaccfile wykonuje | Widać | Rozwiązanie |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Usuń `sudo`. Krok albo nie potrzebuje roota, albo wymaga przyznanego uprawnienia |
| `chown` lub `rm -rf` katalogu należącego do kontenera | `Operation not permitted` | Wykonaj krok w jednorazowym kontenerze jako root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Zapisuje `.env` lub inne pliki w punkcie montowania | Działa, pliki należą do użytkownika uniwersalnego | Niepotrzebne |
| Czyta chronioną ścieżkę systemową lub urządzenie blokowe | `Permission denied` | Poproś operatora o przyznanie ścieżki |
| Czyta bezpośrednio sekret plikowy | `Permission denied` | Użyj `secrets:` w compose lub sekretu w trybie env |
| `nvidia-smi` bez przyznanego urządzenia | Brakuje urządzenia | Przyznaj urządzenie, zobacz [GPU](/pl/docs/gpu) |
| `sysctl -w` | `Permission denied` | Ustaw to raz na maszynie jako administrator |

## Przyznaj szerszy dostęp

Dostęp przyznaje wyłącznie operator, spoza repozytorium:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` dodaje jedną ścieżkę, tylko do odczytu, chyba że podano `:rw`. Maszyna odrzuca ścieżkę, która sięga do innego repozytorium, magazynu danych lub własnej konfiguracji Rediacc.
- `--root` uruchamia funkcje jako root bez obniżania uprawnień. Zimna kopia zapasowa odrzuca takie repozytorium.
- Agent nie może użyć `--root`, chyba że operator ustawił `REDIACC_ALLOW_GRAND_REPO` przed uruchomieniem agenta.
- Fork zaczyna bez żadnych przyznanych uprawnień.

## Zadeklaruj, czego potrzebuje Rediaccfile

Wiersz komentarza określa wymaganie. To tylko prośba i niczego nie przyznaje:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` porównuje deklarację z przyznanymi uprawnieniami. Gdy któregoś brakuje, `up()` zostaje odrzucone, zanim wykona się jakikolwiek wiersz, a komunikat wypisuje dokładne polecenie przyznania. `down()` nigdy tego nie sprawdza, więc zmieniony komentarz nie może zablokować operatorowi `repo down`. `machine converge` pomija takie repozytorium z oznaczeniem `needs_lifecycle_grant`.

## Etykiety capabilities

Kontenery startują z minimalnym zestawem capabilities systemu Linux. Usługa prosi o więcej etykietą compose:

| Etykieta | Przyznaje | Zastosowanie |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Tworzenie i przywracanie punktów kontrolnych CRIU. Opcja `--checkpoint` nie jest przyjmowana w tej wersji. Zobacz [Zasady migracji na żywo](/pl/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` i `/dev/net/tun` | Klient WireGuard wewnątrz kontenera |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Każda usługa korzysta z sieci hosta, więc zamknij tunel WireGuard w przestrzeni nazw sieci wewnątrz kontenera, aby nie zmieniał trasowania hosta. Opcje takie jak `privileged: true`, `pid: host` i `ipc: host` są odrzucane bez względu na etykiety, a demon Docker repozytorium odpowiada na nie kodem `403`.

## Powiązane

- [Usługi](/pl/docs/services)
- [GPU](/pl/docs/gpu)
- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
