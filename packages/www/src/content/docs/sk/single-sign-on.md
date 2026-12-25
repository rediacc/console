---
title: Jednotné prihlásenie a prepojené účty
description: Prihláste sa cez Google, GitHub, Microsoft alebo GitLab, prepojte tieto účty s jedným účtom Rediacc a zistite, ako zostávajú relácie viazané na jednu organizáciu.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: sk
sourceHash: "8e3fac202dd4dc98"
---

# Jednotné prihlásenie a prepojené účty

Prihlásenie cez sociálny účet umožňuje dostať sa do portálu pomocou existujúceho účtu Google, GitHub, Microsoft alebo GitLab. Je dostupné v každom balíku. Poskytovateľ sa na prihlasovacej stránke zobrazí iba vtedy, keď ho má server nakonfigurovaný.

## Prihlásenie cez sociálny účet

1. Na prihlasovacej stránke vyberte **Pokračovať cez** a poskytovateľa.
2. Poskytovateľ si vyžiada súhlas a vráti vás do Rediacc.
3. Krátka potvrdzovacia stránka **/account/sso/continue** prihlásenie dokončí.

Každý poskytovateľ musí za e-mailovú adresu ručiť a účet poskytovateľa, ktorý to nedokáže, sa odmietne:

- **Google.** E-mail musí byť overený.
- **GitHub.** Účet potrebuje overený primárny e-mail a musí byť starý aspoň 7 dní.
- **Microsoft.** Prijímajú sa osobné aj pracovné účty. Účet sa identifikuje podľa svojho tenanta a ID objektu, takže tá istá osoba v dvoch tenantoch sa počíta ako dva účty.
- **GitLab.** E-mail musí byť potvrdený na gitlab.com.

Účet sa identifikuje podľa stáleho ID u poskytovateľa a nikdy podľa e-mailu, takže zmena e-mailu u poskytovateľa nezmení, ktorý účet Rediacc sa otvorí.

## Prepojenie s existujúcim účtom

Keď sa e-mail od poskytovateľa zhoduje s existujúcim účtom Rediacc, nič sa neprepojí automaticky. Prepojenie sa dokončí, iba ak platí jedno z toho:

- Prehliadač už má reláciu daného účtu.
- Zadáte 6-miestny kód zaslaný na e-mailovú adresu účtu.

Pri e-maile bez účtu sa tam, kde je registrácia otvorená, účet vytvorí a e-mail sa označí ako preukázaný. Z [uzavretej krajiny](/sk/docs/installation#closed-countries) sa účet nevytvorí. V krajine, kde je účet určený iba na pracovné použitie, prihlásenie cez sociálny účet nový účet nevytvorí: prvá registrácia vyžaduje e-mailovú adresu a potvrdenie pracovného použitia. Na inštancii vo firemnom režime je registrácia uzavretá a prihlásenie cez sociálne účty zostáva vypnuté, kým ho vlastník nezapne.

V **Nastaveniach** je zoznam prepojených účtov. Odpojenie ukončí všetky relácie, ktoré sa prihlásili cez daného poskytovateľa. Jediný zostávajúci spôsob prihlásenia sa odpojiť nedá, takže najprv si nastavte heslo alebo pridajte iného poskytovateľa.

## Zámok prihlasovacích údajov

Relácia, ktorá sa začala sociálnym účtom, nie je reláciou s overenými prihlasovacími údajmi. Požiadavka na zmenu hesla, registráciu prístupového kľúča, nastavenie alebo vypnutie dvojfaktorového overenia, zmenu e-mailu, prácu s údajmi na obnovu alebo odpojenie účtu sa odmietne kódom 403 `LOCAL_FACTOR_REQUIRED`, kým relácia nepreukáže lokálny faktor. Nové overenie kódom z overovacej aplikácie alebo prístupovým kľúčom v tej istej relácii zámok na 10 minút uvoľní. Prihlasovací odkaz ani heslo sa nepočítajú a overenie z inej relácie nič neotvorí.

Sociálne relácie sa navyše končia 12 hodín po prihlásení bez ohľadu na aktivitu.

## Relácie viazané na organizáciu

Každá relácia patrí jednej organizácii, ktorá sa vyberá pri prihlásení. Ak máte viac organizácií a žiadnu neuvediete, relácia sa naviaže na naposledy použitú.

- Požiadavka, ktorá uvádza inú organizáciu, dostane 403 `ORG_SESSION_MISMATCH` a portál zamkne každé odomknuté úložisko konfigurácií.
- Výber inej organizácie v menu pracovného priestoru portálu otvorí novú reláciu viazanú na túto organizáciu a starú ukončí. Sociálna relácia sa prepnúť nedá a organizácia, ktorá vyžaduje vlastné prihlásenie, odpovie 403 `SSO_REQUIRED` so svojou prihlasovacou URL.
- Relácia, ktorú server odvolal, odpovie 401 `SESSION_REBIND`. Relácie vytvorené pred zavedením tejto väzby sa prihlásia ešte raz.

CLI tieto odpovede mení na zrozumiteľné správy. Potom sa znova prihláste cez `rdc auth login` alebo použite prihlasovaciu URL zo správy a príkaz zopakujte.
