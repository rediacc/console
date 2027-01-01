---
title: "Pravila umrežavanja"
description: "Adrese usluga, nazivi usluga, rute, prosljeđivanje portova i pohrana unutar Rediacc repozitorija."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: hr
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Pravila umrežavanja

Svaki repozitorij ima vlastiti Docker daemon i vlastiti privatni raspon adresa, a svaka usluga dobiva jednu adresu iz njega. Ova pravila opisuju kako se usluge međusobno pronalaze, kako promet dolazi do njih izvana i gdje se nalaze njihovi podaci.

## Adrese i izolacija

- **Jedna adresa po usluzi.** Usluge se vežu na `0.0.0.0` ili `localhost`, a svaka svejedno dobiva vlastitu adresu. Vezivanje na `${SERVICE_IP}` i dalje radi, ali nije obavezno.
- **Provjere ispravnosti** smiju koristiti `localhost` ili `${SERVICE_IP}`.
- **Sukobi portova između repozitorija ne mogu nastati.**
- **Repozitoriji ne mogu pristupati jedni drugima.** Veze prema adresama izvan vlastitog raspona repozitorija blokirane su. I za fork je to riješeno: njegove veze prema adresama izvornika dolaze do vlastitih usluga forka, pa čita vlastitu kopiju podataka, a nikada podatke izvornika.
- **Običan `docker run` nema mrežu.** Daemon repozitorija isključuje premošteno umrežavanje, pa ručno pokrenut spremnik nema pristup mreži. Koristite `renet compose` ili jednokratnom spremniku dodajte `--network host`.

## Nazivi usluga

Usluge se međusobno povezuju po nazivu Compose usluge, primjerice `db` ili `redis`. Svaki se naziv unutar repozitorija razrješava u ispravnu adresu. DNS nazivi samog sustava Docker ne rade uz umrežavanje hosta.

Ne pohranjujte `${DB_IP}` ni izravne adrese u datoteke ili baze podataka. Fork preusmjerava adrese svojeg izvornika, ali samo za jednu generaciju: fork forka i dalje sadrži adrese koje ne vode nikamo. Nazivi se uvijek ispravno razrješavaju.

## Rute

Naziv Compose usluge prvi je dio URL-a rute.

| Repozitorij | URL |
|------------|-----|
| Izvornik | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Uz Cloudflare token forkovi koriste zamjenski (wildcard) certifikat izvornika i ne treba im novi. Bez tokena svaka adresa forka dobiva [vlastiti certifikat](/hr/docs/networking-tls). Prilagođene domene koriste Traefik oznake i pripadaju izvornom repozitoriju, pa nisu prikladne za forkove. Postavljanje domena i TLS-a opisano je na stranici [Postavljanje javnog prometa](/hr/docs/setup-infrastructure).

Portove koji nisu HTTP prosljeđujte oznakama:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Pohrana

- Sve što Docker pohranjuje, uključujući slike, imenovane volumene i slojeve spremnika, nalazi se unutar šifriranog repozitorija. Sigurnosno se kopira i forka zajedno s repozitorijem.
- Radi preglednosti preporučuje se povezivanje direktorija pod `${REDIACC_WORKING_DIR}`. Imenovani volumeni također su sigurni.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Snimke stanja obuhvaćaju cijeli repozitorij, uključujući podatke iz povezanih direktorija.
- Spremište podataka je pool stalne veličine. `rdc machine status <machine> --system` prikazuje slobodan prostor. Za njegovo povećanje pogledajte [Povećanje spremišta podataka](/hr/docs/setup-datastore#grow-a-datastore).

## Povezano

- [Pravila za Rediacc](/hr/docs/rules-of-rediacc)
- [Umrežavanje](/hr/docs/networking)
- [Usluge](/hr/docs/services)
