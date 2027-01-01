---
title: Konta pārvaldība
description: Organizācijas, dalībnieki, lomas un komandas platformā Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: lv
sourceHash: "150de50f3b9d6cab"
---

# Konta pārvaldība

Līdz ar konta reģistrēšanu automātiski tiek izveidota organizācija. Organizācija ir augstākā līmeņa konteiners ierīcēm, repozitorijiem, abonementiem un cilvēkiem, kas uzaicināti ar tiem strādāt. Katram kontam ir tieši viena organizācija, un tai pieder visas komandas un resursi. Plāni, norēķini un licencēšana ir aprakstīti lapā [Abonements un licencēšana](/lv/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organizācijas

Katrai organizācijai ir unikāls nosaukums (pēc noklusējuma īpašnieka e-pasta adrese), abonements un noklusējuma komanda, kurai katrs dalībnieks pievienojas automātiski. Jauni konti sāk ar bezmaksas plānu. Reģistrējoties izvēlētais datu reģions ir nemaināms, un to rāda reģiona nozīmīte portālā. Skatiet [Datu reģioni](/lv/docs/data-regions).

## Plāna ierobežojumi

Katrs plāns nosaka, cik licenču ir abonementā un kādi ierobežojumi no tā izriet. Viena licence aptver līdz 5 ierīcēm. Par to, kā tiek skaitītas ierīces, skatiet [Ierīces un klasteri](/lv/docs/subscription-licensing-slots).

| Plāns | Licences | Ierīces | Repozitorija izmērs (GB) | Serveru uzstādīšanas mēnesī | Lietotāji | Repozitoriji | CPU vienā ierīcē |
|---|---|---|---|---|---|---|---|
| Bezmaksas licence | 1 | Neierobežots skaits | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | no 1 līdz {{limit:PROFESSIONAL.floatingMax}} | 5 uz licenci | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} par licenci | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | no 1 līdz {{limit:BUSINESS.floatingMax}} | 5 uz licenci | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} par licenci | Bez ierobežojuma | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | no {{limit:ENTERPRISE.floatingMin}} | 5 uz licenci | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} par licenci | Bez ierobežojuma | Bez ierobežojuma | Bez ierobežojuma |

Enterprise repozitorija izmērs un uzstādīšanu skaits mēnesī ir noklusējuma vērtības, ko var palielināt Enterprise cenu piedāvājumā. Cenas ir [cenu lapā](/lv/pricing).

## Dalībnieki un lomas

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Loma | Iespējas |
|---|---|
| Īpašnieks | Pilna kontrole: norēķini, īpašumtiesību nodošana, visi dalībnieki un komandas |
| Administrators | Uzaicināt un noņemt dalībniekus, pārvaldīt komandas, atsaukt API pilnvaras |
| Dalībnieks | Skatīt organizācijas datus, izveidot API pilnvaras, lietot piešķirtās komandas |

Norēķinus pārvalda tikai īpašnieks: sāk plānu, maina norēķinu profilu, pāriet uz augstāku plānu vai atceļ plānu. Atcelts plāns darbojas līdz jau apmaksātā perioda beigām, un pēc tam konts pāriet uz bezmaksas plānu. Skatiet [Atcelšana un atteikšanās no līguma](/lv/docs/subscription-licensing#cancelling-and-withdrawing).

### Uzaicināt dalībnieku

1. Portālā atveriet **Organizācija > Dalībnieki**.
2. Sadaļā **Uzaicināt dalībnieku** ievadiet darba e-pasta adresi.
3. Izvēlieties **Nosūtīt uzaicinājumu**. Uzaicinājums gaida, līdz to pieņem.

Gaidošie uzaicinājumi tiek ieskaitīti plāna lietotāju ierobežojumā. Noņemot dalībnieku, nekavējoties tiek atsauktas viņa API pilnvaras un konfigurāciju krātuves pilnvaras.

## Komandas

Komandas nodala resursus organizācijas iekšienē. Katra organizācija sāk ar noklusējuma komandu.

![Team Structure](/img/account-team-structure.svg)

| Komandas loma | Iespējas |
|---|---|
| Komandas administrators | Pievienot un noņemt komandas dalībniekus |
| Dalībnieks | Lietot komandas resursus |

Organizācijas īpašnieki un administratori var piekļūt jebkurai komandai, arī nebūdami tās dalībnieki.

## Saistītās lapas

- [Konta drošība un API](/lv/docs/account-security)
- [Abonements un licencēšana](/lv/docs/subscription-licensing)
- [Deleģēšanas sertifikāti](/lv/docs/license-chain-delegation)
- [Portāla paziņojumi un e-pasta paziņojumi](/lv/docs/portal-notifications)
