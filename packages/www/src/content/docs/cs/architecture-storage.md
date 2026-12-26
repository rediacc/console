---
title: "Úložiště a šifrování"
description: "Jak jsou repozitáře šifrovány v klidu klíčem, který je uložený v konfiguraci zákazníka, jaké jsou dva backendy datového úložiště a repozitáře Kubernetes"
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: cs
sourceHash: "f5d9b49f65289ae0"
---

# Úložiště a šifrování

Na obou backendech úložiště je každý repozitář v klidu zašifrován vlastním klíčem a klíč je uložený v konfiguraci zákazníka. Repozitáře jsou uloženy v datovém úložišti na každém stroji. Tato stránka popisuje, co šifrování chrání, oba backendy datového úložiště a repozitáře Kubernetes. Celkový návrh popisuje stránka [Architektura](/cs/docs/architecture).

Repozitáře se ukládají do datového úložiště serveru (ve výchozím stavu `/mnt/rediacc`). Každý repozitář:

1. Má náhodně vygenerovanou heslovou frázi, které se říká klíč disku.
2. Je zašifrován jako celek: data aplikace, obrazy Dockeru i svazky.
3. Je odemčený jen po dobu, kdy je připojený, a jen svým klíčem disku.

Klíč disku je uložen v konfiguraci CLI a **nikdy** na serveru, takže dokud je aplikace zastavená a zamčená, nikdo bez něj data nepřečte, a to ani s právy root na serveru nebo s kopií jeho disků. Když aplikace běží, člověk s právy root na serveru je přečíst může. Při zapnutém automatickém spouštění zůstává na serveru sekundární klíč, aby se repozitář připojil při startu serveru. Viz [Automatické spouštění při startu](/cs/docs/services-autostart).

## Backendy úložiště

Backend se volí jednou, při vytvoření datového úložiště.

| Backend | Kde jsou data | Forky |
|---|---|---|
| **Local** (výchozí) | Datové úložiště na vlastním disku stroje | Připravené během sekund bez ohledu na velikost, další místo na disku jen podle toho, jak se fork mění |
| **Ceph RBD** | Obraz na externím clusteru Ceph | Totéž, a navíc lze pomocí `rdc datastore fork` naráz vytvořit fork celého datového úložiště |

Oba backendy nabízejí stejný model repozitářů, takže příkazy `repo`, zálohy i forky se chovají stejně. S Cephem jsou zákazníci (tenanti) uvnitř clusteru Ceph navzájem izolováni. Každý repozitář je na obou backendech zašifrován vlastním klíčem. Svazek Ceph pod nimi se podruhé nešifruje. Inicializaci jednotlivých backendů popisuje stránka [Nastavení stroje](/cs/docs/setup), příkazy pro datové úložiště [Referenční příručka serveru](/cs/docs/server-reference).

## Repozitáře Kubernetes

Stroj může hostovat také **clustery**. Cluster je obal a repozitář Kubernetes je v něm jmenný prostor (namespace).

- Cluster se forkuje a migruje jako jeden celek, včetně svého stavu a dat.
- Repozitář Kubernetes je namespace `<repo>` a jeho svazky. Trvalé svazky každého repozitáře se forkují nezávisle na ostatních.
- `KUBECONFIG` se vkládá stejně jako `DOCKER_HOST` u repozitářů Dockeru.

`rdc cluster fork` naklonuje celý cluster včetně dat a `rdc cluster migrate` ho s krátkým přepnutím přesune na jiný stroj nad stejným úložištěm Ceph. Model, příkazy a naměřené časy přepnutí popisuje stránka [Kubernetes](/cs/docs/kubernetes).

## Související

- [Architektura](/cs/docs/architecture)
- [Nastavení stroje](/cs/docs/setup)
- [Kubernetes](/cs/docs/kubernetes)
