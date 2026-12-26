---
title: "Správa účtu"
description: "Organizace, členové, role a týmy v Rediacc."
category: Guides
tags:
  - account
subcategory: account
order: 12
language: cs
sourceHash: "150de50f3b9d6cab"
---

# Správa účtu

Registrací účtu se automaticky vytvoří organizace. Organizace je nejvyšší úroveň, pod kterou patří stroje, repozitáře, předplatné a lidé pozvaní ke spolupráci. Na jeden účet připadá právě jedna organizace a patří do ní každý tým i každý zdroj. Tarify, fakturaci a licencování popisuje stránka [Předplatné a licencování](/cs/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organizace

Každá organizace má jedinečný název, ve výchozím stavu e-mail vlastníka, dále předplatné a výchozí tým, do kterého každý člen vstupuje automaticky. Nové účty začínají na tarifu Free. Datový region zvolený při registraci je trvalý a zobrazuje ho štítek regionu v portálu. Viz [Datové regiony](/cs/docs/data-regions).

## Limity tarifu

Každý tarif určuje, kolik licencí předplatné obsahuje a jaké limity z toho plynou. Jedna licence pokrývá až 5 strojů. Jak se stroje počítají, popisuje stránka [Stroje a clustery](/cs/docs/subscription-licensing-slots).

| Tarif | Licence | Stroje | Velikost repozitáře (GB) | Zřízení serverů za měsíc | Uživatelé | Repozitáře | CPU na stroj |
|---|---|---|---|---|---|---|---|
| Licence Free | 1 | Libovolný počet | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 až {{limit:PROFESSIONAL.floatingMax}} | 5 na licenci | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} na licenci | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 až {{limit:BUSINESS.floatingMax}} | 5 na licenci | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} na licenci | Bez limitu | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} a více | 5 na licenci | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} na licenci | Bez limitu | Bez limitu | Bez limitu |

U tarifu Enterprise jsou velikost repozitáře a počet zřízení serverů za měsíc výchozí hodnoty, které může cenová nabídka Enterprise zvýšit. Ceny najdete na stránce [Ceník](/cs/pricing).

## Členové a role

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Role | Oprávnění |
|---|---|
| Vlastník | Plná kontrola: fakturace, převod vlastnictví, všichni členové a týmy |
| Správce | Zvát a odebírat členy, spravovat týmy, odvolávat API tokeny |
| Člen | Zobrazit data organizace, vytvářet API tokeny, používat přiřazené týmy |

Fakturaci spravuje jen vlastník: aktivuje tarif, mění fakturační profil, přechází na vyšší tarif nebo tarif vypovídá. Vypovězený tarif běží do konce už zaplaceného období a poté účet přejde na tarif Free. Viz [Výpověď a odstoupení](/cs/docs/subscription-licensing#cancelling-and-withdrawing).

### Pozvání člena

1. V portálu otevřete **Organizace > Členové**.
2. V části **Pozvat člena** zadejte pracovní e-mail.
3. Zvolte **Pozvat**. Dokud pozvánka není přijata, má stav čekající.

Čekající pozvánky se započítávají do limitu uživatelů tarifu. Odebráním člena se okamžitě odvolají jeho API tokeny i tokeny úložiště konfigurací.

## Týmy

Týmy vymezují zdroje v rámci organizace. Každá organizace začíná s výchozím týmem.

![Team Structure](/img/account-team-structure.svg)

| Role v týmu | Oprávnění |
|---|---|
| Správce týmu | Přidávat a odebírat členy týmu |
| Člen | Používat zdroje týmu |

Vlastníci a správci organizace mají přístup ke každému týmu, i když v něm nejsou členy.

## Související

- [Zabezpečení účtu a API](/cs/docs/account-security)
- [Předplatné a licencování](/cs/docs/subscription-licensing)
- [Delegační certifikáty](/cs/docs/license-chain-delegation)
- [Oznámení v portálu a e-mailová upozornění](/cs/docs/portal-notifications)
