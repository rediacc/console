---
title: Configuração do Servidor MCP
description: Ligue agentes de IA à infraestrutura do Rediacc com o servidor Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: pt
sourceHash: "9d36d2259deb5662"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

O Model Context Protocol (MCP) permite que um agente de IA chame operações do `rdc` como ferramentas, em vez de escrever comandos de shell. O Rediacc oferece dois servidores MCP, ambos alimentados por um único registo de ferramentas: um servidor local, que corre na máquina do utilizador, e um servidor remoto, que serve uma concessão por agente.

| Servidor | Transporte | Arranca com | Ferramentas |
|---|---|---|---|
| Local | stdio | `rdc mcp serve`, lançado pelo agente | Todas as ferramentas |
| Remoto | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Todas, exceto as [ferramentas exclusivamente locais](/pt/docs/ai-agents-mcp-tools#local-only-tools) |

O servidor local precisa do `rdc` instalado e configurado com pelo menos uma máquina. O servidor remoto precisa de uma concessão numa configuração.

## Servidor local

O `rdc mcp serve` inicia um servidor MCP sobre stdio. O agente lança-o como subprocesso, e cada chamada de ferramenta executa o comando `rdc` correspondente com a configuração e as chaves SSH existentes. Nada é guardado entre chamadas.

### Claude Code

1. Adicione o servidor ao `.mcp.json` do projeto:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Para usar uma configuração com nome, acrescente `"--config", "production"` a `args`.
3. Reinicie o Claude Code para que carregue o servidor.

### Cursor

1. Abra Settings, depois MCP Servers e depois Add Server.
2. Defina o nome como `rdc`, o comando como `rdc mcp serve` e o transporte como stdio.

### Opções

| Opção | Predefinição | Descrição |
|--------|---------|-------------|
| `--config <name>` | Configuração predefinida | Configuração com nome para todos os comandos |
| `--timeout <ms>` | `120000` | Limite de tempo do comando, em milissegundos |

Um comando que ultrapasse o seu limite devolve um identificador de tarefa. O agente acompanha-o com `job_wait` e `job_logs` até a tarefa terminar.

## Servidor remoto

Corre um servidor MCP por região. Cada agente liga-se ao URL de uma concessão, que indica uma configuração, uma expiração e um âmbito: uma opção só de leitura, uma lista de ferramentas permitidas e padrões de nomes de máquinas e repositórios. Os clientes interativos, como o claude.ai, iniciam sessão com OAuth, e os agentes sem interface enviam um token bearer de agente. As credenciais, a duração dos tokens, as regiões e os limites de taxa estão em [Servidor MCP remoto](/pt/docs/ai-agents-mcp-remote).

## Ferramentas

A [referência de ferramentas](/pt/docs/ai-agents-mcp-tools) lista todas as ferramentas com a sua descrição e a indicação de serem ou não destrutivas, além de conversas de exemplo.

Quando um agente se liga, o servidor envia uma breve introdução: o que são um original e um fork, o que esta ligação pode fazer e o que fazer após uma recusa. A ferramenta `help` pesquisa todos os comandos `rdc` e a documentação em inglês. Responde com a linha de comando exata, a ferramenta que a executa, se existir, e a página da documentação. Todas as ligações a têm, e não altera nada.

Algumas aplicações de IA carregam todas as ferramentas de um servidor de uma só vez. Para essas, escolha **Preencher as 20 ferramentas essenciais** ao criar o grant. As aplicações que procuram ferramentas quando precisam delas funcionam melhor com a lista completa.

Uma chamada recusada diz o que falta e, quando uma pessoa pode agir, indica o comando ou a página.

## Segurança

Os repositórios grand (originais) permanecem fechados a um agente, a menos que uma pessoa o autorize antes de o agente arrancar, e só onde a política da organização o permitir. Os forks não precisam de autorização.

1. Exporte a autorização no terminal antes de lançar o agente que aloja o servidor:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Inicie o agente a partir desse mesmo terminal.

Uma variável definida pelo agente a meio da sessão não conta. Os segredos por repositório podem ser lidos como digests, mas nunca escritos através do MCP: o agente transmite à pessoa o comando do campo `next.options[].run` do erro. Consulte [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety) e [Repositórios](/pt/docs/repositories-secrets).

Um texto lido por um agente, como um ficheiro ou um registo, pode conter uma ordem escrita por outra pessoa. Num fork, o agente pode segui-la sem que ninguém seja consultado, e um fork contém uma cópia dos dados do original. Para um agente que lê ficheiros de origem não fidedigna, use o servidor remoto com um grant só de leitura. O servidor recusa qualquer alteração e o agente não pode executar comandos próprios num repositório. Pode iniciar a verificação de saúde do próprio repositório.

## Relacionado

- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
- [Configuração do Claude Code](/pt/docs/ai-agents-claude-code)
- [Referência da saída JSON](/pt/docs/ai-agents-json-output)
