---
title: Časové okno bez dohledu a klíč stroje
description: "Nechte agenta pracovat přes noc, když u toho nikdo není: časové okno na 8, 12 nebo 24 hodin, nebo klíč stroje, a rizika obou možností."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: cs
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Ve výchozím nastavení se na strojích týmu nic neděje, když není nikdo přítomen. Správce týmu může agentovi povolit, aby po pevně danou dobu pracoval bez dohledu, a vlastník organizace může místo toho zapnout klíč stroje, který funguje nejvýše 30 dní. Obě možnosti platí jen pro opravy, které lze bezpečně provést automaticky ([Agentní provoz](/cs/docs/agentic-operations#findings)).

## Otevření časového okna

1. Při odemykání správce týmu zaškrtne **Nechat agenta pracovat, když tu nikdo není**.
2. Vyberte 8, 12 nebo 24 hodin.
3. Přečtěte si varování níže a zaškrtněte jeho políčko. Na začátku není zaškrtnuté a okno se otevře až po jeho zaškrtnutí. Přijetí se zaznamená spolu s verzí textu, časem, uživatelem a organizací. Když vyjde nová verze textu, je před dalším použitím potřeba nový souhlas.

Během časového okna:

- Vykonavatel otevírá ve své operační paměti schválené stroje a repozitáře a klíč SSH a nastavení konfigurace ([podrobnosti](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Schválení leží zapečetěné na serveru účtů, dokud nevyprší.
- Spouští kontroly v intervalu týmu a provádí jen opravy, které lze bezpečně provést automaticky.
- Každá jiná oprava a každá volba, při které by mohlo dojít ke ztrátě dat, čeká jako karta s otázkou v automatickém chatu a správci týmu dostanou oznámení a upozornění.
- Vykonavatel se hlásí každé 2 minuty. Okno, které se 10 minut neozve, se označí jako zastavené, vznikne nález o zastavení agenta a upozornění dostane správce, který okno otevřel, i správci týmu.

## Konec časového okna

Vykonavatel nezačne žádnou novou práci a požádá správce, který okno otevřel, aby vybral jednu ze dvou odpovědí. **Pokračovat do dokončení aktuální úlohy (nejvýše 2 hodiny)** nechá běžící úlohu pokračovat, dokud není hotová, nejpozději do vypršení schválení, a pak kontejner odstraní. **Odstranit kontejner hned** ho odstraní okamžitě. Když práce skončí, vykonavatel zahodí otevřené části konfigurace. Historie chatu agenta zůstane zachována.

## Rizika

Zatímco nikdo nedohlíží, může agent zastavit službu, odstranit data, kterých se oprava dotkne, nebo provést nesprávnou změnu. Rediacc používá AI a AI může dělat chyby. Na vše, co agent v časovém okně udělá, se vztahují Obchodní podmínky Rediacc.

Kroky, při kterých hrozí ztráta dat, nikdy nepokrývá časové okno, dočasné povolení ani udělené oprávnění. Každý z nich při spuštění položí vlastní otázku. Režim zůstává vypnutý pro všechny instalace, dokud Rediacc neoznačí platný text souhlasu jako zkontrolovaný, a do té doby je volba vypnutá s uvedením tohoto důvodu.

## Klíč stroje

Vlastník organizace může zapnout klíč, který drží stroj, pro kontroly bez dohledu bez časového okna. Ten otevírá schválené stroje a repozitáře, klíč SSH a nastavení konfigurace a nedrží klíč organizace. Má stejné omezení na bezpečné automatické opravy a stejnou podmínku kontroly textu.

Upozornění na nebezpečí je přísnější: dokud klíč neodvoláte nebo dokud nevyprší (nejpozději po 30 dnech), může klíč na stroji otevírat schválené stroje a repozitáře s jejich tajnými údaji. Přijetí se zaznamenává zvlášť a klíč je v seznamu s tlačítkem **Odvolat**. Ukradený klíč je narušení bezpečnosti a vlastník se o něm dozví z oznámení o narušení. Zapněte ho jen na stroji, který je důvěryhodný fyzicky i z hlediska správy.

## Související

- [Agentní provoz](/cs/docs/agentic-operations)
- [Bezpečnostní upozornění](/cs/docs/security-advisories)
- [Model zabezpečení](/cs/docs/security-model)
