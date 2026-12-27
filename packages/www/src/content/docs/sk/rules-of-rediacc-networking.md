---
title: "Pravidlá siete"
description: "Adresy služieb, názvy služieb, trasy, presmerovanie portov a úložisko vnútri repozitára Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: sk
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Pravidlá siete

Každý repozitár má vlastného démona Docker a vlastný rozsah privátnych adries a každá služba z neho dostane jednu adresu. Tieto pravidlá opisujú, ako sa služby navzájom nachádzajú, ako sa k nim dostáva prevádzka zvonka a kde sú uložené ich údaje.

## Adresy a izolácia

- **Jedna adresa na službu.** Služby sa viažu na `0.0.0.0` alebo `localhost` a aj tak každá skončí na vlastnej adrese. Naviazanie na `${SERVICE_IP}` stále funguje, ale nie je potrebné.
- **Kontroly stavu** môžu používať `localhost` alebo `${SERVICE_IP}`.
- **Konflikty portov medzi repozitármi nemôžu nastať.**
- **Repozitáre sa navzájom nespoja.** Spojenia na adresy mimo vlastného rozsahu repozitára sú blokované. Ošetrený je aj fork: jeho spojenia na adresy rodiča smerujú na vlastné služby forku, takže číta vlastnú kópiu údajov a nikdy nie údaje rodiča.
- **Obyčajný `docker run` nemá sieť.** Démon repozitára vypína premostenú sieť, takže ručne spustený kontajner nemá prístup k sieti. Použite `renet compose`, alebo jednorazovému kontajneru pridajte `--network host`.

## Názvy služieb

Služby sa navzájom pripájajú podľa názvu služby v compose, napríklad `db` alebo `redis`. Každý názov sa v repozitári preloží na správnu adresu. Vlastné názvy DNS od Dockera v sieti hostiteľa nefungujú.

Do súborov ani databáz neukladajte `${DB_IP}` ani holé adresy. Fork presmeruje adresy rodiča, ale iba o jednu generáciu: fork z forku má stále adresy, ktoré nevedú nikam. Názvy sa prekladajú správne vždy.

## Trasy

Názov služby v compose je prvou časťou URL trasy.

| Repozitár | URL |
|------------|-----|
| Pôvodný | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

S tokenom Cloudflare používajú forky zástupný certifikát rodiča a nový nepotrebujú. Bez tokenu dostane každá adresa forku [vlastný certifikát](/sk/docs/networking-tls). Vlastné domény používajú štítky Traefik a patria pôvodnému repozitáru, takže nie sú vhodné pre forky. Nastavenie domény a TLS nájdete na stránke [Nastavenie verejnej prevádzky](/sk/docs/setup-infrastructure).

Porty, ktoré nie sú HTTP, presmerujte pomocou štítkov:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Úložisko

- Všetko, čo Docker ukladá, vrátane obrazov, pomenovaných zväzkov a vrstiev kontajnerov, sa nachádza vnútri šifrovaného repozitára. Zálohuje sa a forkuje spolu s repozitárom.
- Kvôli prehľadnosti odporúčame pripojenia priečinkov (bind mount) pod `${REDIACC_WORKING_DIR}`. Bezpečné sú aj pomenované zväzky.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Snímky zachytávajú celý repozitár vrátane údajov v pripojených priečinkoch.
- Dátové úložisko je pool s pevnou veľkosťou. `rdc machine status <machine> --system` ukazuje voľné miesto. Ako ho zväčšiť, opisuje [Rozšírenie dátového úložiska](/sk/docs/setup-datastore#grow-a-datastore).

## Súvisiace

- [Pravidlá Rediacc](/sk/docs/rules-of-rediacc)
- [Sieť](/sk/docs/networking)
- [Služby](/sk/docs/services)
