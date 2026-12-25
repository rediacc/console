---
title: "Zasady migracji na żywo"
description: "Oznacz kontenery etykietą do punktów kontrolnych i przywracania oraz pisz aplikacje, które przetrwają przywrócenie."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: pl
sourceHash: "2ad4f41271fe5115"
---

# Zasady migracji na żywo

Punkt kontrolny i przywracanie (CRIU) zapisują stan pamięci działających kontenerów, aby mogły kontynuować od miejsca, w którym się zatrzymały, na tej samej lub innej maszynie. Włącza się to osobno dla każdego kontenera, a aplikacje muszą tolerować zerwane połączenia, które powoduje przywrócenie.

## Włącz za pomocą etykiety

Dodaj `rediacc.checkpoint=true` do każdego kontenera, którego stan procesów ma zostać zachowany. Kontenery bez tej etykiety, takie jak bazy danych i pamięci podręczne, startują od nowa i odtwarzają się własnymi mechanizmami (dziennik zapisu z wyprzedzeniem lub plik tylko do dopisywania). CRIU instaluje `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Nie ustawiaj ręcznie uprawnień (capabilities) CRIU. `renet compose` dodaje minimum, którego potrzebuje oznaczony kontener: mały zestaw dodatkowych capabilities, brak ograniczeń AppArmor i przestrzeń nazw użytkowników hosta. Kontenery bez etykiety zachowują bardziej restrykcyjne ustawienia domyślne. Domyślny profil seccomp Dockera pozostaje włączony.

## Przebiegi z punktami kontrolnymi

| Polecenie | Efekt |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Zapisuje stan procesów przed zatrzymaniem. Następne `repo up` go przywraca. To główny przebieg na tej samej maszynie. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Zapisuje stan pamięci i dysku oznaczonych kontenerów i przesyła wolumin. Przywrócenie następuje na maszynie docelowej. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Klonuje stan działającego oryginału do forka. `repo up` forka przywraca go, a oryginał działa dalej. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Przenosi repozytorium razem ze stanem procesów. |
| `rdc repo up <repo> --skip-checkpoint` | Ignoruje zapisany stan i uruchamia od nowa. |

`repo up` automatycznie przywraca dane punktu kontrolnego, jeśli istnieją. Przywracanie uwzględnia `depends_on` z compose: najpierw startują bazy danych i przechodzą kontrolę stanu, potem przywracane są oznaczone kontenery aplikacji.

Przywrócone procesy, które mają zapisane adresy oryginału, trafiają zamiast tego do własnych usług forka, więc używają danych forka, a nigdy danych oryginału.

## Pisz aplikacje, które przetrwają przywrócenie

- **Połączenia TCP po przywróceniu są nieaktualne.** Żaden obsługiwany przebieg nie zachowuje nawiązanych połączeń, więc każde trwałe połączenie (pule baz danych, websockety, kolejki) musi obsłużyć `ECONNRESET` i połączyć się ponownie.
- Używaj bibliotek puli połączeń, które łączą się ponownie automatycznie.
- Dodaj zabezpieczenie przed błędami nieaktualnych gniazd zgłaszanymi wewnątrz bibliotek, na przykład obsługę `uncaughtException` w Node.js.
- Nie zmieniaj polityk restartu. Są zarządzane automatycznie.
- Łącz się z innymi usługami po nazwie usługi, a nie po nazwach DNS Dockera.

[Szablon heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) to implementacja referencyjna.

## Powiązane

- [Zasady Rediacc](/pl/docs/rules-of-rediacc)
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Repozytoria](/pl/docs/repositories)
- [Samouczek migracji na żywo](/pl/docs/tutorial-live-migration)
