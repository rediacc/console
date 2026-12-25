---
title: "Тайни на хранилищата"
description: "Подавайте данни за достъп на контейнерите при внедряване, без да ги записвате в образа на хранилището, и ги дръжте извън разклоненията."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: bg
sourceHash: "47d455188c6a13f1"
---

# Тайни на хранилищата

Тайните на хранилище са данни за достъп, които се подават на контейнерите при внедряване, без да се записват в криптирания образ на хранилището. Те стоят отделно от данните на хранилището, затова разклонение никога не ги наследява. Разклонението започва с празен набор от тайни и не може да действа от името на продукционната среда към външни услуги.

Тайните са само за запис. `get` връща SHA-256 хеш, никога стойността, както на хора, така и на агенти. Забравена стойност се търси в мениджър на пароли и се сменя.

За ръководство стъпка по стъпка за задаване, внедряване, проверка и смяна вижте [урока за управление на тайни](/bg/docs/tutorial-managing-secrets).

## Управление на тайните

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key DB_HOST --current postgres.internal
```

1. **Задайте** нов ключ с `--current ""`.
2. **Презапишете или премахнете** съществуващ ключ, като подадете предишната му стойност в `--current`.
3. **Сменете** стойността, без да знаете предишната, като вместо това подадете `--rotate-secret`. Това се записва в одита като смяна. `--current` и `--rotate-secret` се изключват взаимно.

`--value -` чете стойността от стандартния вход, така че тя не остава в историята на обвивката.

## Начини на подаване

| Режим | Подаване | Подходящ за |
|---|---|---|
| `env` | Изнася се като `REDIACC_SECRET_<KEY>` и в compose се използва като `${REDIACC_SECRET_<KEY>}` | Низове за връзка, които приложението вече чете от средата |
| `file` | Записва се във файл в паметта на хоста, монтира се чрез `secrets:` в compose и се чете от `/run/secrets/<name>` | Всичко чувствително. Стойността не се вижда в `docker inspect` или в средата на процеса |

Compose файл, който използва и двата:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Името с малки букви (`stripe_live_key`) е името на файла в контейнера. Краят на пътя на хоста с главни букви съвпада с `--key`, подаден на `secret set`. `renet compose` попълва `${REDIACC_NETWORK_ID}`.

## Правила за изолация

- Път в `secrets:`, `configs:` или `env_file:` на compose, който сочи към папката с тайни на друго хранилище, се отхвърля и `--unsafe` не отменя това.
- Изолираната среда (sandbox) на Rediaccfile може да чете само тайните на своето хранилище.
- `rdc repo fork` не копира тайни. Изпълнете `rdc repo secret set` върху разклонението, за да му дадете собствени.

## Агенти

`repo secret list` и `repo secret get` са достъпни за AI агентите като MCP инструменти и връщат само имена и хешове. `set` и `unset` остават в CLI, където агентите минават през същата проверка на `--current` като хората. Когато проверката откаже, грешката в JSON носи команди в `errors[].next.options[].run`, които агентът предава дословно на потребителя. Вижте [Безопасност на AI агентите](/bg/docs/ai-agents-safety).

## Свързани теми

- [Хранилища](/bg/docs/repositories)
- [Услуги](/bg/docs/services)
- [Кратка справка за командите](/bg/docs/rdc-cheat-sheet#per-repo-secrets)
