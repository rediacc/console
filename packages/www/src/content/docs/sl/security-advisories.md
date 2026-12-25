---
title: Varnostna obvestila
description: Kako varnostna obvestila pridejo do ekipe, kako se preveri izpostavljenost, kdo odobri popravek in kako nadzirati, kaj prejemate.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: sl
sourceHash: "07c071a3bfbb96a4"
---

# Varnostna obvestila

Rediacc spremlja javne vire o ranljivostih, uredi pomembne vnose in jih vsaki ekipi dostavi kot zadevo. Zadeva beleži, ali so prizadeti vsebniki ekipe, kdo jo obravnava ter kateri popravek je bil izbran in odobren.

## Viri in urejeni vir obvestil

- **Izvorni zapisi** prihajajo iz podatkovne zbirke OSV in s seznama CISA Known Exploited Vulnerabilities. Vir, ki ga ni mogoče doseči, je prikazan kot neprevzet od določenega časa, nikoli kot čist.
- **Urejena obvestila** so vnosi, ki jih objavi Rediacc: prizadete komponente in različice, sonda izpostavljenosti, poziv za popravek, resnost in oznaka znanega izkoriščanja. Prispejo kot podpisan vir, podpis vsakega vnosa pa se pred uporabo preveri.

Namestitve brez povezave datoteko z virom uvozijo z `rdc advisory import <file>`.

## Nastavitve prejemanja

Kartica **Varnostna obvestila** v nastavitvah določi najnižjo resnost, komponente, ki jih želite preskočiti, in ali prejemate splošna obvestila. Splošno obvestilo gre vsaki ekipi, ker prizadetost ni znana, dokler je ne preverite. Privzeto ga prejmejo lastnik in skrbniki ekip, vsak uporabnik pa se lahko odjavi. Ekipe z oznakami sklada prejmejo tudi ustrezna obvestila ([Agentske operacije](/sl/docs/agentic-operations#stack-labels)).

## Tabla zadev

`/account/advisories` navaja zadeve ekipe z resnostjo, stanjem, prizadetimi repozitoriji in ocenami, kdo jo je prevzel, skupni klepet in odprta vprašanja.

| Dejanje | Učinek |
|---|---|
| **Preveri zdaj** | Zažene preverjanje izpostavljenosti |
| **Popravi z UI** | Klik privolitve, ki zažene model pri članovem lastnem ponudniku |
| **Prevzemi** | Člana označi kot tistega, ki dela na zadevi; drugi vidijo, kdo jo ima, in se pridružijo klepetu |
| **Preskoči**, **Odloži** | Zadevo zapre z razlogom ali jo skrije za 1, 7 ali 30 dni |

## Preverjanje izpostavljenosti

`rdc advisory check <advisory-id> [<repo-ref>...]` sondo obvestila zažene nad vsebniki, brez klica modela, in vsakemu vsebniku dodeli oceno: izpostavljen, ranljiv, a nedosegljiv, neprizadet ali neznan (to se nikoli ne šteje za varno). Glejte [Varnostna obvestila: preverjanja in popravki](/sl/docs/security-advisories-fixes#exposure-check).

## Strategije popravkov

[Strategije](/sl/docs/security-advisories-fixes#strategies) so določene, pri vsaki je navedena izguba podatkov. Kartica z vprašanjem, ki jih ponudi, je načrtovana in še ni vključena.

## Odobritve

Danes pomočnik v klepetu zadeve dela enako kot v vsakem drugem klepetu: pred nekaterimi koraki vpraša, drugi koraki pa se lahko izvedejo brez vprašanja ([Klepet s pomočnikom](/sl/docs/ai-console#assistant-chat)). Načrtovano in še ni vključeno: skrbnik ekipe odgovori na vprašanja o strategiji, obsegu odobritve in vsaki odločitvi z izgubo podatkov, prvi odgovor pa obvelja in se shrani z imenom tistega, ki je odgovoril.

Ko bo to vključeno, bo ena odobritev zajemala en korak, vse korake izbrane strategije brez nevarnosti za podatke na enem repozitoriju, isto strategijo na vseh prizadetih repozitorijih ali trajno dovoljenje za varne korake obvestila na poimenovanih repozitorijih. Odobritev je vezana na načrt, zato drug načrt potrebuje svojo, in poteče po 24 urah. Korak, pri katerem se lahko izgubijo podatki, ni nikoli vnaprej odobren: vpraša ob izvedbi in nobeno dovoljenje ga ne odobri.

### Odobritev iz opozorila

1. Odprite opozorilo, ki vodi na `/account/approve/` z zahtevo.
2. Preberite načrt, ki se prikaže, preden vas karkoli vpraša.
3. Odobrite s ključem za dostop, vezanim na to zahtevo. Brez ključa za dostop se uporabita prijavljena seja in dodatno preverjanje.

Ista stran odobrava tudi ukaze, ki jih sproži CLI, s kodo za ujemanje. Odobrite samo, če se ujema s kodo, prikazano tam, kjer je bil ukaz zagnan. Potekle zahteve ni mogoče odobriti.

## Urejanje (root)

`/account/admin/advisories` je stran za pisanje obvestil na korenski namestitvi. Izpiše izvorne zapise, ureja urejena obvestila, pokaže njihov predogled na preizkusnih primerih sond ter jih objavi ali umakne. **Osnutek z UI** porablja kredite Rediacc. Zastavica za splošno obvestilo odpre zadevo za vsako ekipo.

## Povezane strani

- [Varnostna obvestila: preverjanja in popravki](/sl/docs/security-advisories-fixes)
- [Agentske operacije](/sl/docs/agentic-operations)
- [Varnost agentov UI](/sl/docs/ai-agents-safety)
