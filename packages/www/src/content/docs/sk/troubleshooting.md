---
title: "Riešenie problémov"
description: "Riešenia bežných problémov so SSH, nastavením, repozitármi, službami, Dockerom a terminálom a ako kontaktovať podporu."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: sk
sourceHash: "872f870150eec9b2"
---

# Riešenie problémov

Väčšina problémov sa prejaví na niekoľkých miestach: v pripojení SSH, pri nastavení stroja, v službách repozitára alebo v jeho démonovi Docker. Začnite príkazom `rdc doctor`, ktorý skontroluje CLI, agenta Rediacc, Docker a aktívnu konfiguráciu a skončí s kódom `0`, `1` (varovania) alebo `2` (chyby).

## Pripojenie SSH zlyhá

1. Otestujte pripojenie príkazom `rdc term connect server-1 -c "hostname"`. V jednom kroku overí DNS, port SSH aj overenie kľúčom.
2. Skontrolujte adresu, používateľa a port cez `rdc machine list`.
3. Pripojte sa ručne cez `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, aby ste odlíšili problém v CLI od problému v sieti.
4. Znova načítajte hostiteľské kľúče príkazom `rdc machine scan-keys server-1`.

## Nezhoda hostiteľského kľúča

Preinštalovaný server alebo zmenené kľúče SSH spôsobia chybu „host key verification failed“. Načítajte nové kľúče, čím sa aktualizuje aj konfigurácia:

```bash
rdc machine scan-keys server-1
```

## Nastavenie stroja zlyhá

- Používateľ SSH potrebuje `sudo` bez hesla.
- Na serveri musí byť voľné miesto na disku.
- Spustite nastavenie znova s `--debug`, aby ste videli podrobný výstup: `rdc machine setup server-1 --debug`.

Príčiny špecifické pre distribúcie (SELinux, AppArmor, správcovia balíčkov, chýbajúci modul jadra) nájdete na stránke [Riešenie problémov: distribúcie](/sk/docs/troubleshooting-distributions).

## Vytvorenie repozitára zlyhá

- Overte, či sa nastavenie stroja dokončilo, aby existovalo dátové úložisko.
- Skontrolujte voľné miesto na disku.
- Ak chýba agent Rediacc, spustite nastavenie znova a nainštaluje sa.

## Služby sa nespustia

1. Skontrolujte, či je Rediaccfile platný skript Bash.
2. Skontrolujte, či volá `renet compose --`, nie `docker compose` ([Služby](/sk/docs/services)).
3. Skontrolujte, či sa obrazy dajú stiahnuť, napríklad pomocou `renet compose -- pull` v `up()`.
4. Prečítajte záznamy kontajnerov:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Zamietnutý prístup

- Operácie s repozitármi bežia na serveri cez `sudo`, takže používateľ SSH ho musí mať povolené používať.
- Skontrolujte oprávnenia priečinka dátového úložiska.

## Problémy s Dockerom

Kontajnery v Dockeri hostiteľa namiesto Dockera repozitára, chýbajúcu sieť vnútri `docker run` a démona, ktorý po aktualizácii agenta Rediacc zlyháva, opisuje stránka [Riešenie problémov: Docker](/sk/docs/troubleshooting-docker).

## Chyby oprávnení vo VS Code

Chyba ako `scp: ... Permission denied` pri `rdc vscode connect` pochádza zo súborov, ktoré zostali po relácii so staršou verziou agenta Rediacc. Aktuálne verzie opravia vlastníctvo pri pripojení. Ak chyba pretrváva, [reštartujte démona repozitára](/sk/docs/troubleshooting-docker) a pripojte sa znova.

## Terminál sa neotvorí

- Spúšťajte príkazy priamo cez `rdc term connect server-1 -c "ls -la"`.
- Pridaním `--external` si vynútite samostatné okno terminálu.
- V Linuxe nainštalujte `gnome-terminal`, `xterm` alebo iný emulátor terminálu.

## Kontakt na podporu

Ak tieto riešenia nepomôžu, cez stránku Podpora v portáli (`/account/support`) pošlete správu tímu Rediacc. Odpoveď očakávajte do 48 hodín.

1. Spustite `rdc doctor` a odložte si jeho výstup.
2. Vyberte predmet: Všeobecná otázka, Technická podpora, Partnerstvo, Obnova po havárii alebo Iné.
3. Opíšte problém a uveďte príkaz, text chyby a dotknutý stroj.
4. Vyberte **Odoslať správu**.

## Súvisiace

- [Monitorovanie](/sk/docs/monitoring)
- [Riešenie problémov: Docker](/sk/docs/troubleshooting-docker)
- [Služby](/sk/docs/services)
- [Požiadavky](/sk/docs/requirements)
