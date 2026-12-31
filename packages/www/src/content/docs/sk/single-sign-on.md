---
title: Jednotné prihlásenie a prepojené účty
description: "Prihlásenie cez Google, GitHub, Microsoft alebo GitLab, cez vlastného poskytovateľa OpenID Connect danej organizácie alebo cez SAML či LDAP na vlastnom serveri. Opisuje aj prepojené účty a to, ako zostávajú relácie viazané na jednu organizáciu."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: sk
sourceHash: "df304669e9657c77"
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
- Výber inej organizácie v menu pracovného priestoru portálu otvorí novú reláciu viazanú na túto organizáciu a starú ukončí. Relácia začatá cez sociálny účet sa prepne rovnako. Relácia z jednotného prihlásenia organizácie sa prepnúť nedá a organizácia, ktorá vyžaduje vlastné prihlásenie, odpovie 403 `SSO_REQUIRED` so svojou prihlasovacou URL.
- Relácia, ktorú server odvolal, odpovie 401 `SESSION_REBIND`. Relácie vytvorené pred zavedením tejto väzby sa prihlásia ešte raz.

CLI tieto odpovede mení na zrozumiteľné správy. Potom sa znova prihláste cez `rdc auth login` alebo použite prihlasovaciu URL zo správy a príkaz zopakujte.

## Jednotné prihlásenie organizácie

V cloude Rediacc môže organizácia prihlasovať svojich ľudí cez vlastného poskytovateľa OpenID Connect. Jednotné prihlásenie je súčasťou balíkov od úrovne Professional vyššie.

1. Vlastník alebo správca otvorí na portáli stránku **Jednotné prihlásenie** a zadá vydavateľa, Client ID a Client secret poskytovateľa.
2. Názov v prihlasovacej URL na tej istej stránke určuje adresu, na ktorej sa ľudia prihlasujú, `/account/login/<name>`.

Na stránke sa tiež overujú domény organizácie pomocou záznamu TXT. SCIM, dostupný v balíkoch od úrovne Business vyššie, umožňuje poskytovateľovi identity pridávať a odoberať členov. Jeho tokeny sa vytvárajú cez API, pretože portál pre ne zatiaľ nemá stránku.

## SAML a LDAP na vlastnom serveri

[Vlastný server](/sk/docs/on-premise) môže prihlasovať ľudí cez vlastného poskytovateľa SAML alebo adresár LDAP danej firmy. Cloud Rediacc neponúka ani jedno a na vlastnom serveri nie je k dispozícii prihlásenie cez sociálny účet. Jednotné prihlásenie je súčasťou balíkov od úrovne Professional vyššie.

Server číta nastavenia pre obe možnosti zo svojich premenných prostredia. Ak je nastavená iba časť povinných premenných, server sa nespustí a v zázname je uvedené, čo chýba. Súbor compose z príkazu `rdc server install` tieto premenné neodovzdáva, preto sa každá používaná premenná pridá do zoznamu `environment` jeho služby `web`.

**SAML** vyžaduje premenné `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` a `PUBLIC_SITE_URL`. Stránka na prihlásenie potom zobrazí tlačidlo, ktoré vedie k poskytovateľovi. U poskytovateľa sa nastavia tieto hodnoty:

| Nastavenie u poskytovateľa | Hodnota |
|---|---|
| ID entity (audience) | `https://<server>/account/api/v1/auth/saml` |
| Adresa pre odpoveď (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Podpis | Podpísané je tvrdenie (assertion), nie iba odpoveď |
| Name ID | Trvalé (persistent). E-mailová adresa alebo dočasný identifikátor sa odmietne. |
| Atribút | E-mailová adresa ako `email` alebo `mail` |

**LDAP** vyžaduje premenné `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` a `LDAP_BASE_DN`. Spojenie je vždy šifrované: `ldaps://`, alebo `ldap://` s `LDAP_START_TLS=true`. `LDAP_CA_CERT` určuje súkromnú certifikačnú autoritu a `LDAP_USER_FILTER` nahrádza vyhľadávací filter. Filter musí obsahovať `{username}`, inak sa server nespustí. Prihlásenie je požiadavka `POST /account/api/v1/auth/ldap/login` s údajmi `username` a `password`. Stránka na prihlásenie preň nemá formulár.

Pravidlá sú pre obe možnosti rovnaké:

- Prihlásiť sa môžu iba členovia organizácie daného servera, preto treba novú osobu najprv pozvať.
- Pri prvom prihlásení sa e-mailová adresa od poskytovateľa alebo z adresára priradí k členovi. Ľudia si ju tam nesmú môcť zmeniť sami.
- Ďalšie prihlásenia sa riadia trvalým identifikátorom, takže nové meno ani e-mailová adresa nič nezmenia.
- Relácia sa končí 12 hodín po prihlásení a platí [zámok prihlasovacích údajov](/sk/docs/single-sign-on#the-credential-lock).

## Identity patria jednému serveru

Vlastný server si pri prvom prihlásení cez SAML alebo LDAP pridelí identifikátor a nesie ho každá identita, ktorá sa tam prepojí. Identita z cloudu Rediacc nikdy nikoho neprihlási na vlastnom serveri a ani naopak, a to ani vtedy, keď obe používajú toho istého poskytovateľa identity. Kto používa oboje, má dva samostatné účty.
