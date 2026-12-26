---
title: "Tajné údaje repozitáře"
description: "Předávejte kontejnerům přihlašovací údaje při nasazení, aniž by se zapsaly do obrazu repozitáře nebo dostaly do forků."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: cs
sourceHash: "f0f7cffdf2673779"
---

# Tajné údaje repozitáře

Tajné údaje repozitáře jsou přihlašovací údaje používané při nasazení, které se doručují kontejnerům, aniž by se zapisovaly do šifrovaného obrazu repozitáře. Jsou uložené odděleně od dat repozitáře, takže je fork nikdy nezdědí. Fork začíná s prázdnou mapou tajných údajů a vůči externím službám nemůže vystupovat jako produkční identita.

Tajné údaje se dají jen zapisovat. `get` vrací otisk SHA-256, nikdy hodnotu, lidem i agentům. Zapomenutou hodnotu vyhledejte ve správci hesel a obměňte ji.

Průvodce nastavením, nasazením, ověřením a obměnou krok za krokem najdete v [tutoriálu Správa tajných údajů](/cs/docs/tutorial-managing-secrets).

## Správa tajných údajů

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Nastavte** nový klíč s `--current ""`.
2. Existující klíč **zrušíte** pomocí `--current -`, přičemž jeho aktuální hodnotu předáte na standardním vstupu jako důkaz, že ji znáte. Chcete-li klíč **přepsat**, nejprve ho zrušte a potom nastavte novou hodnotu.
3. **Obměňte** hodnotu bez znalosti té předchozí tak, že místo toho předáte `--rotate-secret`. Do auditu se zapíše jako obměna. `--current` a `--rotate-secret` se vzájemně vylučují.

`-` čte hodnotu ze standardního vstupu, takže se nedostane do historie shellu ani do seznamu procesů. Jedno volání přečte jen jednu hodnotu, proto přepsání vyžaduje dva příkazy. Tajný údaj se nikdy nepíše do příkazového řádku. `DB_HOST` výše je adresa, a ne tajný údaj, takže jeho hodnota tam stát může.

## Způsoby doručení

| Režim | Doručení | Kdy použít |
|---|---|---|
| `env` | Exportuje se jako `REDIACC_SECRET_<KEY>`, v compose se na něj odkazuje jako `${REDIACC_SECRET_<KEY>}` | Připojovací řetězce, které už aplikace čte z prostředí |
| `file` | Zapíše se do souboru v paměti na hostiteli, připojí se přes `secrets:` v compose, čte se z `/run/secrets/<name>` | Cokoli citlivého. Hodnota se neobjeví v `docker inspect` ani v prostředí procesu |

Soubor compose, který používá obojí:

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

Název malými písmeny (`stripe_live_key`) je jméno souboru uvnitř kontejneru. Část cesty na hostiteli psaná velkými písmeny odpovídá `--key` zadanému příkazu `secret set`. `renet compose` doplní `${REDIACC_NETWORK_ID}`.

## Pravidla izolace

- Cesta v `secrets:`, `configs:` nebo `env_file:` v souboru compose, která míří do adresáře tajných údajů jiného repozitáře, je odmítnuta a nezmění to ani `--unsafe`.
- Sandbox pro Rediaccfile může číst jen tajné údaje vlastního repozitáře.
- `rdc repo fork` tajné údaje nekopíruje. Spusťte na forku `rdc repo secret set`, aby dostal vlastní.

## Agenti

`repo secret list` a `repo secret get` mají AI agenti k dispozici jako nástroje MCP a vracejí jen názvy a otisky. `set` a `unset` zůstávají v CLI, kde agenti procházejí stejnou kontrolou `--current` jako lidé. Když kontrola odmítne, chyba ve formátu JSON obsahuje příkazy v `errors[].next.options[].run`, které agent předá uživateli doslova. Viz [Bezpečnost AI agentů](/cs/docs/ai-agents-safety).

## Související

- [Repozitáře](/cs/docs/repositories)
- [Služby](/cs/docs/services)
- [Tahák příkazů](/cs/docs/rdc-cheat-sheet#per-repo-secrets)
