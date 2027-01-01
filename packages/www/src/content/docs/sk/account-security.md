---
title: Zabezpečenie účtu a API
description: Spôsoby prihlásenia, tokeny API, relácie, model oprávnení a overenie v CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: sk
sourceHash: "a28aac8898e51ee2"
---

# Zabezpečenie účtu a API

Rediacc overuje ľudí v portáli, skripty a agentov cez tokeny API a CLI cez prihlásenie kódom zariadenia. O tom, čo môže každý z nich robiť, rozhodujú tri vrstvy oprávnení.

## Spôsoby prihlásenia

![Priebeh overenia](/img/account-auth-flow.svg)

- **Heslo.** E-mail a heslo.
- **Prihlasovací odkaz.** Odkaz poslaný e-mailom, prihlásenie bez hesla. Platí 15 minút.
- **Dvojfaktorové overenie.** Overovacia aplikácia (TOTP) so záložnými kódmi. Keď je 2FA zapnuté, na prihlásenie treba heslo alebo prihlasovací odkaz a 6-miestny kód.
- **Prepojené účty.** Účtom Google, GitHub, Microsoft alebo GitLab, ktorý je prepojený v časti **Nastavenia**, sa prihlásite bez hesla. Relácia, ktorá sa takto začala, musí pred zmenou prihlasovacích údajov preukázať lokálny faktor, napríklad kód z overovacej aplikácie. Pozrite si [Jednotné prihlásenie a prepojené účty](/sk/docs/single-sign-on).

Profil, heslo a 2FA spravujete na stránke [Aktivita, relácie a nastavenia](/sk/docs/account-security-activity).

Keď nastavenie dvojfaktorového overenia zobrazí záložné kódy, tlačidlom **Kódy mám uložené** potvrdíte, že ste si ich uložili. Neskôr to isté urobí tlačidlo **Potvrdiť záložné kódy** v nastaveniach účtu. Vygenerovanie nových kódov toto potvrdenie zruší a riadok Záložné kódy sú uložené v kontrolnom zozname zabezpečenia sa riadi podľa neho. Vlastníci a správcovia organizácie vidia stav dvojfaktorového overenia členov na stránke [Zabezpečenie organizácie](/sk/docs/organization-security).

## Tokeny API

Tokeny API overujú operácie medzi strojmi, napríklad aktiváciu licencie a kontroly stavu.

![Životný cyklus tokenu API](/img/account-api-token-lifecycle.svg)

1. V portáli otvorte **Tokeny** a vyberte **+ Vytvoriť token**.
2. Vyberte rozsahy oprávnení a prípadne aj tím.
3. Skopírujte token. Hodnota sa zobrazí iba raz.

Token sa viaže na IP adresu svojej prvej požiadavky, dá sa obmedziť na jeden tím a odvolá sa, keď jeho autor opustí organizáciu.

### Keď sa zmení IP adresa

Server odmietne token z každej inej adresy, než na ktorú je viazaný, napríklad keď poskytovateľ internetu pridelí novú adresu.

- **Interaktívny terminál so zapnutým 2FA.** CLI si vypýta 6-miestny kód, presunie token na novú adresu a príkaz zopakuje. Záložné kódy sa na presun neprijímajú.
- **Skripty a CI.** Príkaz zlyhá a uvedie dve riešenia: spustite raz ľubovoľný príkaz `rdc` v interaktívnom termináli, napríklad `rdc auth status`, a zadajte kód, alebo spustite `rdc auth login`.
- **Vypnuté 2FA.** Token sa presunúť nedá. `rdc auth login` vydá nový.
- **Nesprávne kódy.** 5 nesprávnych kódov počas 15 minút presun zablokuje, najprv na 5 minút a potom vždy na dvojnásobný čas, najviac na 1 hodinu. Po 4 zablokovaniach sa token nedá presunúť až do ďalšieho `rdc auth login`.

Každý presun sa zapíše do záznamu aktivity v portáli so starou aj novou adresou.

## Prihlásenie v CLI

```bash
rdc auth login
```

Príkaz vypíše kód a adresu, napríklad `/account/authorize`. Prihlásenie sa dokončí schválením kódu v prehliadači, takže funguje aj na strojoch bez obrazovky. Pri automatizácii odovzdajte token príkazom `rdc auth login --token -` alebo nastavte `REDIACC_TOKEN`.

[Úložisko konfigurácií](/sk/docs/config-storage) používa samostatné schválenie, ktoré je viazané na prihlásený účet a vyprší po 10 minútach. Kto čo vidí, vysvetľuje [Bezpečnostný model](/sk/docs/security-model).

## Relácie

| Relácia | Platnosť | Predĺženie |
|---|---|---|
| Prístupová | 15 minút | Automaticky cez obnovovaciu reláciu |
| Obnovovacia | 7 dní | Mení sa pri každom použití |
| Zvýšená | 10 minút | Vyžaduje opätovné overenie |

Zvýšené relácie chránia citlivé akcie: zmenu hesla a e-mailu, nastavenie 2FA, prevod vlastníctva a deštruktívne akcie správcu.

## Vrstvy oprávnení

![Priebeh oprávnení](/img/account-permission-flow.svg)

1. **Systémová rola.** Prístup k správe systému.
2. **Rola v organizácii.** Vlastník, správca alebo člen.
3. **Rola v tíme.** Správca tímu alebo člen. Vlastníci a správcovia organizácie tímové kontroly preskakujú.

Požiadavka na tímový zdroj musí prejsť všetkými vrstvami, ktoré sa jej týkajú.

## AI agenti

`rdc` pri každom spustení určí podľa signálov z prostredia a podľa rodičovských procesov, či ho spustil človek alebo agent. Agenti majú užšiu sadu oprávnení a každé rozhodnutie sa zapisuje do lokálneho auditného záznamu CLI, čo je súbor na stroji, na ktorom beží `rdc`. Záznam skontrolujete príkazom `rdc config audit verify`. Celú maticu nájdete na stránke [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety).

## Súvisiace

- [Správa účtu](/sk/docs/account-management)
- [Aktivita, relácie a nastavenia](/sk/docs/account-security-activity)
- [Jednotné prihlásenie a prepojené účty](/sk/docs/single-sign-on)
- [Bezpečnostný model](/sk/docs/security-model)
- [Kanály vydaní](/sk/docs/release-channels)
