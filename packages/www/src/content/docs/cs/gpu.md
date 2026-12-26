---
title: "GPU"
description: "Zpřístupněte repozitáři GPU přidělením zařízení CDI: vypište GPU stroje, přidělujte a odebírejte zařízení, rezervujte kartu výhradně pro jeden repozitář a používejte GPU ve WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: cs
sourceHash: "caa11265c095095e"
---

# GPU

Repozitář se ke GPU dostane jen přes **přidělení zařízení**. Stroj zveřejňuje své GPU jako pojmenovaná zařízení a obsluha přidělí repozitáři názvy, které smí používat. Repozitář bez přidělení žádné GPU nedostane a [fork](/cs/docs/repositories) začíná bez přidělení, i když ho jeho původní repozitář má.

Názvy zařízení se řídí rozhraním Container Device Interface (CDI), které používá Docker 25 a novější, ve tvaru `<vendor>/<class>=<device>`, například `nvidia.com/gpu=all`.

## Jak přidělení funguje

Každý repozitář má vlastního démona Dockeru, který odmítá všechny způsoby připojení hardwaru ke kontejneru, takže přepínače příkazu `docker run` se ke GPU nedostanou. Jedinou cestou je přidělení.

- Přidělení jmenuje právě jedno zařízení: `nvidia.com/gpu=all` povolí tento název, ale ne `nvidia.com/gpu=0`.
- Platí od dalšího požadavku na Docker, bez restartu démona.
- Chybně zapsaný název je odmítnut už při zápisu přidělení.
- Forky a kopie potřebují vlastní přidělení.

## Příprava stroje

`rdc machine setup <machine>` zjistí GPU stroje. Pokud je přítomno GPU NVIDIA, nastavení stroje navíc nainstaluje NVIDIA Container Toolkit a zveřejní jeho zařízení. Při každém spuštění je aktualizuje, aby odpovídala změnám ovladačů.

Názvy zařízení:

- NVIDIA: `nvidia.com/gpu=all` a jeden název pro každou kartu.
- Libovolný render node, bez softwaru výrobce na hostiteli: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` pro každou kartu, nebo `all`. Výpočty na AMD potřebují knihovny ROCm uvnitř obrazu kontejneru.

## Výpis, přidělení a odebrání

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` zobrazí u každého GPU název, verzi ovladače, paměť a platformu (nativní nebo WSL), všechny názvy zařízení, které lze přidělit, a repozitáře, které který název mají. Úplný soupis získáte přidáním `-o json`. `grant` i `revoke` lze opakovat s různými hodnotami `--device`.

Po přidělení funguje v tomto repozitáři `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L`. Bez přidělení je příkaz odmítnut a hlášení uvede chybějící přidělení. Odebrané zařízení zůstává kontejnerům, které ho už drží, dokud se nerestartují.

## Výhradní přidělení

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Výhradní přidělení rezervuje zařízení pro jeden repozitář: je odmítnuto, když název má jiný repozitář, a dokud platí, jsou odmítána i pozdější přidělení tohoto názvu. Jde o rezervaci, nikoli o plánovač, takže kontejnery uvnitř repozitáře s přidělením kartu dál sdílejí.

## Nástroje hostitele v Rediaccfile

Nástroj hostitele, například `nvidia-smi` volaný z `up()` nebo `down()`, používá totéž přidělení. Bez něj selže kvůli chybějícímu zařízení a v žurnálu se uvede příkaz pro přidělení. Nástroj, který potřebuje víc než zařízení, vyžaduje přidělení cesty, viz [Oprávnění](/cs/docs/services-privileges).

## Zápisy, které zůstávají odmítnuté

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, přímá zařízení `/dev/dri` nebo `/dev/kfd`, připojení (bind) pod `/dev` i pravidla cgroup pro zařízení jsou odmítnuta, ať přidělení existuje, nebo ne. Použijte místo nich název CDI (`--device nvidia.com/gpu=all`, nebo `devices:` v compose, nebo `rediacc.io/dri=renderD128`). `group_add` s hodnotou `video` nebo `render` se přijme, ale nic nepřidělí.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

Ve WSL2 poskytuje GPU ovladač systému Windows. Stroj hlásí platformu `wsl` a nastavení stroje zveřejní zařízení NVIDIA ve formě pro WSL. Aktualizace ovladače ve Windows se projeví při dalším spuštění `rdc machine setup`. Přidělování, výpis a odebírání fungují stejně jako na nativním stroji.

## Související

- [Oprávnění a capabilities](/cs/docs/services-privileges)
- [Služby](/cs/docs/services)
- [Repozitáře](/cs/docs/repositories)
