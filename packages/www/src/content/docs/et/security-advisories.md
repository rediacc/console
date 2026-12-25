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
sourceHash: "07c071a3bfbb96a4"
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
| **Kontrolli kohe** | Käivitab ohustatuse kontrolli |
| **Paranda tehisintellektiga** | Nõusolekuklõps, mis käivitab mudeli liikme enda pakkujal |
| **Võta töösse** | Märgib liikme tegelevaks; teised näevad hoidjat ja liituvad vestlusega |
| **Jäta vahele**, **Lükka edasi** | Sulgeb juhtumi põhjendusega või peidab selle 1, 7 või 30 päevaks |

## Ohustatuse kontroll

`rdc advisory check <advisory-id> [<repo-ref>...]` käivitab nõuande sondi konteinerite vastu, ilma mudelikutseta, ja annab igale konteinerile otsuse: exposed, vulnerable but unreachable, unaffected või unknown (ei loeta kunagi ohutuks). Vaata [Turvanõuanded: kontrollid ja parandused](/et/docs/security-advisories-fixes#exposure-check).

## Parandusstrateegiad

[Strateegiad](/et/docs/security-advisories-fixes#strategies) on määratletud, igaühel on andmekadu välja öeldud. Neid pakkuv küsimuskaart on kavas ja pole veel ühendatud.

## Kinnitused

Praegu töötab assistent juhtumi vestluses nagu igas teises vestluses: mõne sammu eel ta küsib ja teised sammud võivad käivituda küsimata ([Assistendi vestlus](/et/docs/ai-console#assistant-chat)). Kavas ja veel ühendamata: meeskonna administraator vastab strateegiale, kinnituse ulatusele ja igale andmekao valikule ning esimene vastus võidab ja salvestatakse vastaja nimega.

Kui see on ühendatud, katab üks kinnitus ühe sammu, valitud strateegia iga andmeohutu sammu ühel hoidlal, sama strateegia igal mõjutatud hoidlal või püsiva loa turvateate ohutute sammude jaoks nimetatud hoidlatel. Kinnitus on seotud plaaniga, seega vajab teine plaan oma kinnitust ja see aegub 24 tunni pärast. Sammu, mis võib andmeid kaotada, ei kinnitata kunagi ette: see küsib käivitamisel ja ükski luba seda ei vabasta.

### Kinnitamine hoiatusest

1. Ava hoiatus, mis viib aadressile `/account/approve/` koos päringuga.
2. Loe plaani, mis näidatakse enne, kui midagi küsitakse.
3. Kinnita sellele päringule seotud pääsuvõtmega. Ilma pääsuvõtmeta kasutatakse sisselogitud seanssi ja astmelist kontrolli.

Sama leht kinnitab käsud, mille on tõstatanud CLI, koos sobivuskoodiga. Kinnita ainult siis, kui see ühtib koodiga, mis on näidatud kohas, kus käsk töötas. Aegunud päringut ei saa kinnitada.

## Kureerimine (juur)

`/account/admin/advisories` on juurpaigalduse koostamisleht. See loetleb allikakirjed, muudab kureeritud nõuandeid, teeb neist eelvaate sondiproovide vastu ning avaldab või võtab tagasi. **Koosta mustand tehisintellektiga** kasutab Rediacci krediite. Ringteate lipp avab juhtumi igale meeskonnale.

## Seotud

- [Turvanõuanded: kontrollid ja parandused](/et/docs/security-advisories-fixes)
- [Agentne tegevus](/et/docs/agentic-operations)
- [AI agendi ohutus](/et/docs/ai-agents-safety)
