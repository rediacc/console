---
title: "Operarea Hub"
description: "Monitorizați mediile Hub cu tabloul de bord și jurnalul de audit și curățați datele abandonate ale utilizatorilor."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: ro
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Operarea Hub

Această pagină descrie sarcinile curente pentru un Hub în funcțiune: tabloul de bord, jurnalul de audit și curățarea datelor abandonate ale utilizatorilor. Pentru instalare, consultați [Hub](/ro/docs/hub).

## Tablou de bord

Fiecare utilizator are un tablou de bord la `/_hub/dashboard` pe domeniul Hub. Acesta arată mediile în funcțiune cu starea și șablonul lor, linkuri directe către fiecare rută, temporizatoarele de inactivitate și, pentru fiecare utilizator, spațiul pe disc și numărul de containere și imagini. Statisticile se actualizează aproximativ la fiecare 30 de secunde.

## Jurnal de audit

Fiecare eveniment de container sau de imagine inițiat de utilizator pe un daemon propriu (create, start, stop, destroy, kill, pull, push) se adaugă ca un rând JSON în `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Jurnalul continuă și când un container este eliminat și se creează unul nou. Limitați-i dimensiunea cu `logrotate`:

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

## Curățarea datelor abandonate

Pe gazdele care rulează mult timp se adună directoarele de date ale utilizatorilor. Previzualizați, apoi eliminați pe cele al căror daemon nu mai există și care sunt mai vechi decât pragul (implicit 30 de zile). Se șterg și imaginile din ele:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Ca să rulați curățarea zilnic, programați a doua comandă cu planificatorul gazdei, de exemplu cron. `--max-age` acceptă ore, zile sau săptămâni, cum ar fi `12h`, `30d` sau `2w`, dar nu `0`.

## Oprirea mediului unui utilizator

[Tabloul de bord](#dashboard) are un buton **Stop** la fiecare mediu. Utilizatorii își opresc propriile medii. Un administrator vede toate mediile și poate opri oricare dintre ele. Oprirea încheie procesele în curs. Spațiul de lucru și folderul personal rămân, cu excepția [modului efemer](/ro/docs/hub-configuration#ephemeral-mode).

Pentru a desemna administratori, setați în `hub/.env` variabila `HUB_ADMIN_USERS` la numele lor de utilizator, separate prin virgule, și reporniți Hub pe sistem:

```bash
sudo systemctl restart rediacc-hub
```

Repornirea nu oprește mediile, iar utilizatorii rămân conectați.

Utilizatorul root poate lucra și direct pe sistemul pe care rulează Hub, fără conectare. Când Hub ascultă pe alt port decât 7112, adăugați `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Eliminarea unui utilizator la furnizor are efect la următoarea conectare. `signout` încheie accesul imediat și închide terminalele deschise, dar mediul continuă să ruleze până la `stop` sau până la expirarea intervalului de inactivitate. Deconectați utilizatorul înainte de oprire, deoarece următoarea cerere a unui utilizator conectat pornește din nou mediul.

`HUB_ADMIN_USERS`, cele trei comenzi și `--max-age` în zile sau săptămâni necesită un agent Rediacc mai nou decât 4.0.1. `rdc machine setup <machine>` îl actualizează.

## Pagini conexe

- [Hub](/ro/docs/hub)
- [Configurarea Hub](/ro/docs/hub-configuration)
- [OAuth pentru Hub](/ro/docs/hub-oauth)
- [Backup și restaurare](/ro/docs/backup-restore)
