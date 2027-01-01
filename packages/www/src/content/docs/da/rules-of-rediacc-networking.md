---
title: "Regler for netværk"
description: "Tjenesteadresser, tjenestenavne, ruter, videresendelse af porte og lagring i et Rediacc-repository."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: da
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Regler for netværk

Hvert repository har sin egen Docker-daemon og sit eget private adresseområde, og hver tjeneste får én adresse fra det. Disse regler beskriver, hvordan tjenester finder hinanden, hvordan trafik når dem udefra, og hvor deres data ligger.

## Adresser og isolation

- **Én adresse pr. tjeneste.** Tjenester binder til `0.0.0.0` eller `localhost`, og hver ender alligevel på sin egen adresse. Binding til `${SERVICE_IP}` virker stadig, men er ikke påkrævet.
- **Sundhedstjek** må bruge `localhost` eller `${SERVICE_IP}`.
- **Portkonflikter mellem repositories kan ikke forekomme.**
- **Repositories kan ikke nå hinanden.** Forbindelser til adresser uden for repositoryets eget område blokeres. Forks er også håndteret: en forks forbindelser til det overordnede repositorys adresser når forkens egne tjenester, så den læser sin egen kopi af dataene og aldrig det overordnede repositorys.
- **Almindelig `docker run` har intet netværk.** Repositoryets daemon deaktiverer bro-netværk, så en container, der startes manuelt, har ingen netværksadgang. Brug `renet compose`, eller angiv `--network host` for en engangscontainer.

## Tjenestenavne

Tjenester forbinder til hinanden via tjenestenavnet i compose, for eksempel `db` eller `redis`. Hvert navn giver den rigtige adresse inde i repositoryet. Dockers egne DNS-navne virker ikke med værtsnetværk.

Gem ikke `${DB_IP}` eller rå adresser i filer eller databaser. En fork omdirigerer det overordnede repositorys adresser, men kun i én generation: en fork af en fork har stadig adresser, der ikke fører nogen steder hen. Navne giver altid den rigtige adresse.

## Ruter

Tjenestenavnet i compose er første del af rutens URL.

| Repository | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Med et Cloudflare-token bruger forks det overordnede repositorys wildcard-certifikat og behøver intet nyt. Uden et token får hver adresse på en fork [sit eget certifikat](/da/docs/networking-tls). Egne domæner bruger Traefik-labels og tilhører det oprindelige repository, så de egner sig ikke til forks. Opsætning af domæne og TLS står under [Opsætning af offentlig trafik](/da/docs/setup-infrastructure).

Videresend porte, der ikke er HTTP, med labels:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Lagring

- Alt, hvad Docker gemmer, herunder images, navngivne volumener og containerlag, ligger i det krypterede repository. Det sikkerhedskopieres og forkes sammen med repositoryet.
- Bind mounts under `${REDIACC_WORKING_DIR}` anbefales for overskuelighedens skyld. Navngivne volumener er også sikre.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Snapshots fanger hele repositoryet, inklusive data i bind mounts.
- Datastoren er en pulje med fast størrelse. `rdc machine status <machine> --system` viser ledig plads. Vil du gøre den større, så se [Udvid en datastore](/da/docs/setup-datastore#grow-a-datastore).

## Relateret

- [Reglerne for Rediacc](/da/docs/rules-of-rediacc)
- [Netværk](/da/docs/networking)
- [Tjenester](/da/docs/services)
