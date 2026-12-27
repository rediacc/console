---
title: Zabezpečení organizace
description: Zjistěte, kteří členové mají dvoufaktorové ověřování, vyžadujte ho v celé organizaci a obnovte přístup pozastaveného člena.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: cs
sourceHash: "72a446ccf3fef951"
---

# Zabezpečení organizace

Stránka **Zabezpečení organizace** v portálu nastavuje ochrany, které platí pro každého člena organizace. Tato stránka popisuje stav dvoufaktorového ověřování členů, požadavek na dvoufaktorové ověřování v celé organizaci, limity pro relace v portálu, tokeny, oprávnění agentů a okna bez dohledu, domény pro pozvánky, povinné bezpečnostní e-maily, tři úrovně zabezpečení, kontrolní seznam, pozdržené změny a export pro doložení souladu.

## Stav dvoufaktorového ověřování členů
<!-- proof: member-two-factor -->

Vlastníci a správci vidí na stránce Členové sloupec 2FA. U každého člena je TOTP, Přístupový klíč nebo Žádné a filtr Bez 2FA vypíše jen členy, kteří nemají ani jedno. Člen, který není vlastníkem ani správcem, sloupec nevidí a požadavek na seznam členů toto pole neobsahuje.

Přístupový klíč svázaný s kteroukoli identitou konfigurace daného člena se počítá jako dvoufaktorové ověřování, stejně jako ověřovací aplikace.

## Záložní kódy
<!-- proof: member-two-factor -->

Když nastavení dvoufaktorového ověřování zobrazí záložní kódy, tlačítko **Kódy mám uložené** zaznamená, že si je člen uložil. Po vygenerování nových kódů se potvrzení zruší. Kontrolní seznam zabezpečení má řádek Záložní kódy jsou uložené, který se potvrzením řídí. Viz [Zabezpečení účtu a API](/cs/docs/account-security).

## Vyžadování dvoufaktorového ověřování
<!-- proof: require-route -->

Vlastník nebo správce zapne na stránce Zabezpečení organizace volbu **Vyžadovat dvoufaktorové ověřování**, nebo to potvrdí přístupovým klíčem na kartě v [chatu s asistentem](/cs/docs/ai-console#portal-settings-in-the-chat). Změna vyžaduje tři věci:

- Ten, kdo ji provádí, má dvoufaktorové ověřování zapnuté. Jinak se požadavek odmítne.
- Relaci se zvýšeným oprávněním.
- Ochrannou lhůtu 1 až 30 dní, výchozí je 14. Pozdější změna lhůty neposune už běžící termín.

Zapnutí nastaví termín na okamžik zapnutí plus ochrannou lhůtu a stránka toto datum ukáže dřív, než změnu potvrdíte. Organizace, která nastavení nikdy neměnila, má požadavek vypnutý.

Každá změna zapíše událost `org.security.setting_changed` se starou a novou hodnotou. Zapnutí požadavku nebo zkrácení lhůty platí ihned; vypnutí nebo prodloužení lhůty zabezpečení organizace oslabuje, proto se změna pozdrží do schválení (viz [Pozdržené změny](#held-changes)).

## Ochranná lhůta a pozastavení
<!-- proof: grace-state -->

Dokud je požadavek zapnutý, je každý člen v jednom ze tří stavů:

| Stav | Význam |
|---|---|
| Vyhovuje | Má TOTP nebo přístupový klíč, případně je vlastník. |
| Ochranná lhůta | Nemá ani jedno a termín ještě neuplynul. |
| Pozastaven | Nemá ani jedno a termín uplynul. |

Člen, který se připojí po zapnutí požadavku, dostane celou ochrannou lhůtu ode dne připojení. Vlastníci se nikdy nepozastavují.

Pozastavení platí pro tuto jednu organizaci. Členství, týmy i data zůstávají a tentýž člověk má plný přístup v organizacích, které dvoufaktorové ověřování nevyžadují. Pozastavenému členovi se každý požadavek na organizaci odmítne s `ORG_TWO_FACTOR_REQUIRED`: stránky portálu, konfigurace, API tokeny i oprávnění agentů. Přihlášení, nastavení účtu, nastavení dvoufaktorového ověřování, seznam organizací, přepnutí organizace a odchod z organizace zůstávají dostupné.

V portálu vidí pozastavený člen obrazovku s výzvou k nastavení a odkazem do nastavení účtu. V CLI se příkaz zastaví s řádkem, který jmenuje organizaci a URL pro nastavení.

## Připomínky e-mailem
<!-- proof: reminder-stage -->

Členové bez dvoufaktorového ověřování dostanou e-mail při zapnutí požadavku a znovu 7, 3 a 1 den před termínem. Při lhůtě 7 dní a kratší se e-mail při zapnutí a připomínky, které by připadly před zapnutí, vynechají: první e-mail je ten pro okno, do kterého zapnutí spadá, tedy připomínka 7 dní předem při lhůtě 4 až 7 dní, připomínka 3 dny předem při 2 až 3 dnech a připomínka 1 den předem při 1 dni. Po termínu následuje jedno oznámení o pozastavení. Vlastníci a správci dostanou k termínu jeden souhrn se jmény pozastavených členů. Každý e-mail se odešle jednou.

## Obnovení přístupu
<!-- proof: enforce-suspension -->

Pozastavený člen si v nastavení účtu zapne TOTP nebo přidá přístupový klíč. Přístup se vrátí při dalším požadavku, bez nového přihlášení. Ve stejném okamžiku začnou znovu fungovat tokeny a oprávnění agentů tohoto člena.

Vlastník organizace, která vyžaduje dvoufaktorové ověřování, si ho nemůže vypnout. Nejdřív vypněte požadavek.

Vypnutím požadavku se termín zruší.

## Limity relací
<!-- proof: session-policy, session-expiry -->

Karta **Limity relací v portálu** omezuje, jak dlouho relace v portálu trvá:

- **Limit nečinnosti.** 15 až 10 080 minut bez stisku klávesy nebo pohybu ukazatele. Dotazování na pozadí v otevřené kartě se jako aktivita nepočítá.
- **Délka relace.** 1 až 8 760 hodin od přihlášení, ať je aktivní, nebo ne.

Oba limity jsou ve výchozím nastavení vypnuté a prázdné pole limit vypne. Na člena více organizací se vztahuje nejpřísnější limit ze všech.

Portál obnovuje relaci nejpozději po 15 minutách a při každém obnovení kontroluje oba limity. Relace, která limit překročí, skončí, přihlašovací stránka uvede důvod (nečinnost nebo délka) a zapíše se událost `auth.session.expired`. Přihlášení z CLI jsou API tokeny, proto se na ně místo toho vztahuje limit tokenů níže.

## Limity tokenů, oprávnění a oken bez dohledu
<!-- proof: token-floor, token-shorten, grant-shorten, unattended-floor -->

Karta **Limity tokenů, oprávnění a oken bez dohledu** nastavuje, jak dlouho smí v organizaci platit jednotlivé údaje:

| Limit | Rozsah | Výchozí |
|---|---|---|
| Max. platnost API tokenu | 1 až 365 dní | 365 dní |
| Každý API token musí mít konec platnosti | zapnuto nebo vypnuto | vypnuto |
| Max. platnost oprávnění agenta | 1 až 30 dní | 30 dní |
| Max. okno bez dohledu | 0 až 24 hodin, 0 je vypnuto | 24 hodin |

Požadavek nad limit se odmítne s `ORG_TTL_FLOOR` a chyba uvede maximum: API token s příliš dlouhou platností, token bez konce platnosti, když je konec povinný, oprávnění agenta s příliš dlouhou platností nebo okno bez dohledu delší než maximum. Nové oprávnění agenta platí 7 dní, nebo po maximum, pokud je kratší. Maximum 0 hodin odmítne každé okno bez dohledu. Token pro přihlášení z CLI končí nejpozději s maximem pro API tokeny.

Snížení limitu zkrátí i to, co už bylo vydáno. Každý API token a oprávnění agenta s delší platností skončí po novém maximu počítaném od této chvíle a otevřené okno bez dohledu skončí po novém maximu od svého začátku. Zapnutí povinného konce platnosti dá každému tokenu bez konce konec po maximu od této chvíle. Nic se nikdy neprodlužuje.

## Domény pro pozvánky
<!-- proof: invite-domains -->

Karta **Domény pro pozvánky** omezuje, kdo se může připojit. Pokud je seznam nastavený, pozvánka na adresu mimo něj se odmítne a stejně tak přijetí pozvánky s takovou adresou, v obou případech s `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` povoluje jen adresy na example.com.
- `*.example.com` povoluje subdomény, například `eu.example.com`, ale ne samotnou doménu example.com ani podobně vypadající, například `example.com.evil.io`.
- Porovnání nerozlišuje velikost písmen.

Prázdný seznam povoluje jakoukoli doménu a je výchozí. Stávající členové mimo seznam zůstávají členy a partnerské pozvánky se nekontrolují.

## Povinné bezpečnostní e-maily
<!-- proof: mandatory-mails -->

Pět bezpečnostních e-mailů je pro každého uživatele volitelných: přihlášení z nového zařízení, schválení kódu zařízení, vytvoření API tokenu, zablokování po neúspěšných přihlášeních a odvolání relace. Organizace může kterýkoli z nich nastavit jako povinný. Člen, který si ho vypnul, povinný e-mail přesto dostane a stránka Upozornění ukazuje jeho přepínač zamčený s názvem organizace, která ho vyžaduje. Uživateli, který v žádné takové organizaci není, zůstává vlastní volba.

## Úrovně zabezpečení
<!-- proof: levels-registry -->

Karta **Úroveň zabezpečení** nabízí tři předvolby. Standardní je to, co má organizace předtím, než něco změní, s výjimkou ochranné lhůty pro dvoufaktorové ověřování, která začíná na 14 dnech; Zpevněná a Přísná nastavují u níže uvedených voleb přísnější minimum. Hodnoty jsou zapsány tak, jak je uvádí export pro doložení souladu: `off` znamená bez limitu, `none` prázdný seznam a `≤ 60` strop v minutách.

| Nastavení | Klíč v exportu | Standardní | Zpevněná | Přísná |
|---|---|---|---|---|
| Vyžadovat dvoufaktorové ověřování | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Lhůta pro dvoufaktorové ověřování (dny) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Limit nečinnosti relace (minuty) | `session.idleMinutes` | `off` | `720` | `60` |
| Délka relace (hodiny) | `session.absoluteHours` | `off` | `168` | `24` |
| Max. platnost API tokenu (dny) | `token.apiMaxDays` | `365` | `90` | `30` |
| API tokeny musí mít konec platnosti | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Max. platnost oprávnění agenta (dny) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Max. okno bez dohledu (hodiny) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Povinné bezpečnostní e-maily | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Max. prodleva zámku úložiště (minuty) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Max. okno pro schválení (minuty) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Režim Nebezpečně povolit | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Nové pozvání po změně klíče | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimální dodatečné ověření | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Zakázané režimy AI | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Platnost propustky SSH (dny) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Převzetí repozitáře jinou organizací | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Nastavení převzetí repozitáře určuje, jak může jiná placená organizace převzít repozitář, který je vázán na tuto organizaci: prokázáním klíče repozitáře a poté se lhůtou 7 nebo 30 dní na námitku, nebo jen se schválením vlastníka nebo podpory. Převzetí s prokázáním klíče zatím není dostupné, takže dnes převod na každé úrovni vyžaduje toto schválení.

Úrovně Zpevněná a Přísná také nastavují některé bezpečnostní e-maily jako povinné. Nastavení úložiště konfigurací platí jen pro organizaci, která ho má. Předvolba se nikdy nedotýká ochran z kontrolního seznamu, například požadavku na přístupový klíč nebo bezpečnostního kontaktu.

## Vlastní a splněná úroveň
<!-- proof: posture -->

Karta ukazuje aktuální označení úrovně a to, co organizace splňuje. Splňuje je nejvyšší úroveň, jejíž každé minimum současné hodnoty dodržují. Označením je použitá úroveň, dokud platí každé její minimum. Nastavení změněné na volnější hodnotu, než je minimum použité úrovně, změní označení na Vlastní, a zpřísnění nastavení nad úroveň označení ponechá. V režimu Vlastní lze měnit každé nastavení samostatně.

Organizaci, která nikdy žádnou úroveň nepoužila, se jednorázově přiřadí úroveň, kterou splňuje; nic z toho, co nastavila, se nezmění.

## Náhled a použití
<!-- proof: plan-level, level-apply -->

Po výběru úrovně se ještě před jakoukoli změnou zobrazí náhled: každé nastavení, které se posune, se starou a novou hodnotou, a dopad:

- členové bez dvoufaktorového ověřování a ochranná lhůta, kterou dostanou;
- relace, které skončí při dalším obnovení, a jejich členové;
- zkrácené API tokeny a oprávnění agentů a ukončená okna bez dohledu;
- členové, jejichž vypnuté e-maily se stanou povinnými;
- volby zámku při nečinnosti u členů, které se omezí na limit.

Potvrzení použije přesně zobrazený plán a vyžaduje relaci se zvýšeným oprávněním. Pokud se od náhledu nějaká hodnota změnila, použití se odmítne s `LEVEL_PREVIEW_STALE` a je potřeba nový náhled. Každé nastavení, které plán zpřísňuje, platí ihned; nastavení, která oslabuje, čekají společně jako jedna pozdržená změna. Minimální dodatečné ověření a seznam režimů AI patří do zapečetěných pravidel konfigurace, která server nemůže zapsat, proto po použití úrovně čekají, dokud se neuloží z odemčeného úložiště konfigurací. Úroveň se zaznamená, až když je použitá celá: dokud některý krok čeká nebo je změna pozdržená, označení se dál řídí dříve zaznamenanou úrovní (viz [Vlastní a splněná úroveň](#custom-and-meets)), a zaznamená se, když po dokončení této části úroveň použijete znovu.

## Kontrolní seznam zabezpečení
<!-- proof: checklist -->

Karta **Kontrolní seznam zabezpečení** vypisuje ochrany, které žádná předvolba nenastavuje, každou se stavem a u nesplněné s odkazem na nápravu:

- k odemčení úložiště konfigurací je vyžadován přístupový klíč;
- samostatný schvalovací klíč;
- izolace týmů a její vynucení na stroji;
- bezpečnostní kontakt;
- obnova vlastníka: druhý vlastník nebo správce, případně místo v obnovovací sadě, které drží vlastník;
- záložní kódy uložené vlastníkem a každým správcem, který používá ověřovací aplikaci;
- dvoufaktorové ověřování u každého vlastníka a správce;
- nastavené domény pro pozvánky.

Řádek je ve stavu Hotovo, Zbývá, Zatím nedostupné (ochrana, kterou Rediacc zatím nenabízí, například seznam povolených IP adres nebo export auditu) nebo Netýká se (řádek o úložišti konfigurací v organizaci bez tohoto úložiště nebo izolace týmů v organizaci, která na ni nikdy nepřešla, protože přechod v této verzi není dostupný). [Jednotné přihlášení](/cs/docs/single-sign-on), SCIM a ověřené domény jsou volitelné: každá z těchto položek je hotová, jakmile se používá, do té doby se netýká a skóre nemění. Skóre je váha splněných položek dělená váhou použitelných položek, ze 100, přes řádky i všechna nastavení úrovní; nastavení úrovně se počítá jako splněné, když odpovídá minimu úrovně Zpevněná nebo je přísnější.

## Pozdržené změny
<!-- proof: governance -->

Změna, která oslabuje nastavení úrovně, neplatí ihned, ať ji provede kterákoli stránka: nastavení organizace, nastavení relace úložiště konfigurací, schvalování a propustek SSH, Nebezpečně povolit, přepínač nového pozvání, záznam pravidel nebo použití úrovně. Stejným způsobem se pozdržují dva druhy nastavení bez úrovně: přepínač proti odstraňování připojenými AI a limity toho, kdo se dostane k aplikacím. Odpovědí je HTTP 202 s nezměněnými hodnotami a karta **Čekající změny zabezpečení** změnu uvede.

- Schválí ji druhý vlastník nebo správce (ne ten, kdo ji navrhl) s dvoufaktorovým ověřením a relací se zvýšeným oprávněním, a změna platí ihned.
- V organizaci bez druhého vlastníka nebo správce se použije po 24 hodinách, pokud ji vlastník nebo správce dřív nezruší.
- Pozdržená změna po 7 dnech vyprší a nic se nepoužije.

Zpřísnění platí ihned. Požadavek na přístupový klíč, samostatný schvalovací klíč a domény pro pozvánky platí ihned v obou směrech. Navrhnout jakoukoli změnu může jen ten, kdo má sám dvoufaktorové ověřování.

## Upozornění na oslabení
<!-- proof: drift -->

Když se použije oslabení nebo se označení změní na Vlastní, událost `org.security.posture_drift` zaznamená staré a nové označení, nastavení, toho, kdo změnu provedl, a toho, kdo ji schválil. Každý vlastník dostane oznámení a každý vlastník a bezpečnostní kontakt dostanou e-mail. Upozornění je povinné: žádná volba oznámení ho nevypne.

## Export pro doložení souladu
<!-- proof: export -->

Na kartě **Export pro doložení souladu** si vlastníci a správci stáhnou soubor JSON nebo CSV: jeden řádek za každé nastavení s aktuální hodnotou, hodnotou na každé úrovni, označením a splněnou úrovní, opatřeními SOC 2 a ISO 27001 a poslední změnou s tím, kdo ji provedl a schválil, potom řádky kontrolního seznamu a skóre. Každé stažení zapíše událost `org.security.exported`. Stránky [SOC 2](/cs/docs/legal-soc2) a [ISO 27001](/cs/docs/legal-iso27001) přiřazují každý klíč exportu k jeho opatřením.
