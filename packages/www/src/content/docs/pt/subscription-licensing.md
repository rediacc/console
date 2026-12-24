---
title: "Subscrição e Licenciamento"
description: "Como os planos, as máquinas e as licenças de repositório se encaixam, e como verificar e atualizar o licenciamento a partir da CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: pt
sourceHash: "f6db5aca9d764765"
sourceCommit: "fbfd598a3b52a1d50ac4f84ee4ff5f6b23a50839"
---

# Subscrição e Licenciamento

O licenciamento decide quantas máquinas uma subscrição abrange e se um repositório pode ser criado, redimensionado ou ter backup. Três partes cooperam. O servidor de contas assina as licenças e acompanha a utilização. O `rdc` na estação de trabalho pede licenças e instala-as nas máquinas por SSH. O agente Rediacc em cada máquina valida localmente a licença instalada, sem chamar o servidor de contas.

## Dois tipos de limite

- **As licenças** cobrem máquinas: até 5 ao mesmo tempo cada uma. Uma máquina que acrescenta é gratuita nos primeiros 7 dias. Consulte [Máquinas e clusters](/pt/docs/subscription-licensing-slots).
- **As licenças de repositório** são ficheiros assinados que autorizam um repositório numa máquina. Trazem os limites do plano e uma expiração. Consulte [O que cada operação precisa](/pt/docs/subscription-licensing-operations).

Os limites dos planos vêm de uma única tabela no pacote partilhado, e um teste garante que as células de licenças flutuantes e de equipas da [página de preços](/pt/pricing) coincidem com essa mesma tabela.

| Plano | Licenças flutuantes | Máquinas | Tamanho do repositório (GB) | Configurações por mês | Utilizadores | Repositórios | CPUs por máquina |
|---|---|---|---|---|---|---|---|
| Licença gratuita | 1 | Qualquer número | 3 | 0 | 1 | 1 | 16 |
| Gratuito | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 a {{limit:PROFESSIONAL.floatingMax}} | 5 por licença | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 a {{limit:BUSINESS.floatingMax}} | 5 por licença | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sem limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ou mais | 5 por licença | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sem limite | Sem limite | Sem limite |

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

<a id="license-check"></a>

## O que a verificação da licença envia

O `rdc` pede uma licença ao servidor de contas quando uma aplicação é criada, copiada, movida ou restaurada. A máquina renova-a por si, aproximadamente a cada 30 dias, ou aproximadamente a cada 4 dias para uma cópia. As aplicações em execução nunca precisam deste contacto.

| Enviado | Finalidade | Conservado |
|---|---|---|
| Um código da máquina: um hash do ID de hardware, do ID do sistema e dos endereços das placas de rede | Associar a licença à máquina e contar máquinas | 13 meses após a última utilização |
| O número de CPUs | Verificar o tamanho de máquina do plano | 400 dias |
| Os IDs da aplicação e do seu original, se é um original ou uma cópia, e o tamanho pedido | Emitir a licença certa | No histórico de licenças, 13 meses após a última licença da aplicação, ou enquanto existir o histórico se não houver organização registada para a aplicação. O resto 400 dias |
| O ID da aplicação, guardado com a organização a que pertence | Restaurar a qualquer momento os dados próprios do cliente e proteger contra abusos | Enquanto a conta existir; depois, uma soma de verificação do ID sem a conta durante 24 meses. Com uma Free License, o ID não tem data de fim: uma licença dessas por aplicação |
| O ID do armazenamento | Associar-lhe a licença | 400 dias |
| Em aplicações que não são um único disco encriptado, como o Kubernetes: o tipo, o tamanho, a hora de alteração e os direitos de acesso do armazenamento. Nas restantes, o ID do disco encriptado | Detetar uma licença usada noutro local | Não conservado |
| A conta com sessão iniciada | Saber quem a pediu | 400 dias |
| Se o trabalho é novo ou um restauro, e de que aplicação | Um restauro nunca espera | Não conservado |
| Se o `rdc` está a ser executado para um agente de IA | A máquina fica registada como sendo do agente | Enquanto existir a máquina |
| Numa renovação, a licença atual ou as suas datas | Comprovar a renovação e ignorar o que ainda não está na altura | Não conservado |
| A versão do `rdc` | Recusar versões demasiado antigas | Não conservado. Com uma Free License, 3 anos juntamente com a aceitação |
| Apenas para uma Free License, a aceitação dos Termos | Prova | 3 anos |

O endereço IP não é guardado com uma licença. Para uma Free License, é conservado durante 72 horas um hash dele calculado com uma chave.

Um pedido de licença não contém os nomes de máquinas e aplicações nem o conteúdo dos ficheiros. Em separado, o `rdc` escreve o [registo de atividade](/pt/docs/account-security-activity) da sua organização: os nomes da máquina e da aplicação, o comando, o seu resultado e um texto de erro, conservados durante três meses. Com [o seu próprio servidor de contas](/pt/docs/on-premise), as máquinas só falam com esse servidor.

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

- [Máquinas e clusters](/pt/docs/subscription-licensing-slots)
- [O que cada operação precisa](/pt/docs/subscription-licensing-operations)
- [Renovação de licenças nas máquinas](/pt/docs/subscription-licensing-renewal)
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Instalação On-Premise](/pt/docs/on-premise)
