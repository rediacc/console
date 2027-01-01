---
title: "Abonnement og licenser"
description: "Hvordan planer, maskiner og repository-licenser hænger sammen, og hvordan du kontrollerer og opdaterer licenser fra CLI'en."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: da
sourceHash: "bbce4734116655b2"
---

# Abonnement og licenser

Licenserne afgør, hvor mange maskiner et abonnement dækker, og om et repository må oprettes, ændres i størrelse eller sikkerhedskopieres. Tre dele arbejder sammen. Kontoserveren signerer licenser og holder styr på forbruget. `rdc` på arbejdsstationen anmoder om licenser og installerer dem på maskinerne via SSH. Rediacc-agenten på hver maskine validerer den installerede licens lokalt uden at kalde kontoserveren.

## To slags grænser

- **Licenser** dækker maskiner: Hver licens dækker op til 5 maskiner på samme tid. En ny maskine er gratis de første 7 dage. Se [Maskiner og klynger](/da/docs/subscription-licensing-slots).
- **Repository-licenser** er signerede filer, der giver ret til ét repository på én maskine. De indeholder planens grænser og et udløb. Se [Hvad hver handling kræver](/da/docs/subscription-licensing-operations).

Planernes grænser kommer fra én tabel i den fælles pakke, og en test sikrer, at felterne for licenser og teams på [prissiden](/da/pricing) stemmer med den samme tabel. Enterprise sælges af en certificeret partner i kundens land eller direkte af Rediacc.

| Plan | Licenser | Maskiner | Repository-størrelse (GB) | Setups pr. måned | Brugere | Repositories | CPU'er pr. maskine |
|---|---|---|---|---|---|---|---|
| Gratis licens | 1 | Et vilkårligt antal | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 til {{limit:PROFESSIONAL.floatingMax}} | 5 pr. licens | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} pr. licens | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 til {{limit:BUSINESS.floatingMax}} | 5 pr. licens | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} pr. licens | Ingen grænse | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} og opefter | 5 pr. licens | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} pr. licens | Ingen grænse | Ingen grænse | Ingen grænse |

Repository-størrelsen og antallet af setups pr. måned for Enterprise er standardværdier, som et Enterprise-tilbud kan hæve. Priserne står på [prissiden](/da/pricing).

## Sådan licenseres en repository-kommando

1. Log ind med `rdc auth login`.
2. Kør en repository-kommando, for eksempel `rdc repo create` eller `rdc repo up`.
3. Mangler den nødvendige licens, eller er den udløbet, anmoder `rdc` kontoserveren om en ny.
4. `rdc` skriver den signerede licens til maskinen, som validerer den lokalt, før handlingen fortsætter.

Hvis den første licenserede handling ikke finder nogen licens, starter den en godkendelse i browseren fra en interaktiv terminal: CLI'en udskriver en URL, forsøger at åbne browseren og prøver én gang til efter godkendelsen. Ikke-interaktive miljøer venter aldrig på en browser. De skal i stedet bruge et token med begrænsede rettigheder:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Du kan også sætte `REDIACC_TOKEN` og `REDIACC_ACCOUNT_SERVER` i miljøet. Begræns tokenets rettigheder til de handlinger, automatiseringen har brug for. Se [CLI'en og serveragenten](/da/docs/cli-and-server-agent) om fordelingen mellem arbejdsstation og server.

<a id="license-check"></a>

## Hvad licenskontrollen sender

`rdc` anmoder kontoserveren om en licens, når en app oprettes, kopieres, flyttes eller gendannes. Maskinen fornyer den selv, cirka hver 30. dag, eller cirka hver 4. dag for en kopi. Licensen uden konto fornys hver 48. time. Apps, der kører, har aldrig brug for denne kontakt.

| Sendes | Formål | Opbevares |
|---|---|---|
| En maskinkode: en hash af hardware-id'et, system-id'et og netværkskortenes adresser | At knytte licensen til maskinen og tælle maskiner | 13 måneder efter sidste brug |
| Antallet af CPU'er | At kontrollere planens maskinstørrelse | 400 dage |
| Id'erne på appen og dens original, om det er en original eller en kopi, og den størrelse, der er anmodet om | At udstede den rigtige licens | I licenshistorikken 13 måneder efter appens seneste licens, eller lige så længe som historikken, hvis der ikke er registreret en organisation for appen. Resten 400 dage |
| Appens id, gemt sammen med den organisation, den tilhører | At kunne gendanne kundens egne data når som helst og beskytte mod misbrug | Så længe kontoen findes, derefter en checksum af id'et uden kontoen i 24 måneder. Med en gratis licens har id'et ingen slutdato: én sådan licens pr. app |
| Id'et på lageret | At knytte licensen til det | 400 dage |
| For apps, der ikke er én krypteret disk, for eksempel Kubernetes: lagerets type, størrelse, ændringstidspunkt og adgangsrettigheder. Ellers id'et på den krypterede disk | At opdage en licens, der bruges et andet sted | Opbevares ikke |
| Den konto, der er logget ind | At vide, hvem der har spurgt | 400 dage |
| Om arbejdet er nyt eller en gendannelse, og af hvilken app | En gendannelse venter aldrig | Opbevares ikke |
| Om `rdc` kører for en AI-agent | Maskinen registreres som agentens | Lige så længe som maskinen |
| Ved en fornyelse den nuværende licens eller dens datoer | At dokumentere fornyelsen og springe det over, der ikke er aktuelt | Opbevares ikke |
| Versionen af `rdc` | At afvise versioner, der er for gamle | Opbevares ikke. Med en gratis licens i 3 år sammen med accepten |
| Kun for en gratis licens: accepten af vilkårene og erklæringen om de lukkede lande | Dokumentation | Accepten i 3 år, erklæringen i 5 år fra udgangen af det år, den blev afgivet |

IP-adressen gemmes ikke sammen med en licens. For en gratis licens opbevares en nøglebaseret hash af den i 72 timer. Adressens land afgør, om en ny licens er mulig dér. Vi opbevarer landet lige så længe som erklæringen. Se [Lukkede lande](/da/docs/installation#closed-countries).

En licensanmodning indeholder ikke navnene på maskiner og apps eller indholdet af filer. Separat skriver `rdc` organisationens [aktivitetslog](/da/docs/account-security-activity): navnene på maskinen og appen, kommandoen, dens resultat og en fejltekst, som opbevares i tre måneder. Med [en selvhostet kontoserver](/da/docs/on-premise) kommunikerer maskinerne kun med den server.

## Sådan starter, fornys og slutter betalte planer

Betalte planer starter med det samme og faktureres. Betalingsfristen er 14 dage, og en konto, hvis faktura stadig er ubetalt cirka 7 dage derefter, går tilbage til den plan, der allerede var betalt, eller ellers til en gratis plan. Den første licens til en virksomhed, som bestiller et år i kontoportalen og aldrig har betalt en faktura til os, starter med en tidligere slutdato, som bestillingssiden oplyser. Med betalingen får den den fulde periode fra den første dag. En betalt plan har ingen prøveperiode. En certificeret Rediacc-partner kan udstede en testlicens til en kunde, der seriøst overvejer Enterprise: op til 30 dage på op til 10 maskiner, én gang pr. kunde.

En månedsplan fornyes med en faktura. Fakturaen for den næste måned kommer 14 dage før, den betalte måned slutter, og forfalder på månedens sidste dag. Ejere og administratorer får påmindelser på e-mail. Fra forfaldsdatoen viser portalen dem også, hvad der stadig udestår, bankoplysningerne og den dag, hvor planen ville blive ændret.

En virksomheds årsplan fornyes også med en faktura. En e-mail 60 dage før oplyser prisen for det næste år. Fakturaen kommer 30 dage før, det betalte år slutter, og forfalder på årets sidste dag. En privatpersons årsplan slutter, når året er gået: der kommer en e-mail cirka en måned før, og den samme plan kan fra da af bestilles igen, uden at betalte dage går tabt.

Når Servicevilkårene ændres, bliver en betalt plan ved med at køre på den version, der blev accepteret, indtil den betalte periode slutter. Den næste periode faktureres, når en ejer eller administrator har accepteret den nye version.

Free-planen (en registreret konto uden betaling) er udgangspunktet for alle nye konti, og den er der altid. En konto vender tilbage til den, når et betalt abonnement ophører fordi det er opsagt, eller en faktura ikke er betalt. Kørende repositories bliver ved med at virke, når et abonnement ophører. Se [Hvad hver handling kræver](/da/docs/subscription-licensing-operations) om, hvad der stopper og hvornår.

Kanalerne Edge og Stable har den samme konto, de samme planer og de samme grænser. Se [Udgivelseskanaler](/da/docs/release-channels).

## Bestillinger, priser og moms

Bestillingssiden spørger, hvem der bestiller: en virksomhed, en offentlig myndighed eller anden organisation, eller en privatperson. Over bestillingsknappen viser den planen, antallet af licenser, faktureringsperioden, prisen, momsen, og hvornår planen fornyes eller slutter. Faktureringslandet afgør valutaen: euro i Den Europæiske Union, Island, Liechtenstein, Norge, Schweiz, Storbritannien, Andorra, Monaco, San Marino og Vatikanet, amerikanske dollar alle andre steder. Har et land mere end én valuta, kan du vælge på bestillingssiden og i menuen **Placering og sprog**. Prisen kommer så fra prislisten for den valuta og momsen fra faktureringslandet. En betalt periode beholder sin valuta. Fakturaer betales med bankoverførsel.

| Hvem bestiller | Viste pris | Moms på fakturaen |
|---|---|---|
| Virksomhed i et andet EU-land, momsnummer bekræftet | Uden moms | Ingen, virksomheden angiver den selv (omvendt betalingspligt) |
| Virksomhed uden for EU | Uden moms | Ingen, medmindre lovgivningen i landet eller delstaten kræver en afgift dér; vises før bestillingen |
| Enhver anden virksomhed | Uden moms | Lægges til og vises før bestillingen |
| Privatperson i EU | Samlet pris med moms | Er inkluderet og vises på fakturaen |
| Privatperson uden for EU | Samlet pris | Landets egen afgift, hvis der skal betales en, og den vises på fakturaen |

Privatkunder kan bestille Professional og Business pr. måned eller pr. år. Siden [Hvor Rediacc er tilgængelig](/da/availability) viser for hvert land, hvad virksomheder og privatkunder kan bestille, og hvorfor noget endnu ikke er muligt. Enterprise, tilbud, AI-kreditter, vedligeholdelsesregler (Maintenance Policies) og betalte tjenester er kun for virksomheder og andre organisationer. [Prissiden](/da/pricing) viser den samlede pris for hvert EU-land under **Privat (med moms)**. Priserne for virksomheder på den side er uden moms.

Flere licenser eller et skift fra Professional til Business træder i kraft med det samme. Kun forskellen for de resterende dage i den betalte periode faktureres, og periodens slutdato bliver den samme. Forbliver den faktura ubetalt, er det kun ændringen, der rulles tilbage, og den betalte plan fortsætter. Et skift fra månedlig til årlig fakturering starter en ny periode, og de ubrugte dage af den betalte måned trækkes fra den nye faktura. Færre licenser er muligt fra næste periode via support.

## Opsigelse og fortrydelse

En betalt plan kan opsiges når som helst. Den løber til udgangen af den periode, der allerede er betalt, og der skrives ingen flere fakturaer. Der er tre måder:

1. Ejeren opsiger på abonnementssiden i portalen (**/account/subscription**). Indtil den sidste dag kan opsigelsen trækkes tilbage dér.
2. Siden [Opsig aftaler her](/da/cancel-contract) virker uden login. Alle sider på webstedet har et link til den nederst.
3. En e-mail til [contact@rediacc.com](mailto:contact@rediacc.com).

Portalen og siden bekræfter straks modtagelsen på e-mail med dato og klokkeslæt. Efter en erklæring på siden får ejeren af kontoen også en e-mail med en knap, der gennemfører den. Bruges knappen ikke, gennemfører en medarbejder erklæringen, og den gælder fra det tidspunkt, hvor den kom frem.

En privatperson kan også gøre fortrydelsesretten gældende for en bestilling inden for 14 dage, uden begrundelse, i portalen eller på siden [Fortryd aftale](/da/withdraw-contract). Betalte penge kommer tilbage med bankoverførsel inden for 14 dage. Der opkræves kun for brugsdage, hvis kunden ved bestillingen har bedt om, at planen starter før udløbet af de 14 dage. Kontoen har derefter den plan, den havde før bestillingen. Efter en fortrydelse starter den samme persons næste plan, når betalingen for den er modtaget.

## Kontrollér og opdater licenser

Vis abonnementets status eller status for én maskine:

```bash
rdc plan status
rdc plan status -m <machine>
```

Opdater ét repositorys licens på en maskine:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Referencen i `--repo` skal kunne findes i den lokale `rdc`-konfiguration. Et repository, der findes på maskinen, men mangler i konfigurationen, rapporteres som en fejl. Vil du se detaljer om den installerede licens, herunder status for fornyelse, så kør `rdc machine status <machine> --licenses`.

## Testlicenser

Fanen Testlicenser i kontoindstillingerne (**/account/eval-licenses**) viser testlicenser, der er udstedt til organisationen, normalt af en Rediacc-partner, der gennemfører et proof of concept. Hver række viser udgave, udstedelsesdato, udløb med resterende dage og status. **Download** gemmer licensfilen for en aktiv testlicens og er slået fra efter udløbet. Efter udløbet virker licensen ikke længere. Advarsler på e-mail følger indstillingen for udløb af testlicenser i [Meddelelser i portalen og notifikationer på e-mail](/da/docs/portal-notifications).

## Henvis og tjen

Når programmet er åbent, finder erhvervskunder **/account/refer** i portalen. Siden indeholder et personligt link og en kort tekst til at dele. Den nævner belønningen, som er penge trukket fra en faktura eller flere repositories, og vennen kan også få en belønning. Reglerne siger, hvornår belønningen kommer, og om der er en grænse. Der gives ingen belønning for kundens egne konti eller virksomhed eller for en ven, som en Rediacc-partner har introduceret. En ny ven kan blive kontrolleret af en medarbejder først.

Penge trukket fra en faktura virker på to måder. For vennen er det en rabat, som sænker prisen før moms. For kunden, der delte linket, er det en belønning: momsen beregnes af den fulde pris, og belønningen trækkes fra det samlede beløb. Fakturaen viser den under det samlede beløb. Belønningen er et beløb i amerikanske dollar. En faktura i euro viser den samme værdi i euro til kursen i europrislisten. Er fakturaen mindre, bortfalder resten.

En kunde, der har hørt om Rediacc fra en partner, kan indtaste partnerkoden på abonnementssiden. Perioden, der vises dér, regnes fra virksomhedens første tilmelding, ikke fra hver kontos. Det er ikke en rabatkode.

## Relateret

- [Maskiner og klynger](/da/docs/subscription-licensing-slots)
- [Hvad hver handling kræver](/da/docs/subscription-licensing-operations)
- [Fornyelse af licenser på maskiner](/da/docs/subscription-licensing-renewal)
- [Licenskæde og delegering](/da/docs/license-chain)
- [On-premise-installation](/da/docs/on-premise)
