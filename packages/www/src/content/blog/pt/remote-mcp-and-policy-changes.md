---
title: "MCP remoto: um agente que lê apenas o que a sua pessoa pode ler"
description: "Dê a um agente de IA um URL em vez de um terminal, e ele age com os mesmos direitos da pessoa que o criou: uma config, uma região, tokens de curta duração."
author: Rediacc
publishedDate: 2026-11-25
updatedDate: 2026-12-17
category: announcement
tags:
  - mcp
  - ai-agents
  - security
  - policy
featured: false
language: pt
audience: "Equipas que querem que um agente de IA opere os seus servidores sem lhe entregar uma shell nem uma credencial mestra"
readerProblem: "Um agente ligado à infraestrutura herda normalmente muito mais acesso do que a tarefa precisa, e uma credencial de agente que vaze pode abrir tudo."
benefit: "Um agente chega a uma única config, com os direitos de quem o criou e nada mais, e o acesso termina sozinho."
proofSource:
  - packages/www/src/content/docs/en/ai-agents-mcp-remote.md
  - packages/www/src/content/docs/en/ai-agents-safety.md
  - packages/www/src/content/docs/en/security-model.md
sourceHash: "d449abea6d55334a"
sourceCommit: "68b3981089cc7d0510c6f056c3e436bd850372b5"
translatedFrom: en
---

> **Resumo.** Para as equipas que querem um agente de IA a trabalhar nos seus servidores, a preocupação é simples: depois de ligado, o que é que o agente consegue ver e alterar? Com o MCP remoto, o agente recebe um URL que chega a uma única config, age com os direitos da pessoa que o criou e tem tokens que duram no máximo 1 hora.
>
> - Um grant chega a **uma config** em **uma região**.
> - Os tokens de acesso duram no máximo **1 hora**, os tokens de renovação no máximo **30 dias**, e nenhum sobrevive ao grant.
> - Um URL de grant vive **7 dias** por omissão e **30 dias** no máximo.

## O problema

Um agente de IA que opera infraestrutura precisa de alguma credencial. As escolhas habituais são fracas: uma conta de shell num servidor, ou um token de API com um âmbito muito mais largo do que a tarefa. Em ambos os casos, o agente consegue ler o que o seu operador nunca quis partilhar, e uma credencial copiada continua a funcionar até alguém dar por isso.

A pergunta que um responsável de segurança faz não é como o agente se liga. É a que é que o agente consegue chegar depois de ligado, e quanto custa uma fuga.

## O que muda

O agente liga-se a um URL em vez de a uma máquina. O MCP (Model Context Protocol, a forma padrão de os clientes de IA chamarem ferramentas) transporta os pedidos, e as chamadas às ferramentas correm no executor da organização, não num portátil.

- **O agente é avaliado como a sua pessoa.** A política da organização, restringida pela política da equipa, define o teto. O agente só age onde esse teto e uma autorização humana o permitem. Não pode editar a política, ler valores de segredos nem alargar o seu próprio grant.
- **O alcance é uma config.** Um utilizador com três configs cria três grants. Uma chamada que indique outra config é recusada antes de qualquer coisa correr.
- **O alcance é uma região.** Um grant vive na região que o criou. Um pedido que chegue a outra região recebe como resposta o URL correto e não é reencaminhado.
- **O acesso termina conforme o previsto.** Os tokens expiram com o grant, um grant revogado deixa de funcionar na renovação de token seguinte, e apresentar um token de renovação duas vezes revoga o grant.

A forma como o grant protege as chaves da config está descrita no [modelo de segurança](/pt/docs/security-model).

## Como funciona na prática

1. Crie um grant para uma config no portal da conta. Escolha a expiração, se é só de leitura ou não, as ferramentas permitidas e os padrões de nomes de máquinas e repositórios.
2. Cole o URL do grant no cliente MCP.
3. Os clientes interativos, como o claude.ai, iniciam sessão com OAuth. Os agentes sem interface usam o bearer token do grant.

O servidor local, `rdc mcp serve`, continua disponível para um agente que corre ao lado da CLI. Funciona com o acesso da máquina onde corre, dentro do mesmo teto de política.

Quando um grant expira ou uma chave é rodada, as chamadas do agente falham com um erro claro e um link para autorizar de novo, por isso um agente desatualizado para em vez de funcionar a meio gás.

## Provas

Estes limites são impostos pelo serviço e estão documentados na [referência do MCP remoto](/pt/docs/ai-agents-mcp-remote):

| Limite | Valor |
|---|---|
| Configs por grant | 1 |
| Regiões por grant | 1 |
| Duração do token de acesso | 1 hora ou o tempo que resta ao grant, o que for menor |
| Duração do token de renovação | 30 dias ou o tempo que resta ao grant, o que for menor |
| Duração do grant | 7 dias por omissão, 30 dias no máximo |
| Ritmo | 60 chamadas por minuto, 5 em simultâneo, por grant |

## Limites

- **Uma credencial que vaze age como a sua pessoa.** O URL sozinho não abre nada. Até a concessão expirar ou ser revogada, uma credencial que vaze pode fazer o que o seu criador podia fazer nessa única config. Não abre nenhuma outra config da organização nem nada fora do executor da sua região.
- **O resultado das ferramentas chega ao fornecedor do modelo.** Tudo o que o agente lê vai para o fornecedor de IA que o utilizador liga. O Rediacc não escolhe esse fornecedor.
- **A política guardada antes desta versão é recusada.** Um proprietário ou administrador volta a escrevê-la. As escritas de config feitas através do executor alojado são verificadas contra o teto de política antes de serem guardadas.
- **Os agentes locais mantêm o mesmo teto.** O `rdc config edit` é recusado a todos os agentes locais, e nenhuma variável de ambiente o permite. É uma pessoa que o executa num terminal. Os campos individuais continuam a poder ser alterados com `rdc config field set`, um campo secreto apenas com o seu valor atual.

## Próximo passo

A configuração demora poucos minutos e começa em [Configuração do servidor MCP](/pt/docs/ai-agents-mcp).
