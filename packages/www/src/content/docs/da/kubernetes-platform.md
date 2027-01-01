---
title: "Kubernetes-platformen"
description: "Lagring, understøttede distributioner, image-registry, tjeneste-URL'er og medfølgende tredjepartssoftware til Rediacc-klynger."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: da
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes-platformen

Denne side beskriver, hvad en Rediacc-klynge stiller til rådighed under dine workloads: lagring, Kubernetes-distributionen, hentning af images og tjeneste-URL'er. Kommandoerne finder du under [Kubernetes](/da/docs/kubernetes) og [Kubernetes-klynger](/da/docs/kubernetes-clusters).

## Lagring

De persistente volumener i hvert repository forkes uafhængigt af de andre, og en fork deler uændrede data med sin kilde, så den er klar på få sekunder. Der findes to backends:

- **Ceph.** Volumener er Ceph-blokimages. Rediacc klargør Ceph-puljen uden for Kubernetes, og hver klynge og hver fork får sit eget namespace for isolationens skyld. Ceph ligger også bag almindelige Docker-repositories.
- **Lokalt.** Uden Ceph ligger hvert volumen i maskinens datastore.

Kommandoerne til datastore står i [serverreferencen](/da/docs/server-reference-storage).

## Distribution

| Distribution | Status |
|---|---|
| k3s | Standard, indbygget og installeret af Rediacc. Den medfølgende Traefik og load balancer er slået fra til fordel for Rediacc-proxyen. |
| Ekstern | Brug din egen kubeconfig. Sundhedstjek og kubeconfig-adgang virker, og livscykluskommandoer melder, at de ikke gælder. |

Fork og migrering af en klynge nægter at køre på en distribution, der ikke kan indlejre sin tilstand, og giver en klar fejl.

## Image-registry

En valgfri pull-through-cache på kontrolnoderne undgår hastighedsgrænser og afviste hentninger hos de oprindelige kilder. Den cacher docker.io, ghcr.io og quay.io. Et peer-to-peer-spejl lader noder dele images, der allerede er hentet, og aktiveres med `rdc cluster create --embedded-registry`. Registret er kun en cache, og forks og flytninger tager de images med, klyngen allerede har.

## Tjeneste-URL'er

URL'erne til Kubernetes-repositories har namespacet som det yderste venstre led og klyngen som det andet:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Med et Cloudflare-token dækker ét wildcard-certifikat og én DNS-post klyngen. Namespaces og forks arver det overordnede repositorys wildcard-certifikat og DNS-post, så URL'er til forks virker med det samme. Uden et token får hver adresse [sit eget certifikat](/da/docs/networking-tls). Routeren finder tjenester, der har `rediacc.*`-værdier som annotationer, Kubernetes-modstykket til Docker-labels. Se [Netværk](/da/docs/networking).

## Tredjepartssoftware

Rediacc leverer flere binære filer fra tredjeparter, heriblandt k3s. Udskriv deres versioner, licenser og kilde-URL'er:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Relateret

- [Kubernetes](/da/docs/kubernetes)
- [Kubernetes-klynger](/da/docs/kubernetes-clusters)
- [Arkitektur](/da/docs/architecture)
