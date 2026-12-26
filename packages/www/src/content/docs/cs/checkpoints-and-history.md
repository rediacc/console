---
title: "Checkpointy a historie"
description: "Co checkpoint ukládá, jak číst historii a změny, jak se vrátit na nové kopii a kolik každý checkpoint na vašem tarifu stojí."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: cs
sourceHash: "895d77c23b59d58b"
---

# Checkpointy a historie

**Checkpoint** je uložený stav celého repozitáře: aplikace, její databáze i souborů, všeho najednou. `rdc repo commit` ho vytvoří během okamžiku při jakékoli velikosti repozitáře, protože checkpoint sdílí všechna nezměněná data s pracovní kopií. Checkpointy dávají obsluze nebo AI agentovi, který pro ni pracuje, historii ke čtení, způsob, jak zjistit, co se změnilo, a bezpečnou cestu zpět.

## Co je checkpoint

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Pracovní kopie musí být připojená a může i běžet. Checkpoint zaznamená zprávu, autora, čas a svůj rodičovský checkpoint, takže checkpointy tvoří historii. Pracovní kopie pokračuje beze změny. Příkaz vypíše GUID checkpointu a do místní konfigurace zaznamená, kde se checkpoint nachází.

Checkpoint je jen pro čtení. Nelze ho připojit ani spustit a nic ho později nemůže změnit, a proto se na něj dá spolehlivě vrátit. Chcete-li ho spustit nebo upravit, vytvořte z něj checkoutem novou kopii (viz [Návrat](#go-back)).

## Konzistence jako po pádu

Checkpoint běžící aplikace je konzistentní jako po pádu: obsahuje to, co by na disku zůstalo po náhlém výpadku napájení. Databáze s žurnálem nebo protokolem write-ahead (PostgreSQL, MySQL, SQLite a většina ostatních) se z tohoto stavu při dalším startu zotaví stejně jako po výpadku napájení. Zápisy, které jsou ještě v paměti aplikace, v checkpointu nejsou. Chcete-li zcela klidový stav, zastavte před commitem aplikaci pomocí `rdc repo down`.

## Čtení historie

```bash
rdc repo log my-app:work
```

`log` vypíše checkpointy, které stojí za pracovní kopií, od nejnovějšího, u každého se zprávou, autorem a časem. Čte jen záznamy historie, takže nic neodemyká a zůstává rychlý, ať je checkpointů kolik chce.

## Co se změnilo

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` vypíše soubory, které byly mezi dvěma souvisejícími stavy přidány, upraveny, odstraněny nebo přejmenovány, například mezi checkpointem a pracovní kopií nebo mezi dvěma checkpointy. Funguje bez čtení dat repozitáře, takže jeho náročnost odpovídá velikosti změny, ne velikosti repozitáře. `--content <path>` ukáže řádkový rozdíl jednoho textového souboru. Všechny možnosti popisuje stránka [rdc repo diff](/cs/docs/repo-diff).

## Návrat

Návrat nikdy nic nepřepisuje. `checkout` zkopíruje checkpoint do **nové** zapisovatelné kopie a pracovní kopie i všechny checkpointy zůstanou, jak byly:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Prvním argumentem je název větve pracovní kopie (viz [Názvy větví](#branch-names)), nebo bez `--from` celý GUID checkpointu, jak ho vypisují `rdc repo commit` a `rdc repo log`. Ve tvaru `<guid>@<machine>` určuje i stroj, na kterém checkpoint leží. Novou kopii spusťte, zkontrolujte a ponechte, nebo odstraňte. Má-li nahradit produkci, `rdc repo promote my-app:rollback-test` z ní udělá produkční repozitář. Promote je destruktivní, protože nahrazuje obsah produkce. Mění tedy grand repozitář a vždy žádá o schválení, a pokud je konfigurace v [úložišti konfigurací](/cs/docs/config-storage), o potvrzení přístupovým klíčem.

## Sloučení

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Slučování je záměrně hrubé. Bez `--resolve` převezme cíl celý stav zdroje. S `--resolve ours` nebo `--resolve theirs` se soubory změněné jen na jedné straně vezmou z této strany a soubory změněné na obou stranách se celé převezmou ze strany, kterou přepínač určuje. Neexistuje slučování po řádcích ani značky konfliktů. Viz [Slučování a úklid commitů](/cs/docs/repo-branching-merge).

## Úklid

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nic se neodstraňuje automaticky: žádná pravidla uchovávání neexistují. Checkpoint zabírá na disku jen data, která se po něm změnila, ale to se sčítá, takže úložiště roste s každým checkpointem, dokud neproběhne `gc`. `gc` odstraní checkpointy, ke kterým nevede žádný název větve ani `HEAD`, a to jen s `--apply`. To, co nahradilo povýšení (promote), tedy záznamy se štítkem `pre-promote-`, ponechává beze změny.

## Názvy větví

```bash
rdc repo branch my-app:work --branch before-migration
```

Název větve ukazuje na nejnovější checkpoint pracovní kopie, takže ho `checkout` může použít místo GUID. Názvy větví, `HEAD` a záznam předchozích pozic jsou uloženy v místní konfiguraci CLI, ne na stroji, podobně jako git odděluje objekty a reference. Odesláním checkpointu na jiný stroj se přenese checkpoint, ne jeho názvy větví.

## Pro AI agenty

[Server MCP](/cs/docs/ai-agents-mcp) nabízí stejné operace jako nástroje: `repo_commit`, `repo_log`, `repo_diff` a `repo_checkout`. Agent může před riskantním krokem vytvořit checkpoint, přečíst si, co jeho práce změnila, a začít znovu z checkpointu na nové kopii, aniž by se dotkl produkce. Změny produkčního repozitáře zůstávají odmítnuté, dokud je člověk výslovně nepovolí; viz [bezpečnost AI agentů](/cs/docs/ai-agents-safety).

## Kolik checkpoint stojí

Každý checkpoint je nový repozitář s vlastní licencí a totéž platí pro každý checkout.

- **S účtem** (bezplatný účet nebo placený tarif) spotřebuje každý checkpoint i každý checkout jedno zřízení serveru z měsíčního přídělu tarifu. Počty zřízení za měsíc uvádějí [limity tarifů](/cs/docs/subscription-licensing). Jeden checkpoint spotřebuje právě jedno zřízení a pozdější prodloužení jeho licence žádné.
- **Checkpointy se nezapočítávají do limitu repozitářů.** Limit počítá jen původní repozitáře, takže limit tarifu nepřekročíte ani s dlouhou historií.
- **Bez účtu** (licence Free) spotřebuje každý checkpoint i každý checkout jednu ze 3 bezplatných licencí, které smí stroj mít současně, každá s platností 48 hodin.

Více checkpointů je jedním z důvodů pro přechod na placený tarif: větší příděl zřízení pokryje časté checkpointy, například jeden před každým během agenta.

**Související:** [Větvení jako v Gitu](/cs/docs/repo-branching), [rdc repo diff](/cs/docs/repo-diff), [Tutoriál k větvení](/cs/docs/tutorial-branching), [Bezpečnost AI agentů](/cs/docs/ai-agents-safety).
