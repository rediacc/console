---
title: Škálování zastaralých databází
description: "Škálujte zastaralé databáze bez migrace: data pravidelně kopírujte na další servery a rozdělte mezi ně dotazy pro čtení."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: cs
sourceHash: "2655892f756dd63a"
---

> **Vaše zastaralá databáze vás brzdí. Osvoboďte se, aniž byste ji rozbili.**

**Poznámka:** Toto je **příklad použití**, který ukazuje, jak může Rediacc tento problém řešit. Rediacc je startup a tyto scénáře jsou možná použití, ne dokončené případové studie.

**Krizový scénář:** Počet serverů se s Kubernetes zvýšil desetkrát, ale výkon jen dvojnásobně. Zákazníci si stěžovali na pomalé dotazy, náklady rostly bez uspokojivých výsledků a v sázce byla pověst.

## Problém

Služby organizace v cloudovém prostředí **reagovaly jen s obtížemi**. Softwarový tým proto:
* Provedl **horizontální škálování s Kubernetes** a **zvýšil počet serverů desetkrát**
* Dosáhl však jen **dvojnásobného zlepšení výkonu**

**Nalezení úzkého hrdla:**
* Ukázalo se, že zdrojem potíží je **zastaralá databáze, kterou nelze škálovat**
* Databáze neuměla pracovat distribuovaně jako moderní architektury

**Dilema:**
* Přechod na moderní databázi **mohl trvat roky** → Vyžadoval přepsání kódu, migraci dat a testování
* Ztráta peněz a času byla nepřijatelná

## Dopad krize

* Zákazníci si stěžují na **pomalé dotazy**
* Náklady na servery rostou, ale **výkon není uspokojivý**
* Na konkurenčním trhu roste riziko **ztráty pověsti**

## Řešení s Rediacc

Systémový inženýr Yüksel využívá funkci křížového zálohování v Rediacc:

![Škálování zastaralé databáze](/img/legacy-scaling.svg)

### 1. **Pravidelné kopie dat**
* Změny v zastaralé databázi se na další servery přenášely **v intervalech 10 až 15 minut**
* Přenášejí se **jen změněná data**, ne celá databáze

### 2. **Rozdělení dotazů**
* Dotazy pro čtení se **rozdělily mezi více strojů**. V clusteru je rozděluje Rediacc. U samostatných serverů je tam musí posílat aplikace
* Zápisy zůstaly **v hlavní databázi**, aby byla zachována konzistence

### 3. **Škálování s nízkými náklady**
* Zastaralou databázi doplnily další servery, **aniž by se měnila**
* Nebylo potřeba kupovat nový hardware → **Cloudové servery si firma pronajímala po hodinách**, aby optimalizovala náklady

## Výsledek

**Vyšší výkon:**
* Dotazy pro čtení se rozkládají na několik serverů, takže hlavní databáze jich vyřizuje méně
* Podle potřeby lze přidat další servery pro dotazy pro čtení

**Kontrola nákladů:**
* Zastaralý systém se nemusel přepisovat → **Finanční prostředky zůstaly zachované**

**Úspora času:**
* Není potřeba přepisování ani přechod na jinou databázi
* Kopie jsou staré až 15 minut. To se hodí pro sestavy a vyhledávání, ne pro dotazy, které potřebují nejnovější data
