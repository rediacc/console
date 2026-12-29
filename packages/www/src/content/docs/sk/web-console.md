---
title: "Webová konzola"
description: "Ovládajte celé CLI rdc z prehliadača pomocou formulárov, výberov zdrojov, schvaľovania a histórie spustení"
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: sk
sourceHash: "e6ce3d4fb23bbd02"
---

# Webová konzola

Webová konzola je rozhranie v prehliadači nad CLI `rdc` na `/account/console`. Generuje sa z kontraktu CLI, takže každý príkaz má formulár s overením vstupov a výberom zdrojov a nové príkazy sa objavia automaticky. Príkazy, ktoré [môžu bežať cez proxy](/sk/docs/proxy-and-executor#what-can-run-through-a-proxy), majú aj tlačidlo Spustiť.

Konzola je platená funkcia, v balíku Free je skrytá a prístup závisí od roly, takže správca organizácie určuje, kto ju vidí.

## Odomknutie konfigurácie

Konzola číta stroje, repozitáre a ďalšie zdroje zo šifrovaného [úložiska konfigurácií](/sk/docs/config-storage) a dešifruje ich v prehliadači.

- **Keď je zamknutá**, môžete prezerať katalóg príkazov aj každý formulár.
- **Keď je odomknutá**, príkazy sa spúšťajú a výbery sa naplnia z konfigurácie. Odomyká sa odomykacím kľúčom alebo kódom na obnovenie.

Jedno odomknutie slúži všetkým otvoreným kartám a po opätovnom načítaní stránka zostane odomknutá. Tajomstvá sa zobrazujú maskované a odhaľuje sa vždy jedna hodnota na 2 minúty. Konfigurácia sa zamkne na požiadanie, pri odhlásení alebo po čase nečinnosti, ktorý si zvolí člen (5 minút až 4 hodiny, predvolene 30 minút), s hornou hranicou od organizácie. Keď má tím viacero konfigurácií, konzola otvorí predvolenú konfiguráciu tímu. Pozrite si [Konfigurácie podľa tímov](/sk/docs/config-storage#configs-per-team).

## Spustenie príkazu

1. Nájdite príkaz v katalógu alebo v palete príkazov (Cmd-K alebo Ctrl-K).
2. Vyplňte formulár. Výbery ponúkajú stroje, repozitáre, dátové úložiská, úložiská, klastre, poskytovateľov cloudu a stratégie zálohovania, prijíma sa aj ručne zadaná hodnota.
3. Kliknite na **Spustiť**. Ak sa príkaz najprv pýta, otázka sa zobrazí na stránke pod formulárom ([Schvaľovanie](#approvals)). Príkaz a kľúče tých častí konfigurácie, ktoré preň služba otvára, putujú do služby príkazov zašifrované a výstup sa priebežne prenáša späť. Pozrite si, [čo hosťovaná služba príkazov otvára a na ako dlho](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Zodpovedajúci riadok príkazu CLI zobrazený na formulári skopírujte do terminálu alebo skriptu.

Spustenie sa zobrazuje ako karta, s krokmi a výsledkom na karte **Spustenie** a s vypísaným textom na karte **Výstup**. Dlhý príkaz pokračuje na pozadí a stránku možno opustiť. Ak sa medzitým konfigurácia uzamkne, karta si vyžiada odomknutie a potom pokračuje.

Výbery na seba nadväzujú: výber stroja zúži výber repozitára na tento stroj a nástroj na zostavenie referencie zloží `name:tag@machine`. Niektoré výbery spúšťajú príkaz naživo, napríklad kontajnery na stroji.

Mnohé príkazy, ktoré menia konfiguráciu, napríklad `config set` alebo `machine add`, bežia v službe príkazov tiež. Služba vráti zmenu a prehliadač ju skontroluje a uloží. Príkazy, ktoré tam bežať nemôžu, napríklad `config edit`, idú do editora konfigurácie v konzole, kde sa zmena zašifruje a odošle. Ktoré príkazy sa spúšťajú vzdialene, opisuje [Proxy a vykonávač](/sk/docs/proxy-and-executor).

## Napísanie príkazu

Textové pole asistenta prijíma aj príkazy, na svojej vlastnej stránke aj v paneli vedľa každej inej stránky. Riadok, ktorý sa začína na `rdc`, sa spustí priamo a žiadny model sa nepýta. Napísaním `/` sa otvorí ponuka s príkazmi a receptmi. Pozrite si [Príkazy v textovom poli](/sk/docs/ai-console#commands-in-the-text-box).

## Recepty

Recept vedie úlohou po jednej otázke, napríklad prvý server, kópia aplikácie alebo záloha s testom. Recepty sa nachádzajú nad zoznamom všetkých príkazov, v časti **Začíname**, v prázdnom chate a v ponuke pod `/`.

1. Vyberte recept. Karta uvádza, čo robí, ktoré príkazy tu spúšťa a čo po ňom zostane.
2. Na každú otázku odpovedzte **Áno** alebo **Teraz nie**. Pýta sa len na to, čo v tomto systéme chýba, a každý príkaz žiada o schválenia, ktoré potrebuje vždy.
3. Na konci recept ponúkne odstrániť to, čo vytvoril, alebo to ponechať.

Recept pokračuje aj po otvorení inej stránky. **Teraz nie** ho ukončí a vymenuje, čo sa dovtedy vytvorilo.

## Schvaľovanie

Nebezpečný príkaz mení alebo odstraňuje údaje na stroji alebo v repozitári a potrebuje schválenie.

- **Bezpečný režim (predvolený).** Konzola zobrazí celý príkaz a vyžiada jedno potvrdenie schvaľovacím kľúčom, platné pre tento príkaz jedenkrát. Príkaz, ktorý niečo ničí, žiada aj o ručne napísaný názov cieľa.
- **Rizikové povolenie.** Keď ho povolí organizácia, člen ho zapne na 15 minút až 8 hodín. Banner zobrazuje čas skončenia a režim sa skončí skôr, keď sa konfigurácia zamkne.
- **Nevzťahuje sa.** Zmeny hlavných (grand) repozitárov a odstránenie celého repozitára vyžadujú schválenie aj vtedy, keď je Rizikové povolenie zapnuté, a Rizikové povolenie sa nevzťahuje na príkazy, ktoré navrhne AI. AI sa pred niektorými krokmi pýta člena a iné kroky môžu prebehnúť bez otázky.

Predvolene schvaľuje aj odomykací prístupový kľúč. Pozrite si [Odomykacie a schvaľovacie kľúče](/sk/docs/config-storage#unlock-keys-and-approval-keys).

## Pridanie stroja

Príkazová služba sa pripája iba k strojom so zaznamenanou identitou hostiteľa. Pri novom stroji konzola zobrazí odtlačok a správca ho raz potvrdí. Zmenený hostiteľský kľúč sa odmieta, kým správca nepotvrdí nový.

## Navigácia

- **Príkazy** v ponuke obsahujú recepty, po jednej dlaždici pre každý druh prostriedkov a všetky príkazy.
- **Stránky zdrojov** vypisujú stroje, repozitáre a úlohy, s príkazmi pripojenými ako akcie.
- **[Spustenia](/sk/docs/portal-runs)** uchovávajú príkazy za posledných 30 dní, aby ste si mohli prezrieť výsledok a spustiť príkaz znova.

## Súvisiace

- [Úložisko konfigurácií](/sk/docs/config-storage)
- [Proxy a vykonávač](/sk/docs/proxy-and-executor)
- [Bezpečnostný model](/sk/docs/security-model)
