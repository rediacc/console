---
title: Úlohy, tikety a dopytovanie
description: Ako príkazy na strane stroja bežia ako úlohy, ako sa klienti znova pripájajú a čo sa deje s nadväzujúcimi krokmi
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: sk
sourceHash: "5d54f2b562339fb8"
---

# Úlohy, tikety a dopytovanie

Každý príkaz na strane stroja beží na stroji ako úloha. Prerušené spojenie prácu nikdy nezastaví a ktorýkoľvek klient môže úlohu znova prevziať podľa jej ID. Model vykonávania opisuje [Proxy a vykonávač](/sk/docs/proxy-and-executor).

## Okno pripojenia

Vykonávač posiela udalosti úlohy priebežne až 20 sekúnd a počas ticha každých 10 sekúnd pošle signál, že spojenie žije (heartbeat).

- Úloha, ktorá sa skončí v rámci okna, vráti výsledok v tej istej požiadavke.
- Dlhšia úloha vráti `state: running` s ID úlohy, a to po riadku s názvom stroja a prípadnými prekrývajúcimi sa úlohami.

Klient sa potom dopytuje na udalosti po poslednom riadku, ktorý videl, medzi prázdnymi odpoveďami predlžuje pauzy a môže úlohu zrušiť. Obe volania uplatňujú rovnakú politiku ako príkaz, ktorý úlohu spustil.

## Správa úloh z CLI

Každé spustenie zapíše tiket do konfiguračného priečinka CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` sa skončí s návratovým kódom úlohy. Ak úloha uspela, ale niektorý nadväzujúci krok zlyhal alebo ešte čaká, príkaz sa skončí s kódom 1. Ctrl-C počas sledovania sa odpojí, ale úlohu nezruší.

## Nadväzujúce kroky

Práca, ktorá nasleduje po úlohe, napríklad zapísanie výsledku do konfigurácie alebo vypísanie zoznamu, je **krok** zaznamenaný na tikete aj na stroji. Krok sa vykoná raz, na mieste, ktoré ako prvé uvidí, že úloha sa skončila: v samotnom príkaze, v `rdc job wait`, v oznámení vypísanom ďalším príkazom alebo pri dopytovaní vykonávača.

- Krok pre úspech sa vykoná iba vtedy, keď úloha uspela. Krok pre zlyhanie, napríklad návrat späť, sa vykoná iba vtedy, keď zlyhala alebo bola zrušená.
- Úloha, ktorá sa skončí v rámci okna pripojenia, dokončí svoje kroky, aj keď sa klient odpojil.
- Kroky sa vykonávajú iba pre konfiguráciu, ktorá úlohu spustila. Každá iná konfigurácia zobrazí `N steps pending for config <name>`.
- Oznámenie ďalšieho príkazu vykonáva čakajúce kroky až 20 sekúnd, a to iba pri interaktívnom textovom behu. Pri `-o json`, `-q` alebo MCP nevykoná nič a na stderr vypíše `steps pending: rdc job wait <id>`.
- Krok, ktorý sa vykonáva až po skončení svojho príkazu, neurobí nič, ak sa to, na čo bol určený, medzitým zmenilo. Skôr než niečo natrvalo odstráni, opýta sa človeka pri termináli; keď žiadny človek nemôže odpovedať, neodstráni to a uvedie príkaz, ktorý treba spustiť.
- Kým kroky čakajú, služba beží ďalej, ale názvy DNS, synchronizácia certifikátov, zoznam URL po `repo up`, plány záloh forku, migrácie alebo obnovenia a základný záznam pre ďalší push sa oneskoria. `rdc job list` zobrazuje `steps pending`.

## Prekrývajúce sa úlohy

Spustenie, ktoré sa prekrýva s bežiacou úlohou na tom istom repozitári alebo stroji, vypíše upozornenie s príkazom, ktorým sa k nej pripojíte. Keď politika prekrývania spustenie odmietne, príkaz sa skončí s kódom 15 (`BUSY`) a odmietnutie vymenuje prekrývajúce sa úlohy.

## Príkazy, ktoré nie sú úlohami

Interaktívne príkazy (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), prenosy na strane klienta (`repo sync upload`, `download` a `status`, `backup upload` a `download`), príkazy `job`, `serve`, `cluster kubeconfig` a `machine access push` nebežia ako úlohy. Lokálne časti OpenTofu príkazov `machine provision` a `deprovision` bežia u klienta. Každý iný príkaz na strane stroja je úloha.

## Uchovávanie

| Úloha | Uchováva sa |
|---|---|
| Dokončená úloha iba na čítanie | 1 hodinu |
| Každá iná dokončená úloha | 7 dní |
| Úloha s neprevzatým krokom | 7 dní |
| Bežiaca úloha | Nikdy sa neodstráni |

Úložný priestor úloh pojme najviac 2000 dokončených úloh a 256 MiB. Odstraňuje sa od najstarších a úlohy s neprevzatými krokmi sa preskakujú. Upratovanie sa spúšťa pri začatí úlohy, najviac raz za hodinu.

## Súvisiace

- [Proxy a vykonávač](/sk/docs/proxy-and-executor)
- [Webová konzola](/sk/docs/web-console)
- [Prístup vykonávača a priepustky strojov](/sk/docs/proxy-and-executor-access)
