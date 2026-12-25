---
title: "Overenie a oprava záloh"
description: "Skontrolujte, či sa snímky dajú obnoviť, overte kľúč disku, opravte poškodené bloky, zachráňte, čo zostalo, a čítajte upozornenia na zlyhania."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: sk
sourceHash: "c85e91efbd4a61a6"
---

# Overenie a oprava záloh

Nahraná snímka ešte nie je snímka, ktorá sa dá obnoviť. Každá snímka má stav overenia a nasledujúce kontroly ho menia.

| Stav | Nastavuje ho | Dokazuje |
|-------|--------|--------|
| `unverified` | Každá nová snímka | Zatiaľ nič |
| `verified` | Náhodná kontrola po behu, `--deep` alebo úspešný prechod `--store` | Kotva alebo uložené bloky zodpovedajú svojim hašom |
| `proven` | `rdc backup check` alebo `--restore-test` | Kľúč disku otvorí skutočný obsah |
| `failed` | Akákoľvek kontrola, ktorá našla problém | Na snímku sa nedá spoľahnúť |

Snímka v stave `failed` v ňom zostáva, kým neprejde kontrola, ktorá prečítala tie isté údaje. Uchovávanie si z každého prúdu ponecháva aj najnovšiu snímku `verified` a najnovšiu `proven` a odstránenie ktorejkoľvek z nich sa odmietne.

## Spustenie kontroly

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` na stroji nanovo vypočíta haš každej bunky.
- `--store` prikáže serveru nanovo vypočítať haš každého uloženého bloku a vymenovať chýbajúce alebo poškodené. Zahŕňa repozitár s jeho forkmi a kópiami na iných strojoch, pretože zdieľajú bloky.
- `--restore-test` obnoví z úložiska snímku kotvy pod dočasným názvom, porovná ju a kópiu odstráni. `--restore-to <machine>` ju obnoví na inom stroji, ak na zdrojovom nie je dosť voľného miesta.
- `rdc backup check` vezme najnovšiu snímku tohto repozitára, ktorá vznikla na jeho vlastnom stroji, otvorí pomocou kľúča disku jej zoznam súborov a obnoví jeden súbor do pomocného priečinka. Fork skontrolujete ako `name:tag`. Súbor vyberiete pomocou `--path <file>`. Snímka bez uloženého zoznamu nezíska stav `proven`.

Prvé tri sa nedajú kombinovať. Plánované jednotky nemajú kľúč disku, takže `check` a `--restore-test` sa spúšťajú z CLI. Rozumný interval je `check` každý mesiac a `--restore-test` každý štvrťrok.

## Plánované overovanie

`rdc backup schedule` pridá po každom behu náhodnú kontrolu buniek a denný časovač, ktorý pri každom behu úplne overí jeden repozitár a postupne ich vystrieda všetky. Správanie upravuje blok `verify` v stratégii.

## Overenie obnovenia na každom stroji

Stroj, na ktorom ste ešte neurobili zálohu aj obnovenie z nej, nie je zálohovaný.

1. Spustite `rdc backup snapshot my-app`.
2. Overte ju pomocou `rdc backup manifests my-app -o json`.
3. Spustite `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Porovnajte kópiu a potom spustite `rdc repo delete my-app-drill --yes`.

Ostrý repozitár zostáva nedotknutý. Staršie riešenie zálohovania nechajte bežať, kým tento test neprejde.

## Oprava a záchrana

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` prikáže serveru znova prečítať každý poškodený objekt, odstrániť ho iba vtedy, ak je stále chybný, a nanovo nahrať bunku z kotvy na stroji. Odmietne pracovať, kým líniu drží zálohovanie, dotknuté snímky označí ako `failed` a ak v kotve chýba blok, skončí s nenulovým kódom. `--dry-run` nič nemení.

`--salvage` je určené pre snímky, ktoré sa nedajú opraviť. Obnovuje iba pod novým názvom, chybné bunky zapíše ako diery, vypíše ich podľa rozsahov bajtov a skončí s nenulovým kódom a stavom `restored-damaged`. Diera v šifrovacej hlavičke repozitára spôsobí, že obraz sa nedá otvoriť, ale jednotlivý súbor mimo chybnej bunky sa stále dá obnoviť pomocou `--path`.

## Kľúče zoznamov súborov

Zoznamy súborov snímok sú zapečatené verejným kľúčom, ktorý CLI nainštaluje pri nasadení plánu. `rdc backup toc-key sync my-app --dry-run` ho skontroluje a `--replace` vymení odlišný kľúč. Snímka bez zoznamu sa aj tak obnoví celá.

## Upozornenia na zlyhania

Neúspešná snímka alebo overenie, prípadne prúd, ktorý prestane hlásiť, sa v účte ohlási jedným denným súhrnným e-mailom za každé predplatné. Riadi ho predvoľba „Upozornenia na stav záloh“ na stránke Upozornenia na portáli. `rdc machine health` zobrazí neúspešné overenie a skončí s nenulovým kódom. Ciele pridávajú vlastné upozornenia, pozrite si stránku [Zálohy kritickej úrovne](/sk/docs/backup-restore-critical).

## Súvisiace

- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Zálohovacie snímky](/sk/docs/backup-restore-snapshots)
