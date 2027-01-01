---
title: "Zálohovacie snímky"
description: "Ako fungujú snímky v úložisku blokov, koľko zaberú z kvóty a čo nesľubujú."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: sk
sourceHash: "0d7c86a79b40bf93"
---

# Zálohovacie snímky

Snímka je úplná, šifrovaná kópia repozitára k určitému okamihu. Údaje, ktoré už úložisko záloh má, sa nikdy nenahrávajú druhý raz. Z toho vyplývajú nasledujúce vlastnosti.

## Vlastnosti

- **Kvótu zaťažujú iba zmeny.** Prvý beh nahrá všetky zapísané údaje. Neskoršie behy nahrávajú iba údaje, ktoré sa zmenili a ktoré úložisko ešte nemá.
- **Rovnaké údaje sa ukladajú raz.** Snímky zdieľajú svoje nezmenené údaje a rovnako aj repozitár a jeho [forky](/sk/docs/tutorial-forking).
- **Obnovenie sa s vekom nespomaľuje.** Každá snímka sa obnovuje priamo, bez prehrávania reťazca prírastkov. Miesto, do ktorého sa nikdy nezapisovalo, zostáva prázdne, takže obnovenie zaberie iba toľko disku, koľko údaje potrebujú.
- **Každá snímka stojí samostatne.** Netreba uchovávať úplnú zálohu a žiadny poškodený prírastok neznehodnotí neskoršie.
- **Kontrola overí každý uložený kus podľa jeho kontrolného súčtu.** Pozrite si [Overenie a opravu záloh](/sk/docs/backup-restore-verify).
- **Prerušený beh pokračuje.** Údaje, ktoré už úložisko prijalo, sa neposielajú znova.

## Príkazy

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Voľba | Účinok |
|--------|--------|
| `--dry-run` | Iba plán. Aj tak vyžaduje licenciu a server účtov |
| `--cold` | Zastaví kontajnery na čas zmrazenia. Pozrite si [Studené snímky](/sk/docs/backup-restore-cold). Nedá sa kombinovať s `--dry-run` |
| `--reseed` | Nedôveruje lokálnej kotve a nahrá celý inventár. Kvóta sa zaťaží znova |
| `--accept-identity-change` | Vezme obraz ako nový základ po zmene šifrovacej identity repozitára alebo po zmenšení repozitára. Plánovaný beh ju nikdy nepoužíva |
| `--bwlimit <rate>` | Strop pre nahrávanie, predvolene bez obmedzenia |
| `--read-bwlimit <rate>` | Strop pre čítanie obrazu z disku (predvolene `50M`, `0` = bez obmedzenia) |
| `--parallelism <n>` | Počet blokov nahrávaných naraz (predvolene 4) |
| `--hash-parallelism <n>` | Pracovné procesy na výpočet hashov (predvolene 1, `0` = jeden na CPU, najviac 16) |
| `--cpu-limit <percent>` | Strop pre CPU, 1-100 (predvolene 50) |

## Spotreba kvóty

Kvóta počíta fyzicky uložené jedinečné bajty po deduplikácii, takže tridsať snímok pomaly sa meniaceho repozitára zaberie takmer toľko ako jedna. `rdc backup usage` ukazuje uložené bajty voči kvóte. Objemy v balíkoch nájdete na [stránke s cenníkom](/sk/pricing). Stroj s licenciou Free nemá hosťované zálohovanie a príkazy na zálohovanie ho odmietnu so správou o potrebe prechodu na vyšší balík.

## Čo snímka nesľubuje

- **Vždy jeden repozitár.** Dva navzájom závislé repozitáre sa nezachytia ako zosúladená dvojica.
- **Nejde o priebežnú replikáciu.** Zápisy od poslednej snímky sa môžu stratiť.
- **Nie je certifikovaným WORM.** Bunky sa dajú iba vytvoriť, nie prepísať, oprávnenie stroja neumožňuje mazať a mazanie prebieha na strane servera podľa pravidiel uchovávania. To napadnutému stroju zabráni zničiť vlastné zálohy, ale nejde o certifikáciu súladu.

## Súvisiace

- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Ciele zálohovania](/sk/docs/backup-destinations)
- [Uchovávanie záloh a úložisko](/sk/docs/backup-restore-retention)
