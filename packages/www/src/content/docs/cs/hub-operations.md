---
title: "Provoz Hubu"
description: "Sledujte prostředí Hubu pomocí řídicího panelu a auditního logu a uklízejte opuštěná data jednotlivých uživatelů."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: cs
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Provoz Hubu

Tato stránka popisuje průběžné úlohy u běžícího Hubu: řídicí panel, auditní log a úklid opuštěných uživatelských dat. Instalaci popisuje stránka [Hub](/cs/docs/hub).

## Řídicí panel

Každý uživatel má řídicí panel na adrese `/_hub/dashboard` na doméně Hubu. Ukazuje běžící prostředí s jejich stavem a šablonou, odkazy na jednotlivé trasy na jedno kliknutí, časovače nečinnosti a využití disku, počet kontejnerů a obrazů pro každého uživatele. Statistiky se obnovují přibližně každých 30 sekund.

## Auditní log

Každá událost kontejneru nebo obrazu vyvolaná uživatelem na démonovi daného uživatele (create, start, stop, destroy, kill, pull, push) se přidá jako jeden řádek JSON do `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Log pokračuje, i když se kontejner odstraní a vytvoří se nový. Jeho velikost omezte pomocí `logrotate`:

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

## Úklid opuštěných dat

Na dlouho běžících hostitelích se hromadí datové adresáře (data-root) jednotlivých uživatelů. Ty, jejichž démon už neexistuje a které jsou starší než daná hranice (ve výchozím nastavení 30 dnů), si nejprve vypište a potom odstraňte. Odstraní se i obrazy v nich:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Chcete-li úklid spouštět denně, naplánujte druhý příkaz plánovačem hostitele, například cronem. `--max-age` přijímá hodiny, dny nebo týdny, například `12h`, `30d` nebo `2w`, ale ne `0`.

## Zastavení prostředí uživatele

[Řídicí panel](#dashboard) má u každého prostředí tlačítko **Stop**. Uživatelé zastavují svá vlastní prostředí. Správce vidí všechna prostředí a může zastavit kterékoli z nich. Zastavení ukončí běžící procesy. Pracovní prostor a domovská složka zůstávají, s výjimkou [dočasného režimu](/cs/docs/hub-configuration#ephemeral-mode).

Správce určíte tak, že v `hub/.env` nastavíte `HUB_ADMIN_USERS` na jejich uživatelská jména oddělená čárkami a na stroji restartujete Hub:

```bash
sudo systemctl restart rediacc-hub
```

Restart prostředí nezastaví a uživatelé zůstanou přihlášeni.

Na stroji s Hubem může pracovat také root, a to bez přihlášení. Když Hub naslouchá na jiném portu než 7112, přidejte `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Odebrání uživatele u poskytovatele se projeví při dalším přihlášení. `signout` ukončí přístup okamžitě a zavře otevřené terminály, ale prostředí běží dál, dokud nepřijde `stop` nebo nevyprší doba nečinnosti. Nejprve uživatele odhlaste a teprve potom prostředí zastavte, protože další požadavek přihlášeného uživatele prostředí znovu spustí.

`HUB_ADMIN_USERS`, tyto tři příkazy a `--max-age` ve dnech nebo týdnech vyžadují agenta Rediacc novějšího než 4.0.1. Aktualizuje ho `rdc machine setup <machine>`.

## Související

- [Hub](/cs/docs/hub)
- [Konfigurace Hubu](/cs/docs/hub-configuration)
- [OAuth v Hubu](/cs/docs/hub-oauth)
- [Zálohování a obnova](/cs/docs/backup-restore)
