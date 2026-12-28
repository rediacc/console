---
title: "Subscrição e Licenciamento"
description: "Como os planos, as máquinas e as licenças de repositório se encaixam, e como verificar e atualizar o licenciamento a partir da CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: pt
sourceHash: "bbce4734116655b2"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Subscrição e Licenciamento

O licenciamento decide quantas máquinas uma subscrição abrange e se um repositório pode ser criado, redimensionado ou ter backup. Três partes cooperam. O servidor de conta assina as licenças e acompanha a utilização. O `rdc` na estação de trabalho pede licenças e instala-as nas máquinas por SSH. O agente Rediacc em cada máquina valida localmente a licença instalada, sem chamar o servidor de conta.

## Dois tipos de limite

- **As licenças** cobrem máquinas: cada licença cobre até 5 máquinas ao mesmo tempo. Uma máquina que acrescenta é gratuita nos primeiros 7 dias. Consulte [Máquinas e clusters](/pt/docs/subscription-licensing-slots).
- **As licenças de repositório** são ficheiros assinados que autorizam um repositório numa máquina. Trazem os limites do plano e uma expiração. Consulte [O que cada operação precisa](/pt/docs/subscription-licensing-operations).

Os limites dos planos vêm de uma única tabela no pacote partilhado, e um teste garante que as células de licenças e de equipas da [página de preços](/pt/pricing) coincidem com essa mesma tabela. O Enterprise é vendido por um parceiro certificado no país do cliente, ou diretamente pela Rediacc.

| Plano | Licenças | Máquinas | Tamanho do repositório (GB) | Configurações por mês | Utilizadores | Repositórios | CPUs por máquina |
|---|---|---|---|---|---|---|---|
| Licença gratuita | 1 | Qualquer número | 3 | 0 | 1 | 1 | 16 |
| Gratuito | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 a {{limit:PROFESSIONAL.floatingMax}} | 5 por licença | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} por licença | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 a {{limit:BUSINESS.floatingMax}} | 5 por licença | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} por licença | Sem limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ou mais | 5 por licença | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} por licença | Sem limite | Sem limite | Sem limite |

O tamanho do repositório e as configurações por mês do Enterprise são valores predefinidos que um orçamento Enterprise pode aumentar.

## Como um comando de repositório é licenciado

1. Inicie sessão com `rdc auth login`.
2. Execute um comando de repositório, como `rdc repo create` ou `rdc repo up`.
3. Se a licença necessária estiver em falta ou expirada, o `rdc` pede uma nova ao servidor de conta.
4. O `rdc` escreve a licença assinada na máquina, que a valida localmente antes de a operação continuar.

Uma primeira operação licenciada que não encontre licença inicia uma passagem de autorização num terminal interativo: a CLI imprime um URL, tenta abrir o navegador e tenta de novo uma vez depois da aprovação. Os ambientes não interativos nunca esperam por um navegador. Precisam antes de um token com âmbito:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Definir `REDIACC_TOKEN` e `REDIACC_ACCOUNT_SERVER` no ambiente também funciona. Dê ao token o âmbito das operações de que a automação precisa. Consulte [A CLI e o agente do servidor](/pt/docs/cli-and-server-agent) para a divisão entre estação de trabalho e servidor.

<a id="license-check"></a>

## O que a verificação da licença envia

O `rdc` pede uma licença ao servidor de conta quando uma aplicação é criada, copiada, movida ou restaurada. A máquina renova-a por si, aproximadamente a cada 30 dias, ou aproximadamente a cada 4 dias para uma cópia. A licença sem conta é renovada a cada 48 horas. As aplicações em execução nunca precisam deste contacto.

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
| Apenas para uma Free License, a aceitação dos Termos e a declaração sobre os países fechados | Prova | A aceitação 3 anos, a declaração 5 anos a contar do fim do ano em que foi feita |

O endereço IP não é guardado com uma licença. Para uma Free License, é conservado durante 72 horas um hash dele calculado com uma chave. O país do endereço decide se ali é possível uma nova licença. Conservamos esse país durante o mesmo tempo que a declaração. Consulte [Países fechados](/pt/docs/installation#closed-countries).

Um pedido de licença não contém os nomes de máquinas e aplicações nem o conteúdo dos ficheiros. Em separado, o `rdc` escreve o [registo de atividade](/pt/docs/account-security-activity) da sua organização: os nomes da máquina e da aplicação, o comando, o seu resultado e um texto de erro, conservados durante três meses. Com [o seu próprio servidor de conta](/pt/docs/on-premise), as máquinas só falam com esse servidor.

## Como os planos pagos começam, se renovam e terminam

Os planos pagos começam de imediato e são faturados. O pagamento vence no prazo de 14 dias, e uma conta cuja fatura continue por pagar cerca de 7 dias depois volta ao plano que já estava pago ou, na sua falta, a um plano gratuito. A primeira licença de uma empresa que encomenda um ano no portal de conta e nunca nos pagou uma fatura começa com uma data de fim antecipada, indicada na página de encomenda. O pagamento dá-lhe o período completo desde o primeiro dia. Não existe um teste dos planos pagos. Um parceiro certificado da Rediacc pode emitir uma licença de teste a um cliente que pondera seriamente o Enterprise: até 30 dias em até 10 máquinas, uma única vez por cliente.

Um plano mensal renova-se por fatura. A fatura do mês seguinte chega 14 dias antes do fim do mês pago e vence no último dia desse mês. Os proprietários e administradores recebem lembretes por e-mail. A partir do vencimento, o portal também lhes mostra o que está por pagar, os dados bancários e o dia em que o plano mudaria.

O plano anual de uma empresa também se renova por fatura. Um e-mail enviado 60 dias antes indica o preço do ano seguinte. A fatura chega 30 dias antes do fim do ano pago e vence no último dia desse ano. O plano anual de um particular termina ao fim do seu ano: chega um e-mail cerca de um mês antes e, a partir daí, o mesmo plano pode ser encomendado de novo sem perder dias pagos.

Quando os Termos de Serviço mudam, um plano pago continua na versão aceite até ao fim do período pago. O período seguinte é faturado depois de um proprietário ou administrador aceitar a nova versão.

O plano Gratuito (uma conta registada sem custo) é onde começa cada conta nova e é o piso permanente. Uma conta volta a ele quando uma subscrição paga termina, por cancelamento ou por uma fatura por pagar. Os repositórios em execução continuam a funcionar depois de uma subscrição terminar. Consulte [O que cada operação precisa](/pt/docs/subscription-licensing-operations) para saber o que pára e quando.

Os canais Edge e Stable têm a mesma conta, os mesmos planos e os mesmos limites. Consulte [Canais de Lançamento](/pt/docs/release-channels).

## Encomendas, preços e IVA

A página da encomenda pergunta quem encomenda: uma empresa, um organismo público ou outra organização, ou um particular. Acima do botão de encomenda, mostra o plano, o número de licenças, o período de faturação, o preço, o IVA e quando o plano se renova ou termina. O país de faturação decide a moeda: euros na União Europeia, Islândia, Listenstaine, Noruega, Suíça, Reino Unido, Andorra, Mónaco, São Marinho e Vaticano, dólares dos Estados Unidos no resto do mundo. Quando um país tem mais do que uma moeda, a página da encomenda e o menu **Localização e idioma** permitem escolher. O preço vem então da lista dessa moeda e o IVA do país de faturação. Um período pago mantém a sua moeda. As faturas pagam-se por transferência bancária.

| Quem encomenda | Preço mostrado | IVA na fatura |
|---|---|---|
| Empresa noutro país da UE, número de IVA confirmado | Sem IVA | Nenhum, a própria empresa declara-o (autoliquidação) |
| Empresa fora da UE | Sem IVA | Nenhum, salvo se a lei do país ou estado exigir aí um imposto; mostrado antes da encomenda |
| Qualquer outra empresa | Sem IVA | Acrescentado e mostrado antes da encomenda |
| Particular na UE | Preço total com IVA | Incluído e indicado na fatura |
| Particular fora da UE | Preço total | O imposto desse país, quando devido, indicado na fatura |

Os clientes particulares podem encomendar o Professional e o Business, por mês ou por ano. A página [Onde a Rediacc está disponível](/pt/availability) mostra, para cada país, o que as empresas e os particulares podem encomendar e porque é que algo ainda não é possível. O Enterprise, os orçamentos, os créditos de IA, as Políticas de Manutenção e os serviços pagos são apenas para empresas e outras organizações. A [página de preços](/pt/pricing) mostra o preço total para cada país da UE em **Particular (com IVA)**. Os preços para empresas nessa página são sem IVA.

Mais licenças, ou a passagem do Professional para o Business, têm efeito imediato. Só é faturada a diferença pelos dias que restam do período pago, e o fim do período mantém-se. Se essa fatura ficar por pagar, só a alteração é desfeita e o plano pago continua. A passagem da faturação mensal para a anual abre um novo período, e os dias não utilizados do mês pago são deduzidos da nova fatura. Reduzir licenças é possível a partir do período seguinte, através do suporte.

## Cancelar e livre resolução

Um plano pago pode ser cancelado a qualquer momento. Mantém-se até ao fim do período já pago e não é emitida mais nenhuma fatura. Há três formas:

1. O proprietário cancela na página da subscrição do portal (**/account/subscription**). Até ao último dia, o cancelamento pode ser anulado aí.
2. A página [Cancelar contratos aqui](/pt/cancel-contract) funciona sem iniciar sessão. Todas as páginas do site têm uma ligação para ela no fundo.
3. Um e-mail para [contact@rediacc.com](mailto:contact@rediacc.com).

O portal e a página confirmam de imediato a receção por e-mail, com data e hora. Depois de uma declaração na página, o proprietário da conta recebe também um e-mail com um botão que a executa. Sem o botão, uma pessoa trata disso, e a declaração conta desde o momento em que chegou.

Um particular pode também exercer o direito de livre resolução de uma encomenda no prazo de 14 dias, sem motivo, no portal ou na página [Livre resolução do contrato](/pt/withdraw-contract). O dinheiro pago é devolvido por transferência bancária no prazo de 14 dias. Os dias de utilização só são cobrados se o cliente tiver pedido, na encomenda, para começar antes do fim desses 14 dias. A conta fica então com o plano que tinha antes da encomenda. Após uma livre resolução, o plano seguinte da mesma pessoa começa quando o pagamento tiver chegado.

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

## Licenças de teste

O separador Test licenses das definições da conta (**/account/eval-licenses**) lista as licenças de teste emitidas à organização, normalmente por um parceiro do Rediacc que conduz uma prova de conceito. Cada linha mostra a edição, a data de emissão, a expiração com os dias restantes e o estado. **Transferir** guarda o ficheiro de licença de uma licença de teste ativa e fica desativado depois da expiração. A expiração é uma paragem definitiva. Os alertas por e-mail seguem a preferência de expiração de licenças de teste em [Avisos do Portal e Notificações por E-mail](/pt/docs/portal-notifications).

## Indique e ganhe

Quando o programa está aberto, os clientes empresariais encontram **/account/refer** no portal. Contém uma ligação pessoal e um texto curto para partilhar. A página indica a recompensa, que é dinheiro abatido numa fatura ou mais repositórios, e a pessoa indicada também pode receber uma. As regras dizem quando chega e se há limite. Não há recompensa por contas ou empresa próprias, nem por alguém apresentado por um parceiro da Rediacc. Uma pessoa pode verificar primeiro um novo convidado.

O dinheiro abatido numa fatura funciona de duas formas. Para a pessoa indicada é um desconto e reduz o preço antes do IVA. Para o cliente que partilhou a ligação é uma recompensa: o IVA é calculado sobre o preço total e a recompensa é subtraída ao total. A fatura mostra-a abaixo do total. A recompensa é um montante em dólares americanos. Uma fatura em euros mostra o mesmo valor em euros, à taxa da lista de preços em euros. Se a fatura for menor, o resto perde-se.

Um cliente que soube da Rediacc por um parceiro pode introduzir o código do parceiro na página da subscrição. O prazo aí indicado conta desde o primeiro registo da empresa, não de cada conta. Não é um código de desconto.

## Relacionado

- [Máquinas e clusters](/pt/docs/subscription-licensing-slots)
- [O que cada operação precisa](/pt/docs/subscription-licensing-operations)
- [Renovação de licenças nas máquinas](/pt/docs/subscription-licensing-renewal)
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Instalação On-Premise](/pt/docs/on-premise)
