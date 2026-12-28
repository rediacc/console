---
title: "Uchovávanie záloh a úložisko"
description: "Určite, koľko histórie snímok sa má uchovávať, odložte nezvratné odstránenie a zistite, koľko miesta zaberajú ponechané a čakajúce údaje."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: sk
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Uchovávanie záloh a úložisko

Uchovávanie nad úložiskom blokov vynucuje server, takže čistenie na strane klienta nie je potrebné. Pravidlá patria k línii repozitára: repozitár a jeho forky majú spoločnú históriu a pravidlá nastavené na názov platia pre celú rodinu. Každý prúd záloh (jeden repozitár na jednom stroji) je chránený aj samostatne, takže uchovávanie nikdy neodstráni najnovšie snímky prúdu ani jeho aktuálny kotviaci bod a fork, ktorý čistí svoju históriu, nemôže spotrebovať minimum iného prúdu.

Ak nie sú určené žiadne pravidlá, platí predvolené nastavenie servera alebo balíka.

## Nastavenie pravidiel

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Príkazom `rdc backup retention my-app` zistite, aké pravidlá platia a odkiaľ pochádzajú. Bez názvu príkaz vypíše len pravidlá, ktoré boli nastavené, pričom aplikácia a jej forky sú v jednom riadku.
2. Spustite `preview` a pozrite sa, čo by odstránilo ďalšie čistenie a koľko miesta by uvoľnilo. Nič sa neodstráni.
3. Spustite `set` aspoň s jedným pravidlom. `set` nahrádza všetky pravidlá, preto zakaždým zadajte celú sadu. `set` bez pravidiel sa odmietne.
4. Spustením `clear` sa vrátite k predvolenému nastaveniu. Potom platí toto predvolené nastavenie, ktoré odstraňuje aj staršie zálohy. Pri okne oneskoreného odstránenia môže zmena začať platiť neskôr.

| Pravidlo | Uchováva |
|------|-------|
| `--keep-last <n>` | Najnovšie snímky |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Najnovšiu snímku z každého z daného počtu období |
| `--keep-within <duration>` | Každú snímku v danom časovom rozpätí od najnovšej snímky prúdu, napríklad `24h` |
| `--stream <id>` | Uplatní pravidlá na jeden prúd |

Pravidlá pre svoje repozitáre môže niesť aj stratégia: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, a `--retention none` ich odstráni. Dostanú ich aplikácie, ktoré pokrýva samotná stratégia. Stratégia, ktorá pokrýva iba fork, žiadne pravidlá nenastaví, pretože fork zdieľa históriu svojej aplikácie. Z rovnakého dôvodu pravidlá aplikácie odstraňujú aj staré zálohy jej forkov.

Keď tú istú aplikáciu pokrývajú dve stratégie s rozdielnymi pravidlami, neodošlú sa pravidlá ani jednej z nich a `rdc backup schedule` obe stratégie vymenuje. Dajte im rovnaké `--retention`, z jednej aplikáciu vynechajte alebo nastavte pravidlá priamo pre aplikáciu pomocou `retention set`. Pravidlá, ktoré už platia, dovtedy zostávajú a `rdc backup retention clear my-app` vráti predvolené nastavenie.

Chránené sú aj najnovšie snímky, ktoré prešli kontrolou, pozrite si [Overenie a oprava](/sk/docs/backup-restore-verify).

Jednu snímku odstránite príkazom `rdc backup snapshots delete my-app <snapshot-id>`. Údaje, ktoré používala len ona, sa odstránia 7 dní po [čakacej dobe pred odstránením](#delayed-destruction). Odstránenie snímky forku pod názvom jeho aplikácie sa odmietne, preto uveďte fork, napríklad `my-app:test`. Ak repozitár snímky už nie je v konfigurácii, odstráni ju človek v termináli a napíše jej ID.

## Po odstránení repozitára

| Odstránené | Jeho zálohy v cloude |
|---------|-------------------|
| Aplikácia odstránená človekom, ktorý to schváli prístupovým kľúčom | Zostávajú tak, ako sú, až kým neuplynie 7 dní od chvíle, keď stroj uvoľní disk, alebo kým neskončí [čakacia doba pred odstránením](#delayed-destruction), ak to nastane neskôr. Potom sa 3 najnovšie z každého prúdu uchovávajú 90 dní a potom ich platnosť vyprší |
| Aplikácia odstránená skriptom alebo AI, prípadne bez tohto schválenia | Zostávajú a započítavajú sa do kvóty balíka, kým ich neodstráni človek |
| Aplikácia, príkazom `rdc repo delete my-app --now --purge-backups` | Po uplynutí čakacej doby sa odstránia všetky, aj zálohy jej forkov. Urobiť to môže len človek. V skripte sa aplikácia odstráni, jej zálohy zostanú a príkaz sa skončí chybou, ktorá uvádza príkaz, ktorým ich človek odstráni |
| Fork | Zostávajú a započítavajú sa do kvóty balíka, kým ich neodstráni človek alebo pravidlá uchovávania aplikácie |

Stroj uchováva disk aplikácie aspoň 7 dní, s `--now` ho neuchováva vôbec.

Snímky odstráneného forku sú uložené spolu so snímkami jeho aplikácie. Odstraňuje ich človek, jednu po druhej, ako je opísané vyššie. `rdc backup purge my-app` ich po uplynutí čakacej doby pred odstránením odstráni všetky naraz spolu so všetkými zálohami aplikácie.

### Aplikácia je už odstránená

Po odstránení s `--now` príkaz `rdc backup purge my-app` stále funguje. Po každom inom odstránení už názov aplikácie nie je v konfigurácii, preto sa jej zálohy odstraňujú podľa ID:

```bash
rdc backup purge --lineage <id>
```

1. Vezmite príkaz s ID z výstupu odstránenia alebo spustite `rdc backup purge my-app`, ktorý ho uvedie. ID vypíše aj `rdc backup usage`.
2. Keď si to príkaz vyžiada, napíšte ID ešte raz.
3. Ak to chcete vziať späť pred uplynutím čakacej doby, spustite ten istý príkaz s `--cancel`.

Keď sú forky aplikácie ešte v konfigurácii, odstránia sa aj ich zálohy a urobiť to môže len človek v termináli. Aj bez záloh sa aplikácia dá stále vrátiť príkazom `rdc repo undelete`, kým jej stroj uchováva disk.

## Oneskorené odstránenie

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Pri okne `D` dní (0 až 30, predvolene 7) čaká odstránenie snímky, vyčistenie repozitára (`rdc backup purge`) aj zmena uchovávania, ktorá ponecháva menej, `D` dní a dovtedy ich možno vrátiť príkazom `undelete` alebo `purge --cancel`. Odstránenú snímku možno počas čakania ďalej obnoviť a vlastník aj správcovia dostanú okamžite oznámenie. Zmena, ktorá ponecháva viac, platí ihneď. Vyčistenie (purge) vymaže údaje po skončení okna. Po odstránení snímky alebo po zmene, ktorá ponecháva menej, sa údaje odstránia `D + 7` dní po žiadosti.

Obmedzenia: okno vynucuje server účtov, nie objektové úložisko, takže nejde o úložisko WORM. Nechráni pred vlastníkom alebo správcom, ktorý vyčká do konca okna, ani pred stratou samotného úložiska, ak máte len jeden cieľ.

## Ponechané a čakajúce údaje

`rdc backup usage` uvádza dve hodnoty. Ponechané údaje (live) sú tie, ktoré dokážu obnoviť uchovávané snímky, a len ony sa započítavajú do kvóty balíka. Čakajúce údaje (waiting) sú tie, na ktoré už neodkazuje žiadna uchovávaná snímka. Pred odstránením sa držia ešte 7 dní a neúčtujú sa.

Čakajúce údaje sú obmedzené na dvojnásobok kvóty balíka. Nad týmto limitom sa prúdu, ktorý zapísal zálohu pred menej ako 60 minútami, odmietne nové nahrávanie, kým čakajúcich údajov neubudne, a beh nesplní svoj [cieľ ochrany](/sk/docs/backup-restore-critical). Prúd, ktorý beží každú hodinu alebo zriedkavejšie, sa neodmietne nikdy. `rdc backup reconcile --check` porovná evidenciu uložených bajtov s úložiskom a pri rozdiele skončí s kódom 1.

## Súvisiace

- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Prečisťovanie](/sk/docs/pruning)
- [Ciele zálohovania](/sk/docs/backup-destinations)
