---
title: "Karty GPU"
description: "Daj repozytorium dostęp do GPU przez przydział urządzenia CDI: wyświetl karty GPU maszyny, przyznawaj i cofaj urządzenia, rezerwuj kartę na wyłączność i korzystaj z WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: pl
sourceHash: "caa11265c095095e"
---

# Karty GPU

Repozytorium uzyskuje dostęp do GPU tylko przez **przydział urządzenia**. Maszyna udostępnia swoje karty GPU jako nazwane urządzenia, a operator przyznaje repozytorium nazwy, których może używać. Repozytorium bez przydziału nie dostaje GPU, a [fork](/pl/docs/repositories) zaczyna bez przydziału, nawet gdy oryginał go ma.

Nazwy urządzeń są zgodne z interfejsem Container Device Interface (CDI) używanym przez Dockera 25 i nowsze, w postaci `<vendor>/<class>=<device>`, na przykład `nvidia.com/gpu=all`.

## Jak działa przydział

Każde repozytorium ma własnego demona Docker, który odrzuca wszystkie sposoby podłączania sprzętu do kontenera, więc opcje `docker run` nie dadzą dostępu do GPU. Jedyną drogą jest przydział.

- Przydział wskazuje dokładnie jedno urządzenie: `nvidia.com/gpu=all` dopuszcza tę nazwę, ale nie `nvidia.com/gpu=0`.
- Działa od następnego żądania do Dockera, bez restartu demona.
- Błędnie wpisana nazwa jest odrzucana już przy zapisie przydziału.
- Forki i kopie potrzebują własnego przydziału.

## Przygotowanie maszyny

`rdc machine setup <machine>` wykrywa karty GPU maszyny. Gdy obecna jest karta NVIDIA, polecenie instaluje też NVIDIA Container Toolkit i udostępnia urządzenia karty, a przy każdym kolejnym uruchomieniu je odświeża, aby nadążały za zmianami sterowników.

Nazwy urządzeń:

- NVIDIA: `nvidia.com/gpu=all` i po jednej nazwie dla każdej karty.
- Dowolny węzeł renderowania, bez oprogramowania producenta na hoście: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` dla każdej karty albo `all`. Obliczenia na AMD wymagają bibliotek ROCm w obrazie kontenera.

## Wyświetlanie, przyznawanie i cofanie

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` pokazuje każdą kartę GPU z nazwą, wersją sterownika, pamięcią i platformą (natywna lub WSL), wszystkie nazwy urządzeń, które można przyznać, oraz repozytoria, które je mają. Dodaj `-o json`, aby uzyskać pełny spis. Zarówno `grant`, jak i `revoke` można powtarzać z różnymi wartościami `--device`.

Po przyznaniu `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` działa w tym repozytorium. Bez przydziału polecenie jest odrzucane, a komunikat wskazuje brakujący przydział. Cofnięte urządzenie pozostaje w kontenerach, które już je mają, do ich restartu.

## Przydziały na wyłączność

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Przydział na wyłączność rezerwuje urządzenie dla jednego repozytorium: jest odrzucany, gdy inne repozytorium ma już tę nazwę, a dopóki obowiązuje, kolejne przydziały tej nazwy są odrzucane. To rezerwacja, a nie harmonogram, więc kontenery w repozytorium z przydziałem nadal dzielą kartę.

## Narzędzia hosta w pliku Rediaccfile

Narzędzie hosta, takie jak `nvidia-smi`, wywoływane z `up()` lub `down()`, korzysta z tego samego przydziału. Bez niego narzędzie kończy się błędem braku urządzenia, a dziennik podaje polecenie przyznania. Narzędzie, które potrzebuje czegoś więcej niż urządzenia, wymaga przydziału ścieżki, zobacz [Uprawnienia](/pl/docs/services-privileges).

## Zapisy, które są zawsze odrzucane

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, bezpośrednie urządzenia `/dev/dri` lub `/dev/kfd`, montowanie ścieżek z `/dev` i reguły urządzeń cgroup są odrzucane bez względu na przydział. Użyj zamiast nich nazwy CDI (`--device nvidia.com/gpu=all`, albo `devices:` w compose, albo `rediacc.io/dri=renderD128`). `group_add` z `video` lub `render` jest przyjmowane, ale niczego nie przyznaje.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

W WSL2 kartę GPU udostępnia sterownik systemu Windows. Maszyna zgłasza platformę `wsl`, a przygotowanie maszyny udostępnia urządzenia NVIDIA w postaci dla WSL. Aktualizacja sterownika w Windows zostaje uwzględniona przy następnym uruchomieniu `rdc machine setup`. Przyznawanie, wyświetlanie i cofanie działają tak jak na maszynie natywnej.

## Powiązane

- [Uprawnienia i capabilities](/pl/docs/services-privileges)
- [Usługi](/pl/docs/services)
- [Repozytoria](/pl/docs/repositories)
