---
title: "Migrace repozitáře"
description: "Přesuňte repozitář na jiný stroj s krátkou odstávkou a ukliďte pozůstatky po neúspěšných operacích."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: cs
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Migrace repozitáře

`rdc repo migrate` přesune repozitář z jednoho stroje na druhý. První kopie vzniká, zatímco aplikace běží. Potom se aplikace zastaví, přenesou se změny od první kopie a aplikace se spustí na novém stroji. Odstávku tvoří vypnutí aplikace, tato poslední kopie a start na novém stroji a obvykle trvá od několika sekund do několika minut.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Jak migrace probíhá

1. **Předběžné kopírování.** Data se přenášejí, zatímco repozitář dál běží na zdroji.
2. **Přepnutí.** Repozitář se na zdroji zastaví, závěrečný průchod dosynchronizuje zbývající změny a repozitář se spustí na cíli.
3. **Přesměrování.** Směrování ukáže na nový stroj a aktualizuje se DNS, pokud není zadáno `--skip-dns`.

Aplikace se přesouvá spolu se svými forky. Nejprve se všechny zkopírují, zatímco běží. Potom se každý z nich samostatně zastaví, přesune a spustí, aplikace jako první. Když je disk zašifrovaný a v konfiguraci k němu není heslo, vyžádá se heslo dříve, než se cokoli zkopíruje.

Oba stroje potřebují verzi Rediacc, která tento přesun umí. Když má některý starší verzi, nic se nezkopíruje a příkaz uvede stroj, který je třeba aktualizovat: `rdc machine setup <machine>`.

## Starý disk

Starý stroj uchovává disk každé aplikace nejméně 7 dní od jejího spuštění na novém stroji. Disk zůstává déle, když je starý stroj mezitím vypnutý, protože se počítají jen hodiny, kdy běží. Nic se z něj nespouští. `rdc repo deleted list` ho zobrazuje i s termínem, kdy bude nejdříve odstraněn. S `--keep-source` zůstane, dokud ho neodstraní člověk u terminálu: `rdc repo delete my-app@server-1 --now`.

Chcete-li aplikaci přesunout zpět se vším, co bylo mezitím zapsáno, použijte stejný příkaz opačným směrem. Jde to ihned. Dokud starý disk existuje, přenášejí se jen rozdíly:

```bash
rdc repo migrate my-app --to server-1
```

Starý disk se při tom pouze čte. Termín jeho odstranění se nemění, takže starý stroj má potom dva disky aplikace: ten, který se používá, a ten starší. `rdc repo deleted list` uvádí oba. Starší odstraní člověk u terminálu příkazem `rdc repo delete my-app@server-1 --old-disk`. Do té doby nelze aplikaci odstranit ani znovu přesunout jinam.

Chcete-li převzít starý disk tak, jak je, bez toho, co bylo zapsáno později, nejprve odstraňte aplikaci na novém stroji, aby se nová data nikdy nezapisovala do dvou jejích kopií současně, a potom starý disk obnovte:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Aplikace, která má forky, se v příkazu k odstranění uvádí i s tagem, zde `my-app:latest@server-2`.

## Když se přesun přeruší

Příkaz řekne, kde je aplikace a každý fork: na starém stroji, na novém, nebo zastavené na půli cesty s úplnými daty. U každé položky je uveden příkaz, kterým se pokračuje. Většinou je to znovu stejný `rdc repo migrate`, který se zeptá obou strojů a pokračuje tam, kde se přesun zastavil. `rdc repo status my-app` uvede také přesun, který ještě není ukončený, s oběma cestami dál: příkazem, který ho dokončí, a příkazem, který ho vzdá.

Chcete-li přesun vzdát, dokud je aplikace ještě na starém stroji, uveďte stejný cíl s `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Aplikace zůstane tam, kde je, a kopie čekající na cílovém stroji se odstraní. Příkaz také řekne, co z aplikace a jejích forků běží. Přerušený přesun nechá zastavené to, co bylo zastavené už před ním. Těsně po přerušení může stroj aplikaci ještě znovu spouštět: příkaz pak požádá o zopakování za několik minut. Vzdát přesun, který je už dál, nelze: požadavek je odmítnut a uvede se příkaz, který přesun dokončí. `--abandon` funguje i pro aplikaci, která byla mezitím na starém stroji odstraněna. Takový přesun může vzdát jen člověk, a to jen dokud starý stroj prokazuje, že má stále celý disk.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Volby

| Volba | Popis |
|---|---|
| `--to <place>` | Cílový stroj nebo cluster |
| `--provision <provider>` | Nejprve zřídí cíl u poskytovatele cloudu, například `hetzner` nebo `linode` |
| `--checkpoint` | V této verzi se nepřijímá. Aplikace se spustí ze svého disku |
| `--bwlimit <limit>` | Omezení přenosové rychlosti, například `12.5M`, `12Mi` nebo `100Mbps` |
| `--skip-dns` | DNS záznamy zůstanou beze změny |
| `--keep-source` | Ponechá starý disk, dokud ho neodstraní člověk. Bez této volby zmizí nejdříve po 7 dnech |
| `--abandon` | Vzdá přerušený přesun, dokud je aplikace ještě na starém stroji |
| `--delta-base <guid>`, `--strategy <strategy>` | Pokročilé řízení delty při přepnutí. Viz [delta přenos](/cs/docs/repo-branching-delta) |

## Push, nebo migrace

| | `repo push` | `repo migrate` |
|---|---|---|
| Operace | Kopie | Přesun |
| Zdroj poté | Beze změny | Zastaven, jeho disk se uchová nejméně 7 dní, nebo s `--keep-source`, dokud ho neodstraní člověk |
| Odstávka | Žádná | Krátké přepnutí |
| Aktualizace DNS | Ne | Ano, není-li `--skip-dns` |
| Typické použití | Záloha, klon pro testovací prostředí | Výměna stroje |

## Úklid pozůstatků

Po odstranění repozitářů nebo zotavení z neúspěšných operací mohou zůstat osiřelé adresáře pro připojení a soubory zámků. Nejprve si je zobrazte, pak je odstraňte:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Odstraňují se jen zdroje, ke kterým neexistuje odpovídající obraz repozitáře, a neprázdné adresáře pro připojení se neodstraňují nikdy. Všechny volby popisuje stránka [Pročištění](/cs/docs/pruning).

## Související

- [Repozitáře](/cs/docs/repositories)
- [Tutoriál živé migrace](/cs/docs/tutorial-live-migration)
- [Průvodce migrací](/cs/docs/migration)
