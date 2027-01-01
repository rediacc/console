---
title: Bezpečnostní upozornění
description: Jak se bezpečnostní upozornění dostávají k týmu, jak se kontroluje ohrožení, kdo schvaluje opravu a jak řídit, co dostáváte.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: cs
sourceHash: "07c071a3bfbb96a4"
---

# Bezpečnostní upozornění

Rediacc sleduje veřejné zdroje o zranitelnostech, vybírá záznamy, na kterých záleží, a doručuje je každému týmu jako případ. Případ zaznamenává, zda se to týká kontejnerů týmu, kdo ho řeší a která oprava byla vybrána a schválena.

## Zdroje a spravovaný kanál

- **Záznamy ze zdrojů** pocházejí z databáze OSV a ze seznamu CISA Known Exploited Vulnerabilities. Zdroj, ke kterému se nelze dostat, se zobrazuje jako od určitého času nestažený, nikdy jako čistý.
- **Spravovaná upozornění** jsou záznamy zveřejněné společností Rediacc: dotčené komponenty a verze, sonda pro zjištění ohrožení, prompt pro opravu, závažnost a příznak známého zneužívání. Přicházejí jako podepsaný kanál a podpis každého záznamu se před použitím ověřuje.

Instalace v izolovaném prostředí importují soubor kanálu pomocí `rdc advisory import <file>`.

## Předvolby

Karta **Bezpečnostní upozornění** v nastavení určuje minimální závažnost, komponenty k vynechání a zda chcete dostávat hromadná rozeslání. Hromadné rozeslání jde všem týmům, protože dokud se neprovede kontrola, není známo, koho se týká. Ve výchozím stavu ho dostává vlastník a správci týmu a každý uživatel se může odhlásit. Týmy se štítky stacku dostávají také odpovídající upozornění ([Agentní provoz](/cs/docs/agentic-operations#stack-labels)).

## Nástěnka případů

`/account/advisories` vypisuje případy týmu se závažností, stavem, dotčenými repozitáři a verdikty, tím, kdo případ řeší, sdíleným chatem a čekajícími otázkami.

| Akce | Účinek |
|---|---|
| **Zkontrolovat** | Spustí kontrolu ohrožení |
| **Opravit s AI** | Kliknutí se souhlasem, které spustí model u vlastního poskytovatele člena |
| **Převzít** | Označí, že na tom člen pracuje; ostatní vidí, kdo případ řeší, a mohou se připojit k chatu |
| **Přeskočit**, **Odložit** | Uzavře případ s uvedením důvodu, nebo ho skryje na 1, 7 nebo 30 dní |

## Kontrola ohrožení

`rdc advisory check <advisory-id> [<repo-ref>...]` spustí sondu upozornění proti kontejnerům bez volání modelu a každému kontejneru dá verdikt: vystavený, zranitelný, ale nedosažitelný, nedotčený, nebo neznámý (nikdy se nepovažuje za bezpečný). Viz [Bezpečnostní upozornění: kontroly a opravy](/cs/docs/security-advisories-fixes#exposure-check).

## Strategie oprav

[Strategie](/cs/docs/security-advisories-fixes#strategies) jsou definované a u každé je uvedena ztráta dat. Karta s otázkou, která je nabízí, je naplánovaná a zatím není zapojená.

## Schvalování

Dnes asistent pracuje v chatu případu jako v kterémkoli jiném chatu: před některými kroky se ptá a jiné kroky mohou proběhnout bez dotazu ([Chat s asistentem](/cs/docs/ai-console#assistant-chat)). Naplánováno a zatím nezapojeno: správce týmu rozhoduje o strategii, rozsahu schválení a každé volbě se ztrátou dat, platí první odpověď a ukládá se se jménem toho, kdo odpověděl.

Až to bude zapojeno, jedno schválení bude pokrývat jediný krok, všechny kroky vybrané strategie bez ztráty dat na jednom repozitáři, stejnou strategii na všech dotčených repozitářích nebo trvalé povolení bezpečných kroků upozornění na jmenovaných repozitářích. Schválení je vázáno na plán, takže jiný plán potřebuje vlastní, a vyprší po 24 hodinách. Krok, při kterém hrozí ztráta dat, se nikdy neschvaluje předem: zeptá se, až poběží, a žádné trvalé povolení ho neuvolní.

### Schválení z upozornění

1. Otevřete upozornění, které vede na `/account/approve/` s danou žádostí.
2. Přečtěte si plán, který se zobrazí dřív, než se po vás cokoli chce.
3. Schvalte přístupovým klíčem vázaným na tuto žádost. Bez přístupového klíče se použije přihlášená relace a dodatečné ověření.

Stejná stránka schvaluje i příkazy vyvolané z CLI, s párovacím kódem. Schvalte jen tehdy, když se shoduje s kódem zobrazeným tam, kde byl příkaz spuštěn. Žádost, které vypršela platnost, schválit nelze.

## Správa obsahu (root)

`/account/admin/advisories` je autorská stránka kořenové instalace. Vypisuje záznamy ze zdrojů, upravuje spravovaná upozornění, zobrazuje jejich náhled na testovacích datech sondy a zveřejňuje je nebo stahuje z kanálu. **Koncept s AI** využívá kredity Rediacc. Příznak hromadného rozeslání otevře případ každému týmu.

## Související

- [Bezpečnostní upozornění: kontroly a opravy](/cs/docs/security-advisories-fixes)
- [Agentní provoz](/cs/docs/agentic-operations)
- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
