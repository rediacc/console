---
title: "Autostart przy starcie systemu"
description: "Automatycznie montuj repozytoria i uruchamiaj ich usługi, gdy maszyna startuje."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: pl
sourceHash: "9bc1fad33a3b86cb"
---

# Autostart przy starcie systemu

Bez autostartu po ponownym uruchomieniu maszyny repozytoria trzeba montować i uruchamiać ręcznie. Z włączonym autostartem maszyna przy starcie montuje repozytorium, uruchamia jego demona Docker i wykonuje `up()`. Przy wyłączaniu wykonuje `down()`, zatrzymuje demony i zamyka zaszyfrowane woluminy.

Włączenie autostartu zapisuje na dysku maszyny plik klucza repozytorium. Każdy, kto ma na maszynie dostęp root, może wtedy zamontować repozytorium bez klucza dysku. Zanim go włączysz, oceń to w świetle swojego modelu zagrożeń.

## Włączanie i wyłączanie

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Klucz dysku działa nadal, gdy autostart jest włączony. Wyłączenie usuwa zapisany klucz.

## Po przeniesieniu między maszynami

Po `repo push`, `repo pull` lub migracji plik klucza na nowej maszynie już nie pasuje. Gdy autostart jest włączony, `rdc repo up` to wykrywa i generuje plik klucza od nowa, wyświetlając `Refreshing keyfile credential for <guid>`. Klucz dysku nigdy się nie zmienia. Gdy autostart jest wyłączony, sprawdzenie jest pomijane, a niepowodzenie nie blokuje wdrożenia.

## Odtwarzanie po starcie

Okresowy proces naprawczy przywraca działanie repozytoriów, które przestały działać po starcie. Zobacz [Autostart i odtwarzanie](/pl/docs/autostart-recovery).

## Powiązane

- [Usługi](/pl/docs/services)
- [Autostart i odtwarzanie](/pl/docs/autostart-recovery)
- [Repozytoria](/pl/docs/repositories)
