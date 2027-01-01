---
title: "Licenciranje na lastni infrastrukturi"
description: "Kako se strežnik na lastni infrastrukturi licencira s potrdilom o prenosu pooblastil ter kako ga uporabiti, podaljšati in odpraviti težave."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: sl
sourceHash: "1b2e28f4417b433d"
---

# Licenciranje na lastni infrastrukturi

Strežnik na lastni infrastrukturi izdaja licence lokalno na podlagi potrdila o prenosu pooblastil, ki ga podpiše nadrejeni strežnik. Potrdilo pooblasti lastni podpisni ključ strežnika in ga omeji na meje paketa naročnine. Kriptografsko zasnovo opisuje [Veriga licenc in prenos pooblastil](/sl/docs/license-chain). Ta stran pokriva upravljanje.

## Ena naročnina, ena namestitev

Naročnina ima največ eno aktivno potrdilo o prenosu pooblastil. Vsaka namestitev uveljavlja svoje omejitve glede na lastno lokalno evidenco, zato bi drugo potrdilo pomnožilo kvoto brez možnosti uskladitve. Ločena okolja, kot so testno okolje, okolje za obnovitev po katastrofi ali druga regija, potrebujejo vsako svojo naročnino. Ustvarjanje drugega aktivnega potrdila je zavrnjeno. Sporočilo navede obstoječe potrdilo in ponudi izbiro: podaljšanje (ohrani verigo) ali preklic in ponovno ustvarjanje (verigo ponastavi).

## Kako potrdilo pride na strežnik

Namestitev ustvari podpisne ključe na stroju, prijavljeni uporabniški račun pa izda potrdilo prav za ta ključ. Namestitev potrebuje prijavo, ki sme izdajati potrdila o prenosu pooblastil. Starejši prijavi ali članu brez tega obsega se sporoči, naj znova zažene `rdc auth login` kot lastnik ali skrbnik z vklopljenim 2FA. Potrdila lahko ustvarite tudi v portalu pod **Potrdila**. Za stroje brez poti do strežnika uporabniških računov glejte [Lastna infrastruktura brez povezave in CLI](/sl/docs/on-premise-offline).

## Zamenjava ali podaljšanje potrdila

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Ukaz potrdilo preda delujočemu strežniku, ta pa ga preveri in odgovori. Strežnik z odhodno povezavo HTTPS do strežnika uporabniških računov potrdilo pred potekom samodejno podaljša z žetonom samo za podaljšanje, ustvarjenim med namestitvijo. Po neuspelem podaljšanju trenutno potrdilo ostane do poteka, poskus pa se pozneje ponovi.

## Ko je potrdilo zavrnjeno

Strežnik ob zagonu zavrne potrdilo, ki je napačno oblikovano, izdano za drug ključ ali ga ni podpisal Rediacc. Nato ga odloži, teče naprej in ne podpisuje licenc: na zahtevo za licenco odgovori s 503 `DELEGATION_CERT_REFUSED`, `rdc server status` pa prikaže `cert REFUSED (reason)`. Stanje prikaže tudi brezplačno raven, a v tem stanju lahko strežnik zahteve za brezplačne licence samo posreduje Rediacc, za kar potrebuje internetno povezavo. Za popravilo zaženite `rdc server cert apply` z veljavnim potrdilom.

Poteklo potrdilo ostane naloženo, a strežnik z njim ne podpisuje licenc. Na zahtevo za licenco odgovori s 503 `DELEGATION_CERT_EXPIRED`. Stroji zavrnejo tudi licence, prej izdane pod istim potrdilom. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` in načrtovane varnostne kopije se ustavijo, dokler ne uporabite veljavnega potrdila in se licence ne podaljšajo. `repo up`, `repo exec`, `repo down` in samodejni zagon po ponovnem zagonu še vedno delujejo, delujoče storitve pa tečejo naprej.

| Razlog | Vzrok |
|---|---|
| `malformed` | Datoteka ni veljavno potrdilo |
| `bad-signature` | Ni podpisano z nastavljenim nadrejenim ključem |
| `wrong-key` | Izdano za drug ključ, kot ga ima ta strežnik |
| `expired` | Veljavnost je že potekla |
| `not-newer` | Ni novejše od veljavnega potrdila |
| `other-subscription` | Pripada drugi naročnini |
| `chain-ahead`, `chain-fork` | Se ne ujema z lokalno evidenco izdaj na strežniku |
| `no-upstream-key` | Strežnik nima nadrejenega ključa za preverjanje |

## Varnostne lastnosti

Model prenosa pooblastil varuje pred ponarejenimi licencami (strežnik podpisuje samo v mejah paketa), deljenjem potrdila med namestitvami (podaljšano potrdilo ustreza samo verigi strežnika, ki ga je zahteval), obidom kvote z več namestitvami (eno potrdilo na naročnino) in povrnitvijo verige v preteklost. Žeton za podaljšanje dovoljuje samo podaljšanje.

Ne varuje, če uide zasebni ključ strežnika na lastni infrastrukturi, s katerim je mogoče podpisovati licence do poteka potrdila. Potrdilo prekličite, izdajte novo za nov ključ in licence, podpisane s starim ključem, obravnavajte kot sumljive. Koren zaupanja je nadrejeni glavni ključ.

## Povezane strani

- [Namestitev na lastni infrastrukturi](/sl/docs/on-premise)
- [Lastna infrastruktura brez povezave in CLI](/sl/docs/on-premise-offline)
- [Veriga licenc in prenos pooblastil](/sl/docs/license-chain)
- [Naročnina in licenciranje](/sl/docs/subscription-licensing)
