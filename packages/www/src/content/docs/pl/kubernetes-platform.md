---
title: "Platforma Kubernetes"
description: "Pamięć masowa, obsługiwane dystrybucje, rejestr obrazów, adresy URL usług i dołączone oprogramowanie zewnętrzne w klastrach Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: pl
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Platforma Kubernetes

Ta strona opisuje, co klaster Rediacc zapewnia pod obciążeniami: pamięć masową, dystrybucję Kubernetes, pobieranie obrazów i adresy URL usług. Polecenia znajdziesz na stronach [Kubernetes](/pl/docs/kubernetes) i [Klastry Kubernetes](/pl/docs/kubernetes-clusters).

## Pamięć masowa

Trwałe woluminy każdego repozytorium forkują się niezależnie od pozostałych, a fork dzieli niezmienione dane ze źródłem, więc jest gotowy w kilka sekund. Dostępne są dwa backendy:

- **Ceph.** Woluminy to blokowe obrazy Ceph. Rediacc tworzy pulę Ceph poza Kubernetes, a każdy klaster i każdy fork dostaje własną przestrzeń nazw dla izolacji. Ceph obsługuje też zwykłe repozytoria Docker.
- **Lokalny.** Bez Ceph każdy wolumin znajduje się w magazynie danych maszyny.

Polecenia magazynu danych opisuje [Dokumentacja serwera: pamięć masowa](/pl/docs/server-reference-storage).

## Dystrybucja

| Dystrybucja | Stan |
|---|---|
| k3s | Domyślna, wbudowana i instalowana przez Rediacc. Dołączone Traefik i load balancer są wyłączone na rzecz proxy Rediacc. |
| Zewnętrzna | Podajesz własny kubeconfig. Kontrole stanu i dostęp przez kubeconfig działają, a polecenia cyklu życia zgłaszają, że nie mają zastosowania. |

Polecenia fork i migrate klastra odmawiają działania na dystrybucji, która nie potrafi wbudować swojego stanu, i zgłaszają czytelny błąd.

## Rejestr obrazów

Opcjonalna pamięć podręczna pull-through na węzłach sterujących chroni przed limitami i odmowami pobierania ze źródłowych rejestrów. Buforuje docker.io, ghcr.io i quay.io. Serwer lustrzany peer-to-peer pozwala węzłom współdzielić już pobrane obrazy; włącza się go przez `rdc cluster create --embedded-registry`. Rejestr to tylko pamięć podręczna, a forki i przeniesienia zabierają obrazy, które klaster już ma.

## Adresy URL usług

Adresy URL repozytoriów Kubernetes umieszczają przestrzeń nazw w pierwszej etykiecie od lewej, a klaster w drugiej:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Z tokenem Cloudflare jeden certyfikat wildcard i jeden rekord DNS obejmują cały klaster. Przestrzenie nazw i forki dziedziczą certyfikat wildcard i rekord DNS oryginału, więc adresy URL forków działają od razu. Bez tokena każdy adres dostaje [własny certyfikat](/pl/docs/networking-tls). Router wykrywa usługi z adnotacjami `rediacc.*`, które są odpowiednikiem etykiet Docker w Kubernetes. Zobacz [Sieć](/pl/docs/networking).

## Oprogramowanie zewnętrzne

Rediacc dostarcza kilka zewnętrznych plików binarnych, między innymi k3s. Ich wersje, licencje i adresy źródeł wypiszesz tak:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Powiązane

- [Kubernetes](/pl/docs/kubernetes)
- [Klastry Kubernetes](/pl/docs/kubernetes-clusters)
- [Architektura](/pl/docs/architecture)
