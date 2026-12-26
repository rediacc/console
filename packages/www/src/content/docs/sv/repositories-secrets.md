---
title: "Hemligheter för repositoryn"
description: "För in inloggningsuppgifter i containrar vid driftsättningen utan att skriva dem till repositoryts avbildning, och håll dem borta från forkar."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: sv
sourceHash: "f0f7cffdf2673779"
---

# Hemligheter för repositoryn

Hemligheter per repository är inloggningsuppgifter som lämnas till containrar vid driftsättningen utan att skrivas till den krypterade repositoryavbildningen. De ligger skilda från repositoryts data, så en fork ärver dem aldrig. En fork börjar med en tom uppsättning hemligheter och kan inte agera som produktionens identitet mot externa tjänster.

Hemligheter går bara att skriva. `get` returnerar ett SHA-256-avtryck, aldrig värdet, till både människor och agenter. Ett bortglömt värde letas upp i en lösenordshanterare och byts.

En guidad genomgång av att ange, driftsätta, verifiera och byta finns i [handledningen Hantera hemligheter](/sv/docs/tutorial-managing-secrets).

## Hantera hemligheter

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Ange** en ny nyckel med `--current ""`.
2. **Ta bort** en befintlig nyckel med `--current -` och dess nuvarande värde via stdin, som bevis på att du känner till det. Vill du **skriva över** en nyckel tar du först bort den och anger sedan det nya värdet.
3. **Byt** utan att kunna det tidigare värdet genom att i stället ange `--rotate-secret`. Det granskningsloggas som ett byte. `--current` och `--rotate-secret` kan inte användas samtidigt.

`-` läser ett värde från stdin, vilket håller det borta från skalhistoriken och processlistan. Ett anrop läser ett enda värde, och därför kräver en överskrivning två kommandon. En hemlighet skrivs aldrig på kommandoraden. `DB_HOST` ovan är en adress och ingen hemlighet, så dess värde kan stå där.

## Leveranssätt

| Läge | Leverans | Använd för |
|---|---|---|
| `env` | Exporteras som `REDIACC_SECRET_<KEY>`, används i compose som `${REDIACC_SECRET_<KEY>}` | Anslutningssträngar som applikationen redan läser från miljön |
| `file` | Skrivs till en minnesbaserad fil på värden, monteras genom compose `secrets:`, läses på `/run/secrets/<name>` | Allt känsligt. Värdet syns inte i `docker inspect` eller i processens miljö |

En compose-fil som använder båda:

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

Namnet med små bokstäver (`stripe_live_key`) är filnamnet inne i containern. Slutet av sökvägen på värden, i versaler, motsvarar det `--key` som angavs i `secret set`. `renet compose` fyller i `${REDIACC_NETWORK_ID}`.

## Regler för isolering

- En sökväg i compose under `secrets:`, `configs:` eller `env_file:` som pekar på ett annat repositorys katalog för hemligheter avvisas, och `--unsafe` åsidosätter inte det.
- Rediaccfile-sandlådan kan bara läsa sitt eget repositorys hemligheter.
- `rdc repo fork` kopierar inte hemligheter. Kör `rdc repo secret set` på forken för att ge den egna.

## Agenter

`repo secret list` och `repo secret get` finns för AI-agenter som MCP-verktyg och returnerar bara namn och avtryck. `set` och `unset` finns bara i CLI:t, där agenter möter samma spärr med `--current` som människor. När spärren nekar innehåller JSON-felet kommandon i `errors[].next.options[].run`, som en agent återger ordagrant till användaren. Se [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety).

## Relaterat

- [Repositoryn](/sv/docs/repositories)
- [Tjänster](/sv/docs/services)
- [Lathund för RDC CLI](/sv/docs/rdc-cheat-sheet#per-repo-secrets)
