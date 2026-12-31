---
title: "Pročištění"
description: "Odstraňte osiřelé artefakty v datovém úložišti, neznámé obrazy repozitářů a pozůstatky v místní konfiguraci. Uvolníte tím místo na disku a udržíte stav v pořádku."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: cs
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Pročištění

Pročištění odstraňuje stav, který už neodpovídá žádnému existujícímu prostředku. Dva příkazy pokrývají dvě oblasti a každý funguje bez druhého. Oba ve výchozím stavu změny provádějí, proto nejprve spusťte `--dry-run`. Zkušební běh nic nezapisuje, ani na stroj, ani do konfigurace.

| Příkaz | Uklízí |
|---|---|
| `rdc machine prune <machine>` | Artefakty datového úložiště na stroji a volitelně osiřelé nebo neznámé obrazy repozitářů |
| `rdc config prune` | Pozůstatky v místní konfiguraci: mezipaměť certifikátů, prošlé archivy, neplatné odkazy |

Snímky v úložišti bloků se tady nepročišťují. Pročišťuje je server podle [pravidel uchovávání](/cs/docs/backup-restore-retention). Místo uvnitř běžících repozitářů uvolníte pomocí [`rdc repo trim`](/cs/docs/repositories-storage#reclaim-space-with-trim).

## Pročištění stroje

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Základní spuštění uklidí to, co po sobě nechávají odstraněné repozitáře: prázdné přípojné adresáře, zastaralé soubory zámků, snímky z ukončených běhů záloh, osiřelé sandboxy VS Code, osiřelé řetězce firewallu a osiřelé položky SSH `authorized_keys` repozitářů, které už nejsou aktivní. Některé kategorie odhalí další, takže druhé spuštění zachytí i ty. U čistého datového úložiště zkušební běh skončí zprávou `No orphaned resources found. Datastore is clean.`

### Odstranění obrazů repozitářů

Dva volitelné přepínače odstraňují i obrazy repozitářů. Oba nejprve kontrolují: repozitář, který je na stroji připojený nebo běží, se nahlásí a přeskočí, a `--force-delete-mounted` tuto ochranu vypne.

- `--orphaned-repos` pracuje hrubě. Odstraní každý obraz, který neuvádí žádný konfigurační soubor v `~/.config/rediacc/`, včetně forků vytvořených jinými nástroji.
- `--prune-unknown` pracuje cíleně a hodí se pro běžný úklid. Odstraní jen obrazy, které nejsou v žádném z těchto konfiguračních souborů a v zrcadle stavu na stroji nemají označení forku.

Obraz, který uvádí některá konfigurace, se nikdy neodstraní, a stejně tak obraz, ze kterého vychází nakonfigurovaný fork. Chcete-li odstranit obraz takového původního repozitáře, odstraňte nejprve jeho forky: běh je vyjmenuje. Obraz odstraněného repozitáře se maže jen na stroji, kde byl repozitář odstraněn. Na jiném stroji zůstane, ať `--force` nebo `--grace-days` říkají cokoli, a běh uvede příkaz, který ho tam odstraní: `rdc repo admin orphan delete <guid>@<machine>`. Totéž platí, když archivovaná položka neříká, kde byl repozitář odstraněn. `--force` pouze ukončí ochrannou lhůtu archivovaných obrazů. Žádnou otázku nepřeskočí. U konfigurace uložené na serveru účtů se čte kopie na serveru i místní soubor, takže se počítá i místní úprava, která ještě není nahraná. Konfigurace, kterou nelze přečíst, vede k odmítnutí běhu, i s `--force`, a příkaz skončí s nenulovým kódem.

Těsně před každým odstraněním se stroj a všechny konfigurace přečtou znovu. Obraz, který byl mezitím připojen, obnoven nebo zaregistrován, se přeskočí a běh uvede proč. Když během běhu přestane jít některou konfiguraci přečíst, běh se zastaví, nahlásí, co odstranil a co ponechal, a to i v JSON, a skončí s kódem 1.

Ve webové konzoli a přes `rdc serve` čte běh jen jednu konfiguraci. Vypíše obrazy, které archivovala sama tato konfigurace, a žádný neodstraní. Chcete-li je odstranit, spusťte příkaz pomocí `rdc` na počítači.

### Odstranění neznámých obrazů pomocí `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repozitáře vytvořené před vznikem zrcadla stavu, které od té doby nebyly znovu připojeny, se v `rdc repo list -m` zobrazují jako `unknown`, ať jsou jakékoli. Před odstraněním si projděte zkušební běh.

Spuštěním forku pomocí `rdc repo up` se zaznamená, že jde o fork, a `--prune-unknown` zaznamenaný fork nikdy nesmaže. Tímto způsobem lze spustit jen repozitář, který uvádí některá konfigurace. Původní repozitář chrání jen konfigurace, kterou tento počítač dokáže přečíst. Když některý obraz v seznamu patří ke konfiguraci na jiném počítači, nespouštějte zde příkaz bez `--dry-run`: běh může tento obraz smazat.

Běh vypíše GUID, velikost a stáří každého obrazu a konfigurace, které přečetl. Konfigurace na jiných počítačích mezi nimi nejsou, takže v seznamu může být i obraz, který některá z nich používá.

### Odstranění toho, co po sobě nechaly příkazy push

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Push na jiný stroj ponechá kopii obrazu na obou strojích, takže další push pošle jen rozdíl. `--push-bases` tyto kopie vypíše a nic jiného neodstraní. Odstraní se jen kopie, která jí zcela jistě je: stroj nebo některá konfigurace má o daném push záznam. Kopie, kterou někdo otevřel jako aplikaci, zůstane, stejně jako všechno, čím si běh není jistý. Nejprve vypíše, kolik místa se uvolní, a zeptá se. Další push těchto aplikací pošle jednou celý obraz. AI a běh ve webové konzoli dostanou pouze seznam. Smazaný repozitář si s sebou vezme své kopie na obou strojích a řekne, které na některém stroji zůstaly. Ty později odstraní `--push-bases`.

## Pročištění konfigurace

`rdc config prune` pracuje jen s místním konfiguračním souborem, bez SSH. Uklízí tři skupiny:

1. **Položky mezipaměti certifikátů**, jejichž repozitář, stroj nebo GUID už v konfiguraci nejsou.
2. **Prošlé archivované repozitáře**, odstraněné před více než 90 dny, pokud má jiná položka v konfiguraci stejný klíč disku. Položka, která obsahuje jedinou kopii klíče disku, zůstává, ať je jakkoli stará, a příkaz ji jmenuje. Mladší položky se nahlásí s počtem zbývajících dní.
3. **Neplatné odkazy**: stroj navázaný na strategii, která už neexistuje, a filtry strategií, které uvádějí repozitář, jenž už neexistuje. Repozitář v seznamu `--include` strategie zálohování se odebere jen tehdy, když byl odstraněn, nebo po dotazu, protože přejmenovaná aplikace by jinak přišla o svou zálohu. Když je jeho nový název jistý, seznam se mu přizpůsobí. Poslední název v seznamu vždy zůstává, protože prázdný seznam znamená všechny originály.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Přepínač | Účinek |
|------|--------|
| `--purge-archived` | Odstraní každý archivovaný repozitář i s klíčem disku bez ohledu na stáří. Zálohy těchto repozitářů pak už nelze otevřít. Příkaz každý z nich vypíše, označí jediné kopie klíče a požádá člověka, aby zadal počet položek. Agentům je tato volba odmítnuta |
| `--orphan-repos` | Přesune do archivu položky repozitářů, které nejsou umístěny na žádném stroji. Každá si ponechá svůj klíč disku a tajné údaje repozitáře. AI agent to udělá jen se schválením člověka. Nejprve spusťte `rdc config reconcile` |
| `--gone-machine-repos` | Archivuje položky umístěné na stroji, který už v konfiguraci není. Vybírá jen tuto skupinu |

Aktivních prostředků, přístupových údajů, bloku účtu a známých hostitelů se příkaz nikdy nedotkne.

## Bezpečnost

- **Více konfigurací.** Oba přepínače čtou všechny konfigurační soubory v počítači, takže repozitář v `production.json` přežije pročištění spuštěné s konfigurací `staging.json`. Zastaralá konfigurace tuto ochranu neposkytuje.
- **Archivované položky.** Repozitář odstraněný s `--archive-config` lze obnovit pomocí `rdc repo admin archive restore <guid>`. Po 90 dnech oba příkazy pro pročištění položku odstraní, pokud neobsahuje jedinou kopii svého klíče disku. Taková položka zmizí jen tehdy, když ji člověk natrvalo odstraní pomocí `rdc repo admin archive purge <guid>`.
- **Ochranná lhůta pro obrazy.** Oba přepínače ponechají obraz archivovaného repozitáře na stroji, kde byl odstraněn, 7 dní, pokud není zadáno `--force`. `--grace-days` má přednost před `defaults.pruneGraceDays` a to má přednost před hodnotou 7. Výchozí hodnotu nastavíte pomocí `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Lhůtu 90 dní to nezkracuje. Když se hodiny počítače a stroje liší, platí ten dřívější čas.
- **Celé stroje a datová úložiště.** `rdc machine deprovision` a `rdc datastore delete` jsou odmítnuty, dokud je uvnitř obraz, který aktuální konfigurace neuvádí, dokud se tam ještě uchovává odstraněná aplikace, nebo když obrazy nelze vypsat. `--force` na tom nic nemění. Stroj, který už neexistuje nebo neodpovídá, odeberete z konfigurace pomocí `rdc machine remove`, který nic neničí.

## Související

- [Uchovávání a úložiště](/cs/docs/backup-restore-retention)
- [Repozitáře](/cs/docs/repositories)
- [Stažení zálohy](/cs/docs/backup-download)
