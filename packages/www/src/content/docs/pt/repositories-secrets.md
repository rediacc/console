---
title: "Segredos do repositório"
description: "Injete credenciais de implementação nos contentores sem as escrever na imagem do repositório e mantenha-as fora dos forks."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: pt
sourceHash: "e76a68871a2026e5"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# Segredos do repositório

Os segredos por repositório são credenciais de implementação entregues aos contentores sem serem escritas na imagem encriptada do repositório. Vivem separados dos dados do repositório, pelo que um fork nunca os herda. Um fork começa com um mapa de segredos vazio e não pode atuar como o principal de produção perante serviços externos.

Os segredos são só de escrita. O `get` devolve um digest SHA-256, nunca o valor, tanto a pessoas como a agentes. Um valor esquecido procura-se num gestor de palavras-passe e roda-se.

Para uma execução guiada de definir, implementar, verificar e rodar, consulte o [tutorial Gerir Segredos](/pt/docs/tutorial-managing-secrets).

## Gerir segredos

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Defina** uma chave nova com `--current ""`.
2. **Elimine** uma chave existente com `--current -` e o seu valor atual no stdin, como prova de que o conhece. Para **substituir** uma chave, elimine-a primeiro e depois defina o valor novo.
3. **Rode** sem conhecer o valor anterior passando `--rotate-secret` em vez disso. Fica auditado como uma rotação. O `--current` e o `--rotate-secret` são mutuamente exclusivos.

O `-` lê um valor do stdin, o que o mantém fora do histórico da shell e da lista de processos. Cada chamada lê um só valor, e é por isso que uma substituição precisa de dois comandos. Um segredo nunca fica na linha de comandos. O `DB_HOST` acima é um endereço e não um segredo, por isso o seu valor pode ficar lá.

## Modos de entrega

| Modo | Entrega | Usar para |
|---|---|---|
| `env` | Exportado como `REDIACC_SECRET_<KEY>`, referenciado no compose como `${REDIACC_SECRET_<KEY>}` | Cadeias de ligação que a aplicação já lê do ambiente |
| `file` | Escrito num ficheiro em memória no anfitrião, montado através do `secrets:` do compose e lido em `/run/secrets/<name>` | Tudo o que é sensível. O valor não aparece no `docker inspect` nem no ambiente do processo |

Um ficheiro compose que usa ambos:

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

O nome em minúsculas (`stripe_live_key`) é o nome do ficheiro dentro do contentor. A parte final em maiúsculas do caminho do anfitrião coincide com o `--key` passado ao `secret set`. O `renet compose` preenche o `${REDIACC_NETWORK_ID}`.

## Regras de isolamento

- Um caminho `secrets:`, `configs:` ou `env_file:` do compose que aponte para o diretório de segredos de outro repositório é rejeitado, e o `--unsafe` não o substitui.
- A sandbox do Rediaccfile só pode ler os segredos do seu próprio repositório.
- O `rdc repo fork` não copia segredos. Execute `rdc repo secret set` no fork para lhe dar os seus.

## Agentes

O `repo secret list` e o `repo secret get` estão disponíveis para os agentes de IA como ferramentas MCP e devolvem apenas nomes e digests. O `set` e o `unset` ficam na CLI, onde os agentes enfrentam a mesma barreira `--current` que as pessoas. Quando a barreira recusa, o erro JSON traz comandos em `errors[].next.options[].run`, que um agente transmite ao utilizador tal como estão. Consulte [Segurança dos agentes de IA](/pt/docs/ai-agents-safety).

## Relacionado

- [Repositórios](/pt/docs/repositories)
- [Serviços](/pt/docs/services)
- [Guia rápido de comandos](/pt/docs/rdc-cheat-sheet#per-repo-secrets)
