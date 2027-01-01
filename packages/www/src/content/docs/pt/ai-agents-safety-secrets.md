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
sourceHash: "3b6944cdcea76b02"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

As alterações sensíveis seguem a regra do `passwd(1)`: para mudar um segredo, é preciso provar que se conhece o valor atual. As pessoas e os agentes passam pela mesma barreira, sem atalho pelo teclado. Os segredos são também ocultados na leitura, para que um agente possa acompanhar um valor sem o ver.

## A pré-condição `--current`

1. Quem chama entrega o texto simples atual com `--current -`, através do stdin.
2. A CLI calcula o hash e compara-o com o digest do valor guardado.
3. Se coincidir, a alteração é escrita. Se não, é recusada e auditada.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

O `-` lê um valor do stdin, o que o mantém fora do histórico da shell e da lista de processos. Uma chamada lê um único valor, por isso retira-se primeiro o antigo, e depois `--current null` indica que não existe nenhum. Para um segredo por repositório, os dois comandos são `rdc repo secret unset <repo> --key <KEY> --current -` e `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Um agente que nunca teve o valor antigo não consegue passar a barreira. A barreira impede a rotação silenciosa, impede a procura de texto simples (a resposta com o digest não o contém) e apanha a definição de um valor de teste a partir de uma shell de produção.

Para rodar sem o valor antigo, uma pessoa num terminal interativo executa `rdc config field rotate --pointer <pointer> --new -`, ou passa `--rotate-secret` ao `rdc repo secret set`. Os agentes e os scripts sem terminal continuam a precisar do `--current`.

Para listar os campos que quem chama deve tratar como sensíveis, execute `rdc config field list --sensitive --output json`. Devolve cada modelo de ponteiro e o seu tipo (`secret`, `credential`, `pii` ou `identifier`).

### Sugestões da próxima ação

Uma pré-condição falhada devolve um objeto `errors[].next` no envelope JSON. Um agente transmite o `next.options[].run` à pessoa tal como está, em vez de inventar um comando. A opção de rotação é para a pessoa executar e é recusada ao agente. A estrutura dos campos está em [Saída JSON](/pt/docs/ai-agents-json-output#structured-next-action-hints).

## Redação

As leituras como `config show`, `config field get` e `config edit --dump --redacted` devolvem marcadores nos campos secretos:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

O sufixo de 8 carateres é um digest curto. Distingue dois valores e não pode ser invertido. O `--reveal` só funciona para uma pessoa num terminal interativo. Os agentes são recusados, e cada concessão ou recusa é auditada.

O [chat do portal web](/pt/docs/ai-console) também oculta segredos na saída das ferramentas antes que o modelo a leia. O redator conhece os valores exatos dos segredos que a conversa abriu (campos de configuração do tipo `secret` ou `credential`, e segredos de repositório registados), expandidos nas suas grafias mais comuns, e também oculta valores que correspondem a padrões de segredo conhecidos, como pares chave-valor, flags de linha de comando e credenciais dentro de URLs. O modelo lê um marcador no lugar de cada valor.

Uma segunda verificação examina todo o prompt de saída em busca de valores conhecidos. Um valor que escapou à primeira ocultação é substituído nesse ponto, e o evento é contabilizado como `secret_redacted_late`.

Quem lê o chat continua a ver a saída real. Cada valor oculto é apresentado como um chip com o texto "Oculto da IA: " seguido do rótulo do segredo. Ao clicar no chip, o valor aparece nesse lugar. O valor vem da cópia da saída que a página já possui, e não é feito nenhum pedido para o obter.

O próprio chat declara o limite: os segredos conhecidos são ocultados da IA, e isso não é uma promessa de que todos os segredos o sejam. Um segredo para o qual o redator não tem valor nem padrão chega ao modelo como texto simples, por isso convém manter as credenciais fora de ficheiros e da saída de comandos sempre que possível ([segredos por repositório](/pt/docs/repositories-secrets)). Os segredos com menos de seis caracteres nem sempre são ocultados.

## O que o Rediacc não isola

Um fork começa como uma cópia exata do repositório original. O código, os dados e os ficheiros `.env` são idênticos no fork. Uma credencial de longa duração de um serviço de terceiros (uma chave de pagamentos, uma chave de acesso à nuvem) dentro do repositório é, por isso, legível por um agente que trabalhe no fork, e o serviço de terceiros não distingue o fork da produção.

| Fronteira | Responsável |
|---|---|
| Dados do repositório, âmbito de acesso, salvaguardas dos agentes, registo de auditoria, injeção de segredos no momento da implementação | Rediacc |
| Código da aplicação que usa segredos, e credenciais embutidas numa imagem | Programador do repositório |

A mitigação incorporada são os [segredos por repositório](/pt/docs/repositories-secrets). Vivem separados do disco do repositório e não são copiados para um fork, pelo que um fork arranca com um mapa de segredos vazio. A mesma barreira `--current` protege-os. Um ficheiro compose de um repositório não pode referenciar os segredos de outro repositório.

Duas práticas fecham as lacunas restantes:

1. Mantenha as credenciais de produção fora dos ficheiros do próprio repositório. Um `.env` incluído na imagem, ou uma credencial escrita num volume durante o `up()`, é copiado para cada fork. Passe as existentes para segredos por repositório.
2. Restrinja o tráfego de saída da rede de um fork sempre que a aplicação o permita. Um novo fork recebe a política `registry`: o próprio fork não alcança nada no exterior, e apenas o seu daemon Docker descarrega imagens. O próprio fork continua a poder resolver nomes através dos servidores de nomes da sua máquina, e `none` acaba também com isso. `rdc repo policy set <fork> --egress` restringe-a a `none` ou alarga-a a uma lista de anfitriões ([Saída de rede dos forks](/pt/docs/repositories-limits#fork-egress)).

## Relacionado

- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
- [Registo de auditoria](/pt/docs/ai-agents-safety-audit)
- [Armazenamento de configuração encriptado](/pt/docs/config-storage)
