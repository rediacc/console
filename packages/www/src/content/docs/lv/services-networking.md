---
title: "Pakalpojumu tīkls"
description: "Kā pakalpojumi saņem savas IP adreses, kā konteineri sasniedz cits citu pēc nosaukuma un kā darbojas restartēšanas politikas."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: lv
sourceHash: "3cc17f5ccb1ce400"
---

# Pakalpojumu tīkls

Katrs repozitorijs saņem savu privāto adrešu diapazonu, un katrs pakalpojums tajā saņem savu adresi. Dažādu repozitoriju pakalpojumi bez konfliktiem var izmantot tos pašus portus un nevar sasniegt cits citu. Kā pakalpojumi kļūst pieejami caur reverso starpniekserveri, skatiet lapā [Tīkls](/lv/docs/networking).

## Pakalpojumu karte

`.rediacc.json` repozitorija saknē katram pakalpojuma nosaukumam piešķir **vietu** (slot), un katra vieta ir viena adrese repozitorija diapazonā:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Failu nevajag rakstīt ar roku. `rdc repo up` katrā mapē, kurā ir Rediaccfile, meklē compose failu (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` vai `compose.yaml`), jaunos pakalpojumus pievieno nākamajā brīvajā vietā un saglabā rezultātu.

Vienā repozitorijā ir līdz 61 pakalpojumam (vietas no 0 līdz 60). Vietas adrese nemainās, kamēr repozitorijs pastāv, tāpēc pēc izvietošanas vietu piešķīrumus nemainiet.

Katra adrese tiek eksportēta Rediaccfile kā `{SERVICE}_IP`, kur nosaukums rakstīts ar lielajiem burtiem un defises aizstātas ar pasvītrojuma zīmēm: `listmonk-app` kļūst par `LISTMONK_APP_IP`.

## Pakalpojumu lietošana compose failā

`renet compose`, komanda, ar kuru Rediaccfile palaiž pakalpojumus, katram pakalpojumam iestata resursdatora tīklu. Nepievienojiet `network_mode: host` ar roku. Pakalpojums var piesaistīties `0.0.0.0` vai `localhost` un tik un tā nonāk savā adresē. Lai savienotos ar citu pakalpojumu, lietojiet tā **pakalpojuma nosaukumu**, kas ved uz pareizo adresi, arī atzarojumos.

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

Neierakstiet `${POSTGRES_IP}` savienojuma virknēs, kas glabājas datubāzēs vai konfigurācijas failos. Tad tur paliek konkrēta IP adrese, atzarojumu izolācija tiek salauzta un pārbaude neizdodas.

Atzarojumi saņem maršrutus sākotnējā repozitorija apakšdomēnā: `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Pielāgotie domēni atzarojumiem tiek izlaisti.

## Restartēšanas politikas

`restart: always`, `unless-stopped` un `on-failure` compose failā var droši atstāt. Rediacc palaistajiem konteineriem tās aizstāj ar `restart: no`, lai Docker paša restartēšana kontrolpunktu veidošanas un atjaunošanas laikā nevarētu atsākt konteineru no novecojuša stāvokļa. Sākotnējā vērtība tiek glabāta failā `.rediacc.json` laukā `services.<name>.restart_policy`, un ierīces līmeņa uzraugs (watchdog) atbilstoši tai restartē apturētos konteinerus.

- Uzraugs pēc apturēšanas nogaida 30 sekundes, lai netraucētu operatoram, kurš tikko izpildījis `docker stop`.
- `on-failure` restartē tikai pēc izejas koda, kas nav nulle. Normāla apturēšana (kods 0) nav kļūme, un konteiners paliek apturēts.
- Konteinerus, kas apzināti apturēti aukstai rezerves kopijai, pēc tam restartē neatkarīgi no to politikas.
- `docker inspect` vienmēr rāda `no`. Īsto nodomu parāda failā `.rediacc.json` saglabātā politika.
- Novecojušu saglabāto politiku labo, vēlreiz izpildot `rdc repo up`, kas konteineru izveido no jauna.

## Tilta tīkls ir izslēgts

Repozitorija Docker dēmonam nav tilta (bridge) tīkla. Vienkārša `docker run <image>` repozitorija čaulā startē, bet konteineram nav DNS un izejošās piekļuves, jo citādi tas apietu izolāciju starp repozitorijiem. Pakalpojumiem lietojiet `renet compose`. Vienreizējai atkļūdošanai norādiet `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Saistītās lapas

- [Pakalpojumi](/lv/docs/services)
- [Tīkls](/lv/docs/networking)
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
