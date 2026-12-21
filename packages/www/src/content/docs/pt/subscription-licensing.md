---
title: "Subscrição e Licenciamento"
description: "Como os planos, os slots de máquina e as licenças de repositório se encaixam, e como verificar e atualizar o licenciamento a partir da CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: pt
sourceHash: "723426e0d1bf8f34"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# Subscrição e Licenciamento

O licenciamento decide quantas máquinas uma subscrição abrange e se um repositório pode ser criado, redimensionado ou ter backup. Três partes cooperam. O servidor de contas assina as licenças e acompanha a utilização. O `rdc` na estação de trabalho pede licenças e instala-as nas máquinas por SSH. O agente Rediacc em cada máquina valida localmente a licença instalada, sem chamar o servidor de contas.

## Dois tipos de limite

- **As licenças flutuantes** contam as máquinas ativas em simultâneo. Uma máquina detém um slot enquanto cria, copia, move ou restaura um servidor, ou renova uma licença, e durante as 5 horas seguintes; uma atualização de licença que não altera nada não detém nenhum. A partir de 17 de janeiro de 2027, cada licença abrange até 5 máquinas diferentes num mês civil (UTC); num plano disponibilizado sem custos, o valor é de 3 por slot de máquina. Consulte [Slots de máquina e clusters](/pt/docs/subscription-licensing-slots).
- **As licenças de repositório** são ficheiros assinados que autorizam um repositório numa máquina. Trazem os limites do plano e uma expiração. Consulte [O que cada operação precisa](/pt/docs/subscription-licensing-operations).

Os limites dos planos vêm de uma única tabela no pacote partilhado, e um teste garante que as células de licenças flutuantes e de equipas da [página de preços](/pt/pricing) coincidem com essa mesma tabela. Cada licença flutuante ativa uma máquina de cada vez.

| Plano | Licenças flutuantes | Máquinas por licença | Tamanho do repositório (GB) | Configurações por mês | Utilizadores | Repositórios | CPUs por máquina | Preço mensal por licença (USD) |
|---|---|---|---|---|---|---|---|---|
| Licença gratuita | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Gratuito |
| Gratuito | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Gratuito |
| Professional | 1 a {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1 a {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sem limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ou mais | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sem limite | Sem limite | Sem limite | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

O tamanho do repositório e as configurações por mês do Enterprise são valores predefinidos que um orçamento Enterprise pode aumentar.

## Como um comando de repositório é licenciado

1. Inicie sessão com `rdc auth login`.
2. Execute um comando de repositório, como `rdc repo create` ou `rdc repo up`.
3. Se a licença necessária estiver em falta ou expirada, o `rdc` pede uma nova ao servidor de contas.
4. O `rdc` escreve a licença assinada na máquina, que a valida localmente antes de a operação continuar.

Uma primeira operação licenciada que não encontre licença inicia uma passagem de autorização num terminal interativo: a CLI imprime um URL, tenta abrir o navegador e tenta de novo uma vez depois da aprovação. Os ambientes não interativos nunca esperam por um navegador. Precisam antes de um token com âmbito:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Definir `REDIACC_TOKEN` e `REDIACC_ACCOUNT_SERVER` no ambiente também funciona. Dê ao token o âmbito das operações de que a automação precisa. Consulte [A CLI e o agente do servidor](/pt/docs/rdc-vs-renet) para a divisão entre estação de trabalho e servidor.

## Teste e o recurso ao plano Gratuito

As novas inscrições começam um teste gratuito de 14 dias no Professional ou no Business. Um cartão de crédito é recolhido na inscrição, e a primeira cobrança só acontece quando o teste termina, pelo que cancelar antes disso não custa nada. Está disponível um teste por cliente.

O plano Gratuito (uma conta registada sem custo) é o piso permanente e não é oferecida como escolha de inscrição. Uma conta fica nela quando uma subscrição termina: um teste cancelado, um plano pago cancelado ou um pagamento falhado. As contas criadas antes do modelo de teste mantêm o seu acesso ao plano Gratuito. Os repositórios em execução continuam a funcionar depois de uma subscrição terminar. Consulte [O que cada operação precisa](/pt/docs/subscription-licensing-operations) para saber o que pára e quando.

As contas no canal Edge funcionam no plano Gratuito com limites duplicados e não podem comprar planos pagos. Consulte [Canais de Lançamento](/pt/docs/release-channels).

## Verificar e atualizar licenças

Mostre o estado da subscrição, ou o estado de uma máquina:

```bash
rdc plan status
rdc plan status -m <machine>
```

Atualize a licença de um repositório numa máquina:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

A ref de `--repo` tem de se resolver na configuração local do `rdc`. Um repositório encontrado na máquina mas ausente da configuração é reportado como uma falha. Para os detalhes da licença instalada, incluindo o estado da renovação, execute `rdc machine status <machine> --licenses`.

## Licenças de avaliação

O separador Trials das definições da conta (**/account/eval-licenses**) lista as licenças de avaliação emitidas à organização, normalmente por um parceiro do Rediacc que conduz uma prova de conceito. Cada linha mostra a edição, a data de emissão, a expiração com os dias restantes e o estado. **Download** guarda o ficheiro de licença de uma avaliação ativa e fica desativado depois da expiração. A expiração é uma paragem definitiva. Os alertas por e-mail seguem a preferência de expiração de avaliações em [Avisos do Portal e Notificações por E-mail](/pt/docs/portal-notifications).

## Relacionado

- [Slots de máquina e clusters](/pt/docs/subscription-licensing-slots)
- [O que cada operação precisa](/pt/docs/subscription-licensing-operations)
- [Renovação de licenças nas máquinas](/pt/docs/subscription-licensing-renewal)
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Instalação On-Premise](/pt/docs/on-premise)
