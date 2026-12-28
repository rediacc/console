---
title: "Hálózatkezelés"
description: "Hogyan válnak elérhetővé az elkülönített adattárakban futó szolgáltatások: kernelszintű hálózatelkülönítés, fordított proxy, automatikus útvonalak és egy kidolgozott telepítés."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: hu
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Hálózatkezelés

Minden adattár saját, elkülönített Docker-démonban fut, saját privát címtartománnyal. A gépen futó fordított proxy a címkéik alapján felismeri a futó konténereket, és az internetes forgalmat hozzájuk irányítja, TLS-sel és TCP/UDP-továbbítással együtt. Ez az oldal a modellt és egy teljes telepítést mutat be. A részletek az aloldalakon vannak.

Arról, hogyan kapnak címet a szolgáltatások, és hogyan működik a `.rediacc.json` slotrendszer, a [Szolgáltatások](/hu/docs/services-networking) oldalon olvashat.

## Hálózati elkülönítés

Az elkülönítés automatikus, és 6.1-es vagy újabb Linux kernelt igényel.

- A szolgáltatások a szokásos módon a `0.0.0.0` vagy `127.0.0.1` címen figyelnek. Mindegyik ennek ellenére a saját kiosztott címére kerül.
- Egy adattár nem éri el egy másik adattár szolgáltatásait. A forkokkal ugyanez a helyzet: ha egy fork a szülő címeire kapcsolódik, a saját szolgáltatásait éri el, így a fork soha nem érinti a szülőt (lásd: [Korlátok](/hu/docs/limits)).

## Hogyan működik az útválasztás

Minden gépen egy Traefik fordított proxy másodperceken belül felveszi az összes adattár futó konténereit, beolvassa a címkéiket, és alkalmazza az eredményt: HTTP/HTTPS útválasztás, TLS-lezárás és TCP/UDP-továbbítás.

A `rediacc.service_port` címkéjű, `renet compose` paranccsal indított konténer kézi proxybeállítás nélkül válik elérhetővé. A Rediacc-ügynök frissítése a gépen nem szakítja meg a forgalmat: a proxy az utolsó ismert konfigurációjával tovább kiszolgál, és az alkalmazáskonténerek érintetlenek maradnak.

Az útválasztást két címkeszint vezérli:

- **A `rediacc.*` címkék** automatikusan hozzáadódnak. Az a szolgáltatás, amely a `rediacc.service_port` címkét is beállítja, automatikus útvonalat kap: `{service}.{repo}.{machine}.{baseDomain}`. Egy fork a `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` címet kapja. Cloudflare-tokennel a szülő helyettesítő karakteres tanúsítványát használja. Token nélkül minden cím [saját tanúsítványt](/hu/docs/networking-tls) kap.
- **A `traefik.*` címkéket** a compose-fájlba írja egyéni domainekhez, TLS-hez és belépési pontokhoz.

Mindkét szintről az [Útválasztási címkék](/hu/docs/networking-labels) oldalon olvashat.

## Webalkalmazás telepítése

Ez egy alkalmazást telepít az `app.example.com` címre TLS-sel. Az adatbázisnak nincsenek Traefik címkéi, és belső marad.

1. Állítsa be egyszer a gépet ([Gép beállítása](/hu/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Irányítson egy `app.example.com` A rekordot a gép nyilvános IP-címére ([DNS és portok](/hu/docs/networking-dns-ports)).
3. Adjon címkéket a szolgáltatáshoz a `docker-compose.yml` fájlban:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Indítsa el az adattárat egy olyan Rediaccfile-ból, amelynek `up()` függvénye a `renet compose -- up -d` parancsot futtatja:

   ```bash
   rdc repo up my-app
   ```

Másodperceken belül a rendszer felismeri az útvonalat, tanúsítványt kér, és a `https://app.example.com` elérhető lesz.

## Hibaelhárítás

A gépen futó Rediacc-ügynök jelenti a proxy állapotát, útvonalait és azok működőképességét. A munkaállomásról:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Probléma | Ok | Megoldás |
|---|---|---|
| A szolgáltatás hiányzik az útvonalak közül | A konténer leállt, vagy hiányoznak a címkék | Ellenőrizze a konténert az adattár démonján, valamint a címkéit |
| Nem adták ki a tanúsítványt | A DNS nem a gépre mutat, vagy a Cloudflare-token érvénytelen | Ellenőrizze a DNS-feloldást és a token jogosultságait |
| 502 Bad Gateway | Az alkalmazás nem figyel a `loadbalancer.server.port` porton | Egyeztesse a portot az alkalmazással |
| A TCP-port nem elérhető | A port nincs regisztrálva | Futtassa az `rdc machine infra set <machine> --tcp-ports ...`, majd az `rdc machine infra push` parancsot |
| A továbbító (STUN/TURN) nem elérhető | A címek indításkor gyorsítótárba kerültek | DNS- vagy IP-változás után hozza létre újra a szolgáltatást |

## Kapcsolódó oldalak

- [Útválasztási címkék](/hu/docs/networking-labels)
- [TLS-tanúsítványok](/hu/docs/networking-tls)
- [DNS és portok](/hu/docs/networking-dns-ports)
- [Szolgáltatások](/hu/docs/services)
- [Gép beállítása](/hu/docs/setup)
