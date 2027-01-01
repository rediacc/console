---
title: "Sekrety repozytorium"
description: "Przekazuj dane uwierzytelniające do kontenerów w chwili wdrożenia, bez zapisywania ich w obrazie repozytorium, i nie dopuszczaj ich do forków."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: pl
sourceHash: "f0f7cffdf2673779"
---

# Sekrety repozytorium

Sekrety repozytorium to dane uwierzytelniające przekazywane do kontenerów w chwili wdrożenia, bez zapisywania ich w zaszyfrowanym obrazie repozytorium. Są przechowywane osobno od danych repozytorium, więc fork nigdy ich nie dziedziczy. Fork startuje z pustym zestawem sekretów i nie może występować wobec usług zewnętrznych jako tożsamość produkcyjna.

Sekrety można tylko zapisywać. `get` zwraca skrót SHA-256, nigdy wartość, zarówno ludziom, jak i agentom. Zapomnianą wartość trzeba odszukać w menedżerze haseł i wymienić.

Przewodnik po ustawianiu, wdrażaniu, weryfikacji i rotacji znajdziesz w [samouczku Zarządzanie sekretami](/pl/docs/tutorial-managing-secrets).

## Zarządzaj sekretami

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Ustaw** nowy klucz z `--current ""`.
2. **Usuń** istniejący klucz z `--current -`, podając jego obecną wartość na standardowym wejściu jako dowód, że ją znasz. Aby **nadpisać** klucz, najpierw go usuń, a potem ustaw nową wartość.
3. **Wykonaj rotację** bez znajomości poprzedniej wartości, podając zamiast tego `--rotate-secret`. W dzienniku audytu jest to zapisane jako rotacja. `--current` i `--rotate-secret` wzajemnie się wykluczają.

`-` odczytuje wartość ze standardowego wejścia, więc nie trafia ona do historii powłoki ani na listę procesów. Jedno wywołanie odczytuje jedną wartość, dlatego nadpisanie wymaga dwóch poleceń. Sekretu nigdy nie wpisuje się w wierszu poleceń. `DB_HOST` powyżej to adres, a nie sekret, więc jego wartość może tam zostać.

## Tryby dostarczania

| Tryb | Dostarczanie | Zastosowanie |
|---|---|---|
| `env` | Eksportowany jako `REDIACC_SECRET_<KEY>`, w compose przywoływany jako `${REDIACC_SECRET_<KEY>}` | Ciągi połączeń, które aplikacja i tak czyta ze środowiska |
| `file` | Zapisywany do pliku w pamięci operacyjnej na hoście, montowany przez `secrets:` w compose, czytany z `/run/secrets/<name>` | Wszystko, co wrażliwe. Wartość nie pojawia się w `docker inspect` ani w środowisku procesu |

Plik compose używający obu trybów:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Nazwa małymi literami (`stripe_live_key`) to nazwa pliku w kontenerze. Końcówka ścieżki na hoście wielkimi literami odpowiada `--key` podanemu w `secret set`. `renet compose` uzupełnia `${REDIACC_NETWORK_ID}`.

## Zasady izolacji

- Ścieżka `secrets:`, `configs:` lub `env_file:` w compose, która wskazuje katalog sekretów innego repozytorium, jest odrzucana, a `--unsafe` tego nie zmienia.
- Piaskownica Rediaccfile może czytać tylko sekrety własnego repozytorium.
- `rdc repo fork` nie kopiuje sekretów. Uruchom `rdc repo secret set` na forku, aby nadać mu własne.

## Agenci

`repo secret list` i `repo secret get` są dostępne dla agentów AI jako narzędzia MCP i zwracają tylko nazwy i skróty. `set` i `unset` pozostają w CLI, gdzie agentów obowiązuje ta sama bramka `--current` co ludzi. Gdy bramka odmawia, błąd JSON zawiera polecenia w `errors[].next.options[].run`, które agent przekazuje użytkownikowi dosłownie. Zobacz [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety).

## Powiązane

- [Repozytoria](/pl/docs/repositories)
- [Usługi](/pl/docs/services)
- [Ściągawka poleceń](/pl/docs/rdc-cheat-sheet#per-repo-secrets)
