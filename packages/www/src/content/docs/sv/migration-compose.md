---
title: "Migrera Compose-filer"
description: "Anpassa en docker-compose.yml till ett Rediacc-repository: värdnätverk, tjänstenamn och automatisk bindning."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: sv
sourceHash: "c83e1490d45712ec"
---

# Migrera Compose-filer

Varje repository kör en egen Docker-daemon, och var och en av dess tjänster får en egen adress. En compose-fil som är skriven för vanlig Docker behöver några borttagningar innan den kan köras med `renet compose`, kommandot i Rediacc-agenten som startar tjänsterna. Inget behöver läggas till.

`rdc repo import-check` listar de ändringar som en compose-fil behöver, kontrollerade mot de regler som ett repository tillämpar. Se [Kontrollera appen först](/sv/docs/migration#check-the-app-first).

## Före och efter

Traditionell fil:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Fil i repositoryt:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Vad som ändras

1. **Ta bort mappningar under `ports:`.** Värdnätverket bortser från dem. Vill du göra en tjänst nåbar över HTTP lägger du till etiketten `rediacc.service_port`. Vidarebefordran av TCP och UDP använder `rediacc.tcp_ports` och `rediacc.udp_ports`.
2. **Ta bort `network_mode`.** `renet compose` ställer in värdnätverk för alla tjänster.
3. **Behåll omstartspolicyerna.** De hanteras automatiskt, och stoppade containrar återställs av en vakthund (watchdog).
4. **Anslut med tjänstenamn.** Varje tjänstenamn pekar på rätt adress inne i repositoryt, till exempel `postgres` eller `redis`. Råa IP-adresser i anslutningssträngar, särskilt sådana som lagras i databaser eller konfigurationsfiler, bryter isoleringen mellan forkar. Namn pekar rätt i varje fork.
5. **Låt bindningen vara.** En tjänst kan lyssna på `0.0.0.0` eller `localhost` och hamnar ändå på sin egen adress. Portkonflikter mellan repositoryn kan inte uppstå.

En tjänsts adress finns också som `{SERVICE}_IP`: tjänstenamnet med versaler, bindestreck ersatta med understreck. Tjänsten `listmonk-app` blir `LISTMONK_APP_IP`. Det är valfritt att binda till den uttryckligen.

## Blockerade inställningar

`privileged: true`, `pid: host`, `ipc: host` och bindmonteringar av värdens systemsökvägar avvisas. Sätt inte de etiketter som `renet compose` lägger till, till exempel `rediacc.service_ip`. Etiketterna som ska anges för hand står under [Etiketter för routning](/sv/docs/networking-labels).

## Kontrollera resultatet

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Om en tjänst inte fungerar som den ska kontrollerar du att den startades med `renet compose` och inte `docker compose`.

## Relaterat

- [Migreringsguide](/sv/docs/migration)
- [Tjänsternas nätverk](/sv/docs/services-networking) för tilldelning av adresser
- [Nätverk](/sv/docs/networking) för rutter och domäner
- [Rediaccs regler](/sv/docs/rules-of-rediacc)
