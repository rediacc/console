---
title: "Fejlfinding: Docker"
description: "Ret containere på den forkerte Docker-daemon, containere uden netværk og en repository-daemon, der fejler efter en opgradering af Rediacc-agenten."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: da
sourceHash: "baaa161ad9ff5978"
---

# Fejlfinding: Docker

Hvert repository kører sin egen Docker-daemon, isoleret fra værten og fra andre repositories. De fleste overraskelser med Docker skyldes, at man taler med den forkerte daemon, eller netop denne isolation.

## Docker-kommandoer bruger den forkerte daemon

Hvert repository har sin egen Docker-daemon. Kør Docker-kommandoer gennem repositoryets shell, som vælger den rigtige daemon:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Containere, der dukker op på værtens egen Docker, kommer som regel fra `sudo docker` i en Rediaccfile. `sudo` fjerner det miljø, der vælger repositoryets daemon, og Rediacc blokerer kaldet. Fjern `sudo`: funktionerne i Rediaccfile kører allerede med de rettigheder, de har brug for.

## Intet netværk i `docker run`

En container, der startes med almindelig `docker run` i en repository-shell, har intet netværk, der kan rutes, så `apt update`, `pip install` og `curl` fejler ved DNS. Det er med vilje: repositories er isoleret fra hinanden, og tjenester, der startes med `renet compose`, får deres egne adresser. Til en engangscontainer skal du tilføje `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Brug en Rediaccfile til tjenester i produktion ([Tjenester](/da/docs/services)).

## Daemonen fejler efter en opgradering af Rediacc-agenten

Repositoryets Docker-konfiguration bygges op igen ved hver start, så der kræves ingen migrering. Genstart repository-daemonerne på den installerede version, ét repository ad gangen. Det genstarter containerne i hvert repository:

```bash
rdc machine restart-services server-1 --include-docker
```

Fejler et repository stadig, så stop og start det, og læs derefter maskinens fund:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Relateret

- [Fejlfinding](/da/docs/troubleshooting)
- [Tjenester](/da/docs/services)
