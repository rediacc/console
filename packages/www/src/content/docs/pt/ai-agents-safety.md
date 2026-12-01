---
title: Segurança e Proteções de Agentes IA
description: >-
  Como a Rediacc impede que assistentes de programação com IA vazem segredos,
  sobrescrevam credenciais ou escalem privilégios. Uma única decisão para cada
  superfície, adesão explícita E teto de política, portões de conhecimento,
  redação e um registro de auditoria encadeado por hash por organização e por dia no servidor, e em um arquivo local para a CLI.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: pt
sourceHash: "44e2f62ba6c7a633"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

Você está apontando um assistente de código IA para sua infraestrutura. Quando Claude Code, Cursor, Gemini CLI, Copilot CLI ou qualquer coisa similar dirige `rdc`, o CLI detecta e aplica um conjunto de regras diferente do de um humano no teclado. Esta página cobre o que o agente pode e não pode fazer, e como as proteções se mantêm mesmo quando ele tenta convencer seu caminho para sair delas.

## Referência rápida: o que agentes podem e não podem fazer

| Operação | Padrão do agente | Como desbloquear para um caso de uso específico |
|---|---|---|
| `rdc config show` (redação) | ✅ permitido |  |
| `rdc config field get --pointer <pointer>` (redação de stub ou resumo) | ✅ permitido |  |
| `rdc config field get --pointer <pointer> --digest` | ✅ permitido |  |
| `rdc config field set --pointer <pointer>` (campo público) | ✅ permitido |  |
| `rdc config field set --pointer <pointer>` (campo sensível, **com `--current` correto**) | ✅ permitido |  |
| `rdc config edit --dump --redacted` (JSONC redigido) | ✅ permitido |  |
| `rdc config audit {log, tail, verify}` | ✅ permitido |  |
| `rdc config field set --pointer <pointer>` (campo sensível, sem `--current`) | 🔴 recusado | Forneça `--current "<old value>"` |
| `rdc repo secret set <repo> --rotate-secret` (rotação sem `--current`) | 🔴 recusado | Fornecer `--current`, ou um humano faz a rotação em um terminal |
| `rdc config field get --pointer <pointer> --reveal` | 🔴 recusado | Use `--digest` em vez disso |
| `rdc config show --reveal` | 🔴 recusado | Use `rdc config show` simples |
| `rdc config edit` (editor interativo) | 🔴 recusado, sem anulação | Inspecionar com `--dump --redacted`, alterar um único campo com `config field set --current` |
| `rdc config edit --apply <file>` | 🔴 recusado, sem anulação | Igual; um humano em um terminal aplica as edições do documento inteiro |
| `rdc config edit --reveal` | 🔴 recusado, sem anulação | Igual |
| `rdc config field rotate --pointer <pointer>` | 🔴 recusado | Um humano executa em um terminal interativo |
| Alterar um repositório grand (produção) | 🔴 recusado | Adesão explícita de um humano para esse repositório, dentro de uma política que permita alterações em repositórios grand ([abaixo](#one-decision-opt-in-and-policy-ceiling)) |
| Operações de ciclo de vida de cluster ou datastore | 🔴 recusado | Adesão explícita de um humano para esse cluster, dentro de uma política que permita operações de cluster |
| `rdc term connect <machine>` (SSH direto da máquina) | 🔴 recusado | Faça fork de um repositório primeiro e conecte ao fork |

Toda recusa a um agente é gravada no registro de auditoria com `outcome: refused` e um motivo. A edição do documento de configuração inteiro não tem nenhum caminho para um agente: a configuração guarda a credencial LUKS de cada repositório, e um agente que pudesse reescrevê-la também poderia apagar uma credencial sem a qual o volume cifrado não pode ser aberto.

## Como agentes são detectados

O CLI trata um processo como um agente quando qualquer um destes é verdadeiro:

- Um de `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI`, `COPILOT_CLI` está definido como `"1"`, ou `CURSOR_TRACE_ID` está definido de alguma forma.
- No Linux: qualquer processo pai acima na cadeia de ancestralidade tem uma dessas variáveis em seu ambiente (via `/proc/<pid>/environ`). Mesmo se o agente desativar suas próprias variáveis com `env -i` ou um script de encapsulador, a cadeia pai ainda diz ao CLI quem o iniciou.

A detecção roda uma vez por processo e fica em cache. Não pode ser desativada. Uma concessão de MCP remoto marca suas chamadas como chamadas de agente no executor, sem precisar de detecção.

## Uma única decisão: adesão explícita E teto de política

Toda superfície que executa um comando `rdc` (a CLI, o servidor MCP local, o servidor MCP remoto, `rdc --proxy` e o console web) consulta a mesma função de decisão, então todas recusam e permitem as mesmas coisas. Ela aplica duas condições, e um agente só age onde ambas valem:

1. **O teto de política.** A política da organização, restringida pela política da equipe, decide quais comandos, máquinas e repositórios quem chama pode usar, e se alterações em repositórios grand (`allowGrandRepos`) e operações de cluster (`allowClusterOps`) são permitidas. Uma configuração sem registro de política recorre a um padrão por função: proprietários e administradores podem agir, membros não. A política é um registro selado à parte, que só proprietários e administradores escrevem ([Modelo de Segurança](/pt/docs/security-model#policy)); nenhum agente e nenhum comando da CLI pode editá-la.
2. **A adesão explícita do humano.** Dentro do teto, um agente ainda precisa que um humano indique o repositório grand ou o cluster que ele pode alterar:
   - **Agentes locais** (CLI e MCP local): o humano exporta `REDIACC_ALLOW_GRAND_REPO` (nomes de repositórios, ou `*`) ou `REDIACC_ALLOW_CLUSTER_OPS` (nomes de clusters, ou `*`) no terminal antes de iniciar o agente. A CLI verifica a ascendência de processos, então uma variável que o agente define no meio da sessão não conta ([como cada sistema operacional é verificado](#how-a-local-opt-in-is-verified-on-each-os)).
   - **Agentes remotos** (MCP remoto): as adesões fazem parte da concessão que o humano cria na interface da conta ([Servidor remoto](/pt/docs/ai-agents-mcp#remote-server)).

Uma adesão nunca amplia o teto: um repositório que a política fecha continua fechado, não importa o que o ambiente ou a concessão digam. Forks não precisam de adesão. Um repositório que a CLI não consegue identificar conta como grand.

**Alterações destrutivas perguntam primeiro.** Quando um agente está liberado para uma alteração destrutiva em um repositório grand (`repo delete`, por exemplo), a resposta é `needs_confirmation`. Um cliente MCP mostra ao usuário um pedido de confirmação; um cliente sem esse recurso recebe um argumento `confirm` para devolver depois de perguntar ao usuário. Na CLI, o humano executa o comando de novo com `--confirm-grand <repo>`.

Cada resposta traz um código estável (`POLICY_DENIED`, `GRAND_REPO_DENIED`, `CLUSTER_OPS_DENIED`, `AGENT_OPT_IN_MISSING`, `FORK_BLOCKED`, `AGENT_BLOCKED`, `CONFIRMATION_REQUIRED`), de modo que um script ou um agente se guia pelo código e não pela mensagem ([Saída JSON](/pt/docs/ai-agents-json-output)).

## O modelo de conhecimento-gate

Mutações sensíveis seguem a convenção `passwd(1)`: para alterar um segredo, prove que já o conhecia. **Simétrico para humanos e agentes**. Ambos passam pelo mesmo portão. Não há bypass de "estou no teclado".

- Você quer rotacionar um token de API armazenado em `/credentials/cfDnsApiToken`?
- O CLI pergunta: "qual é o valor atual?"
- O agente (ou humano) fornece o texto simples via `--current "$OLD"`. O CLI cria um hash `$OLD` com SHA-256 e compara com o resumo do valor armazenado atualmente. Coincidência → a escrita passa. Incompatibilidade → recusada, auditada.
- Para rotacionar sem verificar o valor anterior, passe `--rotate-secret` (mutuamente exclusivo com `--current`). Isso é auditado de forma explícita como uma rotação e só vale para um humano em um terminal interativo: um agente, ou um script sem terminal no stdin, ainda precisa de `--current`.

O modelo fecha três superfícies de ataque:

1. **Rotação silenciosa**: um chamador (agente ou humano) sem acesso anterior a `$OLD` não pode substituí-lo por um valor próprio.
2. **Exfiltração por sondagem**: a resposta de resumo nunca contém texto simples; mesmo um registro de auditoria comprometido mostra `expected abc12345…, got deadbeef…`, não os valores subjacentes.
3. **Pisando acidentalmente na configuração de produção**: requer `--current` deliberado a cada vez, mesmo em um TTY. Pega o erro de "queria definir STRIPE_TEST mas estou no shell de produção".

### Dicas estruturadas de próxima ação

Quando a pré-condição falha, o envelope JSON (`--output json`) carrega um campo `errors[].next` estruturado dizendo aos agentes exatamente o que sugerir ao humano fazer:

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "...",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Re-read current digest, then retry with --current",
          "run": "rdc repo secret get mail --key STRIPE_KEY" },
        { "description": "Skip the precondition (rotation, audited)",
          "run": "rdc repo secret set mail --key STRIPE_KEY --value <new> --mode file --rotate-secret" }
      ]
    }
  }]
}
```

**Os agentes devem repassar `next.options[].run` literalmente ao humano, em vez de inventar comandos próprios.** Isso evita o caso em que o agente inventa um comando que não existe e mantém o operador no controle da ação real. A opção de rotação é para o humano executar em um terminal; ao próprio agente ela é recusada.

### Exemplo trabalhado

```bash
# Descobrir o resumo curto do stub de redação (seguro para agentes).
$ rdc config field get --pointer /credentials/cfDnsApiToken
{"pointer": "/credentials/cfDnsApiToken", "value": "<redacted:secret>:abc12345"}

# Tentar sobrescrever sem prova: recusado.
$ rdc config field set --pointer /credentials/cfDnsApiToken --new '"agent-picked-value"'
✗ Precondition failed: sensitive path requires --current

# Fornecer o texto simples atual: permitido.
$ rdc config field set --pointer /credentials/cfDnsApiToken \
    --current "$OLD_CF_TOKEN" \
    --new   "$NEW_CF_TOKEN"
Set /credentials/cfDnsApiToken
```

Se o agente nunca teve `$OLD_CF_TOKEN`, ele não consegue satisfazer a pré-condição e a rotação é recusada. Quem conhece o valor ainda pode fazê-la: passando `--current` pelo próprio shell, ou com `rdc config field rotate` em um terminal interativo.

## Redação por padrão

Cada comando `rdc` que lê estado sensível: `config show`, `config field get`, `config machine list`, `config edit --dump --redacted`: retorna **redação de stubs** para campos secretos, não texto simples:

```
"sshKey":       "<redacted:credential>:9f3a2c1b"
"cfDnsApiToken":"<redacted:secret>:abc12345"
"storages.s3-prod.vaultContent": "<redacted:secret>:1f2e3d4c"
```

O sufixo hex de 8 caracteres do stub são os primeiros 8 caracteres de `sha256(canonicalize(value))`: o suficiente para distinguir dois valores diferentes à primeira vista, não o suficiente para reverter. Um agente pode usar um stub para rastrear se um valor mudou sem nunca vê-lo.

`--reveal` não redaciona para humanos em um TTY interativo. Agentes são recusados independentemente do estado do TTY. Cada concessão escreve uma entrada de auditoria `reveal_granted`; cada recusa escreve uma entrada `refused` com os sinais do agente do ator anexados.

## Como uma adesão explícita local é verificada em cada sistema operacional

`REDIACC_ALLOW_GRAND_REPO` e `REDIACC_ALLOW_CLUSTER_OPS` dependem ambas da verificação de ascendência para provar que a adesão foi definida pelo humano e não injetada pelo agente. A verificação funciona em Linux, macOS e Windows, mas a testemunha que ela lê difere por plataforma, e a força da garantia também:

| Plataforma | Testemunha | Força |
|---|---|---|
| Linux | `/proc/<pid>/environ` para cada processo acima da cadeia | Snapshot no tempo de exec, servido pelo kernel. Um processo não pode editar retroativamente o que foi iniciado. |
| macOS | Sysctl `kern.procargs2`, lido por um pequeno helper que vem dentro de `rdc` | Mesma propriedade de snapshot no tempo de exec que Linux. Legível para seus próprios processos sem root. |
| Windows | O bloco de ambiente vivo de cada processo ancestral (PEB), lido pelo mesmo helper, com proteções de reutilização de PID | Mais fraco: Windows não mantém snapshot no tempo de exec, então a verificação lê memória atual. Ancestrais ainda não podem ser reescritos por nada que um agente normalmente execute, mas a testemunha não é congelada pelo kernel da forma que é em Linux e macOS. |

No macOS e no Windows, a CLI inicia o binário `renet` incluído para fazer a leitura; o auxiliar informa quais das variáveis monitoradas cada ancestral carrega, e toda a lógica de decisão permanece na CLI. Se o auxiliar estiver ausente, desatualizado ou falhar por qualquer motivo, a CLI não consegue verificar a adesão e **falha de forma segura**: a adesão é rejeitada e o erro diz que a verificação não estava disponível, não que algo foi feito errado. Uma instalação funcional nunca mostra essa mensagem; reinstalar o `rdc` restaura o auxiliar.

O que continua valendo em todas as plataformas: a adesão já precisa estar presente no ambiente do processo do agente quando ele inicia. Ela é exportada no terminal e só depois o agente é iniciado. Um agente que define a variável no meio da sessão é recusado.

## Registro de auditoria

Cada mutação, cada recusa, cada concessão `--reveal` escreve uma linha JSONL em `~/.config/rediacc/audit.log.jsonl` (modo `0600`, rodado em 10 MB). Cada linha é encadeada por hash: seu campo `prevHash` é `sha256("<previous line>")`. Manipular qualquer linha quebra a cadeia em todas as linhas seguintes.

```jsonl
{"ts":"2026-04-21T10:02:47.831Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config field set","paths":["/credentials/cfDnsApiToken"],"outcome":"ok","configId":"...","configVersion":48,"prevHash":"sha256:9f3a..."}
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
{"ts":"2026-04-21T10:03:05.220Z","actor":{"kind":"human"},"command":"config show --reveal","paths":[],"outcome":"reveal_granted","configId":"...","configVersion":48,"prevHash":"sha256:deac..."}
```

### Inspecionar

```bash
# Listar entradas recentes
rdc config audit log --since 24h

# Filtrar por glob de pointer
rdc config audit log --path '/credentials/*'

# Apenas entradas originadas pelo agente
rdc config audit log --actor agent

# Transmitir entradas novas ao vivo (Ctrl+C para parar)
rdc config audit tail

# Verificar se a cadeia de hash está intacta
rdc config audit verify
# → "Chain integrity verified across 247 entries."
#   OU
# → "Chain broken at line 103: file has been tampered with or corrupted."
```

### O que nunca aparece no registro de auditoria

- Valores secretos em texto simples
- Senhas, tokens, chaves SSH
- Os valores antigo/novo em uma incompatibilidade de pré-condição `--current` (apenas o prefixo de resumo de 8 caracteres)

O registro é seguro para compartilhar com um revisor de segurança ou anexar a um relatório de bug.

## Limites do modelo comportamental

As proteções de agentes são **comportamentais, não criptográficas**. Um agente determinado ou solicitado executado como o mesmo UID que o arquivo de configuração sempre pode fazer `cat ~/.config/rediacc/rediacc.json` e ler o texto simples, porque o arquivo é legível pelo processo.

Para uma imposição criptográfica real, use o [armazém de configuração encriptado](/pt/docs/config-storage): os segredos ficam guardados encriptados no servidor, cada campo sensível leva um compromisso HMAC por campo, e o worker da conta recusa escritas cuja pré-condição `--current` não coincida em hash com o que está guardado. O servidor nunca vê o texto simples (conhecimento zero), mas faz cumprir a barreira.

Arquivos locais: o caminho fácil é o seguro. Armazenamento remoto: a rota de bypass também é criptograficamente difícil.

## O que Rediacc não isola

As proteções de agentes nesta página protegem a própria infraestrutura da Rediacc: o arquivo de configuração, o daemon Docker por repositório, os dados de repositório criptografados com LUKS, a sandbox SSH com escopo. Eles não protegem serviços externos que seu repositório mantém credenciais para.

Um fork de repositório é um reflink BTRFS do volume pai. O que quer que viva no disco no pai é idêntico em bytes no fork: código, dados e arquivos `.env` também. Se seu repositório contiver uma `STRIPE_LIVE_KEY`, uma `AWS_ACCESS_KEY_ID`, um token Railway API ou qualquer outra credencial de longa vida para um serviço de terceiros, o fork a herda. Um agente operando na sandbox do fork pode ler esse arquivo, exfiltrar o valor ou usá-lo para chamar a API de terceiros. O serviço de terceiros não tem forma de saber se a chamada veio de um fork em vez de produção.

Esta é a linha de responsabilidade compartilhada:

| Limite | Proprietário |
|---|---|
| Dados do repositório, namespace de montagem, escopo Docker, proteções de agentes, registro de auditoria, injeção de segredos no tempo de implantação | Rediacc |
| Código de aplicação que usa esses segredos, e quaisquer credenciais assadas na imagem no tempo de compilação | Desenvolvedor do repositório |

A mitigação primária é construída: **[segredos por repositório](/pt/docs/repositories#secrets)** são armazenados em um plano separado da imagem de repositório criptografada e não são copiados além do limite do fork. Os contêineres do fork inicializam com um mapa de segredos vazio e se identificam como um principal externo diferente do pai. Defina-os com `rdc repo secret set` (modo env para interpolação de composição, modo arquivo para blocos tmpfs `secrets:`). O portão de mutação é simétrico. Humanos e agentes devem fornecer `--current` (pré-condição estilo passwd) para sobrescrever ou excluir um valor existente; `--rotate-secret` (rotação auditada) é a alternativa para um humano em um terminal.

**Isolamento de repositório cruzado é aplicado.** Um arquivo de composição malicioso ou descuidado no repositório B não pode referenciar o diretório de segredos do repositório A. O validador de composição do Renet nega duramente qualquer caminho `secrets: file:`, `configs: file:` ou `env_file:` que aponte para fora do diretório `${REDIACC_NETWORK_ID}` do repositório atual, e a rejeição NÃO é sobrescritível por `--unsafe`. Defesa em profundidade: a sandbox Landlock ao redor do subprocesso bash Rediaccfile limita leituras do sistema de arquivos ao diretório de segredos da rede atual apenas, então um `cat /var/run/rediacc/net-<other>/secrets/X` de um Rediaccfile malicioso falha com EACCES na camada do kernel. O mesmo vale para a API do Docker: o socket Docker de cada repositório é atendido por um proxy de políticas do renet que recusa com `403` `--privileged`, `pid`, `ipc` e `uts` do host, pedidos de dispositivos e binds que alcancem o runtime ou os dados de outro repositório. Assim, um contêiner com `${DOCKER_SOCKET}` não consegue usar a API para chegar a outro repositório, e não é só o arquivo compose que é verificado. Somente o operador pode ampliar a regra de binds, para diretórios do host indicados por nome, com uma concessão pertencente ao root em que nenhum contêiner consegue gravar.

Dois padrões adicionais fecham casos extremos:

1. **Não assem credenciais de produção no próprio sistema de arquivos do repositório.** Um arquivo `.env` comprometido na imagem, ou uma credencial persistida em um volume durante `up()`, é reflinked no fork. O recurso de segredos por repositório apenas protege valores que você mantém no plano de segredos. Não pode proteger retroativamente bytes que já vivem dentro da imagem LUKS. Para repositórios existentes com arquivos `.env` assados, levante-os para segredos por repositório manualmente.
2. **Restrinja a rede de saída do fork com filtragem de egresso eBPF** para que o fork apenas possa atingir localhost e pontos de extremidade de sandbox explícitos. O isolamento de rede por repositório da Rediacc é a fundação; listas de permissão de egresso por fork não são construídas hoje, mas o caminho está aberto.

Rediacc trata da injeção no tempo de implantação, do isolamento de fork cruzado e do isolamento de repositório cruzado. A metade "não assem na imagem" é com você.

## Receitas rápidas

### Deixar um agente trabalhar em um repositório grand

```bash
# Como humano, antes de iniciar o agente:
export REDIACC_ALLOW_GRAND_REPO='gitlab'
claude              # ou cursor, gemini, etc.
```

O agente agora pode alterar `gitlab`, onde a política permite alterações em repositórios grand, e nenhum outro repositório grand. Uma alteração destrutiva, como `repo delete gitlab`, continua pedindo confirmação.

### Rotacionar um token de nuvem sem saber o valor antigo

```bash
# Como humano, em um terminal interativo:
rdc config field rotate --pointer /credentials/cfDnsApiToken --new "$NEW_CF_TOKEN"
```

A rotação sem `--current` fica com o humano. Um agente que conhece o valor atual usa `rdc config field set --current` em vez disso.

### Descubra quais campos um agente pode tocar

```bash
rdc config field list --sensitive --output json
```

Retorna cada template de pointer, seu tipo (`secret` / `credential` / `pii` / `identifier`), e se está comprometido com o envelope HMAC do lado do servidor.

## Veja também

- [Visão geral da integração de agentes IA](/pt/docs/ai-agents-overview): o passeio de nível superior
- [Servidor MCP](/pt/docs/ai-agents-mcp): MCP local e remoto, concessões e suas adesões explícitas
- [Modelo de Segurança](/pt/docs/security-model): o registro de política e quem pode escrevê-lo
- [Configuração do Claude Code](/pt/docs/ai-agents-claude-code): modelo de integração
- [Envelope de saída JSON](/pt/docs/ai-agents-json-output): respostas legíveis por máquina
- [Armazenamento de configuração criptografado](/pt/docs/config-storage): aplicação criptográfica do lado do servidor
- [Segurança de conta](/pt/docs/account-security): postura de segurança voltada para o operador
