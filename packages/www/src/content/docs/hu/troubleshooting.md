---
title: "Hibaelhárítás"
description: "Megoldások a gyakori SSH-, beállítási, adattár-, szolgáltatás-, Docker- és terminálproblémákra, valamint a támogatás elérése."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: hu
sourceHash: "872f870150eec9b2"
---

# Hibaelhárítás

A legtöbb probléma néhány helyen jelentkezik: az SSH-kapcsolatban, a gép beállításában, egy adattár szolgáltatásaiban vagy a Docker-démonjában. Kezdje az `rdc doctor` paranccsal, amely ellenőrzi a CLI-t, a Rediacc-ügynököt, a Dockert és az aktív konfigurációt, majd `0`, `1` (figyelmeztetések) vagy `2` (hibák) kóddal lép ki.

## Az SSH-kapcsolat sikertelen

1. Tesztelje a kapcsolatot az `rdc term connect server-1 -c "hostname"` paranccsal. Ez egy lépésben ellenőrzi a DNS-t, az SSH-portot és a kulcsos hitelesítést.
2. Az `rdc machine list` paranccsal ellenőrizze a címet, a felhasználót és a portot.
3. Csatlakozzon kézzel az `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` paranccsal, hogy elkülönítse a CLI hibáját a hálózati hibától.
4. Frissítse a gazdagépkulcsokat az `rdc machine scan-keys server-1` paranccsal.

## A gazdagépkulcs nem egyezik

Az újratelepített kiszolgáló vagy a megváltozott SSH-kulcsok „host key verification failed” hibát adnak. Kérje le az új kulcsokat, ami frissíti a konfigurációt:

```bash
rdc machine scan-keys server-1
```

## A gép beállítása sikertelen

- Az SSH-felhasználónak jelszó nélküli `sudo` kell.
- A kiszolgálón szabad lemezterület szükséges.
- Futtassa újra a `--debug` kapcsolóval a részletes kimenetért: `rdc machine setup server-1 --debug`.

A disztribúciófüggő okok (SELinux, AppArmor, csomagkezelők, hiányzó kernelmodul) a [Hibaelhárítás: disztribúciók](/hu/docs/troubleshooting-distributions) oldalon találhatók.

## Az adattár létrehozása sikertelen

- Győződjön meg arról, hogy a gép beállítása befejeződött, vagyis létezik a datastore.
- Ellenőrizze a szabad lemezterületet.
- Ha a Rediacc-ügynök hiányzik, futtassa újra a beállítást az újratelepítéséhez.

## A szolgáltatások nem indulnak el

1. Ellenőrizze, hogy a Rediaccfile érvényes Bash-e.
2. Ellenőrizze, hogy a `renet compose --` parancsot hívja-e, és nem a `docker compose` parancsot ([Szolgáltatások](/hu/docs/services)).
3. Ellenőrizze, hogy a lemezképek letölthetők-e, például az `up()` függvényben a `renet compose -- pull` paranccsal.
4. Olvassa el a konténernaplókat:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Hozzáférés megtagadva

- Az adattárműveletek a kiszolgálón `sudo` segítségével futnak, ezért az SSH-felhasználónak jogosultnak kell lennie a használatára.
- Ellenőrizze a datastore könyvtárának jogosultságait.

## Docker-problémák

A [Hibaelhárítás: Docker](/hu/docs/troubleshooting-docker) oldal segít, ha a konténerek az adattár Dockerje helyett a gazdagép Dockerjén futnak, ha a `docker run` konténerében nincs hálózat, vagy ha a démon a Rediacc-ügynök frissítése után hibázik.

## Jogosultsági hibák a VS Code-ban

Az `rdc vscode connect` parancsnál jelentkező `scp: ... Permission denied` típusú hiba olyan fájlokból ered, amelyeket egy régebbi Rediacc-ügynökkel futó munkamenet hagyott hátra. A jelenlegi verziók csatlakozáskor javítják a tulajdonjogot. Ha a hiba továbbra is fennáll, [indítsa újra az adattár démonját](/hu/docs/troubleshooting-docker), és csatlakozzon újra.

## A terminál nem nyílik meg

- Futtassa a parancsokat közvetlenül: `rdc term connect server-1 -c "ls -la"`.
- Az `--external` kapcsolóval kényszerítsen ki külön terminálablakot.
- Linuxon telepítse a `gnome-terminal` vagy az `xterm` programot, vagy egy másik terminálemulátort.

## Kapcsolatfelvétel a támogatással

Ha ezek a megoldások nem segítenek, a portál Támogatás oldalán (`/account/support`) üzenetet küldhet a Rediacc csapatának. A válasz 48 órán belül várható.

1. Futtassa az `rdc doctor` parancsot, és őrizze meg a kimenetét.
2. Válasszon tárgyat: Általános érdeklődés, Műszaki támogatás, Partnerség, Katasztrófa utáni helyreállítás vagy Egyéb.
3. Írja le a problémát a paranccsal, a hibaszöveggel és az érintett géppel együtt.
4. Válassza az **Üzenet küldése** gombot.

## Kapcsolódó oldalak

- [Megfigyelés](/hu/docs/monitoring)
- [Hibaelhárítás: Docker](/hu/docs/troubleshooting-docker)
- [Szolgáltatások](/hu/docs/services)
- [Követelmények](/hu/docs/requirements)
