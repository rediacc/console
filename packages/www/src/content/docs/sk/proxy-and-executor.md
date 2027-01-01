---
title: "Proxy a vykonávač"
description: "Ako príkazy z prehliadača a tenkého klienta bežia cez službu príkazov, ktorá preukáže svoju identitu skôr, než sa jej čokoľvek pošle"
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: sk
sourceHash: "fdd407b762b26c62"
---

# Proxy a vykonávač

Predvolene beží `rdc` na stroji prevádzkovateľa s jeho konfiguráciou a kľúčmi SSH a k serverom sa pripája priamo. Model proxy to rozdeľuje na dve časti: tenkého klienta a **príkazovú službu** (vykonávača), ktorá prácu vykonáva. Tlačidlo Spustiť vo [webovej konzole](/sk/docs/web-console) aj prepínač `--proxy` v CLI sú tencí klienti a hovoria rovnakým protokolom.

## Zámer príkazu

Tenký klient posiela identifikátor príkazu (jeho cestu v kontrakte CLI, napríklad `repo up`) a jeho parametre. Príkazová služba nájde príkaz v tom istom kontrakte a spustí ho cez vlastné spojenie SSH. Výstup sa priebežne prenáša späť klientovi.

Príkazová služba je CLI spustené ako server cez `rdc serve`, v jednom z dvoch umiestnení:

- **`--mode daemon`** beží na hostiteľovi, ktorý ovláda organizácia, a zaregistruje sa ako každé CLI (pozrite si [Registráciu a synchronizáciu](/sk/docs/config-storage-sync)). SSH nikdy neopustí sieť organizácie a žiadny systém Rediacc nevidí tajomstvo. Potrebuje `REDIACC_TOKEN` nastavený na token účtu s oprávneniami `proxy:exec` a `audit:write`, ktorý vytvoril vlastník alebo správca, a počúva na `127.0.0.1`, pokiaľ `--host` neurčí inak. Adresa mimo loopbacku sa odmietne, ak nezadáte `--tls-cert` a `--tls-key`. V tom prípade démon poskytuje HTTPS, takže bearer tokeny nikdy neputujú sieťou v otvorenom tvare.
- **`--mode container`** beží v kontajneri, ktorý hosťuje Rediacc v každom regióne, pre každú organizáciu v samostatnom. Neukladá žiadny kľúč konfigurácie. Počas práce otvára vo svojej operačnej pamäti časti konfigurácie: [čo otvára a na ako dlho](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Hosťované relácie

Hosťovaná príkazová služba nikdy nedostane kľúč organizácie.

1. **Preukázaná identita.** Služba podpíše svoju ponuku relácie a prehliadač alebo CLI overí podpis voči kľúčom zabudovaným v klientovi. Prepísaná ponuka kontrolou neprejde a nič sa jej neodošle.
2. **Viazaná relácia.** Materiál odoslaný pre jednu reláciu, organizáciu a cieľ sa v inej neotvorí.
3. **Kľúče k častiam konfigurácie.** Pri každom príkaze klient pošle príkaz, jeho schválenie a kľúče tých častí konfigurácie, ktoré preň služba otvára. Služba tieto časti drží, kým sa príkaz neskončí. AI chat, plánované spustenia a vzdialené MCP majú [vlastné pravidlá](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Zapečatený výstup.** Výstup sa vracia zašifrovaný, takže server účtov a edge prenášajú iba šifrovaný text.
5. **Limity.** Relácia sa skončí po 30 minútach nečinnosti, najneskôr po 8 hodinách a keď sa konfigurácia v prehliadači zamkne.

Relácia patrí jednému povoleniu a jednému tímu. Používateľ v dvoch tímoch dostane dve relácie s dvoma konfiguráciami a konfigurácia jedného tímu sa nikdy neposkytne druhému. Povolenie platí 30 minút od posledného použitia. Keď vykonávač reláciu už nepozná (`EXECUTOR_SESSION_UNKNOWN`, napríklad po reštarte), CLI otvorí novú a príkaz raz zopakuje.

Nebezpečné príkazy nesú schválenie podpísané schvaľovacím kľúčom člena presne pre daný príkaz a služba každé schválenie použije iba raz. Práca bez dozoru, napríklad plánované rutiny a povolenia agenta, dostane stroje a repozitáre schválené pre ňu spolu s kľúčom SSH, nastaveniami a stavovou časťou konfigurácie.

## Zmeny konfigurácie

Príkaz, ktorý do konfigurácie pridáva repozitár, napríklad `repo create` alebo `repo fork`, uloží zmenu do úložiska konfigurácií skôr, než sa dotkne stroja. `repo delete` pracuje najprv na stroji a konfiguráciu zmení až potom. Ak túto zmenu nemožno uložiť, záznam zostane a druhé `rdc repo delete` bez `--proxy` to vyrieši. Hosťovaná služba nemá žiadny kľúč, ktorým by mohla uložiť konfiguráciu. Vráti zmenu a prehliadač alebo `rdc` ju skontroluje a uloží, a to v rozsahu toho, čo smie meniť tím člena. Súbežná zmena z iného zariadenia sa zlúči a zápis sa zopakuje. Zmena cez vzdialené MCP čaká zapečatená, kým ju človek neschváli v prehliadači. Keď sa nový repozitár nedá uložiť, príkaz sa zastaví ešte pred akoukoľvek prácou na stroji a nahlási `CONFIG_WRITE_UNAVAILABLE` alebo `CONFIG_WRITE_FAILED`, takže žiadny zväzok ani fork neexistuje bez záznamu v konfigurácii. Vypršanie času alebo stratené spojenie nikdy neodstráni záznam repozitára, ktorého úloha môže ešte bežať. Príkaz, ktorý niečo mení, zlyhá aj s `AUDIT_UNAVAILABLE`, keď sa jeho auditnú udalosť nepodarí doručiť.

## Čo sa dá spustiť cez proxy

Každý príkaz v kontrakte má príznak `proxyCapable` a príkazová služba ho presadzuje bez ohľadu na to, čo pošle klient.

| Druh príkazu | Dá sa cez proxy |
|---|:---:|
| Príkazy na strojoch, neinteraktívne (nasadenie, zálohovanie, stav, logy) | Áno |
| Príkazy nad konfiguráciou, v kontrakte označené na vzdialené použitie (napríklad `config show`, `config set`, `machine add`) | Áno |
| Príkazy nad konfiguráciou bez označenia (napríklad `config edit`; webová konzola ich posiela do svojho editora konfigurácie) | Nie |
| Interaktívne (terminály, relácie VS Code) | Nie, chýba TTY |
| Prenosy na strane klienta, napríklad `rdc repo sync` | Nie, vykonávač nemá prístup k súborom klienta |

Webová konzola číta ten istý príznak a podľa neho rozhoduje, či príkaz dostane tlačidlo Spustiť.

## Schválenie prístupovým kľúčom s `--proxy`

Keď príkaz potrebuje prístupový kľúč, napríklad pri zmene originálnej aplikácie, `rdc --proxy` vypíše odkaz na schvaľovaciu stránku, QR kód a kontrolný kód a čaká. Stránka ukazuje rovnaký kontrolný kód; pred potvrdením sa oba porovnajú. Schválenie platí presne pre tento príkaz, ktorý sa potom vykoná raz. Príkaz, ktorý položí otázku, skončí bez akejkoľvek zmeny. Odpoveď áno spustí nový beh s vlastným schválením. Niektoré príkazy sa takto schváliť nedajú a sú odmietnuté, medzi nimi tie, ktoré neuvádzajú server, napríklad príkazy pre klaster alebo dátové úložisko, a tiež `rdc repo migrate`. Agent AI ani skript bez terminálu výzvu nedostane.

## Známe stroje a prístup

Príkazová služba odmietne stroj bez zaznamenanej identity hostiteľa (`SSH_HOST_KEY_UNPINNED`). Zaznamenajte ju raz cez `rdc machine scan-keys <machine>` alebo potvrďte odtlačok vo webovej konzole. Priepustky strojov, obmedzenia zdrojových adries a ich chyby opisuje [Prístup vykonávača a priepustky strojov](/sk/docs/proxy-and-executor-access).

## Úlohy

Každý príkaz na stroji beží ako úloha na stroji, takže prerušené spojenie prácu nikdy nezastaví. Krátke úlohy vrátia výsledok v tej istej požiadavke a dlhšie vrátia ID úlohy, na ktorú sa dá dopytovať alebo počkať. Pozrite si [Úlohy, tikety a dopytovanie](/sk/docs/proxy-and-executor-jobs).

## Súvisiace

- [Webová konzola](/sk/docs/web-console)
- [Úložisko konfigurácií](/sk/docs/config-storage)
- [Bezpečnostný model](/sk/docs/security-model)
