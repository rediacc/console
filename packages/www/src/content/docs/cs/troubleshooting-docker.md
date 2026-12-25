---
title: "Řešení potíží: Docker"
description: "Opravte kontejnery na nesprávném démonu Dockeru, kontejnery bez sítě a démona repozitáře, který selže po aktualizaci agenta Rediacc."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: cs
sourceHash: "baaa161ad9ff5978"
---

# Řešení potíží: Docker

Každý repozitář má vlastního démona Dockeru, izolovaného od hostitele i od ostatních repozitářů. Většina překvapení s Dockerem vzniká tím, že mluvíte s nesprávným démonem, nebo právě touto izolací.

## Příkazy Dockeru používají nesprávného démona

Každý repozitář má vlastního démona Dockeru. Příkazy Dockeru spouštějte přes shell repozitáře, který vybere správného démona:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Kontejnery, které se objeví na vlastním Dockeru hostitele, obvykle vznikly přes `sudo docker` v Rediaccfile. `sudo` zahodí prostředí, které vybírá démona repozitáře, a Rediacc takové volání blokuje. Odstraňte `sudo`: funkce v Rediaccfile už běží s oprávněními, která potřebují.

## Žádná síť uvnitř `docker run`

Kontejner spuštěný obyčejným `docker run` v shellu repozitáře nemá směrovatelnou síť, takže `apt update`, `pip install` a `curl` selžou na DNS. Je to záměr: repozitáře jsou od sebe izolované a služby spuštěné přes `renet compose` dostávají vlastní adresy. Jednorázovému kontejneru přidejte `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Pro produkční služby použijte Rediaccfile ([Služby](/cs/docs/services)).

## Démon selže po aktualizaci agenta Rediacc

Konfigurace Dockeru pro repozitář se při každém spuštění sestaví znovu, takže žádná migrace není potřeba. Restartem převeďte démony repozitářů na nainstalovanou verzi, po jednom repozitáři. Tím se restartují kontejnery každého repozitáře:

```bash
rdc machine restart-services server-1 --include-docker
```

Pokud některý repozitář stále selhává, zastavte ho, znovu spusťte a potom si přečtěte zjištění o stroji:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Související

- [Řešení potíží](/cs/docs/troubleshooting)
- [Služby](/cs/docs/services)
