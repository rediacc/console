---
title: Turvanõuanded
description: Kuidas turvanõuanded meeskonnani jõuavad, kuidas ohustatust kontrollitakse, kes parandust kinnitab ja kuidas saadavat kontrollida.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: et
sourceHash: "4bddf3761fee99f7"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Turvanõuanded

Rediacc jälgib avalikke haavatavuseallikaid, kureerib olulised kirjed ja toimetab need igale meeskonnale juhtumina. Juhtum salvestab, kas meeskonna konteinerid on mõjutatud, kes seda käsitleb ning milline parandus valiti ja kiideti heaks.

## Allikad ja kureeritud voog

- **Allikakirjed** tulevad OSV andmebaasist ja CISA Known Exploited Vulnerabilities loendist. Allikas, milleni ei jõua, näidatakse kui mitte toodud alates ajast, mitte kunagi puhtana.
- **Kureeritud nõuanded** on Rediacci avaldatud kirjed: mõjutatud komponendid ja versioonid, ohustatuse sond, parandusviip, raskusaste ja teadaolevalt ärakasutatud lipp. Need saabuvad allkirjastatud voona ja iga kirje allkirja kontrollitakse enne kasutamist.

Õhkvaakumiga paigaldused impordivad voofaili käsuga `rdc advisory import <file>`.

## Eelistused

Seadete kaart **Security advisories** seab minimaalse raskusastme, vahelejäetavad komponendid ja selle, kas saada ringteateid. Ringteade läheb igale meeskonnale, sest mõjutatus pole enne kontrolli teada. See jõuab vaikimisi omanikuni ja meeskonna administraatoriteni ning iga kasutaja saab loobuda. Meeskonnad, millel on virnasildid, saavad ka sobivad nõuanded ([Agentne tegevus](/et/docs/agentic-operations#stack-labels)).

## Juhtumitahvel

`/account/advisories` loetleb meeskonna juhtumid koos raskusastme, oleku, mõjutatud hoidlate ja otsustega, kellel on väide, jagatud vestlus ja ootel küsimused.

| Toiming | Mõju |
|---|---|
| **Check now** | Käivitab ohustatuse kontrolli |
| **Fix with AI** | Nõusolekuklõps, mis käivitab mudeli liikme enda pakkujal |
| **Claim** | Märgib liikme tegelevaks; teised näevad hoidjat ja liituvad vestlusega |
| **Skip with reason**, **Snooze** | Sulgeb juhtumi põhjendusega või peidab selle 1, 7 või 30 päevaks |

## Ohustatuse kontroll

`rdc advisory check <advisory-id> [<repo-ref>...]` käivitab nõuande sondi konteinerite vastu, ilma mudelikutseta, ja annab igale konteinerile otsuse: exposed, vulnerable but unreachable, unaffected või unknown (ei loeta kunagi ohutuks). Vaata [Turvanõuanded: kontrollid ja parandused](/et/docs/security-advisories-fixes#exposure-check).

## Parandusstrateegiad

Agent pakub sobivaid strateegiaid, andmekadu on igal välja öeldud ([strateegiad](/et/docs/security-advisories-fixes#strategies)).

## Kinnitused

Meeskonna administraator vastab strateegiale, kinnituse ulatusele, igale andmekao valikule ja igale vahelejätule. Teised liikmed näevad „Waiting for a team admin“ ja iga meeskonna administraator saab teate. Esimene vastus võidab ja salvestatakse vastaja nimega.

Üks kinnitus katab ühe sammu, valitud strateegia iga andmeohutu sammu ühel hoidlal, sama strateegia igal mõjutatud hoidlal või püsiva loa nõuande ohutute sammude jaoks nimetatud hoidlatel. Kinnitus on seotud plaaniga, seega vajab teine plaan oma kinnitust ja see aegub 24 tunni pärast. Samm, mis võib andmeid kaotada, ei ole kunagi eelnevalt kinnitatud: see küsib käivitamisel ja ükski luba seda ei puhasta.

### Kinnitamine hoiatusest

1. Ava hoiatus, mis viib aadressile `/account/approve/` koos päringuga.
2. Loe plaani, mis näidatakse enne, kui midagi küsitakse.
3. Kinnita sellele päringule seotud passkey'ga. Ilma passkey'ta kasutatakse sisselogitud seanssi ja astmelist kontrolli.

Sama leht kinnitab käsud, mille on tõstatanud CLI, AI vestlus või MCP luba, koos sobivuskoodiga. Kinnita ainult siis, kui see ühtib koodiga, mis on näidatud kohas, kus käsk töötas. Aegunud päringut ei saa kinnitada.

## Kureerimine (juur)

`/account/admin/advisories` on juurpaigalduse koostamisleht. See loetleb allikakirjed, muudab kureeritud nõuandeid, teeb neist eelvaate sondiproovide vastu ning avaldab või võtab tagasi. **Draft with AI** kasutab Rediacci krediite. Ringteate lipp avab juhtumi igale meeskonnale.

## Seotud

- [Turvanõuanded: kontrollid ja parandused](/et/docs/security-advisories-fixes)
- [Agentne tegevus](/et/docs/agentic-operations)
- [AI agendi ohutus](/et/docs/ai-agents-safety)
