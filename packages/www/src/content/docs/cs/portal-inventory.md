---
title: "Inventář v portálu"
description: "Na první pohled vidíte, zda je každý server v pořádku: stavová karta pro každý stroj a využití úložiště záloh, strojů a AI kreditů."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: cs
sourceHash: "b94650f63e22fd33"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventář v portálu

Inventář je domovská stránka portálu na adrese **/account/dashboard**. Na první pohled odpovídá na dvě otázky: kolik z tarifu je využito a zda je každý stroj v pořádku.

## Pruh využití

Pruh nad kartami obsahuje tři dlaždice v tomto pořadí:

- **Úložiště záloh** ukazuje, kolik z kvóty tarifu zabírá hostované úložiště záloh. Když stroje za posledních 24 hodin ohlásí neúspěšné zálohy, přidá dlaždice jejich počet a počet strojů, které odpověděly.
- **Stroje** ukazuje, kolik strojů se počítá z počtu, který tarif pokrývá, a kolik jich je nových. Nový stroj se začne počítat po 7 dnech.
- **AI kredity** ukazuje zbývající kredity, nebo `Používáte vlastního poskytovatele`, když organizace provozuje vlastního poskytovatele modelů.

Každá dlaždice se vyplní, jakmile dorazí její odpověď, takže pomalá odpověď nikdy neblokuje ostatní.

## Karty strojů

Pod pruhem má každý stroj z odemčené konfigurace jednu kartu. Karta připojeného stroje ukazuje:

- Ukazatele **Datové úložiště**, **Paměť** a **Kontejnery**.
- Operační systém, počet vCPU a dobu běhu.
- Repozitáře seskupené podle stavu: běžící, připojené nebo zastavené.
- **Zálohy**: počet zálohovaných a ověřených repozitářů, stáří posledního běhu a varování, když běžící repozitář nemá zálohu.
- Štítky pro certifikáty a jejich nejbližší vypršení, poslední kontrolu úložiště (scrub) a platné licence.

U stroje, který neodpovídá, se zobrazí karta Offline s radou zkontrolovat, zda je zapnutý a dostupný. Tlačítko obnovení na kartě znovu načte jen tento stroj. **Zobrazit stroj** otevře vlastní stránku stroje.

Karty vyžadují odemčenou konfiguraci. Dokud je zamčená, stránka místo nich zobrazuje upozornění o zámku. Když tarif nezahrnuje webovou konzoli, stránka zobrazí odkaz na tarif, a když odemčená konfigurace neobsahuje žádný stroj, uvede to.

## Požadavek na navýšení

Každá dlaždice využití má pro správce organizace tlačítko **Požádat o více**. Otevře dialog s dotazem na požadované množství a volitelnou poznámkou. Odesláním se žádost podá a dlaždice pak místo tlačítka zobrazuje čekající množství. Pro každý druh může být současně otevřená jen jedna žádost.
