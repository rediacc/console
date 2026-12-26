---
title: "Forenzní analýza: důkazy zevnitř kompromitovaného repozitáře"
description: "Zaznamenávejte síťové toky a otevření citlivých souborů pro každý repozitář na zvolené úrovni záznamu, uchované jako podepsané a zřetězené důkazy, které kompromitaci přečkají."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: cs
sourceHash: "a4fb641949a85020"
---

# Forenzní analýza

Forenzní analýza odpovídá na dvě otázky po kompromitaci softwaru uvnitř repozitáře: kdy byla data odnesena a která data to byla. Rediacc nedokáže opravit zranitelnost v softwaru třetí strany, proto zaznamenává důkazy, které kompromitaci přečkají. Sběrač na stroji zapisuje záznamy mimo repozitář a ty se odesílají do úložiště, které správci zákazníka nemohou měnit. Na účtech, které hostuje Rediacc, je toto úložiště plánované a zatím není dostupné, takže se tam žádné záznamy neuchovávají.

Záznamy dokazují objem, cíl a čas, ne obsah. Pracuje s nimi [postup reakce na incident](/cs/docs/incident-response) a [zprávy o incidentu](/cs/docs/incident-reports) z nich vytvářejí podepsané dokumenty pro regulační orgán.

## Co se zaznamenává

Záznam se nastavuje pro každý repozitář.

| Záznam | Obsah |
|---|---|
| Síťový tok | Čas, proces, cílová adresa a port, protokol, odeslané a přijaté bajty, DNS název, ASN a země, pokud jsou známé |
| Otevření souboru | Čas, proces a cesta, u cesty na seznamu citlivých cest |
| Kontrolní signál | Podepsaná značka v každé dávce, takže zastavený sběrač se projeví jako mezera, ne jako klid |

Výchozí seznam citlivých cest zahrnuje soubory `.env`, klíče, certifikáty, databáze hesel a výpisy databází. Repozitář může seznam rozšířit nebo nahradit. Přenášená data ani obsah souborů se nikdy nezaznamenávají.

## Nastavte úroveň záznamu

Každý repozitář má jednu úroveň. Vyšší úroveň zaznamenává všechno, co nižší.

| Úroveň | Zaznamenává se |
|---|---|
| `basic` | Souhrn každých 5 minut pro každý cíl, port a protokol |
| `standard` | Záznam toku každou minutu, s procesem a DNS názvem |
| `full` | Jako standard a navíc otevření souborů na citlivých cestách |

```bash
rdc forensics level mail standard
```

Nejvyšší možná úroveň závisí na tarifu a tarif bez forenzní kvóty nezaznamenává nic. Forenzní analýza je jen pro placené tarify a po přechodu na vyšší tarif začíná bez historie. Forenzní kvóta tarifu je čtvrtina jeho kvóty úložiště záloh ([Ceník](/cs/pricing)).

Repozitář, jehož odchozí provoz prudce překročí jeho běžnou úroveň, se automaticky přepne na `full` na 24 hodin ([Forenzní analýza: detekce](/cs/docs/forensics-detection)).

## Kvóta a uchovávání

Když je kvóta plná, odstraňují se nejdřív nejstarší záznamy. Nejnovějších 7 dní je uzamčeno a nikdy se neodstraňuje. Pokud samotné uzamčené záznamy přesahují kvótu, nové dávky jsou odmítány, a když by se předpokládaný objem nových záznamů nevešel, úroveň klesne na `basic`. Vlastníci a správci dostanou upozornění při 80 procentech kvóty, při poklesu na `basic` a při odmítnutí.

Záznamy spadající do vyhlášeného incidentu se drží ještě 30 dní po jeho uzavření ([Reakce na incident](/cs/docs/incident-response)).

## Integrita

Záznamy se odesílají v dávkách každých 30 sekund. Každou dávku podepíše stroj a zřetězí ji s předchozí, takže odstranění nebo úprava dávky řetěz poruší. Stroj může záznamy přidávat, ale nemůže je přepsat ani odstranit. Při výpadku spojení dávky čekají lokálně. Denní auditní soubory jsou zřetězené stejným způsobem.

`rdc forensics verify` a tlačítko **Ověřit důkazy** na stránce vyšetřování přepočítají řetězy a vypíšou každou mezeru nebo úpravu.

## Co může Rediacc číst

Server účtů čte cíle, porty, názvy procesů, DNS názvy, počty bajtů a cesty k citlivým souborům, protože je potřebuje časová osa a detekce. Adresy příchozích klientů se ukládají zkrácené a po 30 dnech se úplně odstraní. Řetěz lze i potom ověřit. Cíle odchozích spojení zůstávají celé, protože jsou tím důkazem.

Zákazníci čtou záznamy prostřednictvím vyšetřování, které vyžaduje placený tarif, roli vlastníka nebo správce a nedávné opětovné ověření totožnosti. Každé zobrazení se zapisuje do auditu. Podpora Rediacc vidí forenzní data jen na základě časově omezeného oprávnění, které vydá zákazník. Podmínky zpracování jsou ve [smlouvě o zpracování osobních údajů](/cs/data-processing-agreement).

## Související

- [Forenzní analýza: detekce](/cs/docs/forensics-detection)
- [Reakce na incident](/cs/docs/incident-response)
- [Zprávy o incidentu](/cs/docs/incident-reports)
