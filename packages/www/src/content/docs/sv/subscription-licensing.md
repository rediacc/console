---
title: "Abonnemang och licensiering"
description: "Hur planer, maskiner och repositorylicenser hänger ihop och hur du kontrollerar och uppdaterar licensieringen från CLI:t."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: sv
sourceHash: "bbce4734116655b2"
---

# Abonnemang och licensiering

Licensieringen avgör hur många maskiner ett abonnemang täcker och om ett repository får skapas, ändras i storlek eller säkerhetskopieras. Tre delar samverkar. Kontoservern signerar licenser och följer användningen. `rdc` på arbetsstationen begär licenser och installerar dem på maskinerna via SSH. Rediacc-agenten på varje maskin kontrollerar den installerade licensen lokalt, utan att anropa kontoservern.

## Två sorters gränser

- **Licenser** täcker maskiner: varje licens täcker upp till 5 maskiner samtidigt. En ny maskin är gratis de första 7 dagarna. Se [Maskiner och kluster](/sv/docs/subscription-licensing-slots).
- **Repositorylicenser** är signerade filer som auktoriserar ett repository på en maskin. De innehåller planens gränser och ett utgångsdatum. Se [Vad varje åtgärd kräver](/sv/docs/subscription-licensing-operations).

Planernas gränser kommer från en enda tabell i det delade paketet, och ett test kontrollerar att uppgifterna om licenser och team på [prissidan](/sv/pricing) stämmer med samma tabell. Enterprise säljs av en certifierad partner i kundens land eller direkt av Rediacc.

| Plan | Licenser | Maskiner | Repositorystorlek (GB) | Serveruppsättningar per månad | Användare | Repositoryn | CPU:er per maskin |
|---|---|---|---|---|---|---|---|
| Gratislicens | 1 | Valfritt antal | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 till {{limit:PROFESSIONAL.floatingMax}} | 5 per licens | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} per licens | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 till {{limit:BUSINESS.floatingMax}} | 5 per licens | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} per licens | Ingen gräns | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} och fler | 5 per licens | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} per licens | Ingen gräns | Ingen gräns | Ingen gräns |

Repositorystorleken och serveruppsättningarna per månad för Enterprise är standardvärden som en Enterprise-offert kan höja. Priserna finns på [prissidan](/sv/pricing).

## Så licensieras ett repositorykommando

1. Logga in med `rdc auth login`.
2. Kör ett repositorykommando, till exempel `rdc repo create` eller `rdc repo up`.
3. Om den licens som krävs saknas eller har gått ut begär `rdc` en ny från kontoservern.
4. `rdc` skriver den signerade licensen till maskinen, som kontrollerar den lokalt innan åtgärden fortsätter.

En första licensierad åtgärd som inte hittar någon licens startar en auktorisering när du arbetar i en interaktiv terminal: CLI:t skriver ut en URL, försöker öppna webbläsaren och försöker en gång till efter godkännandet. Icke-interaktiva miljöer väntar aldrig på en webbläsare. De behöver i stället en token med begränsad behörighet:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Det fungerar också att sätta `REDIACC_TOKEN` och `REDIACC_ACCOUNT_SERVER` i miljön. Begränsa tokenen till de åtgärder som automatiseringen behöver. Se [CLI:t och serveragenten](/sv/docs/cli-and-server-agent) om uppdelningen mellan arbetsstation och server.

<a id="license-check"></a>

## Vad licenskontrollen skickar

`rdc` begär en licens av kontoservern när en app skapas, kopieras, flyttas eller återställs. Maskinen förnyar den själv, ungefär var 30:e dag, eller ungefär var 4:e dag för en kopia. Licensen utan konto förnyas var 48:e timme. Appar som körs behöver aldrig den kontakten.

| Skickas | Syfte | Sparas |
|---|---|---|
| En maskinkod: en hash av hårdvaru-ID, system-ID och nätverkskortens adresser | Koppla licensen till maskinen och räkna maskiner | 13 månader efter senaste användningen |
| Antalet CPU:er | Kontrollera planens maskinstorlek | 400 dagar |
| ID för appen och dess original, om den är ett original eller en kopia, och den begärda storleken | Utfärda rätt licens | I licenshistoriken i 13 månader efter appens senaste licens, eller lika länge som historiken om ingen organisation är registrerad för appen. Resten i 400 dagar |
| Appens ID, sparat tillsammans med organisationen den tillhör | Återställa kundens egna data när som helst och skydda mot missbruk | Så länge kontot finns, därefter en kontrollsumma av ID:t utan kontot i 24 månader. Med en gratislicens har ID:t inget slutdatum: en sådan licens per app |
| Lagringens ID | Koppla licensen till den | 400 dagar |
| För appar som inte är en enda krypterad disk, till exempel Kubernetes: lagringens typ, storlek, ändringstid och åtkomsträttigheter. Annars den krypterade diskens ID | Upptäcka en licens som används någon annanstans | Sparas inte |
| Det inloggade kontot | Veta vem som frågade | 400 dagar |
| Om arbetet är nytt eller en återställning, och av vilken app | En återställning får aldrig vänta | Sparas inte |
| Om `rdc` körs åt en AI-agent | Maskinen registreras som agentens | Lika länge som maskinen |
| Vid en förnyelse, den nuvarande licensen eller dess datum | Styrka förnyelsen och hoppa över det som inte är aktuellt | Sparas inte |
| Versionen av `rdc` | Neka versioner som är för gamla | Sparas inte. Med en gratislicens i 3 år, tillsammans med godkännandet |
| Endast för en gratislicens: godkännandet av Användarvillkoren och försäkran om de stängda länderna | Bevis | Godkännandet i 3 år, försäkran i 5 år från slutet av det år den lämnades |

IP-adressen sparas inte tillsammans med en licens. För en gratislicens sparas en nyckelbaserad hash av den i 72 timmar. Adressens land avgör om en ny licens är möjlig där. Landet sparas lika länge som försäkran. Se [Stängda länder](/sv/docs/installation#closed-countries).

En licensbegäran innehåller varken namnen på maskiner och appar eller innehållet i filer. Separat skriver `rdc` organisationens [aktivitetslogg](/sv/docs/account-security-activity): maskinens och appens namn, kommandot, resultatet och en feltext, som sparas i tre månader. Med [en egen kontoserver](/sv/docs/on-premise) pratar maskinerna bara med den servern.

## Så startar, förnyas och upphör betalda planer

Betalda planer startar direkt och faktureras. Betalningen ska ske inom 14 dagar, och ett konto vars faktura fortfarande är obetald ungefär 7 dagar efter det går tillbaka till den plan som redan var betald, eller annars till en gratisplan. Den första licensen för ett företag som beställer ett år i kontoportalen och aldrig har betalat en faktura till oss börjar med ett tidigare slutdatum, som anges på beställningssidan. Betalningen ger licensen hela sin tid från den första dagen. Det finns ingen provperiod för betalda planer. En certifierad Rediacc-partner kan utfärda en testlicens till en kund som på allvar överväger Enterprise: upp till 30 dagar på upp till 10 maskiner, en gång per kund.

En månadsplan förnyas mot faktura. Fakturan för nästa månad kommer 14 dagar innan den betalda månaden tar slut och förfaller på dess sista dag. Ägare och administratörer får påminnelser via e-post. Från förfallodagen visar portalen också vad som återstår att betala, bankuppgifterna och vilken dag planen skulle ändras.

Ett företags årsplan förnyas också mot faktura. Ett mejl 60 dagar i förväg anger priset för nästa år. Fakturan kommer 30 dagar innan det betalda året tar slut och förfaller på dess sista dag. En privatpersons årsplan upphör efter sitt år: ett mejl kommer ungefär en månad innan, och från dess kan samma plan beställas igen utan att betalda dagar går förlorade.

När Användarvillkoren ändras fortsätter en betald plan att gälla enligt den godkända versionen tills den betalda perioden är slut. Nästa period faktureras när en ägare eller administratör har godkänt den nya versionen.

Free-planen (ett registrerat konto utan kostnad) är där varje nytt konto börjar, och den är alltid lägstanivån. Ett konto går tillbaka till den när ett betalt abonnemang upphör, genom uppsägning eller en obetald faktura. Repositoryn som körs fortsätter att fungera när ett abonnemang har upphört. Se [Vad varje åtgärd kräver](/sv/docs/subscription-licensing-operations) om vad som stoppas och när.

Kanalerna Edge och Stable har samma konto, planer och gränser. Se [Utgivningskanaler](/sv/docs/release-channels).

## Beställningar, priser och moms

Beställningssidan frågar vem som beställer: ett företag, ett offentligt organ eller en annan organisation, eller en privatperson. Ovanför beställningsknappen visar den planen, antalet licenser, faktureringsperioden, priset, momsen och när planen förnyas eller upphör. Faktureringslandet avgör valutan: euro i Europeiska unionen, Island, Liechtenstein, Norge, Schweiz, Storbritannien, Andorra, Monaco, San Marino och Vatikanstaten, amerikanska dollar på alla andra ställen. Om ett land har mer än en valuta kan du välja på beställningssidan och i menyn **Plats och språk**. Priset kommer då från den valutans prislista och momsen från faktureringslandet. En betald period behåller sin valuta. Fakturor betalas med banköverföring.

| Vem som beställer | Visat pris | Moms på fakturan |
|---|---|---|
| Företag i ett annat EU-land, bekräftat momsregistreringsnummer | Utan moms | Ingen, företaget redovisar den själv (omvänd betalningsskyldighet) |
| Företag utanför EU | Utan moms | Ingen, om inte lagen i landet eller delstaten kräver en skatt där; den visas före beställningen |
| Alla andra företag | Utan moms | Läggs till och visas före beställningen |
| Privatperson i EU | Totalpris med moms | Ingår och visas på fakturan |
| Privatperson utanför EU | Totalpris | Skatten i det landet, om någon ska betalas, och visas på fakturan |

Privatkunder kan beställa Professional och Business, per månad eller per år. Sidan [Här finns Rediacc](/sv/availability) visar för varje land vad företag och privatkunder kan beställa, och varför något ännu inte går. Enterprise, offerter, AI-krediter, Maintenance Policies och betalda tjänster är bara för företag och andra organisationer. [Prissidan](/sv/pricing) visar totalpriset för varje EU-land under **Privat (med moms)**. Priserna för företag på den sidan är utan moms.

Fler licenser, eller ett byte från Professional till Business, börjar gälla direkt. Bara skillnaden för de återstående dagarna i den betalda perioden faktureras, och periodens slut är detsamma. Om den fakturan förblir obetald ångras bara ändringen och den betalda planen fortsätter. Ett byte från månadsvis till årlig fakturering startar en ny period, och de outnyttjade dagarna i den betalda månaden räknas av på den nya fakturan. Färre licenser går att få från och med nästa period, via supporten.

## Säga upp och ångra

En betald plan kan sägas upp när som helst. Den gäller till slutet av den redan betalda perioden, och ingen ny faktura skrivs. Det finns tre sätt:

1. Ägaren säger upp på abonnemangssidan i portalen (**/account/subscription**). Fram till den sista dagen kan uppsägningen tas tillbaka där.
2. Sidan [Säg upp avtal här](/sv/cancel-contract) fungerar utan inloggning. Alla sidor på webbplatsen länkar till den längst ned.
3. Ett mejl till [contact@rediacc.com](mailto:contact@rediacc.com).

Portalen och sidan bekräftar mottagandet direkt via e-post, med datum och tid. Efter en uppsägning på sidan får kontots ägare också ett mejl med en knapp som genomför den. Utan knappen gör en person det, och uppsägningen räknas från den tidpunkt då den kom in.

En privatperson kan dessutom frånträda en beställning inom 14 dagar, utan att ange skäl, i portalen eller på sidan [Ångra avtalet](/sv/withdraw-contract). Pengar som har betalats kommer tillbaka med banköverföring inom 14 dagar. Användningsdagar debiteras bara om kunden vid beställningen begärde att få börja före slutet av de 14 dagarna. Kontot har sedan den plan det hade före beställningen. Efter ett frånträde startar samma persons nästa plan när betalningen har kommit in.

## Kontrollera och uppdatera licenser

Visa abonnemangets status eller statusen för en maskin:

```bash
rdc plan status
rdc plan status -m <machine>
```

Uppdatera licensen för ett repository på en maskin:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Referensen i `--repo` måste gå att lösa upp i den lokala `rdc`-konfigurationen. Ett repository som finns på maskinen men saknas i konfigurationen rapporteras som ett fel. För uppgifter om installerade licenser, inklusive förnyelsestatus, kör `rdc machine status <machine> --licenses`.

## Testlicenser

Fliken Testlicenser i kontoinställningarna (**/account/eval-licenses**) listar testlicenser som har utfärdats till organisationen, oftast av en Rediacc-partner som genomför ett koncepttest (proof of concept). Varje rad visar utgåva, utfärdandedatum, utgångsdatum med antal dagar kvar och status. **Ladda ned** sparar licensfilen för en aktiv testlicens och är inaktiverad efter utgångsdatumet. Utgångsdatumet är ett hårt stopp. Mejlvarningar följer inställningen för utgående testlicenser i [Aviseringar i portalen och via e-post](/sv/docs/portal-notifications).

## Tipsa och tjäna

När programmet är öppet hittar företagskunder **/account/refer** i portalen. Där finns en personlig länk och en kort text att dela. Sidan anger belöningen, som är pengar av på en faktura eller fler repositoryn, och vännen kan också få en belöning. Reglerna där anger när belöningen kommer och om det finns en gräns. Det ges ingen belöning för kundens egna konton eller företag, eller för en vän som en Rediacc-partner har introducerat. En ny vän kan först komma att kontrolleras av en person.

Pengar av på en faktura fungerar på två sätt. För vännen är det en rabatt som sänker priset före moms. För kunden som delade länken är det en belöning: momsen beräknas på hela priset, och belöningen dras av från totalbeloppet. Fakturan visar den under totalbeloppet. Belöningen är ett belopp i amerikanska dollar. En faktura i euro visar samma värde i euro, till kursen i prislistan för euro. Om fakturan är mindre går resten förlorad.

En kund som har fått höra om Rediacc av en partner kan ange partnerkoden på abonnemangssidan. Perioden som visas där räknas från företagets första registrering, inte varje enskilt kontos. Det är inte en rabattkod.

## Relaterat

- [Maskiner och kluster](/sv/docs/subscription-licensing-slots)
- [Vad varje åtgärd kräver](/sv/docs/subscription-licensing-operations)
- [Förnyelse av licenser på maskiner](/sv/docs/subscription-licensing-renewal)
- [Licenskedja och delegering](/sv/docs/license-chain)
- [Installation i egen drift](/sv/docs/on-premise)
