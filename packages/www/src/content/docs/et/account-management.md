---
title: Kontohaldus ülevaade
description: Organisatsioonid, liikmed, rollid ja meeskonnad Rediaccis.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: et
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Kontohaldus

Konto registreerimine loob automaatselt organisatsiooni. Organisatsioon on masinate, hoidlate, tellimuste ja nendega töötama kutsutud inimeste ülemise taseme konteiner. Ühe konto kohta on täpselt üks organisatsioon ning iga meeskond ja ressurss kuulub sellele. Paketid, arveldus ja litsentsimine on kirjeldatud lehel [Tellimus ja litsentsid](/et/docs/subscription-licensing).

![Registreerimise voog](/img/account-registration-flow.svg)

## Organisatsioonid

Igal organisatsioonil on unikaalne nimi, mis on vaikimisi omaniku e-post, tellimus ja vaikemeeskond, millega iga liige automaatselt liitub. Uued kontod alustavad tasuta paketil. Registreerimisel valitud andmeregioon on püsiv ning portaali regioonimärk näitab seda. Vaata [Andmeregioonid](/et/docs/data-regions).

## Paketi piirangud

Iga pakett määrab, mitu litsentsi tellimus sisaldab ja millised piirangud sellest tulenevad. Üks litsents katab kuni 5 masinat. Kuidas masinat loetakse, vaata lehelt [Masinad ja klastrid](/et/docs/subscription-licensing-slots).

| Pakett | Litsentsid | Masinad | Hoidla suurus (GB) | Seadistusi kuus | Kasutajad | Hoidlad | Protsessoreid masina kohta |
|---|---|---|---|---|---|---|---|
| Tasuta litsents | 1 | Piiramata arv | 3 | 0 | 1 | 1 | 16 |
| Tasuta | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 kuni {{limit:PROFESSIONAL.floatingMax}} | 5 litsentsi kohta | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} litsentsi kohta | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 kuni {{limit:BUSINESS.floatingMax}} | 5 litsentsi kohta | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} litsentsi kohta | Piiranguta | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ja rohkem | 5 litsentsi kohta | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} litsentsi kohta | Piiranguta | Piiranguta | Piiranguta |

Enterprise paketi hoidla suurus ja seadistusi kuus on vaikeväärtused, mida Enterprise pakkumine saab tõsta.

## Liikmed ja rollid

![Rollide hierarhia](/img/account-role-hierarchy.svg)

| Roll | Võimalused |
|---|---|
| Omanik | Täielik kontroll: arveldus, omandi üleandmine, kõik liikmed ja meeskonnad |
| Administraator | Kutsub ja eemaldab liikmeid, haldab meeskondi, tühistab API tokeneid |
| Liige | Vaatab organisatsiooni andmeid, loob API tokeneid, kasutab määratud meeskondi |

Arvet haldab ainult omanik: paketi alustamine, arveldusprofiili muutmine, uuendamine või tühistamine. Üles öeldud pakett kehtib juba tasutud perioodi lõpuni ja seejärel läheb konto tasuta paketile. Vaata [Ülesütlemine ja taganemine](/et/docs/subscription-licensing#cancelling-and-withdrawing).

### Liikme kutsumine

1. Ava portaalis **Organization > Members**.
2. Sisesta töö e-post jaotises **Kutsu liige**.
3. Vali **Saada kutse**. Kutse jääb ootele, kuni see vastu võetakse.

Ootel kutsed loetakse paketi kasutajapiiri sisse. Liikme eemaldamine tühistab kohe tema API tokenid ja konfiguratsioonisalve tokenid.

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
