---
title: "Kópie medzi strojmi"
description: "Odošlite repozitár na iný stroj, stiahnite ho späť, zobrazte, čo po odoslaní zostalo, a migrujte repozitár medzi strojmi."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: sk
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kópie medzi strojmi

`rdc repo push` a `rdc repo pull` kopírujú šifrovaný repozitár cez SSH medzi dvoma strojmi, ktoré už sú v konfigurácii. Samotné kopírovanie nevyužíva žiadny server účtov ani cloudové úložisko. Oba príkazy potrebujú platnú licenciu repozitára a stačí licencia Free ([Čo ktorá operácia vyžaduje](/sk/docs/subscription-licensing-operations)). Ak sa chcete vracať k určitému času v minulosti, použite [snímky](/sk/docs/backup-restore-snapshots).

Každý príkaz pracuje s jedným repozitárom, ktorý určíte odkazom (`name`, `name:tag` alebo `name@machine`). Variant pre všetky repozitáre neexistuje.

## Fork na inom stroji

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Príkaz vytvorí dočasný fork, odošle ho na `server-1`, odstráni dočasný fork z prvého stroja a spustí kópiu na druhom. Konfigurácia ju zaznamená ako `my-app-server-1:staging`. Bez `--up` sa kópia nespustí.

- Pôvodná aplikácia beží ďalej a nemení sa.
- Prenesú sa všetky údaje aplikácie vrátane uložených hesiel. Prenesú sa aj limity zdrojov.
- Po prerušení spustite ten istý príkaz znova. Bude pokračovať tam, kde skončil.

Ak `server-1` nemá doménu, kópia nemá verejnú adresu. Pridelíte ju takto:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

Obraz sa skopíruje s rovnakým GUID, takže ide o zálohu alebo migráciu, nie o fork. Ak chcete nezávislú kópiu, [vytvorte fork na druhom stroji](#a-fork-on-another-machine). Prvý push prenesie celý obraz. Ďalšie posielajú voči ponechanému základnému obrazu iba zmenené bloky, bez akýchkoľvek prepínačov. Kópia sa uloží ako artefakt zálohy, nie ako bežiaci repozitár. Na repozitár ju zmeníte takto:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Voľba | Účinok |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Cieľ. Názov úložiska sa odmietne |
| `--provision <provider>` | Ak cieľ chýba, vytvorí ho cez poskytovateľa cloudu |
| `--checkpoint` | V tejto verzii sa neprijíma. Aplikácia sa spustí zo svojho disku |
| `--force` | Prepíše existujúcu zálohu |
| `--bwlimit <limit>` | Obmedzenie prenosu, napríklad `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Výslovne určí základný obraz alebo stratégiu prenosu rozdielov blokov |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Ak je repozitár pripojený, odpojte ho. Pull odmietne nahradiť repozitár, ktorý sa používa, vrátane repozitára založeného na priečinku.
2. Spustite pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` a `--strategy` sa správajú rovnako ako pri push.
3. Pridajte `--up`, aby sa repozitár v tom istom príkaze pripojil a nasadil, alebo potom spustite `rdc repo up`.

## Keď môže byť kópia v cieli novšia

Push alebo pull nahradí kópiu vo svojom cieli iba vtedy, keď je táto kópia skorším stavom toho, čo sa posiela. Tak je to pri každej bežnej aktualizácii kópie a na nič sa nepýta.

| Kópia v cieli | Čo sa stane |
|-----------------------------|--------------|
| Je to, čo tam zanechal skorší prenos odtiaľto | Nahradí sa |
| Odvtedy sa tam používala alebo sa na jej miesto dostalo niečo iné | Prenos je odmietnutý skôr, než sa čokoľvek odošle, aj s `--force` |
| Nič nedokazuje, ktorá je staršia | Odloží sa bokom a prenos pokračuje |

Výsledok prenosu menuje kópiu, ktorá bola odložená bokom, s jej veľkosťou a časom posledného zápisu. Zostane, kým ju človek neodstráni. `rdc machine health` ju hlási a hlási aj odmietnuté prenosy, s návratovým kódom 1, kým niekto nerozhodne. Na stroji, ktorý kópiu uchováva, tento príkaz zobrazí každú z nich spolu s príkazmi, ktoré ju vrátia alebo odstránia:

```bash
sudo renet repository put-aside --list
```

Prvý prenos po aktualizácii môže raz odložiť kópiu bokom, pretože žiadny skorší po sebe nezanechal záznam. Pre každý repozitár sa uchováva jedna takáto kópia. Keď sú pochybnosti o druhej, prenos je odmietnutý.

Spustenie záložnej kópie (standby) sa ráta ako jej použitie a ďalší push do nej je odmietnutý. Ak ju chcete vyskúšať, vytvorte tam jej fork a spustite fork.

Zápis sa ráta podľa svojho času. rdc nevidí zápis, ktorý vráti súboru v repozitári založenom na priečinku presne jeho starý čas, čo dokáže `rsync --inplace -t` alebo kontajner VeraCrypt.

Pull vopred nekontroluje voľné miesto. Na stroji, ktorý sťahuje, ho potrebuje až toľko, koľko je veľkosť repozitára. Keď sa disk zaplní, pull zlyhá, to, čo stiahol, sa odstráni a tamojšia kópia zostane, ako bola.

Rozhoduje o tom rdc, ktoré prenos spúšťa, preto každý počítač a každá úloha, ktorá robí push, potrebuje aktuálne rdc.

## Čo po push zostalo

```bash
rdc repo list --machine server-1
```

Kópia sa zobrazí pod vlastným názvom. Druhý riadok s holým GUID je ponechaný základ, vďaka ktorému bude ďalší push prírastkový. `rdc backup list --machine <machine>` číta iba priečinky `hot/` a `cold/` z plánovaných behov, preto odoslanú kópiu nezobrazí.

## Migrácia

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migrácia prenáša v dvoch fázach: hromadná kópia za chodu repozitára a krátke zastavenie na prenos rozdielov. Repozitár sa presúva: na starom stroji potom nič nebeží. Jeho disk sa tam uchováva najmenej 7 dní, s `--keep-source` až dovtedy, kým ho človek neodstráni. Pozrite [starý disk](/sk/docs/repositories-migrate#the-old-disk). Push zdroj nemení.

| Voľba | Účinok |
|--------|--------|
| `--provision <provider>` | Vytvorí cieľ cez poskytovateľa, napríklad `hetzner` alebo `linode` |
| `--checkpoint` | V tejto verzii sa neprijíma. Aplikácia sa spustí zo svojho disku |
| `--skip-dns` | Vynechá aktualizáciu záznamov DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Ako pri push |

## Súvisiace

- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Stiahnutie zálohy](/sk/docs/backup-download)
- [Repozitáre](/sk/docs/repositories)
