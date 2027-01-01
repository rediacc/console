---
title: Segurança e Salvaguardas dos Agentes de IA
description: >-
  Como o Rediacc impede que assistentes de programação com IA divulguem
  segredos, substituam credenciais ou escalem privilégios: uma decisão para
  todas as superfícies, uma autorização explícita mais um teto de política, e um
  registo de auditoria encadeado por hashes.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: pt
sourceHash: "deb45322557afc46"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

Quando o Claude Code, o Cursor, a Gemini CLI, a Copilot CLI ou um assistente semelhante conduz o `rdc`, a CLI deteta-o e aplica regras mais estritas do que para uma pessoa ao teclado. As salvaguardas mantêm-se mesmo que o agente tente argumentar para as contornar.

## O que os agentes podem e não podem fazer

- **Permitido:** ler a configuração com os segredos ocultados (`config show`, `config field get`) e usar `config field set` quando só mudam campos públicos, ou quando é acompanhado do `--current` correto.
- **Recusado, com uma alternativa humana:** qualquer `--reveal` (use `--digest`) e `term connect <machine>` sem repositório (faça fork de um repositório e ligue-se ao fork).
- **Recusado, sem exceção:** `config edit` em qualquer forma, `config field rotate`, restaurar o backup de uma configuração e `vault disable`. O mesmo se aplica a alterar a política, o servidor de contas, a associação ao armazenamento de configuração, o endereço de um fornecedor de IA, a origem de um módulo de fornecedor de cloud ou o caminho do programa que o rdc instala nas máquinas. É uma pessoa que faz isto num terminal.
- **Recusado sem autorização explícita:** alterar um repositório grand (de produção), alterar quem pode iniciar sessão numa máquina (`config access`, `machine access`) e as operações de ciclo de vida de clusters ou datastores.

Cada recusa fica escrita no [registo de auditoria](/pt/docs/ai-agents-safety-audit). As edições da configuração inteira não têm caminho para agentes, porque a configuração contém a chave de disco de cada repositório.

## Como os agentes são detetados

A CLI trata um processo como agente quando `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` ou `COPILOT_CLI` é `1`, ou quando `CURSOR_TRACE_ID` está definido, no seu próprio ambiente ou, em Linux, no ambiente de qualquer processo pai, pelo que um agente que limpe as suas próprias variáveis continua a ser detetado. A deteção não pode ser desativada, e as chamadas MCP remotas contam sempre como chamadas de agente.

## Uma decisão: autorização explícita e teto de política

A CLI, os dois servidores MCP, o `rdc --proxy` e a consola web partilham uma só decisão, pelo que recusam e permitem as mesmas coisas. Um agente só atua onde as duas condições se verificam.

1. **O teto de política.** A política da organização, restringida pela política da equipa, decide quais os comandos, máquinas e repositórios que quem chama pode usar, e se as alterações a repositórios grand e as operações de cluster são sequer permitidas. Sem registo de política, os proprietários e administradores podem atuar e os membros não. Através do serviço de comandos, uma alteração a uma aplicação original exige então a passkey de uma pessoa para esse único passo. Nenhuma IA ligada faz uma alteração dessas, nem nenhuma tarefa que corra sem uma pessoa. Só os proprietários e administradores escrevem a política da organização de uma configuração armazenada, um administrador de equipa pode também escrever a política dessa equipa, e um ficheiro de configuração local pode ter a sua própria política, que o `rdc` só deixa uma pessoa alterar ([Modelo de segurança](/pt/docs/security-model#policy)).
2. **A autorização humana.** Dentro do teto, uma pessoa nomeia o repositório grand ou o cluster que o agente pode alterar.
   - **Agentes locais:** exporte `REDIACC_ALLOW_GRAND_REPO` (nomes de repositórios, ou `*`) ou `REDIACC_ALLOW_CLUSTER_OPS` (nomes de clusters, ou `*`) no terminal e depois inicie o agente. Uma variável que o agente defina a meio da sessão não conta.
   - **Agentes remotos:** as autorizações fazem parte da concessão ([Servidor MCP remoto](/pt/docs/ai-agents-mcp-remote)).

Uma autorização nunca alarga o teto. Os forks não precisam de autorização, e um repositório que a CLI não consiga identificar conta como grand.

A verificação é mais fraca no Windows do que em Linux e macOS. Se a CLI não conseguir verificar uma autorização, rejeita-a e indica que a verificação não estava disponível; reinstalar o `rdc` resolve a situação.

Uma alteração destrutiva a um repositório grand, como `repo delete`, continua a pedir confirmação: um cliente MCP mostra uma pergunta e, na CLI, a pessoa volta a executar o comando com `--confirm-grand <repo>`.

Cada recusa traz um código de erro estável, como `POLICY_DENIED`, `GRAND_REPO_DENIED` ou `AGENT_OPT_IN_MISSING`, para que um script ramifique pelo código ([Saída JSON](/pt/docs/ai-agents-json-output)).

## Limites do modelo comportamental

As salvaguardas são comportamentais, não criptográficas. Um agente que corra com o mesmo utilizador do ficheiro de configuração pode lê-lo e alterá-lo diretamente, incluindo a sua política local. Para uma imposição criptográfica, use o [armazenamento de configuração encriptado](/pt/docs/config-storage), em que o servidor recusa uma escrita cuja pré-condição `--current` não coincida.

## O que o Rediacc não isola

As salvaguardas protegem os recursos do próprio Rediacc, não os serviços de terceiros cujas credenciais estão dentro de um repositório. Um fork copia o disco do original, incluindo os ficheiros `.env`. Consulte [Segredos, redação e forks](/pt/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Relacionado

- [Segredos e redação](/pt/docs/ai-agents-safety-secrets)
- [Registo de auditoria](/pt/docs/ai-agents-safety-audit)
- [Configuração do servidor MCP](/pt/docs/ai-agents-mcp)
- [Modelo de segurança](/pt/docs/security-model)
