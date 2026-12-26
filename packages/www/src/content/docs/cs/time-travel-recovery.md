---
title: "Obnova zpět v čase"
description: "Obnovte ze snímků repozitáře data smazaná před týdny, i když je běžné zálohy už dávno nemají."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: cs
sourceHash: "e627d20115d988d3"
---

> **Když jiní o data přijdou navždy, vy se můžete vrátit v čase.**

**Poznámka:** Toto je **příklad použití**, který ukazuje, jak Rediacc takový problém řeší. Rediacc je startup. Jde o realistické scénáře, pro které je produkt postaven, ne o dokončené případové studie.

**Krizová situace:** Nový zaměstnanec před 3 týdny **omylem smazal** důležité řádky z vaší ostré databáze. Váš zálohovací systém uchovává jen 2 týdny historie. V běžném uspořádání jsou ta data pryč.

## Problém

Mehmet se stará o databázi velké e-shopové platformy. Jednoho rána si zákazníci začnou stěžovat, že záznamy o starších objednávkách **už nejsou vidět**. Začne pátrat. Nově přijatý vývojář před 3 týdny **omylem smazal** důležité řádky z ostré databáze, protože **se místo testovacího prostředí připojil k ostré databázi**. Klasická chyba. Každý DBA ji buď sám udělal, nebo viděl, jak ji udělal nováček.

**Stávající zálohovací systém:**
* Úplné zálohy se dělají jednou týdně
* **Přírůstkové zálohy** se zaznamenávají denně

**Dilema:** ke smazání došlo **dřív, než vznikla nejstarší dosud uchovávaná záloha**, takže ztracená data nejsou v žádném záložním souboru. Denní zálohy obsahují **jen změny za poslední 2 týdny**, takže **smazané řádky nelze obnovit**.

## Dopad krize

Kvůli ztraceným datům:
* Firma **nemůže vyřídit žádosti zákazníků o vrácení peněz**
* V platebním systému vznikají nesrovnalosti
* Stížnosti se rychle šíří po sociálních sítích

**Důsledky:**
* Tým zákaznické podpory je pod **obrovským tlakem**
* Pověst organizace je **rychle poškozována**
* Ruční obnova dat vrátí jen **část dat**

**Další potíž:**
* Aby snížila náklady na úložiště, uchovává organizace **jen zálohy za poslední 2 týdny**
* Smazaná data v **nedávných zálohách** nejsou

## Řešení s Rediacc

Takto vypadá stroj času, který si Mehmet s Rediacc postaví:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Snímky**
* Strategie zálohování pořídí každou hodinu snímek repozitáře a pravidla uchovávání snímky drží déle než 3 týdny
* Tyto snímky zachycují i okamžiky těsně před smazáním dat

### 2. **Návrat v čase**
* Mehmet vybere čas těsně před smazáním pomocí `rdc backup restore --at`
* Snímek starý 3 týdny se obnoví pod novým názvem vedle ostré databáze. Jak dlouho to trvá, závisí na jeho velikosti

### 3. **Úplná obnova**
* Obnovená kopie stále obsahuje smazané řádky. Mehmet je zkopíruje zpět do ostré databáze
* Obnovení nevrací tajné údaje uložené v Rediacc. Ty, které kopie potřebuje, nastaví Mehmet znovu pomocí `rdc repo secret set`

## Výsledek

* Smazané řádky jsou **zpět v ostré databázi**
* Ostrá databáze **během obnovení běžela dál**
* Každý hodinový snímek uložil **jen data, která se změnila**
