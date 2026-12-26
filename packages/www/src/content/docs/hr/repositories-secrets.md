---
title: "Tajne repozitorija"
description: "Ubacujte vjerodajnice u spremnike pri postavljanju bez zapisivanja u sliku repozitorija i držite ih izvan forkova."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: hr
sourceHash: "e76a68871a2026e5"
---

# Tajne repozitorija

Tajne po repozitoriju vjerodajnice su koje se pri postavljanju dostavljaju spremnicima bez zapisivanja u šifriranu sliku repozitorija. Čuvaju se odvojeno od podataka repozitorija, pa ih fork nikada ne nasljeđuje. Fork počinje s praznim popisom tajni i ne može prema vanjskim uslugama nastupati kao produkcijski subjekt.

Tajne se mogu samo zapisivati. `get` vraća SHA-256 sažetak, nikada vrijednost, i ljudima i agentima. Zaboravljena vrijednost traži se u upravitelju lozinki i zamjenjuje.

Vođeni prolaz kroz postavljanje, primjenu, provjeru i zamjenu pogledajte u vodiču [Upravljanje tajnama](/hr/docs/tutorial-managing-secrets).

## Upravljanje tajnama

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Postavite** novi ključ s `--current ""`.
2. **Uklonite** postojeći ključ s `--current -` i njegovom trenutačnom vrijednošću na standardnom ulazu, kao dokazom da je znate. Kako biste ključ **prepisali**, najprije ga uklonite, a zatim postavite novu vrijednost.
3. **Zamijenite** vrijednost bez poznavanja prethodne tako da umjesto toga navedete `--rotate-secret`. Bilježi se u revizijskom dnevniku kao zamjena. `--current` i `--rotate-secret` međusobno se isključuju.

`-` čita vrijednost sa standardnog ulaza (stdin), pa ona ne ostaje u povijesti ljuske ni na popisu procesa. Jedan poziv čita jednu vrijednost, zato prepisivanje traži dvije naredbe. Tajna nikada ne stoji u naredbenom retku. `DB_HOST` u gornjem primjeru je adresa, a ne tajna, pa njegova vrijednost smije ondje stajati.

## Načini dostave

| Način | Dostava | Namjena |
|---|---|---|
| `env` | Izvozi se kao `REDIACC_SECRET_<KEY>`, a u compose datoteci referencira kao `${REDIACC_SECRET_<KEY>}` | Nizovi za povezivanje koje aplikacija već čita iz okruženja |
| `file` | Zapisuje se u datoteku u memoriji na poslužitelju, montira putem compose `secrets:`, čita s `/run/secrets/<name>` | Sve osjetljivo. Vrijednost se ne pojavljuje u `docker inspect` ni u okruženju procesa |

Compose datoteka koja koristi oba načina:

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

Naziv malim slovima (`stripe_live_key`) naziv je datoteke unutar spremnika. Završni dio putanje na poslužitelju velikim slovima odgovara zastavici `--key` zadanoj naredbi `secret set`. `renet compose` popunjava `${REDIACC_NETWORK_ID}`.

## Pravila izolacije

- Putanja u compose `secrets:`, `configs:` ili `env_file:` koja pokazuje na direktorij tajni drugog repozitorija odbija se, a `--unsafe` to ne nadjačava.
- Izolirano okruženje datoteke Rediaccfile može čitati samo tajne vlastitog repozitorija.
- `rdc repo fork` ne kopira tajne. Pokrenite `rdc repo secret set` na forku da biste mu dodijelili vlastite.

## Agenti

`repo secret list` i `repo secret get` dostupni su AI agentima kao MCP alati i vraćaju samo nazive i sažetke. `set` i `unset` ostaju u CLI-ju, gdje agente čeka ista provjera `--current` kao i ljude. Kada provjera odbije, JSON pogreška sadrži naredbe u `errors[].next.options[].run`, koje agent doslovno prosljeđuje korisniku. Pogledajte [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety).

## Povezano

- [Repozitoriji](/hr/docs/repositories)
- [Usluge](/hr/docs/services)
- [Podsjetnik za RDC CLI](/hr/docs/rdc-cheat-sheet#per-repo-secrets)
