---
title: "Sieť služieb"
description: "Ako služby dostávajú vlastné IP adresy, ako sa kontajnery navzájom nájdu podľa názvu a ako fungujú politiky reštartu."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: sk
sourceHash: "3cc17f5ccb1ce400"
---

# Sieť služieb

Každý repozitár dostane vlastný súkromný rozsah adries a každá služba v ňom vlastnú adresu. Služby v rôznych repozitároch môžu používať rovnaké porty bez konfliktov a navzájom sa k sebe nedostanú. Ako sa služby sprístupňujú cez reverzný proxy server, opisuje [Sieť](/sk/docs/networking).

## Mapa služieb

`.rediacc.json` v koreňovom priečinku repozitára priraďuje každému názvu služby **slot** a každý slot je jedna adresa v rozsahu repozitára:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Súbor netreba písať ručne. `rdc repo up` prehľadá každý priečinok, ktorý má Rediaccfile, a hľadá súbor compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` alebo `compose.yaml`), pridá nové služby do ďalšieho voľného slotu a výsledok uloží.

Jeden repozitár pojme najviac 61 služieb (sloty 0 až 60). Slot si ponecháva adresu po celý život repozitára, preto po nasadení priradenia slotov nemeňte.

Každá adresa sa exportuje do súboru Rediaccfile ako `{SERVICE}_IP`, s názvom veľkými písmenami a so spojovníkmi zmenenými na podčiarkovníky: z `listmonk-app` sa stane `LISTMONK_APP_IP`.

## Použitie služieb v compose

`renet compose`, príkaz, ktorým Rediaccfile spúšťa služby, nastaví každej službe sieť hostiteľa. `network_mode: host` ručne nepridávajte. Služba môže počúvať na `0.0.0.0` alebo `localhost` a aj tak skončí na vlastnej adrese. Na pripojenie k inej službe použite jej **názov služby**, ktorý sa preloží na správnu adresu, aj vo forkoch.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

`${POSTGRES_IP}` nevkladajte do reťazcov pripojenia uložených v databázach ani konfiguračných súboroch. IP adresa by sa tak zapísala natvrdo, narušila by sa izolácia forkov a overenie by zlyhalo.

Forky dostávajú trasy pod subdoménou rodiča, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Vlastné domény sa pri forkoch preskakujú.

## Politiky reštartu

`restart: always`, `unless-stopped` a `on-failure` môžete v compose bez obáv ponechať. Rediacc ich na bežiacich kontajneroch nahradí hodnotou `restart: no`, aby reštart zo strany Docker nemohol pri vytváraní kontrolného bodu a obnovení rozbehnúť kontajner zo zastaraného stavu. Pôvodná hodnota sa uloží v `.rediacc.json` pod `services.<name>.restart_policy` a watchdog na úrovni stroja reštartuje zastavené kontajnery podľa nej.

- Watchdog po zastavení čaká 30 sekúnd, aby nepôsobil proti človeku, ktorý práve spustil `docker stop`.
- `on-failure` reštartuje iba po nenulovom návratovom kóde. Čisté zastavenie (kód 0) nie je zlyhanie a kontajner zostane zastavený.
- Kontajnery zámerne zastavené pre studenú zálohu sa potom reštartujú bez ohľadu na politiku.
- `docker inspect` vždy ukazuje `no`. Skutočný zámer je uložená politika v `.rediacc.json`.
- Zastaranú uloženú politiku opravíte opätovným spustením `rdc repo up`, ktoré kontajner vytvorí znova.

## Sieť bridge je vypnutá

Démon Docker repozitára nemá sieť bridge. Obyčajný `docker run <image>` v shelli repozitára sa spustí, ale kontajner nemá DNS ani odchádzajúci prístup, pretože inak by obišiel izoláciu medzi repozitármi. Pre služby používajte `renet compose`. Pri jednorazovom ladení pridajte `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Súvisiace

- [Služby](/sk/docs/services)
- [Sieť](/sk/docs/networking)
- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
