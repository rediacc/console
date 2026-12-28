---
title: "Kopie mezi stroji"
description: "Odešlete repozitář na jiný stroj, stáhněte ho zpět, zjistěte, co po sobě odeslání zanechalo, a migrujte repozitář mezi stroji."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: cs
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopie mezi stroji

`rdc repo push` a `rdc repo pull` kopírují šifrovaný repozitář přes SSH mezi dvěma stroji, které už jsou v konfiguraci. Samotné kopírování nevyžaduje server účtů ani cloudové úložiště. Oba příkazy potřebují platnou licenci repozitáře a stačí licence Free ([Co která operace potřebuje](/cs/docs/subscription-licensing-operations)). Potřebujete-li historii stavů v čase, použijte raději [snímky](/cs/docs/backup-restore-snapshots).

Každý příkaz pracuje s jedním repozitářem, který se zadává odkazem (`name`, `name:tag` nebo `name@machine`). Podoba pro všechny repozitáře neexistuje.

## Fork na jiném stroji

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Příkaz vytvoří dočasný fork, odešle ho na `server-1`, odstraní dočasný fork z prvního stroje a spustí kopii na druhém. Konfigurace ji zaznamená jako `my-app-server-1:staging`. Bez `--up` se kopie nespustí.

- Původní aplikace běží dál a nemění se.
- Přenesou se všechna data aplikace, včetně uložených hesel. Limity prostředků se nepřenesou.
- Po přerušení spusťte stejný příkaz znovu. Naváže tam, kde skončil.

Pokud `server-1` nemá doménu, kopie nemá veřejnou adresu. Přidělíte ji takto:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

Obraz se zkopíruje se stejným GUID, jde tedy o zálohu nebo migraci, ne o fork. Potřebujete-li nezávislou kopii, [vytvořte fork na druhém stroji](#a-fork-on-another-machine). První odeslání přenese celý obraz. Další odeslání posílají jen změněné bloky oproti uchovanému základnímu obrazu, bez jakýchkoli přepínačů. Kopie na cíli vznikne jako zálohový artefakt, ne jako běžící repozitář. Běžící repozitář z ní vytvoříte takto:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Volba | Účinek |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Cíl. Název úložiště je odmítnut |
| `--provision <provider>` | Pokud cíl chybí, vytvoří ho u poskytovatele cloudu |
| `--checkpoint` | V této verzi se nepřijímá. Aplikace se spustí ze svého disku |
| `--force` | Přepíše existující zálohu |
| `--bwlimit <limit>` | Omezení rychlosti přenosu, například `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Výslovně určí základní obraz nebo strategii blokového rozdílu |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Je-li repozitář připojený, odpojte ho. Pull odmítne nahradit repozitář, který se používá, včetně repozitáře založeného na adresáři.
2. Spusťte pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` a `--strategy` fungují stejně jako u push.
3. Přidejte `--up`, chcete-li repozitář připojit a nasadit stejným příkazem, nebo potom spusťte `rdc repo up`.

## Když může být kopie v cíli novější

Push nebo pull nahradí kopii ve svém cíli jen tehdy, když je tato kopie dřívějším stavem toho, co se posílá. Tak je tomu u každé běžné aktualizace kopie a na nic se neptá.

| Kopie v cíli | Co se stane |
|-----------------------------|--------------|
| Je to, co tam zanechal dřívější přenos odsud | Nahradí se |
| Od té doby se tam používala nebo se na její místo dostalo něco jiného | Přenos je odmítnut dřív, než se cokoli odešle, i s `--force` |
| Nic nedokazuje, která je starší | Odloží se stranou a přenos pokračuje |

Výsledek přenosu jmenuje kopii, která byla odložena stranou, s její velikostí a časem posledního zápisu. Zůstane, dokud ji člověk neodstraní. `rdc machine health` ji hlásí a hlásí i odmítnuté přenosy, s návratovým kódem 1, dokud někdo nerozhodne. Na stroji, který kopii uchovává, tento příkaz zobrazí každou z nich spolu s příkazy, které ji vrátí nebo odstraní:

```bash
sudo renet repository put-aside --list
```

První přenos po aktualizaci může jednou odložit kopii stranou, protože žádný dřívější po sobě nezanechal záznam. Pro každý repozitář se uchovává jedna taková kopie. Když jsou pochybnosti o druhé, přenos je odmítnut.

Spuštění záložní kopie (standby) se počítá jako její použití a další push do ní je odmítnut. Chcete-li ji vyzkoušet, vytvořte tam její fork a spusťte fork.

Zápis se počítá podle svého času. rdc nevidí zápis, který vrátí souboru v repozitáři založeném na adresáři přesně jeho starý čas, což umí `rsync --inplace -t` nebo kontejner VeraCrypt.

Pull předem nekontroluje volné místo. Na stroji, který stahuje, ho potřebuje až tolik, kolik je velikost repozitáře. Když se disk zaplní, pull selže, to, co stáhl, se odstraní a tamní kopie zůstane, jak byla.

Rozhoduje o tom rdc, které přenos spouští, proto každý počítač a každá úloha, která provádí push, potřebuje aktuální rdc.

## Co po sobě push zanechal

```bash
rdc repo list --machine server-1
```

Kopie se zobrazí pod vlastním názvem. Druhý řádek s holým GUID je uchovaný základ, díky kterému je další push přírůstkový. `rdc backup list --machine <machine>` čte jen složky `hot/` a `cold/` z plánovaných běhů, odeslanou kopii tedy nezobrazí.

## Migrace

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migrace přenáší ve dvou fázích: hromadně zkopíruje data za běhu repozitáře a potom ho krátce zastaví kvůli přenosu rozdílu. Repozitář se přesouvá: na starém stroji potom nic neběží. Jeho disk se tam uchovává nejméně 7 dní, s `--keep-source` až do doby, než ho člověk odstraní. Viz [starý disk](/cs/docs/repositories-migrate#the-old-disk). Push zdroj nemění.

| Volba | Účinek |
|--------|--------|
| `--provision <provider>` | Vytvoří cíl u poskytovatele, například `hetzner` nebo `linode` |
| `--checkpoint` | V této verzi se nepřijímá. Aplikace se spustí ze svého disku |
| `--skip-dns` | Přeskočí aktualizaci záznamů DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Jako u push |

## Související

- [Zálohování a obnova](/cs/docs/backup-restore)
- [Stažení zálohy](/cs/docs/backup-download)
- [Repozitáře](/cs/docs/repositories)
