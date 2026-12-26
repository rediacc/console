---
title: "Tīkla noteikumi"
description: "Pakalpojumu adreses, pakalpojumu nosaukumi, maršruti, portu pāradresācija un krātuve Rediacc repozitorijā."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: lv
sourceHash: "14e2002d10d33c8b"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Tīkla noteikumi

Katram repozitorijam ir savs Docker dēmons un savs privāto adrešu diapazons, un katrs pakalpojums no tā saņem vienu adresi. Šie noteikumi apraksta, kā pakalpojumi atrod cits citu, kā datplūsma tiem pienāk no ārpuses un kur atrodas to dati.

## Adreses un izolācija

- **Viena adrese katram pakalpojumam.** Pakalpojumi piesaistās `0.0.0.0` vai `localhost`, un katrs tomēr nonāk savā adresē. Piesaiste `${SERVICE_IP}` joprojām darbojas, bet nav obligāta.
- **Darbspējas pārbaudēs** var lietot `localhost` vai `${SERVICE_IP}`.
- **Portu konflikti starp repozitorijiem nevar rasties.**
- **Repozitoriji nevar piekļūt cits citam.** Savienojumi ar adresēm ārpus paša repozitorija diapazona ir bloķēti. Tas attiecas arī uz atzarojumu: tā savienojumi ar sākotnējā repozitorija adresēm nonāk paša atzarojuma pakalpojumos, tāpēc tas lasa savu datu kopiju un nekad sākotnējā repozitorija datus.
- **Parastam `docker run` nav tīkla.** Repozitorija dēmons izslēdz tilta tīklu, tāpēc ar roku palaistam konteineram nav piekļuves tīklam. Lietojiet `renet compose` vai vienreizējam konteineram norādiet `--network host`.

## Pakalpojumu nosaukumi

Pakalpojumi savienojas cits ar citu pēc compose pakalpojuma nosaukuma, piemēram, `db` vai `redis`. Katrs nosaukums repozitorijā norāda uz pareizo adresi. Paša Docker DNS nosaukumi resursdatora tīklā nedarbojas.

Neglabājiet `${DB_IP}` vai tiešas adreses failos vai datubāzēs. Atzarojums pāradresē sākotnējā repozitorija adreses, bet tikai vienā paaudzē: atzarojuma atzarojumā joprojām ir adreses, kas nekur neved. Nosaukumi vienmēr norāda uz pareizo adresi.

## Maršruti

Compose pakalpojuma nosaukums ir maršruta URL pirmā daļa.

| Repozitorijs | URL |
|------------|-----|
| Oriģināls | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Atzarojums | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Atzarojumi izmanto sākotnējā repozitorija aizstājējzīmes sertifikātu, tāpēc jauns sertifikāts tiem nav vajadzīgs. Pielāgotie domēni izmanto Traefik etiķetes un pieder oriģinālajam repozitorijam, tāpēc atzarojumiem tie neder. Domēnu un TLS iestatīšana aprakstīta lapā [Publiskās datplūsmas iestatīšana](/lv/docs/setup-infrastructure).

Portus, kas nav HTTP, pāradresējiet ar etiķetēm:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Krātuve

- Viss, ko glabā Docker, tostarp attēli, nosauktie sējumi un konteineru slāņi, atrodas šifrētajā repozitorijā. Tas nonāk rezerves kopijā un atzarojumā kopā ar repozitoriju.
- Skaidrības labad ieteicami piesaistes montējumi zem `${REDIACC_WORKING_DIR}`. Arī nosauktie sējumi ir droši.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Momentuzņēmumi aptver visu repozitoriju, arī piesaistītos datus.
- Datu krātuve ir nemainīga lieluma pūls. `rdc machine status <machine> --system` parāda brīvo vietu. Kā to palielināt, skatiet [Datu krātuves palielināšana](/lv/docs/setup-datastore#grow-a-datastore).

## Saistītās lapas

- [Rediacc noteikumi](/lv/docs/rules-of-rediacc)
- [Tīkls](/lv/docs/networking)
- [Pakalpojumi](/lv/docs/services)
