---
title: "Síťová pravidla"
description: "Adresy služeb, názvy služeb, trasy, přesměrování portů a úložiště uvnitř repozitáře Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: cs
sourceHash: "14e2002d10d33c8b"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Síťová pravidla

Každý repozitář má vlastního démona Dockeru a vlastní privátní rozsah adres a každá služba z něj dostane jednu adresu. Tato pravidla popisují, jak se služby navzájem najdou, jak se k nim dostane provoz zvenčí a kde leží jejich data.

## Adresy a izolace

- **Jedna adresa pro každou službu.** Služby naslouchají na `0.0.0.0` nebo `localhost`, a přesto každá skončí na vlastní adrese. Naslouchání na `${SERVICE_IP}` stále funguje, ale není nutné.
- **Kontroly stavu** mohou používat `localhost` nebo `${SERVICE_IP}`.
- **Ke kolizím portů mezi repozitáři nemůže dojít.**
- **Repozitáře se k sobě navzájem nedostanou.** Spojení na adresy mimo vlastní rozsah repozitáře jsou blokována. Platí to i pro fork: jeho spojení na adresy původního repozitáře míří na vlastní služby forku, takže čte vlastní kopii dat, nikdy data původního repozitáře.
- **Obyčejné `docker run` nemá síť.** Démon repozitáře vypíná přemostěnou síť, takže ručně spuštěný kontejner nemá přístup k síti. Použijte `renet compose`, nebo jednorázovému kontejneru přidejte `--network host`.

## Názvy služeb

Služby se k sobě připojují podle názvu služby v compose, například `db` nebo `redis`. Každý název se uvnitř repozitáře přeloží na správnou adresu. Vlastní názvy DNS Dockeru v hostitelské síti nefungují.

Neukládejte `${DB_IP}` ani holé adresy do souborů nebo databází. Fork adresy původního repozitáře přesměrovává, ale jen o jednu generaci: fork forku stále drží adresy, které nikam nevedou. Názvy se přeloží vždy správně.

## Trasy

Název služby v compose je první částí URL trasy.

| Repozitář | URL |
|------------|-----|
| Původní | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Forky znovu používají zástupný certifikát původního repozitáře, takže nový certifikát nepotřebují. Vlastní domény používají štítky Traefiku a patří původnímu repozitáři, takže s forky dobře nefungují. Nastavení domény a TLS najdete na stránce [Nastavení veřejného provozu](/cs/docs/setup-infrastructure).

Porty jiné než HTTP přesměrujte pomocí štítků:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Úložiště

- Vše, co Docker ukládá, včetně obrazů, pojmenovaných svazků a vrstev kontejnerů, leží uvnitř šifrovaného repozitáře. Zálohuje se a forkuje spolu s repozitářem.
- Kvůli přehlednosti doporučujeme připojení adresářů (bind mount) pod `${REDIACC_WORKING_DIR}`. Bezpečné jsou i pojmenované svazky.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Snímky zachycují celý repozitář včetně dat v připojených adresářích.
- Datové úložiště je pool pevné velikosti. `rdc machine status <machine> --system` ukazuje volné místo. Jak ho zvětšit, popisuje [Zvětšení datového úložiště](/cs/docs/setup-datastore#grow-a-datastore).

## Související

- [Pravidla Rediacc](/cs/docs/rules-of-rediacc)
- [Síť](/cs/docs/networking)
- [Služby](/cs/docs/services)
