---
title: "Prevádzka Hubu"
description: "Sledujte prostredia Hubu pomocou prehľadu a auditného záznamu a vyčistite opustené údaje používateľov."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: sk
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Prevádzka Hubu

Táto stránka opisuje bežné úlohy pri spustenom Hube: prehľad, auditný záznam a čistenie opustených údajov používateľov. Inštaláciu opisuje stránka [Hub](/sk/docs/hub).

## Prehľad

Každý používateľ má prehľad na adrese `/_hub/dashboard` na doméne Hubu. Zobrazuje bežiace prostredia s ich stavom a šablónou, odkazy na jednotlivé trasy na jedno kliknutie, časovače nečinnosti a pre každého používateľa využitie disku a počet kontajnerov a obrazov. Štatistiky sa obnovujú približne každých 30 sekúnd.

## Auditný záznam

Každá udalosť s kontajnerom alebo obrazom, ktorú vyvolal používateľ na svojom démonovi (create, start, stop, destroy, kill, pull, push), sa pripojí ako jeden riadok JSON do súboru `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Záznam pokračuje, keď sa kontajner odstráni a vytvorí sa nový. Jeho veľkosť obmedzte pomocou `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Vyčistenie opustených údajov

Na dlho bežiacich hostiteľoch sa hromadia dátové priečinky (data-root) používateľov. Najprv si zobrazte a potom odstráňte tie, ktorých démon už neexistuje a sú staršie ako hraničná hodnota (predvolene 30 dní). Odstránia sa aj obrazy, ktoré sú v nich:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Ak ho chcete spúšťať denne, naplánujte druhý príkaz v plánovači hostiteľa, napríklad v cron. `--max-age` prijíma hodiny, dni alebo týždne, napríklad `12h`, `30d` alebo `2w`, ale nie `0`.

## Zastavenie prostredia používateľa

[Prehľad](#dashboard) má pri každom prostredí tlačidlo **Stop**. Používatelia zastavujú svoje vlastné. Správca vidí všetky prostredia a môže zastaviť ktorékoľvek z nich. Zastavenie ukončí bežiace procesy. Pracovný priestor a domovský priečinok zostanú zachované, okrem [efemérneho režimu](/sk/docs/hub-configuration#ephemeral-mode).

Ak chcete určiť správcov, uveďte ich používateľské mená oddelené čiarkami v premennej `HUB_ADMIN_USERS` v súbore `hub/.env` a reštartujte Hub na stroji:

```bash
sudo systemctl restart rediacc-hub
```

Reštart nezastaví prostredia a používatelia zostanú prihlásení.

Na stroji s Hubom môže pracovať aj root, a to bez prihlásenia. Keď Hub počúva na inom porte ako 7112, pridajte `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Odstránenie používateľa u poskytovateľa sa prejaví pri ďalšom prihlásení. `signout` ukončí prístup okamžite a zavrie otvorené terminály, ale prostredie beží ďalej až do `stop` alebo do uplynutia časového limitu nečinnosti. Najprv používateľa odhláste a až potom prostredie zastavte, pretože ďalšia požiadavka prihláseného používateľa prostredie znova spustí.

`HUB_ADMIN_USERS`, tieto tri príkazy a `--max-age` v dňoch alebo týždňoch vyžadujú agenta Rediacc novšieho ako 4.0.1. Aktualizuje ho `rdc machine setup <machine>`.

## Súvisiace

- [Hub](/sk/docs/hub)
- [Konfigurácia Hubu](/sk/docs/hub-configuration)
- [OAuth v Hube](/sk/docs/hub-oauth)
- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
