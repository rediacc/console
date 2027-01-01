---
title: "Reguli de rețea"
description: "Adresele serviciilor, numele serviciilor, rute, redirecționarea porturilor și stocarea într-un depozit Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: ro
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Reguli de rețea

Fiecare depozit are propriul daemon Docker și propriul interval de adrese private, iar fiecare serviciu primește din el o adresă. Aceste reguli descriu cum se găsesc serviciile între ele, cum ajunge traficul din exterior la ele și unde se află datele lor.

## Adrese și izolare

- **O adresă pentru fiecare serviciu.** Serviciile se leagă la `0.0.0.0` sau `localhost`, iar fiecare ajunge totuși pe propria adresă. Legarea la `${SERVICE_IP}` funcționează în continuare, dar nu este necesară.
- **Verificările de stare** pot folosi `localhost` sau `${SERVICE_IP}`.
- **Conflictele de porturi între depozite nu pot apărea.**
- **Depozitele nu pot ajunge unele la altele.** Conexiunile către adrese din afara intervalului propriu al depozitului sunt blocate. Regula acoperă și forkurile: conexiunile unui fork către adresele părintelui ajung la serviciile proprii ale forkului, așa că forkul își citește propria copie a datelor și niciodată pe a părintelui.
- **Un `docker run` simplu nu are rețea.** Daemonul depozitului dezactivează rețeaua bridge, așa că un container pornit manual nu are acces la rețea. Folosiți `renet compose` sau transmiteți `--network host` unui container de unică folosință.

## Numele serviciilor

Serviciile se conectează între ele după numele serviciului din compose, cum ar fi `db` sau `redis`. Fiecare nume se rezolvă la adresa corectă din depozit. Numele DNS proprii ale Docker nu funcționează în rețeaua de tip host.

Nu stocați `${DB_IP}` sau adrese brute în fișiere sau baze de date. Un fork redirecționează adresele părintelui, dar numai pentru o generație: un fork al unui fork păstrează adrese care nu duc nicăieri. Numele se rezolvă întotdeauna corect.

## Rute

Numele serviciului din compose este prima parte a URL-ului rutei.

| Depozit | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Cu un token Cloudflare, forkurile folosesc certificatul wildcard al părintelui și nu au nevoie de unul nou. Fără token, fiecare adresă a unui fork primește [un certificat propriu](/ro/docs/networking-tls). Domeniile personalizate folosesc etichete Traefik și aparțin depozitului original, așa că nu sunt potrivite pentru forkuri. Configurarea domeniului și a TLS este în [Configurarea traficului public](/ro/docs/setup-infrastructure).

Redirecționați porturile non-HTTP cu etichete:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Stocare

- Tot ce stochează Docker, inclusiv imaginile, volumele numite și straturile containerelor, se află în depozitul criptat. Intră în backup și în fork odată cu depozitul.
- Pentru claritate, sunt recomandate montările bind sub `${REDIACC_WORKING_DIR}`. Volumele numite sunt și ele sigure.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Instantaneele capturează întregul depozit, inclusiv datele montate bind.
- Datastore-ul este un pool de dimensiune fixă. `rdc machine status <machine> --system` arată spațiul liber. Pentru a-l mări, vedeți [Mărirea unui datastore](/ro/docs/setup-datastore#grow-a-datastore).

## Pagini conexe

- [Regulile Rediacc](/ro/docs/rules-of-rediacc)
- [Rețea](/ro/docs/networking)
- [Servicii](/ro/docs/services)
