---
title: "Provisioning w chmurze"
description: "Twórz i usuwaj serwery u dostawcy chmury z CLI rdc, razem z konfiguracją i ustawieniem proxy."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: pl
sourceHash: "c11ae943b94e8040"
---

# Provisioning w chmurze

Zamiast tworzyć serwer ręcznie, zarejestruj raz dostawcę chmury i pozwól, aby `rdc machine provision` utworzyło maszynę wirtualną, zarejestrowało ją i skonfigurowało. Provisioning działa przez [OpenTofu](https://opentofu.org/), które musi być zainstalowane na stacji roboczej.

## Przygotowanie

1. Zainstaluj OpenTofu ze strony [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Zarejestruj klucz SSH w konfiguracji, aby nowe serwery mu ufały:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Wyeksportuj token API dostawcy do zmiennej środowiskowej. Tokena nigdy nie przekazuje się w wierszu poleceń.

## Dodaj dostawcę

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Opcja | Opis |
|--------|-------------|
| `--provider <source>` | Znany dostawca, taki jak `linode/linode` lub `hetznercloud/hcloud`. Przetestowanych jest tylko kilku. Ustawienia dla AWS, Azure i Google Cloud nie są jeszcze przetestowane |
| `--source <source>` | Źródło OpenTofu własnego dostawcy, opisanego opcjami `--resource`, `--ipv4-output` i `--ssh-key-attr` |
| `--token-env <var>` | Zmienna środowiskowa z tokenem API |
| `--region <region>`, `--type <type>`, `--image <image>` | Domyślne wartości dla nowych maszyn |
| `--ssh-user <user>` | Użytkownik SSH, domyślnie `root` |

Wymagana jest jedna z opcji `--provider` lub `--source`. `rdc provider list` pokazuje zarejestrowanych dostawców, a `rdc provider remove <name>` usuwa wybranego.

## Utwórz maszynę

```bash
rdc machine provision prod-2 --provider my-linode
```

Polecenie:

1. Tworzy maszynę wirtualną.
2. Czeka na SSH.
3. Rejestruje maszynę w konfiguracji.
4. Instaluje agenta Rediacc i jego zależności.
5. Konfiguruje proxy i DNS, a domenę bazową przejmuje z innych maszyn w konfiguracji, chyba że podano `--base-domain`.

`--region`, `--type` i `--image` zastępują domyślne wartości dostawcy dla jednej maszyny. `--no-infra` pomija krok proxy i DNS, a `--debug` wyświetla szczegółowe komunikaty.

## Usuń maszynę

```bash
rdc machine deprovision prod-2
```

Polecenie trwale usuwa maszynę wirtualną i jej wpis w konfiguracji. Prosi o potwierdzenie, chyba że podano `--force`, i działa tylko dla maszyn utworzonych przez `machine provision`. `--archive-repos` archiwizuje wpisy konfiguracji repozytoriów umieszczonych na maszynie, a poświadczenia zostają zachowane i można je przywrócić.

Polecenie najpierw wyświetla repozytoria na maszynie. Jest odrzucane, także z `--force`, gdy bieżąca konfiguracja nie wymienia któregoś z nich lub gdy nie da się odczytać listy, ponieważ repozytorium z innej konfiguracji zostałoby utracone. Maszynę, której już nie ma lub która przestała odpowiadać, usuwa się z konfiguracji poleceniem `rdc machine remove prod-2`, które niczego nie niszczy. Serwer, który nadal istnieje, usuń potem u dostawcy.

## Powiązane

- [Konfiguracja maszyny](/pl/docs/setup) dla serwerów tworzonych ręcznie
- [Konfiguracja ruchu publicznego](/pl/docs/setup-infrastructure) dla kroku proxy i DNS
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore), aby chronić repozytoria przed usunięciem maszyny
