---
title: "Referenční příručka serveru"
description: "Kde jsou soubory repozitářů, které služby na pozadí udržují repozitáře v běhu a běžné úkoly na serveru Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: cs
sourceHash: "8a22892414c7dfef"
---

# Referenční příručka serveru

Tato stránka popisuje, co server Rediacc nabízí, když úkol vyžaduje víc než běžné příkazy `rdc`: kde jsou soubory repozitářů, co udržuje repozitáře v běhu a jak provádět obvyklé úkoly. Většina práce se dělá z pracovní stanice pomocí `rdc`. Celkový návrh popisuje stránka [Architektura](/cs/docs/architecture) a dvě části Rediacc stránka [CLI a serverový agent](/cs/docs/cli-and-server-agent).

## Uspořádání adresářů

Datové úložiště obsahuje všechny repozitáře na stroji, ve výchozím stavu v `/mnt/rediacc`. Soubory repozitáře lze číst, jen když je připojený, a shell otevřený pomocí `rdc term connect my-app` začíná uvnitř něj. Každá služba má vlastní adresář:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Obrazy Docker, svazky a data kontejnerů jsou uloženy také uvnitř repozitáře, takže se šifrují spolu s ním a putují s ním v zálohách a forcích.

## Služby systemd

Agent Rediacc běží na stroji jako služby na pozadí a při běžném provozu nevyžaduje pozornost. Tyto služby:

- Provozují pro každý připojený repozitář jednoho izolovaného démona Dockeru.
- Udržují trasy reverzní proxy v souladu s běžícími kontejnery.
- Při startu systému připojují repozitáře s automatickým spouštěním a každých několik minut restartují ty z nich, které spadly.

`rdc machine status server-1` je zobrazí a `rdc machine health server-1` nahlásí službu, která neběží. Po aktualizaci je `rdc machine restart-services server-1` převede na novou verzi. Viz [Automatické spouštění při startu](/cs/docs/services-autostart).

## Běžné úkoly

### Spuštění příkazu v kontejneru

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Opětovné vytvoření služeb po změně konfigurace

Z pracovní stanice znovu spusťte `rdc repo up`:

```bash
rdc repo up my-app
```

Změněné kontejnery se vytvoří znovu. V shellu repozitáře udělá totéž pro jednu službu `renet compose -- up -d`, spuštěný z adresáře se souborem `docker-compose.yml`.

### Jak zjistit, který démon provozuje kontejner

```bash
rdc machine status server-1
```

Zpráva uvádí každý repozitář s jeho kontejnery. `rdc repo status my-app` ji zúží na jeden repozitář.

### Vytvoření a spuštění repozitáře

1. Vytvořte ho. Repozitáře se ve výchozím stavu šifrují:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Přidejte do repozitáře `docker-compose.yml` a `Rediaccfile`.
3. Spusťte ho:

   ```bash
   rdc repo up my-app
   ```

## Tipy

- Compose spouštějte z adresáře, který obsahuje `docker-compose.yml`.
- Po nasazení nikdy neměňte adresní slot služby v `.rediacc.json`.
- Občas spusťte `rdc machine prune server-1 --dry-run`, abyste našli zbylé prostředky.
- Před rizikovými změnami pořiďte snímek zálohy (`rdc backup snapshot`).
- Ztráta hesla repozitáře znamená ztrátu jeho dat.

## Související

- [Referenční příručka serveru: příkazy](/cs/docs/server-reference-commands)
- [Referenční příručka serveru: úložiště](/cs/docs/server-reference-storage)
- [Síť](/cs/docs/networking)
- [Hub](/cs/docs/hub)
