---
title: "Zálohovanie a obnovenie"
description: "Ukladajte snímky šifrovaných repozitárov do úložiska blokov, kde sa nahrávajú iba zmenené bunky a každá snímka sa obnovuje priamo, alebo si ponechajte kópiu na inom stroji."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: sk
sourceHash: "0d2da61a5cca09fd"
---

# Zálohovanie a obnovenie

Rediacc zálohuje šifrované repozitáre a obnovuje ich na tom istom alebo na inom stroji. Zo stroja odchádza iba šifrovaný text a na obnovenie je potrebný kľúč disku repozitára z konfigurácie.

Existujú dve nezávislé cesty. Repozitár zálohovaný jednou cestou nie je zálohovaný druhou.

| Cesta | Príkaz | Použitie |
|------|---------|-----|
| Snímky do úložiska blokov | `rdc backup snapshot` | História, v ktorej sa dá vracať späť. Hlavná cesta |
| Kópia na inom stroji | `rdc repo push`, `rdc repo pull` | Aktuálny stav na hardvéri pod priamou kontrolou. Bez cloudového účtu |

## Vytvorenie snímky

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Prvý beh nahrá každú zapísanú bunku. Neskoršie behy nahrávajú iba bunky, ktoré úložisko ešte nemá, a každá snímka sa obnovuje priamo, bez reťazca prírastkov. Snímky vyžadujú server účtov, na ktorý sa stroj dostane, a licencovaný repozitár. Bez nich sa príkaz odmietne, a to aj s `--dry-run`. Pozrite si [Snímky](/sk/docs/backup-restore-snapshots).

## Obnovenie

`rdc backup restore` zmení zálohu na funkčný repozitár. Je to rovnaký príkaz pre úložisko blokov aj pre kópiu, ktorú na stroji zanechal push.

**Prvé pravidlo obnovy:** Nikdy nepracujte s jedinou kópiou zákazníka. Najprv vytvorte kópiu a obnovujte na nové miesto.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Vypíšte celé ID snímok príkazom `rdc backup manifests my-app -o json`; tabuľka zobrazuje skrátený tvar. Zoznam obsahuje aj snímky forkov tohto repozitára a jeho snímky zo strojov, na ktorých bol predtým, každú s jej repozitárom a strojom.
2. Vyberte okamih prepínačom `--at`, ktorý prijíma ID snímky alebo čas vo formáte RFC 3339. Pri čase sa použije najnovšia snímka tohto repozitára, ktorá vznikla na tomto stroji v danom okamihu alebo pred ním. Ak taká snímka neexistuje, čas sa odmietne. Skôr než obnovenie čokoľvek prečíta, oznámi, z ktorého repozitára, stroja a času snímka pochádza. Ak snímka patrí inému repozitáru, napríklad forku, najprv sa spýta a bez terminálu sa zastaví.
3. Pomenujte výsledok prepínačom `--as`. Obnovenie pod novým názvom nič neprepíše a už existujúci názov sa odmietne.
4. Pridaním `--up` sa repozitár po prenose nasadí.

Skôr než sa čokoľvek umiestni, obnovenie skúšobne otvorí zostavený obraz kľúčom disku z konfigurácie. Pri zlyhaní sa neumiestni nič a stiahnuté údaje zostanú pripravené na nový pokus. `--allow-unopenable` umiestni obraz spred zmeny kľúča disku.

Tajomstvá uložené v Rediacc sa obnovením nevrátia: vynechajte `--up`, nastavte ich znova príkazom `rdc repo secret set <repo> --key <KEY> --value - --current ""` a potom repozitár spustite príkazom `rdc repo up <repo>`. Pozrite si [Tajomstvá repozitára](/sk/docs/repositories-secrets).

| Prepínač | Účinok |
|------|--------|
| `--from <storeId>` | Číta jedno uvedené úložisko, bez náhradného. Pozrite si [Ciele zálohovania](/sk/docs/backup-destinations) |
| `--any-stream` | S `--at` vypíše aj zálohy forkov a iných strojov a spýta sa, ktorú použiť. Bez terminálu príkaz vypíše zoznam a zastaví sa a pri ID snímky tento prepínač potvrdzuje, že máte na mysli iný repozitár |
| `--path <file-or-dir>` | Obnoví iba túto cestu, s `--at` |
| `--to <dir>` | S `--path` určuje, kam ju umiestniť |
| `--no-seed` | Stiahne každý blok z úložiska, čím overí, že je úložisko čitateľné |
| `--salvage` | Pokračuje aj pri stratených blokoch, s `--as`. Pozrite si [Overenie a opravu záloh](/sk/docs/backup-restore-verify) |

[Úložisko konfigurácií](/sk/docs/config-storage) vráti kľúč disku na novom stroji.

Záloha sa otvorí iba kľúčom disku svojho repozitára a účet ho nikdy nemá v čitateľnej podobe. Kľúč disku je v konfigurácii pracovnej stanice, ktorá repozitár vytvorila.

- **S úložiskom konfigurácií.** Spustite `rdc auth login`, potom `rdc vault enable`, pridajte nový stroj a obnovte. Úložisko otvorí odomykací kľúč alebo kód na obnovenie.
- **Bez neho.** Skopírujte konfiguračný súbor starej pracovnej stanice alebo zálohu tohto súboru do konfiguračného priečinka a uveďte ho pomocou `--config <name>`. Ak už neexistuje žiadna kópia súboru, zálohy nedokáže otvoriť nikto. `rdc vault enable` tomu zabráni, ak ste ho spustili ešte pred stratou.

## Uchovávanie

Server prečisťuje snímky podľa pravidiel uchovávania pre každú líniu repozitára. Nastavíte ich príkazom `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Pravidlá, náhľady a odložené mazanie opisuje stránka [Uchovávanie záloh a úložisko](/sk/docs/backup-restore-retention).

## Hosťované úložisko záloh

Stránka Úložisko v portáli na adrese `/account/backup-storage` ukazuje využitie hosťovaného zálohovania v porovnaní s objemom, ktorý je v balíku, a repozitáre, ktoré ho využívajú. Stroj s licenciou Free nemá hosťované zálohovanie. Po prekročení objemu sa existujúce zálohy zachovajú a nové nahrávania sú zablokované, kým využitie neklesne alebo neprejdete na vyšší balík.

## V tejto časti

- [Zálohovacie snímky](/sk/docs/backup-restore-snapshots): ako fungujú, čo stoja a aké majú obmedzenia.
- [Studené snímky](/sk/docs/backup-restore-cold): behy konzistentné na úrovni aplikácie.
- [Kópie medzi strojmi](/sk/docs/backup-restore-machine-copy): push, pull a migrácia.
- [Uchovávanie záloh a úložisko](/sk/docs/backup-restore-retention): pravidlá, odložené mazanie, využitie.
- [Overenie a oprava záloh](/sk/docs/backup-restore-verify): úrovne kontroly, overenie kľúča disku, záchrana údajov.
- [Zálohy kritickej úrovne](/sk/docs/backup-restore-critical): ciele, hooky, veľkosť bunky.
- [Plánované zálohy](/sk/docs/backup-restore-schedules): stratégie a časovače.

## Súvisiace

- [Ciele zálohovania](/sk/docs/backup-destinations)
- [Stiahnutie zálohy](/sk/docs/backup-download)
- [Prečisťovanie](/sk/docs/pruning)
