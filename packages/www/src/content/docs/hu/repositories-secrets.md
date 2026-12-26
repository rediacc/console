---
title: "Adattár titkai"
description: "Juttasson telepítéskori hitelesítő adatokat a konténerekbe úgy, hogy nem írja őket az adattár lemezképébe, és tartsa távol őket a forkoktól."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: hu
sourceHash: "e76a68871a2026e5"
---

# Adattár titkai

Az adattáranként kezelt titkok telepítéskori hitelesítő adatok, amelyek úgy jutnak el a konténerekhez, hogy nem íródnak a titkosított adattár lemezképébe. Az adattár adataitól elkülönítve tárolódnak, ezért a fork soha nem örökli őket. A fork üres titoklistával indul, és külső szolgáltatásokkal szemben nem léphet fel éles rendszerként.

A titkok csak írhatók. A `get` SHA-256 kivonatot ad vissza, az értéket soha, sem embernek, sem ügynöknek. Az elfelejtett értéket jelszókezelőben keresse meg, és cserélje le.

A beállítást, a telepítést, az ellenőrzést és a cserét a [Titkok kezelése](/hu/docs/tutorial-managing-secrets) oktatóanyag mutatja be lépésről lépésre.

## Titkok kezelése

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Új kulcs beállítása:** `--current ""`.
2. Meglévő kulcsot a `--current -` kapcsolóval **távolíthat el**, a jelenlegi értékét a standard bemeneten megadva, annak igazolásaként, hogy ismeri. Kulcs **felülírásához** először távolítsa el, majd állítsa be az új értéket.
3. **Csere** az előző érték ismerete nélkül: használja a `--rotate-secret` kapcsolót. Ez cseréként kerül az auditnaplóba. A `--current` és a `--rotate-secret` kizárja egymást.

A `-` a standard bemenetről olvas be egy értéket, így az nem kerül be a shell előzményeibe és a folyamatlistába. Egy hívás egy értéket olvas be, ezért a felülíráshoz két parancs kell. Titkot soha nem írunk a parancssorba. A fenti `DB_HOST` egy cím, nem titok, ezért az értéke szerepelhet ott.

## Átadási módok

| Mód | Átadás | Mire használja |
|---|---|---|
| `env` | `REDIACC_SECRET_<KEY>` néven exportálva, a compose-fájlban `${REDIACC_SECRET_<KEY>}` formában hivatkozva | Kapcsolati karakterláncok, amelyeket az alkalmazás már a környezetből olvas |
| `file` | Memóriában tárolt fájlba írva a gazdagépen, a compose `secrets:` részén keresztül csatolva, a `/run/secrets/<name>` útvonalon olvasható | Bármi érzékeny. Az érték nem jelenik meg a `docker inspect` kimenetében vagy a folyamat környezetében |

Mindkettőt használó compose-fájl:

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

A kisbetűs név (`stripe_live_key`) a fájlnév a konténeren belül. A gazdagép útvonalának nagybetűs vége megegyezik a `secret set` parancsnak adott `--key` értékkel. A `${REDIACC_NETWORK_ID}` értékét a `renet compose` tölti ki.

## Elkülönítési szabályok

- A rendszer elutasítja azt a compose `secrets:`, `configs:` vagy `env_file:` útvonalat, amely egy másik adattár titokkönyvtárára mutat, és ezt az `--unsafe` sem írja felül.
- A Rediaccfile elszigetelt környezete (sandbox) csak a saját adattárának titkait olvashatja.
- Az `rdc repo fork` nem másolja a titkokat. A fork saját titkait az `rdc repo secret set` paranccsal állítsa be.

## Ügynökök

A `repo secret list` és a `repo secret get` MCP-eszközként elérhető az AI-ügynökök számára, és csak neveket és kivonatokat ad vissza. A `set` és az `unset` a CLI-ben marad, ahol az ügynökökre ugyanaz a `--current` kapu vonatkozik, mint az emberekre. Ha a kapu elutasít, a JSON-hiba az `errors[].next.options[].run` mezőben parancsokat tartalmaz, amelyeket az ügynök szó szerint továbbít a felhasználónak. Lásd: [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety).

## Kapcsolódó oldalak

- [Adattárak](/hu/docs/repositories)
- [Szolgáltatások](/hu/docs/services)
- [Parancs-puskalap](/hu/docs/rdc-cheat-sheet#per-repo-secrets)
