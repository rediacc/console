---
title: Kontohaldus ülevaade
description: Organisatsioonid, liikmed, rollid ja meeskonnad Rediaccis.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: et
sourceHash: "19c305452e698e2c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Kontohaldus

Konto registreerimine loob automaatselt organisatsiooni. Organisatsioon on masinate, hoidlate, tellimuste ja nendega töötama kutsutud inimeste ülemise taseme konteiner. Ühe konto kohta on täpselt üks organisatsioon ning iga meeskond ja ressurss kuulub sellele. Plaanid, arveldus ja litsentsimine on kirjeldatud lehel [Tellimus ja litsentsid](/et/docs/subscription-licensing).

![Registreerimise voog](/img/account-registration-flow.svg)

## Organisatsioonid

Igal organisatsioonil on unikaalne nimi, mis on vaikimisi omaniku e-post, tellimus ja vaikemeeskond, millega iga liige automaatselt liitub. Uued kontod alustavad 14-päevast prooviperioodi. Registreerimisel valitud andmeregioon on püsiv ning portaali regioonimärk näitab seda. Vaata [Andmeregioonid](/et/docs/data-regions). Edge'i kanalil olevad kontod näevad külgribal Edge'i märki. Vaata [Väljalaskekanalid](/et/docs/release-channels).

## Liikmed ja rollid

![Rollide hierarhia](/img/account-role-hierarchy.svg)

| Roll | Võimalused |
|---|---|
| Omanik | Täielik kontroll: arveldus, omandi üleandmine, kõik liikmed ja meeskonnad |
| Administraator | Kutsub ja eemaldab liikmeid, haldab meeskondi, tühistab API tokeneid |
| Liige | Vaatab organisatsiooni andmeid, loob API tokeneid, kasutab määratud meeskondi |

Arvet haldab ainult omanik: plaani alustamine, makseviisi muutmine, uuendamine või tühistamine. Tühistamine viib konto tasuta Community plaanile.

### Liikme kutsumine

1. Ava portaalis **Organization > Members**.
2. Vali **Invite** ja sisesta töö e-post.
3. Saada kutse. See jääb ootele, kuni see vastu võetakse.

Ootel kutsed loetakse plaani kasutajapiiri sisse. Liikme eemaldamine tühistab kohe tema API tokenid ja konfiguratsioonisalve tokenid.

## Meeskonnad

Meeskonnad piiravad ressursse organisatsiooni sees. Iga organisatsioon algab vaikemeeskonnaga.

![Meeskonna struktuur](/img/account-team-structure.svg)

| Meeskonna roll | Võimalused |
|---|---|
| Meeskonna administraator | Lisab ja eemaldab meeskonna liikmeid |
| Liige | Kasutab meeskonna ressursse |

Organisatsiooni omanikud ja administraatorid pääsevad igale meeskonnale ligi, olemata liikmed.

## Seotud

- [Konto turvalisus ja API](/et/docs/account-security)
- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
- [Delegeerimissertifikaadid](/et/docs/license-chain-delegation)
- [Portaali teated ja e-posti teavitused](/et/docs/portal-notifications)
