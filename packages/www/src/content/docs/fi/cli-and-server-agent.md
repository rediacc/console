---
title: "CLI ja palvelinagentti"
description: "Mitä toimii työasemalla, mitä palvelimella ja miksi arkityöhön riittää pelkkä rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: fi
sourceHash: "fc35718b4066450d"
---

# CLI ja palvelinagentti

Rediaccissa on kaksi osaa. `rdc`-CLI toimii työasemalla, ja Rediacc-agentti toimii jokaisella palvelimella. Vain `rdc` asennetaan käsin. Jokainen tehtävä käynnistetään `rdc`:llä.

| | rdc | Rediacc-agentti |
|---|-----|-------|
| **Toimii** | Työasemalla | Jokaisella palvelimella |
| **Yhdistää** | SSH:lla | Saa työt `rdc`:ltä |
| **Käyttäjät** | Kaikki | `rdc` ohjaa sitä, käsin ei tarvitse tehdä mitään |
| **Asennus** | Asennetaan käsin | `rdc` asentaa ja pitää ajan tasalla |

> Arkityö tehdään kokonaan `rdc`:llä.

## Miten ne toimivat yhdessä

Jokainen `rdc`-komento hoitaa koko tehtävän työasemalta:

1. Lukee paikallisen konfiguraation (`~/.config/rediacc/rediacc.json`)
2. Yhdistää palvelimeen SSH:lla
3. Päivittää palvelimen Rediacc-agentin, jos tarvitaan uudempi versio
4. Suorittaa toiminnon palvelimella
5. Palauttaa tuloksen päätteeseen

Työnkulkuun ei kuulu käsin tehtävää SSH-istuntoa eikä asennusvaihetta palvelimella.

## Käytä normaaliin työhön `rdc`:tä

Kaikki tavalliset tehtävät tehdään `rdc`:llä työasemalta:

```bash
# Määritä uusi palvelin
rdc machine setup server-1

# Luo ja käynnistä säilö
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Pysäytä säilö
rdc repo down my-app

# Tarkista koneen kunto
rdc machine health server-1
```

Koko läpikäynti on sivulla [Pika-aloitus](/fi/docs/quick-start).

Vuorovaikutteisen komentotulkin palvelimelle avaa `rdc term connect server-1`. Muutama komento on tarkoitettu suoraan palvelimella työskentelyyn, esimerkiksi hätäpalautukseen, kun työasema ei saa yhteyttä. Ne on lueteltu sivulla [Palvelinviite](/fi/docs/server-reference). Ne vaativat root-oikeudet (`sudo`).

## Kokeellinen: `rdc ops` (paikalliset virtuaalikoneet)

`rdc ops` hallinnoi paikallista virtuaalikoneklusteria työasemalla:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Toimii paikallisen sovittimen kautta.

Nämä komennot ajetaan paikallisesti, ei SSH:n kautta. Täydet ohjeet ovat sivulla [Kokeelliset virtuaalikoneet](/fi/docs/experimental-vms).

## Huomautus Rediaccfile-tiedostosta

`Rediaccfile` käynnistää ja pysäyttää palvelunsa Rediacc-agentin komennolla `renet compose -- ...`. Rediaccfile-funktiot ajetaan palvelimella, jossa agentti on jo asennettu, joten sama tiedosto toimii jokaisella koneella.

Käynnistä ja pysäytä työkuormat työasemalta komennoilla `rdc repo up` ja `rdc repo down`.
