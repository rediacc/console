---
title: "Zasady migracji na żywo"
description: "Co rdc robi z --checkpoint i --skip-checkpoint w tej wersji i czego ta opcja wymagała do tej pory."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: pl
sourceHash: "9bf150bef905c00f"
---

# Zasady migracji na żywo

> Opcja `--checkpoint` nie jest przyjmowana w tej wersji. Aplikacja startuje ze swojego dysku. Ta strona opisuje to, co może wrócić w późniejszej wersji.

| Polecenie | Efekt |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc repo push <repo> --to <machine> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc repo up <repo> --skip-checkpoint` | Nie ma efektu w tej wersji: aplikacja zawsze startuje ze swojego dysku. |

## W późniejszej wersji

Ta opcja może wrócić w późniejszej wersji. Oto, czego wymagała do tej pory.

Punkt kontrolny i przywracanie (CRIU) zapisują stan pamięci działających kontenerów, aby mogły kontynuować od miejsca, w którym się zatrzymały, na tej samej lub innej maszynie. Włącza się to osobno dla każdego kontenera, a aplikacje muszą tolerować zerwane połączenia, które powoduje przywrócenie.

### Włącz za pomocą etykiety

Dodaj `rediacc.checkpoint=true` do każdego kontenera, którego stan procesów ma zostać zachowany. Kontenery bez tej etykiety, takie jak bazy danych i pamięci podręczne, startują od nowa i odtwarzają się własnymi mechanizmami (dziennik zapisu z wyprzedzeniem lub plik tylko do dopisywania). CRIU instaluje `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Nie ustawiaj ręcznie uprawnień (capabilities) CRIU. `renet compose` dodaje minimum, którego potrzebuje oznaczony kontener: mały zestaw dodatkowych capabilities, brak ograniczeń AppArmor i przestrzeń nazw użytkowników hosta. Kontenery bez etykiety zachowują bardziej restrykcyjne ustawienia domyślne. Domyślny profil seccomp Dockera pozostaje włączony.

### Przebiegi z punktami kontrolnymi

`repo up` automatycznie przywraca dane punktu kontrolnego, jeśli istnieją. Obraz pamięci jest przywracany tylko wtedy, gdy od chwili jego utworzenia nic nie działało na dysku. W przeciwnym razie aplikacja startuje ze swojego dysku, a rdc o tym informuje. Przywracanie uwzględnia `depends_on` z compose: najpierw startują bazy danych i przechodzą kontrolę stanu, potem przywracane są oznaczone kontenery aplikacji.

Przywrócone procesy, które mają zapisane adresy oryginału, trafiają zamiast tego do własnych usług forka, więc używają danych forka, a nigdy danych oryginału.

### Pisz aplikacje, które przetrwają przywrócenie

- **Połączenia TCP po przywróceniu są nieaktualne.** Żaden obsługiwany przebieg nie zachowuje nawiązanych połączeń, więc każde trwałe połączenie (pule baz danych, websockety, kolejki) musi obsłużyć `ECONNRESET` i połączyć się ponownie.
- Używaj bibliotek puli połączeń, które łączą się ponownie automatycznie.
- Dodaj zabezpieczenie przed błędami nieaktualnych gniazd zgłaszanymi wewnątrz bibliotek, na przykład obsługę `uncaughtException` w Node.js.
- Nie zmieniaj polityk restartu. Są zarządzane automatycznie.
- Łącz się z innymi usługami po nazwie usługi, a nie po nazwach DNS Dockera.

[Szablon heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) to implementacja referencyjna.

### Ograniczenia punktów kontrolnych i przywracania

Punkty kontrolne mają następujące ograniczenia:

- **Jądro.** Linux 6.1 lub nowszy na obu maszynach.
- **Sieć hosta.** Kontenerów z niestandardową konfiguracją sieci nie można objąć punktem kontrolnym.
- **Pamięć.** Punkt kontrolny jest tak duży jak pamięć rezydentna procesu. Proces buforujący 4 GB daje punkt kontrolny o rozmiarze 4 GB.
- **Fork na żywo na tej samej maszynie.** `rdc repo fork <name> --tag <tag> --checkpoint`, a potem `rdc repo up`, działa, gdy oryginał jest uruchomiony. Przywrócone procesy są przekierowywane z adresów oryginału na adresy forka, a pierwsze ponowne użycie przywróconego połączenia TCP nadal się nie udaje.

## Powiązane

- [Zasady Rediacc](/pl/docs/rules-of-rediacc)
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Repozytoria](/pl/docs/repositories)
- [Samouczek migracji na żywo](/pl/docs/tutorial-live-migration)
