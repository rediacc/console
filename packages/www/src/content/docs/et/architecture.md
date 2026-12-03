---
title: Arhitektuur
description: "Kuidas Rediacc töötab: rdc ja renet'i jaotus, eraldatud Dockeri deemonid hoidla kohta ning kus olek asub"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: et
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Arhitektuur

Rediacc on kaks tööriista, mis räägivad SSH kaudu: `rdc` operaatori töökohas ja `renet` igas serveris. See leht katab, kuidas nad tööd jagavad, kuidas hoidlad on eraldatud ja kus konfiguratsioon asub.

## Täielik virn

Liiklus liigub internetist läbi pöördproksi eraldatud Dockeri deemonitesse, millest igaüht toetab krüptitud salvestus.

![Täieliku virna arhitektuur](/img/arch-full-stack.svg)

Iga hoidla saab oma Dockeri deemoni, loopback-IP alamvõrgu (/26, 64 aadressi) ja LUKS-iga krüptitud BTRFS-köite. Marsruutimisserver avastab töötavad konteinerid kõigis deemonites ja annab marsruutimise Traefikile.

## Kaks tööriista

![Kahe tööriista arhitektuur](/img/arch-two-tool.svg)

- **rdc** töötab macOS-is, Linuxis või Windowsis. See loeb kohalikku konfiguratsiooni, ühendub serveritega SSH kaudu ja kutsub renet'i.
- **renet** töötab serveris juurõigustega. See haldab krüptitud kettatõmmiseid, Dockeri deemoneid, teenuste orkestreerimist ja pöördproksit.

Iga `rdc` käsk muutub SSH-kutseks, mis käivitab serveris renet'i, seega pole vaja käsitsi SSH-ga sisse logida. Rusikareegli kohta, kumba tööriista kasutada, vaata [rdc vs renet](/et/docs/rdc-vs-renet). Kohaliku testklastri kohta vaata [Eksperimentaalsed VM-id](/et/docs/experimental-vms).

## Kasutaja rediacc

`rdc machine setup` loob süsteemikasutaja `rediacc` (UID 7111, kest `/sbin/nologin`), mis omab hoidla faile ja käivitab Rediaccfile'i funktsioone. Keegi ei logi selle all sisse. `rdc` ühendub seadistatud SSH-kasutajana (näiteks `deploy`) ja renet käivitab hoidlatöö kasutajana `rediacc` käsuga `sudo`.

1. SSH-kasutaja vajab `sudo` õigusi.
2. Kõik hoidla andmed kuuluvad kasutajale `rediacc`, olenemata sellest, milline SSH-kasutaja neid haldab.
3. Rediaccfile'i `up()` ja `down()` töötavad kasutajana `rediacc`.

## Dockeri eraldatus

Kui hoidla haagitakse, käivitab renet sellele pühendatud Dockeri deemoni, oma pesaga, mis on nimetatud hoidla võrgu ID järgi:

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- Erinevate hoidlate konteinerid ei näe üksteist.
- Igal hoidlal on oma tõmmisevahemälu, võrgud ja köited.
- Hosti enda Dockeri deemon, kui see on olemas, jääb eraldi.

Rediaccfile'i funktsioonid saavad `DOCKER_HOST` automaatselt õigele pesale seatud. Deemoni andmed asuvad hoidla krüptitud haakepunktis, seega on need hostist ja teistest hoidlatest eraldatud.

AI agent, mis siseneb hoidlasse käsuga `rdc term connect <repo>`, saab sama eraldatuse: privilegeerimata `rediacc` seanss oma haakenimeruumis, ulatatud sellele ühele deemonile. Hargnemise-esimene töövoog lisab ülesande kohta kirjutamisel kopeeriva hargnemise, nii et agent ei puuduta kunagi grand (tootmis)hoidlat. Vaata [AI agendi ohutus ja turvamehhanismid](/et/docs/ai-agents-safety).

## Konfiguratsiooni struktuur

Kogu CLI olek on üks JSON-fail kaustas `~/.config/rediacc/`, näiteks `rediacc.json`. Vaikekonfiguratsioon luuakse esmakasutusel ja `rdc config init <name>` loob nimega. Otsene SSH ei vaja välist teenust. Valikuline [krüptitud konfiguratsioonisünkroonimine](/et/docs/config-storage) salvestab sama faili meeskonna kohta. Väljad, ämbrid ja ohutu muutmine on lehel [Seadistuse struktuur](/et/docs/architecture-config).

## Lisateave

- [Salvestus ja krüptimine](/et/docs/architecture-storage), LUKS-hoidlad, salvestuse taustaprogrammid ja Kubernetese hoidlad
- [Seadistuse struktuur](/et/docs/architecture-config), konfiguratsioonifail ja selle muutmine

## Seotud

- [rdc vs renet](/et/docs/rdc-vs-renet)
- [Serveri viide](/et/docs/server-reference)
- [Turvamudel](/et/docs/security-model)
