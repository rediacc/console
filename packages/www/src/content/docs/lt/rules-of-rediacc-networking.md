---
title: "Tinklo taisyklės"
description: "Paslaugų adresai, paslaugų pavadinimai, maršrutai, prievadų persiuntimas ir duomenų saugykla Rediacc saugykloje."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: lt
sourceHash: "14e2002d10d33c8b"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Tinklo taisyklės

Kiekviena saugykla turi savo Docker demoną ir savo privatų adresų intervalą, o kiekviena paslauga iš jo gauna vieną adresą. Šios taisyklės aprašo, kaip paslaugos randa viena kitą, kaip jas pasiekia srautas iš išorės ir kur laikomi jų duomenys.

## Adresai ir izoliacija

- **Vienas adresas paslaugai.** Paslaugos susiejamos su `0.0.0.0` ar `localhost`, ir kiekviena vis tiek gauna savo adresą. Susiejimas su `${SERVICE_IP}` vis dar veikia, bet nėra būtinas.
- **Būklės patikros** gali naudoti `localhost` arba `${SERVICE_IP}`.
- **Prievadų konfliktų tarp saugyklų kilti negali.**
- **Saugyklos negali pasiekti viena kitos.** Ryšiai su adresais už saugyklos intervalo ribų blokuojami. Pasirūpinta ir atšaka: jos ryšiai su pirminės saugyklos adresais pasiekia pačios atšakos paslaugas, todėl ji skaito savo duomenų kopiją, niekada ne pirminės saugyklos duomenis.
- **Paprasta `docker run` neturi tinklo.** Saugyklos Docker demonas išjungia tiltinį tinklą, todėl rankomis paleistas konteineris neturi prieigos prie tinklo. Naudokite `renet compose` arba vienkartiniam konteineriui nurodykite `--network host`.

## Paslaugų pavadinimai

Paslaugos jungiasi viena prie kitos pagal compose paslaugos pavadinimą, pavyzdžiui, `db` ar `redis`. Kiekvienas pavadinimas saugykloje nurodo teisingą adresą. Pačios Docker DNS vardai pagrindinio kompiuterio tinkle neveikia.

Nelaikykite `${DB_IP}` ar tiesioginių adresų failuose ar duomenų bazėse. Atšaka peradresuoja savo pirminės saugyklos adresus, bet tik vieno lygio: atšakos atšakoje lieka adresai, kurie niekur neveda. Pavadinimai visada veikia teisingai.

## Maršrutai

Compose paslaugos pavadinimas yra pirmoji maršruto URL dalis.

| Saugykla | URL |
|------------|-----|
| Originali | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Atšaka | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Atšakos naudoja pirminės saugyklos pakaitos (wildcard) sertifikatą, todėl naujo sertifikato joms nereikia. Pasirinktiniai domenai naudoja Traefik žymas ir priklauso originaliai saugyklai, todėl atšakoms netinka. Domeno ir TLS sąranka aprašyta puslapyje [Viešojo srauto sąranka](/lt/docs/setup-infrastructure).

Ne HTTP prievadus persiųskite naudodami žymas:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Duomenų saugykla

- Viskas, ką saugo Docker, įskaitant atvaizdus, vardinius tomus ir konteinerių sluoksnius, yra šifruotoje saugykloje. Tai patenka į atsargines kopijas ir atšakojama kartu su saugykla.
- Aiškumo dėlei rekomenduojama katalogus prijungti (bind mount) iš `${REDIACC_WORKING_DIR}`. Vardiniai tomai taip pat saugūs.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Momentinės kopijos apima visą saugyklą, įskaitant prijungtų katalogų duomenis.
- Duomenų talpykla yra pastovaus dydžio telkinys. `rdc machine status <machine> --system` rodo laisvą vietą. Kaip ją padidinti, žr. [Duomenų talpyklos didinimas](/lt/docs/setup-datastore#grow-a-datastore).

## Susiję puslapiai

- [Rediacc taisyklės](/lt/docs/rules-of-rediacc)
- [Tinklas](/lt/docs/networking)
- [Paslaugos](/lt/docs/services)
