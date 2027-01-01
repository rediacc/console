---
title: "Bezpečnostný model: schvaľovanie, zmena kľúča a obnova"
description: "Prečo niektoré príkazy chcú potvrdenie prístupovým kľúčom, ako ich povoliť až na 8 hodín, čo spraví zmena kľúča a čo sa dá obnoviť."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: sk
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Bezpečnostný model: schvaľovanie, zmena kľúča a obnova

Táto stránka opisuje prístupové kľúče, ktoré odomykajú a schvaľujú, režimy schvaľovania nebezpečných príkazov, zmenu kľúča a obnovu. Širší model je na stránke [Bezpečnostný model](/sk/docs/security-model).

## Úlohy prístupových kľúčov

| Úloha | Prístupový kľúč | Účel |
|---|---|---|
| Odomykací kľúč | Prístupový kľúč s PRF: bezpečnostný kľúč, telefón, iCloud Keychain, Google Password Manager, 1Password | Otvára konfiguráciu |
| Schvaľovací kľúč | Ľubovoľný prístupový kľúč vrátane Bitwarden | Podpisuje schválenia, konfiguráciu nikdy neotvára |

Predvolene robí obe úlohy jeden prístupový kľúč, ak dokáže odomykať. Člen alebo organizácia môže vyžadovať samostatný schvaľovací kľúč. Každý člen má kód na obnovenie. Odporúča sa samostatný schvaľovací kľúč na inom zariadení.

## Schvaľovanie

- **Bezpečný režim (predvolený).** Jedno potvrdenie na každý nebezpečný príkaz. Každé schválenie podpisuje presne tento príkaz a platí raz.
- **Rizikové povolenie.** Povoľuje ho organizácia (predvolene vypnuté). Člen ho zapne na 15 minút až 8 hodín. V tom čase sa nebezpečné príkazy spúšťajú bez potvrdenia, okrem výnimiek uvedených nižšie. Počas platnosti sa zobrazuje banner a skončí sa, keď sa konfigurácia zamkne.
- **Nevzťahuje sa.** Zmeny hlavných (grand) repozitárov a odstránenie celého repozitára vyžadujú schválenie aj vtedy, keď je Rizikové povolenie zapnuté, a Rizikové povolenie sa nevzťahuje na príkazy, ktoré navrhne AI. AI sa pred niektorými krokmi pýta člena a iné kroky môžu prebehnúť bez otázky.
- **Plánované rutiny.** Bezpečnostné kontroly, zálohy a kontroly stavu uplatňujú len typy opráv, ktoré správca vopred schválil, a len na schválených strojoch a repozitároch. Všetko ostatné čaká na človeka.

## Ktoré príkazy vyžadujú prístupový kľúč

Vo webovej konzole tieto príkazy vyžadujú prístupový kľúč. Každý iný príkaz sa spustí bez neho. Náhľad (`--dry-run` alebo príkaz, ktorý len zobrazuje náhľad, kým nedostane `--apply`) nič nemení a prístupový kľúč nepotrebuje.

| Oblasť | Príkazy |
|---|---|
| Repozitáre | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Zálohy | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Stroje | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Klastre a dátové úložiská | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfigurácia a trezor | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Ostatné | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Niektoré príkazy ho vyžadujú len v určitých prípadoch:

- **Pri pôvodnom repozitári, nie pri kópii:** `repo merge` a `repo pull`.
- **S prepínačom, ktorý kúpi stroj:** `repo push --provision` a `repo migrate --provision`.
- **S prepínačom, ktorý zahodí dáta:** `ops up --discard-snapshots` a `ops up --discard-disks`.
- **S prepínačom, ktorý príkazu pre stroj dovolí urobiť viac:** `machine repair --with-backup`, `machine repair --window-override` a `machine restart-services --include-docker`.
- **S heslom na prvé prihlásenie k stroju:** `machine add --password`.

Zoznam hovorí, ako sa príkaz potvrdzuje, a nie to, že každý príkaz sa dá spustiť vo webovej konzole.

### rdc v termináli

Organizácia môže nastaviť, aby `rdc` vyžadoval prístupový kľúč aj v termináli. Slúži na to prepínač **Vyžadovať prístupový kľúč v termináli** na stránke Zabezpečenie organizácie. Organizácie vytvorené od verzie 5.0.0 ho majú od začiatku zapnutý a staršie ho majú od začiatku vypnutý. Vlastník alebo správca ho zapína po potvrdení svojej totožnosti a vypína prístupovým kľúčom.

Keď je prepínač zapnutý:

- `rdc` vyžaduje prístupový kľúč pri tých istých príkazoch ako webová konzola a tiež vtedy, keď príkaz zobrazuje tajný údaj (`--reveal`) alebo pripája konfiguráciu pomocou tajomstva stroja (`vault enable --machine-secret`).
- `rdc` vypíše odkaz a kontrolný kód. Otvorte odkaz v prehliadači alebo v telefóne, porovnajte kód a potvrďte prístupovým kľúčom. Potom príkaz pokračuje.
- Prístupový kľúč vyžaduje len konfigurácia z trezora. Konfigurácia, ktorá je iba súborom v počítači, ho nevyžaduje nikdy.
- Skript, naplánovaná úloha a počítač pripojený pomocou tajomstva stroja tieto príkazy spustiť nemôžu, pretože tam nie je nikto, kto by odpovedal. `rdc` hneď skončí s chybou. Jedinou cestou je pre ne vypnúť prepínač pre celú organizáciu.
- Človek bez prístupového kľúča dostane hneď chybu. Pridá si prístupový kľúč na stránke Trezor a spustí príkaz znova. Kto je jediným vlastníkom organizácie a nemá prístupový kľúč, urobí najprv to isté, a to aj kvôli vypnutiu prepínača.

Prepínač chráni pred omylmi. Nezastaví niekoho, kto má ukradnuté zariadenie: `rdc` vo verzii staršej ako 5.0.0 sa nepýta a niekým upravená verzia môže otázku vynechať. Chráňte zariadenia šifrovaním disku a zámkom obrazovky a stratené zariadenie hneď odoberte.

## Zmena kľúča

Zmena kľúča organizácie má štyri účinky:

1. Nový kľúč dostane každý súčasný člen, ktorého kód správca porovnal.
2. Každá konfigurácia a jej história sa prešifrujú novým kľúčom.
3. Vlastné tajomstvo servera sa vymení.
4. Odobratí členovia nedostanú nič.

Dva kódy sa porovnávajú telefonicky alebo osobne: správca zadá kód každého člena a každý člen zadá kód trezoru skôr, než sa nový kľúč použije. Server nezobrazuje ani jeden z týchto kódov. Organizácia môže namiesto toho po zmene kľúča znova pozvať všetkých členov.

## Čo sa dá obnoviť

![Cesty odomknutia a obnovy](/img/security-unlock-recovery.svg)

| Situácia | Obnova |
|---|---|
| Stratený odomykací kľúč, samostatný schvaľovací kľúč poruke | Odomknite súpravou na obnovenie, stratený kľúč odoberte schvaľovacím kľúčom a potom pridajte nový odomykací kľúč |
| Stratený odomykací kľúč, žiadny schvaľovací kľúč | Odomknite súpravou na obnovenie a na stránke **Sloty kľúčov** nahláste stratu kľúča. Odobrať ho možno po 3 až 7 dňoch, potom pridajte nový odomykací kľúč |
| Stratená súprava | Vygenerujte ju znova pomocou funkčného odomykacieho kľúča. Starý výtlačok prestane platiť |
| Stratené všetko | Vlastník alebo správca člena znova pridá |
| Posledný držiteľ kľúča stratí všetko | Nedá sa obnoviť, preto Rediacc žiada o súpravu na obnovenie a druhého držiteľa kľúča |
| Člen bol odobratý | Jeho kľúče a tokeny sa okamžite zrušia |

Server odmietne odstránenie odomykacieho kľúča, odobratie člena alebo odchod člena, ak by zostali menej ako dvaja držitelia kľúča a žiadny kód na obnovenie.

## Súvisiace

- [Bezpečnostný model](/sk/docs/security-model)
- [Bezpečnostné upozornenia](/sk/docs/security-advisories#approvals)
- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
