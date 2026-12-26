---
title: Úlohy, tikety a dotazování
description: Jak příkazy na straně stroje běží jako úlohy, jak se k nim klienti znovu připojují a co se děje s navazujícími kroky
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: cs
sourceHash: "5d54f2b562339fb8"
---

# Úlohy, tikety a dotazování

Každý příkaz na straně stroje běží na stroji jako úloha. Přerušené spojení práci nikdy nezastaví a kterýkoli klient se může k úloze vrátit podle jejího id. Model spouštění popisuje stránka [Proxy a vykonavatel](/cs/docs/proxy-and-executor).

## Okno připojení

Vykonavatel streamuje události úlohy až 20 sekund a v tichých chvílích každých 10 sekund posílá signál, že úloha stále běží.

- Úloha, která skončí v tomto okně, vrátí výsledek v tomtéž požadavku.
- Delší úloha vrátí `state: running` s id úlohy, po řádku s názvem stroje a případnými překrývajícími se úlohami.

Klient se potom dotazuje na události za posledním řádkem, který viděl, mezi prázdnými odpověďmi prodlužuje pauzy a může úlohu zrušit. Obě volání uplatňují stejná pravidla jako příkaz, který úlohu spustil.

## Správa úloh z CLI

Každé spuštění zapíše tiket do konfiguračního adresáře CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` skončí s návratovým kódem úlohy. Pokud úloha uspěla, ale některý navazující krok selhal nebo stále čeká, příkaz skončí s kódem 1. Ctrl-C během sledování se odpojí a úlohu nezruší.

## Navazující kroky

Práce, která následuje po úloze, například zapsání výsledku do konfigurace nebo vypsání seznamu, je **krok** zaznamenaný na tiketu i na stroji. Krok se provede jednou, na tom místě, které jako první zjistí, že úloha skončila: v samotném příkazu, v `rdc job wait`, v upozornění vypsaném dalším příkazem nebo při dotazování vykonavatele.

- Krok pro úspěch se provede jen tehdy, když úloha uspěla. Krok pro selhání, například vrácení změn, se provede jen tehdy, když selhala nebo byla zrušena.
- Úloha, která skončí v okně připojení, dokončí své kroky, i když se klient odpojil.
- Kroky se provádějí jen pro konfiguraci, která úlohu spustila. Jakákoli jiná konfigurace ukazuje `N steps pending for config <name>`.
- Upozornění dalšího příkazu provádí čekající kroky až 20 sekund, jen při interaktivním textovém spuštění. S `-o json`, `-q` nebo přes MCP neprovede nic a na stderr vypíše `steps pending: rdc job wait <id>`.
- Krok, který se provádí až po skončení svého příkazu, neudělá nic, pokud se to, pro co byl určen, mezitím změnilo. Než něco natrvalo odstraní, zeptá se člověka u terminálu; když žádný člověk nemůže odpovědět, neodstraní to a uvede příkaz, který je třeba spustit.
- Dokud kroky čekají, služba běží dál, ale opozdí se záznamy DNS, synchronizace certifikátů, výpis adres URL po `repo up`, plány záloh u forku, migrace nebo obnovení a základní záznam pro další push. `rdc job list` ukazuje `steps pending`.

## Překrývající se úlohy

Spuštění, které se překrývá s běžící úlohou na stejném repozitáři nebo stroji, vypíše varování s příkazem, kterým se k ní připojíte. Když pravidla pro překryv spuštění odmítnou, příkaz skončí s kódem 15 (`BUSY`) a odmítnutí uvede překrývající se úlohy.

## Příkazy, které nejsou úlohami

Jako úlohy neběží interaktivní příkazy (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), přenosy na straně klienta (`repo sync upload`, `download` a `status`, `backup upload` a `download`), příkazy `job`, `serve`, `cluster kubeconfig` a `machine access push`. Místní části příkazů `machine provision` a `deprovision`, které provádí OpenTofu, běží na klientovi. Každý jiný příkaz na straně stroje je úloha.

## Uchovávání

| Úloha | Uchovává se |
|---|---|
| Dokončená úloha jen pro čtení | 1 hodinu |
| Jakákoli jiná dokončená úloha | 7 dní |
| Úloha s nevyzvednutým krokem | 7 dní |
| Běžící úloha | Nikdy se neuklízí |

Fronta uchovává nejvýše 2000 dokončených úloh a 256 MiB, nejstarší se uklízejí první a úlohy s nevyzvednutými kroky se přeskakují. Úklid se spouští při startu úlohy, nejvýše jednou za hodinu.

## Související

- [Proxy a vykonavatel](/cs/docs/proxy-and-executor)
- [Webová konzole](/cs/docs/web-console)
- [Přístup vykonavatele a propustky ke strojům](/cs/docs/proxy-and-executor-access)
