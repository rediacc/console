---
title: "Registrácia a synchronizácia úložiska konfigurácií"
description: "Pripojte CLI k úložisku konfigurácií, aj na serveri bez prehliadača (s tajomstvom stroja), čítajte offline a obnovujte verzie."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: sk
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Registrácia a synchronizácia úložiska konfigurácií

`rdc vault enable` pripojí aktívnu konfiguráciu CLI k šifrovanému úložisku. Po pripojení sa konfigurácia synchronizuje pri každom príkaze, čítanie funguje offline a staré verzie sa dajú obnoviť.

## Pripojenie CLI

1. Prihláste sa príkazom `rdc auth login`.
2. Spustite `rdc vault enable`. CLI vypíše odkaz a **párovací kód**, napríklad `7KQ2-M9XD-P4RT`.
3. Otvorte odkaz v prehliadači prihlásenom do toho istého účtu a zadajte párovací kód z terminálu.
4. Odomknite odomykacím kľúčom.
5. CLI uloží svoj kľúč zariadenia do kľúčenky operačného systému a oznámi úspech.

Platnosť žiadosti vyprší po 10 minútach a Ctrl+C ju zruší. CLI a prehliadač spolu nikdy nekomunikujú priamo, takže to funguje na serveri bez prehliadača, vo WSL s prehliadačom vo Windows alebo s telefónom. Podvrhnutý odkaz neprejde porovnaním párovacieho kódu a nič sa nevydá.

Ak je úložisko prázdne, zapnutie ho naplní z lokálnej konfigurácie a stiahne ju späť, čím overí odoslanie aj stiahnutie. Ak je kópia na serveri ešte prázdna, napríklad po prvom nastavení na portáli, CLI ponúkne, že do nej nahrá lokálnu konfiguráciu. Ak už úložisko obsah má, zapnutie ho zosúladí a pri skutočnom rozdiele sa preruší, ak nezadáte `--force`. `--config-id <id>` pripojí k existujúcej konfigurácii.

## Stroje bez obrazovky

Server alebo CI runner bez prehliadača sa registruje pomocou tajomstva stroja.

1. Vytvorte tajomstvo na stránke **Tajomstvá strojov**, kým je úložisko odomknuté. Tajomstvo `RM1-` sa zobrazí raz spolu so svojím ID a platí pre tím vybraný v portáli.
2. Vytvorte token API s rozsahom `config:enroll` pre ten istý tím. Token iného tímu tajomstvo zaregistrovať nemôže.
3. Zaregistrujte:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Tajomstvo sa berie z `REDIACC_MACHINE_SECRET`, inak zo štandardného vstupu, inak zo skrytej výzvy, a nikdy nie je argumentom príkazového riadka. Tajomstvo stroja koná ako člen, ktorý ho vytvoril. Jeho zrušenie zastaví nové registrácie aj jeho tokeny.

## Čítanie a zápis offline

- **Čítanie funguje offline** zo šifrovanej cache s upozornením na zastaranosť, ktoré uvádza verziu a čas uloženia.
- **Zápis vyžaduje server** a bez neho zlyhá. Úspešný príkaz znamená, že zmena je na serveri.
- **Súbežné úpravy** z dvoch strojov sa zlúčia postupom pull, opätovné uplatnenie a push, takže súčasná úprava inde sa neprepíše.
- **Lokálna konfigurácia** bez bloku `remote` funguje úplne offline.

## Zapečatená lokálna cache

Konfigurácia so zapnutým vzdialeným úložiskom je na disku predvolene zapečatená. Každé tajomstvo v súbore cache je uložené ako šifrovaný text pod náhodným kľúčom, ktorý je v kľúčenke operačného systému (Secret Service, Keychain, DPAPI alebo kľúčenka jadra Linux). Verejné polia, napríklad názvy strojov a repozitárov, zostávajú čitateľné, takže na ich výpis netreba kľúč.

- **Zapečatenie sa vykoná pri najbližšom zápise.** Existujúca vzdialená konfigurácia sa zapečatí pri najbližšom uložení, vrátane obnovenia cache, a jej kópia `.bak` sa prepíše zapečatenými bajtmi. Lokálna konfigurácia sa takto nezapečaťuje.
- **Voliteľné hlavné heslo.** `rdc config master-password set` pridá heslo navyše ku kľúču z kľúčenky a spravujú ho `change` a `remove`. Heslo sa číta z výzvy alebo z `--password-file`, nikdy z hodnoty prepínača.
- **Vypnutie.** `rdc config seal off` ponechá konfiguráciu nezapečatenú, `rdc config seal on` ju znova zapečatí a `rdc config seal status` ukáže stav.
- **Ak sa kľúč z kľúčenky stratí**, napríklad po reštarte, ktorý vyprázdni kľúčenku jadra Linux, CLI znova stiahne konfiguráciu z úložiska, zapečatí ju novým kľúčom a vypíše jedno oznámenie. Offline výpis stále funguje a čítanie tajomstva si vyžiada `rdc vault refresh`. Uložený token API sa po strate kľúča nedá prečítať, preto spustite `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` vypne zapečaťovanie.** Kľúč by ležal ako čistý text vedľa konfigurácie, preto sa zápisy vykonávajú bez zapečatenia s oznámením a `rdc config seal on` zlyhá.
- **Vypnutie úložiska** príkazom `rdc vault disable` alebo prepínačom `--local` konfiguráciu odpečatí a odstráni položku z kľúčenky.

## Čo sa synchronizuje

Synchronizuje sa všetko v konfigurácii okrem týchto polí viazaných na zariadenie: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` a `account.e2ePublicKey`.

## Verzie a obnovenie

Server uchováva posledných 50 verzií každej konfigurácie.

```bash
rdc vault versions
rdc vault restore <version>
```

Obnovenie zverejní starý obsah ako novú verziu nad aktuálnou a každé zariadenie ju dostane pri ďalšom stiahnutí. `rdc vault status` ukazuje pripojenie a `rdc vault disable` ho odpojí.

## Súvisiace

- [Úložisko konfigurácií](/sk/docs/config-storage)
- [Kľúče a obnova úložiska konfigurácií](/sk/docs/config-storage-keys)
- [Štruktúra konfigurácie](/sk/docs/architecture-config)
