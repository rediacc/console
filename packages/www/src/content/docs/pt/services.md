---
title: Serviços
description: >-
  Implemente e gira serviços em contentores com um Rediaccfile: arrancar,
  parar, operações em massa e as regras de compose que todos os serviços seguem.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: pt
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Serviços

Os serviços são os contentores que um repositório executa. Um **Rediaccfile**, um script Bash dentro do repositório, define como arrancam e param, e o `renet compose`, o comando do agente Rediacc na máquina, executa-os no daemon Docker do próprio repositório.

## O Rediaccfile

Um Rediaccfile chama-se `Rediaccfile` ou `rediaccfile` e fica na raiz do repositório ou num subdiretório de primeiro nível. Os diretórios ocultos são ignorados. O ficheiro é carregado com source, pelo que as suas funções partilham uma shell e veem o ambiente exportado.

| Função | Corre quando | Em caso de falha |
|---|---|---|
| `up()` | O repositório arranca | Uma falha na raiz pára tudo. Uma falha num subdiretório fica registada e os restantes continuam |
| `down()` | O repositório pára | Melhor esforço: todos os Rediaccfiles são tentados |
| `health()` | Corre uma verificação de saúde | Saída `0` ok, `1` aviso, `2` erro, `75` ainda a aquecer |
| `repair()` | `rdc repo repair` | Corrige o que o seu próprio `health()` reportou |

Todas as funções são opcionais. Um ficheiro mínimo:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Use `renet compose --` em vez de `docker compose`: aplica a rede do anfitrião, atribui IPs e acrescenta as etiquetas de que o proxy precisa, e o `docker compose` simples é rejeitado. Não use `sudo docker`: o `sudo` descarta o `DOCKER_HOST`, e o Rediacc bloqueia-o.

### Ordem e estrutura

O `up` executa primeiro a raiz e depois os subdiretórios de A a Z. O `down` executa os subdiretórios de Z a A e depois a raiz. Os grupos de serviços independentes têm cada um um subdiretório com o seu próprio Rediaccfile e ficheiro compose.

### Ambiente

| Variável | Descrição |
|---|---|
| `REDIACC_WORKING_DIR` | Caminho de montagem do repositório |
| `REDIACC_REPOSITORY` | GUID do repositório |
| `REDIACC_NETWORK_ID` | Identificador do ambiente isolado do repositório |
| `DOCKER_HOST` | O daemon Docker do próprio repositório |
| `{SERVICE}_IP` | Endereço de cada serviço, como `POSTGRES_IP` |

A saúde, a reparação, os limites de tempo e o comportamento de encerramento estão em [Ciclo de vida do Rediaccfile](/pt/docs/services-lifecycle).

## Arrancar e parar

```bash
rdc repo up my-app
rdc repo down my-app
```

O `repo up` monta o repositório se necessário, inicia o seu daemon Docker, gera o mapa de serviços a partir dos ficheiros compose e executa o `up()` em todos os Rediaccfiles. A saída lista depois as rotas do proxy de cada serviço, e os domínios personalizados aparecem como o URL principal.

| Opção | Aplica-se a | Descrição |
|---|---|---|
| `--no-start` | `up` | Monta e prepara sem executar o `up()` |
| `--no-wait` | `up` | Regressa quando os contentores arrancam. As verificações de saúde terminam em segundo plano |
| `--unmount` | `down` | Pára também o daemon Docker e desmonta o repositório |
| `--skip-router-restart` | ambos | Não atualiza as rotas do proxy |

Depois do `up()`, cada serviço HTTP é sondado até aceitar ligações, para que o primeiro pedido não encontre um 502 do proxy. A sondagem desiste ao fim de 15 segundos, e o `--no-wait` salta-a.

## Operações em massa

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

O `down --all` pára também os forks. O `up --all` só arranca os forks com `--include-forks`, e nomeia cada um dos que deixa de fora com o comando que o arranca.

| Opção | Descrição |
|---|---|
| `--include-forks` | Apenas `up`: arranca também os forks |
| `--dry-run` | Mostra o que aconteceria |
| `--parallel` | Apenas `up`: executa as operações em paralelo |
| `--concurrency <n>` | Apenas `up`: máximo de operações em simultâneo (predefinido 3) |

## Segredos no compose

Mantenha as credenciais reais fora dos ficheiros compose e dos ficheiros `.env` no repositório, porque os forks as herdam. Os [segredos do repositório](/pt/docs/repositories-secrets) são injetados no momento da implementação e não são copiados para os forks.

## Relacionado

- [Ciclo de vida do Rediaccfile](/pt/docs/services-lifecycle): saúde, reparação, limites de tempo
- [Privilégios e capacidades](/pt/docs/services-privileges)
- [Rede dos serviços](/pt/docs/services-networking)
- [Arranque automático no boot](/pt/docs/services-autostart)
- [Rede](/pt/docs/networking) e [A CLI e o agente do servidor](/pt/docs/cli-and-server-agent)
