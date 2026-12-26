---
title: "Monitoring"
description: "Kontrolujte stav strojů a repozitářů, kontejnery, služby a úložiště a spouštějte diagnostiku z CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: cs
sourceHash: "3f198cf606092ff9"
---

# Monitoring

CLI hlásí stav stroje, jeho repozitářů, kontejnerů a služeb a místního prostředí. Každá kontrola jen čte a vrací návratový kód, takže stejné příkazy fungují ručně i v CI.

## Stav stroje

```bash
rdc machine health server-1
```

Zpráva zahrnuje systémové prostředky, kontejnery, služby systemd, stav disků, připojení a využití repozitářů, zálohy, licence, zastaralé procesy agenta Rediacc, stav repozitářů a certifikáty proxy. Každé zjištění má kód, závažnost (`info`, `warning`, `error` nebo `critical`), předmět a podrobnost. Zjištění s bezpečnou opravou mají také `fix`.

| Návratový kód | Význam |
|---|---|
| `0` | Žádné zjištění |
| `1` | Varování |
| `2` | Chyba |
| `3` | Kritické: selhávající disk, nebo kontejner či služba ve smyčce restartů |

Úplnou zprávu včetně `findings` a jedné položky `repo_health` pro každý repozitář získáte přidáním `--output json`.

Certifikáty, kterým do vypršení zbývá méně než 21 dní, vyvolají `cert.expiry.near` (varování, pod 7 dní chyba). Proxy obnovuje 30 dní předem, takže upozornění znamená, že obnovování už několik dní selhává. `acme.challenge.cname-shared` označuje DNS záznamy, kvůli kterým si obnovování navzájem překáží. Obojí vyřeší [oprava](/cs/docs/monitoring-repair).

## Stav repozitáře

Rediaccfile může definovat funkci `health()`: návratový kód `0` je v pořádku, `1` varování a `2` chyba ([Služby](/cs/docs/services)).

```bash
rdc repo health my-app@server-1
```

Repozitář bez kontroly `health()` vypíše **no check** a skončí s kódem `0`; nikdy se nehlásí, že je v pořádku. Když kontrole vyprší čas, je ukončena nebo se nedostane ke stroji, je to chyba. `rdc machine health` spustí kontrolu každého připojeného repozitáře a nejhorší úroveň promítne do vlastního návratového kódu.

## Kontejnery, služby a repozitáře

`rdc machine status` má pro každý pohled jeden přepínač. Každý pohled přijímá `--output json`.

| Příkaz | Ukazuje |
|---|---|
| `rdc machine status server-1` | Přehled hostitele, paměti, disku, datového úložiště a jednotlivých repozitářů |
| `rdc machine status server-1 --containers` | Stav kontejnerů, kontrolu stavu, procesor, paměť a repozitář, kterému patří |
| `rdc machine status server-1 --services` | Jednotky systemd, jejich stav a počty restartů |
| `rdc machine status server-1 --repositories` | Velikost, stav připojení, démon Dockeru, kontejnery a využití disku |

`--health-check` přidává aktivní kontroly kontejnerů. `--stability-check` označí jednotky, které selhaly, a jednotky s více než 3 restarty. `--search <text>` filtruje repozitáře podle názvu nebo přípojné cesty.

## Stav datového úložiště

`rdc machine status server-1 --storage-health` hlásí pro každý repozitář kvótu, alokaci, jedinečná a sdílená data a uvolnitelné místo a k tomu souhrn za pool. Viz [Stav úložiště a scrub](/cs/docs/monitoring-storage).

## Oprava

`rdc machine repair` provede bezpečné opravy zjištění o stavu a znovu zkontroluje. Třídy oprav, okna údržby, opravu repozitářů a ACME kotvu popisuje stránka [Oprava](/cs/docs/monitoring-repair).

## Diagnostika

```bash
rdc doctor
```

`rdc doctor` zkontroluje CLI, Node.js, agenta Rediacc, Docker, aktivní konfiguraci, klíč SSH a podporu místních virtuálních strojů. Každá kontrola hlásí OK, Warning nebo Error a návratový kód je podle toho `0`, `1` nebo `2`. Když cokoli selže, spusťte nejprve tento příkaz.

## Připravenost služeb při nasazení

Služby, které Docker hlásí jako healthy, se během `repo up` ihned považují za připravené. Ostatní HTTP služby se zkoušejí přes TCP po dobu až 15 sekund. [Docker health check](https://docs.docker.com/reference/dockerfile/#healthcheck) u pomalu startujících služeb dává nasazení jasný signál připravenosti.

## Související

- [Monitoring: opravy](/cs/docs/monitoring-repair)
- [Monitoring: stav úložiště a scrub](/cs/docs/monitoring-storage)
- [Řešení potíží](/cs/docs/troubleshooting)
- [Služby](/cs/docs/services)
- [Integrace se SIEM](/cs/docs/siem-integration)
