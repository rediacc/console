---
title: Dostęp modułu wykonawczego i przepustki do maszyn
description: Jak ludzie i usługa poleceń docierają do maszyn oraz jak ograniczyć adresy, z których klucze SSH mogą się łączyć
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: pl
sourceHash: "2db6e84fc71217bb"
---

# Dostęp modułu wykonawczego i przepustki do maszyn

Ludzie i usługa poleceń docierają do maszyn za pomocą krótkotrwałych przepustek, a organizacja może ograniczyć adresy sieciowe, z których może łączyć się każdy klucz SSH. Model wykonywania opisuje strona [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor).

## Przepustki do maszyn

Przepustka do maszyny to certyfikat SSH ważny około 8 godzin, podpisany przez urząd certyfikacji, nad którym kontrolę mają administratorzy organizacji. Maszyny ufają temu urzędowi, a nie pojedynczym kluczom. Usunięty członek traci dostęp do maszyn, gdy przepustka wygaśnie, albo natychmiast dzięki awaryjnemu odcięciu.

## Zapisz tożsamość hosta

Usługa poleceń łączy się tylko z maszynami, które mają zapisany klucz hosta. Zmieniony klucz hosta jest odrzucany, dopóki administrator nie potwierdzi nowego.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` pokazuje wynik skanowania bez zapisywania go. Konsola internetowa oferuje ten sam krok i pokazuje odcisk klucza do potwierdzenia.

## Ogranicz adresy źródłowe

Sekcja `access` w konfiguracji zawiera dozwolone zakresy IPv4 i IPv6 dla kluczy SSH, ustawiane dla całej konfiguracji, dla klucza lub dla maszyny. Maszyna przyjmuje wtedy klucz tylko z adresów, z których łączy się jej moduł wykonawczy.

1. Zarejestruj klucz z zakresami hostowanego modułu wykonawczego:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Te dwa zakresy to zaobserwowane zakresy ruchu wychodzącego hostowanego modułu wykonawczego, a nie opublikowana lista, więc mogą się zmienić.

2. Przypisz klucz do maszyny:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` i `--clear-ranges` zmieniają zakresy dla tej maszyny.

3. Zrób podgląd, a potem zapisz wiersze dostępu na maszynie:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Obowiązujące wiersze odczytasz poleceniem `rdc machine access show <machine>`.

`machine setup` stosuje wiersze dostępu ponownie, więc odbudowana maszyna odzyskuje swoje ograniczenia.

## Odrzucone zapisy

| Błąd | Znaczenie | Działanie |
|---|---|---|
| `ACCESS_LOCKOUT` | Zapis odciąłby bieżącą sesję SSH, ponieważ jej adres jest poza zakresami używanego klucza. Nic nie zostaje zapisane. | Dodaj bieżący adres do zakresów albo wykonaj zapis z dozwolonego adresu |
| `ACCESS_FILE_CHANGED` | Plik na maszynie zmienił się w międzyczasie. Nic nie zostało zastosowane. | Spróbuj zapisać ponownie |

## Powiązane

- [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor)
- [Model bezpieczeństwa](/pl/docs/security-model)
- [Konsola internetowa](/pl/docs/web-console)
