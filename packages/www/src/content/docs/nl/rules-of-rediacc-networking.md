---
title: "Netwerkregels"
description: "Adressen van diensten, dienstnamen, routes, poortdoorsturing en opslag binnen een Rediacc-repository."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: nl
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Netwerkregels

Elke repository heeft een eigen Docker-daemon en een eigen privé-adresbereik, en elke dienst krijgt daaruit één adres. Deze regels beschrijven hoe diensten elkaar vinden, hoe verkeer van buiten ze bereikt en waar hun gegevens staan.

## Adressen en isolatie

- **Eén adres per dienst.** Diensten binden aan `0.0.0.0` of `localhost`, en elke dienst komt toch op zijn eigen adres terecht. Binden aan `${SERVICE_IP}` werkt nog steeds, maar is niet verplicht.
- **Gezondheidscontroles** mogen `localhost` of `${SERVICE_IP}` gebruiken.
- **Poortconflicten tussen repository's kunnen niet voorkomen.**
- **Repository's kunnen elkaar niet bereiken.** Verbindingen naar adressen buiten het eigen bereik van de repository worden geblokkeerd. Ook een fork is geregeld: zijn verbindingen naar de adressen van de bovenliggende repository komen bij de eigen diensten van de fork uit, dus hij leest zijn eigen kopie van de gegevens en nooit die van de bovenliggende repository.
- **Een gewone `docker run` heeft geen netwerk.** De daemon van de repository schakelt het bridge-netwerk uit, dus een met de hand gestarte container heeft geen netwerktoegang. Gebruik `renet compose`, of geef een eenmalige container `--network host` mee.

## Dienstnamen

Diensten maken verbinding met elkaar via de naam van de compose-dienst, zoals `db` of `redis`. Elke naam verwijst binnen de repository naar het juiste adres. De eigen DNS-namen van Docker werken niet bij hostnetwerken.

Sla `${DB_IP}` of kale adressen niet op in bestanden of databases. Een fork leidt de adressen van de bovenliggende repository om, maar slechts één generatie: een fork van een fork bevat dan nog adressen die nergens heen leiden. Namen verwijzen altijd naar het juiste adres.

## Routes

De naam van de compose-dienst is het eerste deel van de route-URL.

| Repository | URL |
|------------|-----|
| Origineel | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Met een Cloudflare-token gebruiken forks het wildcardcertificaat van de bovenliggende repository en hebben ze geen nieuw nodig. Zonder token krijgt elk adres van een fork [een eigen certificaat](/nl/docs/networking-tls). Eigen domeinen gebruiken Traefik-labels en horen bij de oorspronkelijke repository, dus ze zijn niet geschikt voor forks. Het instellen van domeinen en TLS staat in [Openbaar verkeer instellen](/nl/docs/setup-infrastructure).

Stuur poorten die geen HTTP zijn door met labels:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Opslag

- Alles wat Docker opslaat, inclusief images, benoemde volumes en containerlagen, staat in de versleutelde repository. Het gaat mee in elke back-up en elke fork van de repository.
- Bind mounts onder `${REDIACC_WORKING_DIR}` worden voor de duidelijkheid aanbevolen. Benoemde volumes zijn ook veilig.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Snapshots leggen de hele repository vast, inclusief gegevens in bind mounts.
- De datastore is een pool met een vaste grootte. `rdc machine status <machine> --system` toont de vrije ruimte. Zie [Een datastore vergroten](/nl/docs/setup-datastore#grow-a-datastore) om hem te vergroten.

## Gerelateerd

- [Regels van Rediacc](/nl/docs/rules-of-rediacc)
- [Netwerken](/nl/docs/networking)
- [Diensten](/nl/docs/services)
