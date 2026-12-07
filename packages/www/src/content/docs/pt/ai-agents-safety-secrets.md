---
title: Segredos, Redação e Forks para Agentes de IA
description: Como a pré-condição --current, os marcadores de redação e os segredos por repositório impedem um agente de IA de ler ou substituir credenciais, e o que um fork continua a herdar.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: pt
sourceHash: "82a6cbde3627f10a"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

As alterações sensíveis seguem a regra do `passwd(1)`: para mudar um segredo, é preciso provar que se conhece o valor atual. As pessoas e os agentes passam pela mesma barreira, sem atalho pelo teclado. Os segredos são também ocultados na leitura, para que um agente possa acompanhar um valor sem o ver.

## A pré-condição `--current`

1. Quem chama fornece o texto simples atual com `--current "$OLD"`.
2. A CLI calcula o hash e compara-o com o digest do valor guardado.
3. Se coincidir, a alteração é escrita. Se não, é recusada e auditada.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current "$OLD_CF_TOKEN" --new -
```

O `--new -` lê o novo valor do stdin, o que o mantém fora do histórico da shell e da lista de processos. Neste exemplo, o valor antigo continua na linha de comandos e na lista de processos. O `--current -` lê-o, em vez disso, do stdin, mas só um dos dois pode usar o stdin numa mesma chamada, por isso o valor novo ocupa esse lugar, já que o antigo deixa de valer assim que a alteração é aplicada. A mesma forma `-` funciona para `--value` no `rdc repo secret set`.

Um agente que nunca teve o valor antigo não consegue passar a barreira. A barreira impede a rotação silenciosa, impede a procura de texto simples (a resposta com o digest não o contém) e apanha a definição de um valor de teste a partir de uma shell de produção.

Para rodar sem o valor antigo, uma pessoa num terminal interativo executa `rdc config field rotate --pointer <pointer> --new <value>`, ou passa `--rotate-secret` ao `rdc repo secret set`. Os agentes e os scripts sem terminal continuam a precisar do `--current`.

Para listar os campos que quem chama deve tratar como sensíveis, execute `rdc config field list --sensitive --output json`. Devolve cada modelo de ponteiro e o seu tipo (`secret`, `credential`, `pii` ou `identifier`).

### Sugestões da próxima ação

Uma pré-condição falhada devolve um objeto `errors[].next` no envelope JSON. Um agente transmite o `next.options[].run` à pessoa tal como está, em vez de inventar um comando. A opção de rotação é para a pessoa executar e é recusada ao agente. A estrutura dos campos está em [Saída JSON](/pt/docs/ai-agents-json-output#structured-next-action-hints).

## Redação

As leituras como `config show`, `config field get` e `config edit --dump --redacted` devolvem marcadores nos campos secretos:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

O sufixo de 8 carateres é um digest curto. Distingue dois valores e não pode ser invertido. O `--reveal` só funciona para uma pessoa num terminal interativo. Os agentes são recusados, e cada concessão ou recusa é auditada.

## O que o Rediacc não isola

Um fork é um clone copy-on-write do disco do original. O código, os dados e os ficheiros `.env` são idênticos no fork. Uma credencial de longa duração de um serviço de terceiros (uma chave de pagamentos, uma chave de acesso à nuvem) dentro do repositório é, por isso, legível por um agente que trabalhe no fork, e o serviço de terceiros não distingue o fork da produção.

| Fronteira | Responsável |
|---|---|
| Dados do repositório, âmbito de acesso, salvaguardas dos agentes, registo de auditoria, injeção de segredos no momento da implementação | Rediacc |
| Código da aplicação que usa segredos, e credenciais embutidas numa imagem | Programador do repositório |

A mitigação incorporada são os [segredos por repositório](/pt/docs/repositories-secrets). Vivem separados do disco do repositório e não são copiados para um fork, pelo que um fork arranca com um mapa de segredos vazio. A mesma barreira `--current` protege-os. Um ficheiro compose de um repositório não pode referenciar os segredos de outro repositório.

Duas práticas fecham as lacunas restantes:

1. Mantenha as credenciais de produção fora dos ficheiros do próprio repositório. Um `.env` incluído na imagem, ou uma credencial escrita num volume durante o `up()`, é copiado para cada fork. Passe as existentes para segredos por repositório.
2. Restrinja o tráfego de saída da rede de um fork sempre que a aplicação o permita. Um novo fork recebe a política `registry`, e `rdc repo policy set <fork> --egress` restringe-a a `none` ou alarga-a a uma lista de anfitriões ([Saída de rede dos forks](/pt/docs/repositories-limits#fork-egress)).

## Relacionado

- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
- [Registo de auditoria](/pt/docs/ai-agents-safety-audit)
- [Armazenamento de configuração encriptado](/pt/docs/config-storage)
