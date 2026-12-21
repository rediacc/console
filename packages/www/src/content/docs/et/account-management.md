---
title: Kontohaldus ülevaade
description: Organisatsioonid, liikmed, rollid ja meeskonnad Rediaccis.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: et
sourceHash: "39ff740996bdce8e"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# Kontohaldus

Konto registreerimine loob automaatselt organisatsiooni. Organisatsioon on masinate, hoidlate, tellimuste ja nendega töötama kutsutud inimeste ülemise taseme konteiner. Ühe konto kohta on täpselt üks organisatsioon ning iga meeskond ja ressurss kuulub sellele. Plaanid, arveldus ja litsentsimine on kirjeldatud lehel [Tellimus ja litsentsid](/et/docs/subscription-licensing).

![Registreerimise voog](/img/account-registration-flow.svg)

## Organisatsioonid

Igal organisatsioonil on unikaalne nimi, mis on vaikimisi omaniku e-post, tellimus ja vaikemeeskond, millega iga liige automaatselt liitub. Uued kontod alustavad 14-päevast prooviperioodi. Registreerimisel valitud andmeregioon on püsiv ning portaali regioonimärk näitab seda. Vaata [Andmeregioonid](/et/docs/data-regions). Edge'i kanalil olevad kontod näevad külgribal Edge'i märki. Vaata [Väljalaskekanalid](/et/docs/release-channels).

## Paketi piirangud

Iga pakett määrab, mitu ujuvlitsentsi tellimus sisaldab ja millised piirangud sellest tulenevad. Üks ujuvlitsents aktiveerib korraga ühe masina. Kuidas masinat loetakse, vaata lehelt [Masinapesad ja klastrid](/et/docs/subscription-licensing-slots).

| Pakett | Ujuvlitsentsid | Masinaid litsentsi kohta | Hoidla suurus (GB) | Seadistusi kuus | Kasutajad | Hoidlad | Protsessoreid masina kohta | Kuuhind litsentsi kohta (USD) |
|---|---|---|---|---|---|---|---|---|
| Tasuta litsents | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Tasuta |
| Tasuta | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Tasuta |
| Professional | 1 kuni {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1 kuni {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Piiranguta | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ja rohkem | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Piiranguta | Piiranguta | Piiranguta | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

Enterprise paketi hoidla suurus ja seadistusi kuus on vaikeväärtused, mida Enterprise pakkumine saab tõsta.

## Liikmed ja rollid

![Rollide hierarhia](/img/account-role-hierarchy.svg)

| Roll | Võimalused |
|---|---|
| Omanik | Täielik kontroll: arveldus, omandi üleandmine, kõik liikmed ja meeskonnad |
| Administraator | Kutsub ja eemaldab liikmeid, haldab meeskondi, tühistab API tokeneid |
| Liige | Vaatab organisatsiooni andmeid, loob API tokeneid, kasutab määratud meeskondi |

Arvet haldab ainult omanik: plaani alustamine, makseviisi muutmine, uuendamine või tühistamine. Tühistamine viib konto tasuta paketile.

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
