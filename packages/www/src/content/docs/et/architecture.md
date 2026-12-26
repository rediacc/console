---
title: Arhitektuur
description: "Mida Rediacc igale hoidlale annab: CLI ja serveriagent, eraldatud Dockeri deemon ja krüptimine hoidla kohta ning kus konfiguratsioon asub"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: et
sourceHash: "0044f3aacab2aaa9"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Arhitektuur

Rediaccil on kaks osa, mis räägivad SSH kaudu: CLI `rdc` operaatori töökohas ja Rediacci agent igas serveris. See leht katab, kuidas nad tööd jagavad, millise eraldatuse iga hoidla saab ja kus konfiguratsioon asub.

## Täielik virn

Liiklus liigub internetist läbi pöördproksi serveris olevatesse hoidlatesse. Iga hoidla on omaette eraldatud üksus:

- **Oma Dockeri deemon.** Konteinerid, kujutised, võrgud ja köited kuuluvad ühele hoidlale.
- **Oma privaatne võrguvahemik.** Iga teenus saab oma aadressi ja erinevate hoidlate konteinerid ei jõua üksteiseni.
- **Oma krüptimisvõti.** Hoidla on puhkeolekus krüptitud ja võtit hoitakse kliendi konfiguratsioonis.

Pöördproksi (Traefik) avastab töötavad konteinerid kõigis hoidlates ja suunab avaliku liikluse nendeni ilma käsitsi proksi seadistuseta. Vaata [Võrgundus](/et/docs/networking).

## Kaks tööriista

- **rdc** töötab macOS-is, Linuxis või Windowsis. See loeb kohalikku konfiguratsiooni, ühendub serveritega SSH kaudu ja juhib Rediacci agenti.
- **Rediacci agent** töötab serveris juurõigustega. See haldab krüptitud hoidlaid, nende Dockeri deemoneid, teenuste orkestreerimist ja pöördproksit. `rdc` paigaldab selle ja hoiab seda ajakohasena.

Iga `rdc` käsk teeb oma töö SSH kaudu, seega pole vaja käsitsi SSH-ga sisse logida. Kahe osa rusikareegli kohta vaata [CLI ja serveriagent](/et/docs/cli-and-server-agent). Kohaliku testklastri kohta vaata [Eksperimentaalsed VM-id](/et/docs/experimental-vms).

## Kasutaja rediacc

`rdc machine setup` loob süsteemikasutaja `rediacc`, mis omab hoidla faile ja käivitab Rediaccfile'i funktsioone. Keegi ei logi selle all sisse. `rdc` ühendub seadistatud SSH-kasutajana (näiteks `deploy`) ja hoidlatöö käib kasutajana `rediacc`.

1. SSH-kasutaja vajab `sudo` õigusi.
2. Kõik hoidla andmed kuuluvad kasutajale `rediacc`, olenemata sellest, milline SSH-kasutaja neid haldab.
3. Rediaccfile'i `up()` ja `down()` töötavad kasutajana `rediacc`.

## Dockeri eraldatus

Kui hoidla käivitub, saab see endale pühendatud Dockeri deemoni:

- Erinevate hoidlate konteinerid ei näe üksteist.
- Igal hoidlal on oma tõmmisevahemälu, võrgud ja köited.
- Hosti enda Dockeri deemon, kui see on olemas, jääb eraldi.

Rediaccfile'i funktsioonid ja hoidla kestad jõuavad automaatselt õige deemonini, `DOCKER_HOST` on juba seatud. Deemoni andmed asuvad krüptitud hoidla sees, seega on need hostist ja teistest hoidlatest eraldatud.

AI agent, mis siseneb hoidlasse käsuga `rdc term connect <repo>`, saab sama eraldatuse: privilegeerimata `rediacc` seanss, mis on piiratud selle hoidla ja selle ühe deemoniga. Hargnemise-esimene töövoog annab igale ülesandele oma hargnemise, nii et agent ei puuduta kunagi grand (tootmis)hoidlat. Vaata [AI agendi ohutus ja turvamehhanismid](/et/docs/ai-agents-safety).

## Konfiguratsiooni struktuur

Kogu CLI olek on üks JSON-fail kaustas `~/.config/rediacc/`, näiteks `rediacc.json`. Vaikekonfiguratsioon luuakse esmakasutusel ja `rdc config init <name>` loob nimega. Otsene SSH ei vaja välist teenust. Valikuline [krüptitud konfiguratsioonisünkroonimine](/et/docs/config-storage) salvestab sama faili meeskonna kohta. Selle jaotised ja ohutu muutmine on lehel [Seadistuse struktuur](/et/docs/architecture-config).

## Lisateave

- [Salvestus ja krüptimine](/et/docs/architecture-storage), krüptitud hoidlad, salvestuse taustaprogrammid ja Kubernetese hoidlad
- [Seadistuse struktuur](/et/docs/architecture-config), konfiguratsioonifail ja selle muutmine

## Seotud

- [CLI ja serveriagent](/et/docs/cli-and-server-agent)
- [Serveri viide](/et/docs/server-reference)
- [Turvamudel](/et/docs/security-model)
