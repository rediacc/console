---
title: "Võrgunduse reeglid"
description: "Teenuste aadressid, teenuste nimed, marsruudid, portide edastus ja salvestus Rediacci hoidla sees."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: et
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Võrgunduse reeglid

Igal hoidlal on oma Dockeri deemon ja oma privaatne aadressivahemik ning iga teenus saab sellest ühe aadressi. Need reeglid kirjeldavad, kuidas teenused üksteist leiavad, kuidas liiklus neile väljastpoolt jõuab ja kus nende andmed asuvad.

## Aadressid ja eraldatus

- **Üks aadress teenuse kohta.** Teenused seovad aadressile `0.0.0.0` või `localhost` ja iga teenus jõuab ikkagi oma aadressile. Sidumine aadressile `${SERVICE_IP}` töötab endiselt, kuid pole nõutav.
- **Tervisekontrollid** võivad kasutada `localhost` või `${SERVICE_IP}`.
- **Pordikonflikte hoidlate vahel ei saa tekkida.**
- **Hoidlad ei saa üksteiseni.** Ühendused aadressidele väljaspool hoidla enda vahemikku on blokeeritud. Ka hargnemisega on arvestatud: selle ühendused lähtehoidla aadressidele jõuavad hargnemise enda teenusteni, nii et see loeb oma andmekoopiat ega kunagi lähtehoidla oma.
- **Tavalisel `docker run` käsul pole võrku.** Hoidla deemon keelab sillavõrgu, seega käsitsi käivitatud konteineril pole võrgule ligipääsu. Kasuta `renet compose` või anda ühekordsele konteinerile `--network host`.

## Teenuste nimed

Teenused ühenduvad üksteisega compose'i teenuse nime järgi, näiteks `db` või `redis`. Iga nimi lahendub hoidla sees õigele aadressile. Dockeri enda DNS-nimed ei tööta hostivõrgus.

Ära salvesta `${DB_IP}` ega toorained aadresse failidesse ega andmebaasidesse. Hargnemine suunab oma lähtehoidla aadressid ümber, kuid ainult ühe põlvkonna: hargnemise hargnemine hoiab endiselt aadresse, mis ei vii kuhugi. Nimed lahenduvad alati õigesti.

## Marsruudid

Compose'i teenuse nimi on marsruudi URL-i esimene osa.

| Hoidla | URL |
|------------|-----|
| Originaal | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Hargnemine | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Cloudflare'i tokeniga kasutavad hargnemised lähtehoidla metamärgisertifikaati ega vaja uut. Ilma tokenita saab hargnemise iga aadress [oma sertifikaadi](/et/docs/networking-tls). Kohandatud domeenid kasutavad Traefiki silte ja kuuluvad originaalhoidlale, seega need pole hargnemisesõbralikud. Domeeni ja TLS-i seadistus on lehel [Avaliku liikluse seadistus](/et/docs/setup-infrastructure).

Edasta mitte-HTTP-pordid siltidega:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Salvestus

- Kõik, mida Docker salvestab, sealhulgas tõmmised, nimega köited ja konteinerikihid, asub krüptitud hoidla sees. Sellest tehakse varukoopia ja hargnemine koos hoidlaga.
- Selguse huvides soovitatakse bind-haakimisi kataloogi `${REDIACC_WORKING_DIR}` all. Nimega köited on samuti ohutud.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Hetktõmmised jäädvustavad kogu hoidla, bind-haagitud andmed kaasa arvatud.
- Andmehoidla on fikseeritud suurusega kogum. `rdc machine status <machine> --system` näitab vaba ruumi. Suurendamiseks vaata [Andmehoidla kasvatamine](/et/docs/setup-datastore#grow-a-datastore).

## Seotud

- [Rediacci reeglid](/et/docs/rules-of-rediacc)
- [Võrgundus](/et/docs/networking)
- [Teenused](/et/docs/services)
