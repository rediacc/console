---
title: "Autostart i odtwarzanie"
description: "Jak autostart uruchamia repozytoria przy starcie systemu, jak okresowy proces naprawczy przywraca te, które przestały działać później, i jak sprawdzić stan odtwarzania."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: pl
sourceHash: "03b14ffb143cdc05"
---

# Autostart i odtwarzanie

Repozytoria z włączonym autostartem uruchamiają się same przy starcie systemu. Jeśli któreś przestanie później działać, okresowy proces naprawczy (reconciler) przywraca je bez pytań i bez ręcznego restartu. Włączanie i wyłączanie autostartu opisuje strona [Autostart przy starcie systemu](/pl/docs/services-autostart).

## Jak działa autostart

Włączenie autostartu dodaje losowy plik klucza jako drugi sposób odblokowania zaszyfrowanego woluminu repozytorium, więc maszyna montuje go bez klucza dysku. Klucz dysku nadal działa bez zmian. Przy starcie systemu jednostka `rediacc-autostart.service` montuje każde repozytorium z autostartem, uruchamia jego demona Docker i wykonuje hook `up()` z pliku Rediaccfile. Przy wyłączaniu systemu wykonuje `down()`, zatrzymuje Dockera i zamyka woluminy.

> **Uwaga dotycząca bezpieczeństwa:** plik klucza otwiera repozytorium bez klucza dysku. Każdy, kto ma uprawnienia root na maszynie, może zamontować repozytoria z autostartem. Zanim włączysz autostart dla wrażliwych repozytoriów, uwzględnij to w swoim modelu zagrożeń.

Repozytoria utworzone przed wprowadzeniem szybkiego odblokowania plikiem klucza wymagają przy każdym montowaniu trwającego kilka sekund wyprowadzania klucza. Ich konwersja to zadanie operatora na maszynie, przy odmontowanym repozytorium.

## Okresowy proces naprawczy

Autostart przy starcie systemu działa raz na uruchomienie, a watchdog routera restartuje tylko kontenery w zamontowanym repozytorium z działającym demonem Docker. Resztę obsługuje proces naprawczy. Jednostka `rediacc-autostart-reconcile.timer` uruchamia się mniej więcej co 3 minuty i sprawdza każde repozytorium z autostartem:

1. Czy wolumin jest zamontowany?
2. Czy działa jego demon Docker?
3. Czy działają jego usługi?

Gdy któreś sprawdzenie się nie powiedzie, proces naprawczy montuje wolumin, uruchamia demona i wykonuje `up()`, używając pliku klucza. Pomijane są repozytoria sprawne, repozytoria zajęte przez trwającą [zimną kopię zapasową](/pl/docs/backup-restore-cold) oraz repozytoria w okresie oczekiwania przed kolejną próbą.

| Warstwa | Obsługuje |
|-------|---------|
| Watchdog routera | Kontener, który uległ awarii w sprawnym repozytorium |
| Proces naprawczy | Repozytorium, którego wolumin lub demon Docker przestał działać |

## Odstępy między próbami i znaczniki niepowodzeń

Gdy repozytorium nie udaje się przywrócić, kolejne próby następują w coraz dłuższych odstępach.

| Liczba niepowodzeń | Czas oczekiwania przed następną próbą |
|---------------|------------------------------|
| 1 | 1 minuta |
| 2 | 2 minuty |
| 3 | 5 minut |
| 4 | 15 minut |
| 5 | 30 minut |
| 6 i więcej | 60 minut |

Po 5 kolejnych niepowodzeniach proces naprawczy zapisuje plik znacznika i rejestruje błąd. Znacznik przetrwa rotację dzienników i oznacza, że repozytorium wymaga uwagi operatora. Automatyczne próby trwają dalej, jedna co 60 minut. Udane przywrócenie usuwa znacznik.

Częste przyczyny:

- Niezaufana lub wygasła licencja repozytorium.
- Usunięty plik klucza, przez co nie da się zamontować repozytorium bez klucza dysku.
- Uszkodzony plik Rediaccfile, na przykład błąd składni albo `up()`, który zawsze kończy się niepowodzeniem.

## Sprawdzanie stanu odtwarzania

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Nazwa każdego pliku znacznika to GUID repozytorium. Nazwę repozytorium znajdziesz za pomocą `rdc repo list`. Po usunięciu przyczyny następna próba odbywa się w ciągu 60 minut. Aby ponowić ją już przy następnym wywołaniu timera, usuń znacznik i zapisany czas oczekiwania:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Powiązane

- [Autostart przy starcie systemu](/pl/docs/services-autostart)
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
