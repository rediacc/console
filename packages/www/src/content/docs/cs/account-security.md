---
title: Zabezpečení účtu a API
description: Způsoby přihlášení, API tokeny, relace, model oprávnění a ověřování CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: cs
sourceHash: "a28aac8898e51ee2"
---

# Zabezpečení účtu a API

Lidé se přihlašují v portálu, skripty a agenti se ověřují API tokenem a CLI kódem zařízení. O tom, co kdo smí, rozhodují tři vrstvy oprávnění.

## Způsoby přihlášení

![Auth Flow](/img/account-auth-flow.svg)

- **Heslo.** E-mail a heslo.
- **Přihlašovací odkaz.** Odkaz bez hesla zaslaný e-mailem, platný 15 minut.
- **Dvoufaktorové ověřování.** Ověřovací aplikace (TOTP) se záložními kódy. Se zapnutým 2FA je k přihlášení potřeba heslo nebo přihlašovací odkaz a k tomu 6místný kód.
- **Propojené účty.** Přes účet Google, GitHub, Microsoft nebo GitLab propojený v **Nastavení** se přihlásíte bez hesla. Takto zahájená relace musí před změnou přihlašovacích údajů prokázat místní faktor, například kód z ověřovací aplikace. Viz [Jednotné přihlášení a propojené účty](/cs/docs/single-sign-on).

Profil, heslo a 2FA spravujete na stránce [Aktivita, relace a nastavení](/cs/docs/account-security-activity).

Nastavení dvoufaktorového ověřování nakonec zobrazí záložní kódy. Tlačítkem **Kódy mám uložené** pak potvrdíte, že jsou uschované. Později totéž udělá tlačítko **Potvrdit záložní kódy** v nastavení účtu. Nové vygenerování kódů toto potvrzení zruší a řádek Záložní kódy jsou uložené v kontrolním seznamu zabezpečení se podle toho změní. Vlastníci a správci organizace vidí stav dvoufaktorového ověřování členů na stránce [Zabezpečení organizace](/cs/docs/organization-security).

## API tokeny

API tokeny ověřují operace mezi stroji, například aktivaci licence a kontroly stavu.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. V portálu otevřete **Tokeny** a zvolte **+ Vytvořit token**.
2. Vyberte rozsahy oprávnění a volitelně tým.
3. Zkopírujte token. Hodnota se zobrazí jen jednou.

Token je vázaný na IP adresu, ze které přišel první požadavek, a lze ho omezit na jeden tým. Když ten, kdo ho vytvořil, opustí organizaci, token se odvolá.

### Když se změní IP adresa

Z jiné adresy je token odmítnut, například když vám poskytovatel internetu přidělí novou.

- **Interaktivní terminál se zapnutým 2FA.** CLI si vyžádá 6místný kód, přesune token na novou adresu a příkaz zopakuje. Záložní kódy k přesunu použít nelze.
- **Skripty a CI.** Příkaz selže a uvede dvě řešení: jednou spustit libovolný příkaz `rdc` v interaktivním terminálu, například `rdc auth status`, a zadat kód, nebo spustit `rdc auth login`.
- **Vypnuté 2FA.** Token přesunout nelze. Nový vydá `rdc auth login`.
- **Chybné kódy.** Po 5 chybných kódech během 15 minut se přesun zablokuje, nejprve na 5 minut a pak pokaždé na dvojnásobek předchozí doby, nejvýše na 1 hodinu. Po 4 zablokováních nelze token přesunout až do dalšího `rdc auth login`.

Každý přesun se zobrazí v protokolu aktivit portálu se starou i novou adresou.

## Přihlášení CLI

```bash
rdc auth login
```

Příkaz vypíše kód a adresu, například `/account/authorize`. Přihlášení dokončíte schválením kódu v prohlížeči, takže funguje i na strojích bez obsluhy. Pro automatizaci předejte token pomocí `rdc auth login --token -` nebo nastavte `REDIACC_TOKEN`.

[Úložiště konfigurací](/cs/docs/config-storage) používá samostatné schválení, které je vázáno na přihlášený účet a vyprší po 10 minutách. Kdo co vidí, vysvětluje [Model zabezpečení](/cs/docs/security-model).

## Relace

| Relace | Doba platnosti | Obnovování |
|---|---|---|
| Access | 15 minut | Automaticky přes relaci Refresh |
| Refresh | 7 dní | Při každém použití se vymění |
| Elevated | 10 minut | Vyžaduje nové ověření |

Relace Elevated (se zvýšeným oprávněním) chrání citlivé akce: změnu hesla a e-mailu, nastavení 2FA, převod vlastnictví a nevratné akce správce.

## Vrstvy oprávnění

![Permission Flow](/img/account-permission-flow.svg)

1. **Systémová role.** Přístup ke správě systému.
2. **Role v organizaci.** Vlastník, správce nebo člen.
3. **Role v týmu.** Správce týmu nebo člen. Pro vlastníky a správce organizace se role v týmu nekontroluje.

Požadavek na zdroj týmu musí projít každou vrstvou, která se na něj vztahuje.

## AI agenti

`rdc` rozlišuje u každého spuštění podle signálů prostředí a nadřazených procesů, zda ho vyvolal člověk, nebo agent. Agenti dostávají omezenou sadu oprávnění a každé rozhodnutí se zapisuje do místního auditního logu CLI, souboru na stroji, na kterém `rdc` běží. Log zkontrolujete pomocí `rdc config audit verify`. Úplnou matici najdete na stránce [Bezpečnost a pojistky AI agentů](/cs/docs/ai-agents-safety).

## Související

- [Správa účtu](/cs/docs/account-management)
- [Aktivita, relace a nastavení](/cs/docs/account-security-activity)
- [Jednotné přihlášení a propojené účty](/cs/docs/single-sign-on)
- [Model zabezpečení](/cs/docs/security-model)
- [Kanály vydání](/cs/docs/release-channels)
