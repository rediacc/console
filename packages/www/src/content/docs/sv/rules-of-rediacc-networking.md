---
title: "Nätverksregler"
description: "Tjänsteadresser, tjänstenamn, rutter, vidarebefordran av portar och lagring i ett Rediacc-repository."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: sv
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Nätverksregler

Varje repository har en egen Docker-daemon och ett eget privat adressintervall, och varje tjänst får en adress ur det. De här reglerna beskriver hur tjänster hittar varandra, hur trafik utifrån når dem och var deras data finns.

## Adresser och isolering

- **En adress per tjänst.** Tjänster binder till `0.0.0.0` eller `localhost`, och var och en hamnar ändå på sin egen adress. Att binda till `${SERVICE_IP}` fungerar fortfarande men krävs inte.
- **Hälsokontroller** får använda `localhost` eller `${SERVICE_IP}`.
- **Portkonflikter mellan repositoryn kan inte uppstå.**
- **Repositoryn kan inte nå varandra.** Anslutningar till adresser utanför det egna intervallet blockeras. En fork hanteras också: dess anslutningar till originalets adresser når forkens egna tjänster, så den läser sin egen kopia av data och aldrig originalets.
- **Vanlig `docker run` har inget nätverk.** Repositorydaemonen stänger av bryggnätverk, så en container som startas för hand saknar nätverksåtkomst. Använd `renet compose`, eller ange `--network host` för en engångscontainer.

## Tjänstenamn

Tjänster ansluter till varandra med compose-tjänstenamnet, till exempel `db` eller `redis`. Varje namn pekar på rätt adress inne i repositoryt. Dockers egna DNS-namn fungerar inte i värdnätverk.

Spara inte `${DB_IP}` eller råa adresser i filer eller databaser. En fork styr om originalets adresser, men bara i en generation: en fork av en fork har fortfarande adresser som inte leder någonstans. Namn pekar alltid rätt.

## Rutter

Compose-tjänstenamnet är den första delen av ruttens URL.

| Repository | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Med en Cloudflare-token använder forkar originalets wildcard-certifikat och behöver inget nytt. Utan token får varje adress för en fork [ett eget certifikat](/sv/docs/networking-tls). Egna domäner använder Traefik-etiketter och hör till originalrepositoryt, så de passar inte för forkar. Konfiguration av domän och TLS beskrivs i [Konfigurera publik trafik](/sv/docs/setup-infrastructure).

Använd etiketter för att vidarebefordra portar som inte är HTTP:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Lagring

- Allt som Docker lagrar, inklusive avbildningar, namngivna volymer och containerlager, ligger i det krypterade repositoryt. Det säkerhetskopieras och forkas tillsammans med repositoryt.
- Bindmonteringar under `${REDIACC_WORKING_DIR}` rekommenderas för tydlighetens skull. Namngivna volymer är också säkra.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Ögonblicksbilder fångar hela repositoryt, inklusive bindmonterade data.
- Datalagret är en pool med fast storlek. `rdc machine status <machine> --system` visar ledigt utrymme. Hur du förstorar det står i [Utöka ett datalager](/sv/docs/setup-datastore#grow-a-datastore).

## Relaterat

- [Rediaccs regler](/sv/docs/rules-of-rediacc)
- [Nätverk](/sv/docs/networking)
- [Tjänster](/sv/docs/services)
