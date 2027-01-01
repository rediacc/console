---
title: Tajné údaje, skrývání hodnot a forky pro AI agenty
description: Jak podmínka --current, zástupné hodnoty a tajné údaje repozitáře brání AI agentovi číst nebo nahrazovat přihlašovací údaje a co fork přesto přebírá.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: cs
sourceHash: "3b6944cdcea76b02"
---

Citlivé změny se řídí pravidlem příkazu `passwd(1)`: kdo chce změnit tajný údaj, musí prokázat, že zná současnou hodnotu. Lidé i agenti procházejí stejnou bránou, bez obchvatu přes klávesnici. Tajné údaje se navíc skrývají při čtení, takže agent může hodnotu sledovat, aniž by ji viděl.

## Podmínka `--current`

1. Volající předá současnou hodnotu v čitelné podobě pomocí `--current -`, přes standardní vstup.
2. CLI ji zahashuje a porovná hash s otiskem uložené hodnoty.
3. Při shodě se změna zapíše. Při neshodě se odmítne a zaznamená do auditu.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` čte hodnotu ze standardního vstupu, takže se nedostane do historie shellu ani do seznamu procesů. Jedno volání přečte jen jednu hodnotu, proto se nejprve odstraní stará a `--current null` pak říká, že žádná není. U tajného údaje repozitáře jsou to tyto dva příkazy `rdc repo secret unset <repo> --key <KEY> --current -` a `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Agent, který starou hodnotu nikdy neměl, bránou neprojde. Brána brání tiché výměně údaje, brání zjišťování čitelné hodnoty (odpověď s otiskem žádnou neobsahuje) a zachytí nastavení testovací hodnoty z produkčního shellu.

Bez staré hodnoty může údaj vyměnit člověk: v interaktivním terminálu spustí `rdc config field rotate --pointer <pointer> --new -`, nebo přidá `--rotate-secret` k `rdc repo secret set`. Agenti a skripty bez terminálu stále potřebují `--current`.

Seznam polí, se kterými má volající zacházet jako s citlivými, vypíše `rdc config field list --sensitive --output json`. Vrací šablonu každého ukazatele a jeho druh (`secret`, `credential`, `pii` nebo `identifier`).

### Nápověda k dalšímu kroku

Nesplněná podmínka vrací v obálce JSON objekt `errors[].next`. Agent předá `next.options[].run` člověku doslova a nevymýšlí vlastní příkaz. Možnost výměny je určená člověku a agentovi se odmítne. Strukturu polí popisuje [výstup JSON](/cs/docs/ai-agents-json-output#structured-next-action-hints).

## Skrývání hodnot

Čtení, například `config show`, `config field get` a `config edit --dump --redacted`, vrací u tajných polí zástupné hodnoty:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Přípona o 8 znacích je krátký otisk. Rozlišuje dvě hodnoty a nelze ji převést zpět. `--reveal` funguje jen člověku v interaktivním terminálu. Agentům se odmítá a každé povolení i odmítnutí se zaznamená do auditu.

[Chat ve webovém portálu](/cs/docs/ai-console) také maskuje tajné údaje ve výstupu nástrojů dřív, než ho model přečte. Maskování zná přesné hodnoty tajných údajů, které konverzace otevřela (pole konfigurace druhu `secret` nebo `credential` a registrované tajné údaje repozitářů), v jejich běžných zápisech, a maskuje také hodnoty, které odpovídají známým vzorům tajných údajů, například dvojice klíč a hodnota, přepínače příkazového řádku a přihlašovací údaje uvnitř URL. Model místo každé hodnoty čte zástupný text.

Druhá kontrola hledá známé hodnoty v celém odesílaném promptu. Hodnota, která první maskou proklouzla, se nahradí až zde a událost se započítá jako `secret_redacted_late`.

Člověk, který chat čte, vidí skutečný výstup. Každá maskovaná hodnota se zobrazí jako štítek s textem „Skryto před AI:“ a názvem tajného údaje. Kliknutí na štítek hodnotu na tom místě ukáže. Hodnota pochází z kopie výstupu, kterou už stránka má, a kvůli jejímu získání se neposílá žádný požadavek.

Chat sám uvádí své omezení: známé tajné údaje jsou před AI skryté, ale to neslibuje, že je skrytý každý tajný údaj. Tajný údaj, pro který maskování nemá hodnotu ani vzor, se k modelu dostane jako čitelný text, proto je třeba přihlašovací údaje pokud možno nedávat do souborů a výstupu příkazů ([tajné údaje repozitáře](/cs/docs/repositories-secrets)). Tajné údaje s méně než šesti znaky se ne vždy maskují.

## Co Rediacc neizoluje

Fork začíná jako přesná kopie původního repozitáře. Kód, data i soubory `.env` jsou ve forku stejné. Dlouhodobý přístupový údaj ke službě třetí strany (platební klíč, přístupový klíč ke cloudu) uložený v repozitáři proto může agent pracující ve forku přečíst a služba třetí strany nepozná fork od produkce.

| Hranice | Kdo za ni odpovídá |
|---|---|
| Data repozitáře, rozsah přístupu, pojistky agentů, auditní log, vkládání tajných údajů při nasazení | Rediacc |
| Kód aplikace, který tajné údaje používá, a přihlašovací údaje uložené přímo v obrazu | Vývojář repozitáře |

Vestavěným opatřením jsou [tajné údaje repozitáře](/cs/docs/repositories-secrets). Jsou uložené odděleně od disku repozitáře a do forku se nekopírují, takže fork startuje s prázdnou mapou tajných údajů. Chrání je stejná brána `--current`. Soubor compose v jednom repozitáři nemůže odkazovat na tajné údaje jiného repozitáře.

Zbývající mezery uzavřou dva postupy:

1. Produkční přihlašovací údaje nedávejte do souborů samotného repozitáře. Soubor `.env` uložený do obrazu nebo údaj zapsaný do svazku během `up()` se zkopíruje do každého forku. Stávající údaje přesuňte do tajných údajů repozitáře.
2. Pokud to aplikace dovolí, omezte odchozí síťový provoz forku. Nový fork dostane pravidlo `registry`: sám fork se nedostane nikam ven a jen jeho Docker démon stahuje obrazy. Sám fork i tak může překládat jména přes jmenné servery svého stroje; `none` ukončí i to. `rdc repo policy set <fork> --egress` ho zúží na `none` nebo rozšíří na seznam hostitelů ([Odchozí provoz forku](/cs/docs/repositories-limits#fork-egress)).

## Související

- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
- [Auditní log](/cs/docs/ai-agents-safety-audit)
- [Šifrované úložiště konfigurací](/cs/docs/config-storage)
