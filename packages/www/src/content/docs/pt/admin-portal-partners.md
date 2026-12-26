---
title: Administração de Parceiros
description: Como os administradores root gerem parceiros, candidaturas, negócios, propostas, certificados, exames e licenças de teste.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: pt
sourceHash: "71e49d883362ae99"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Administração de Parceiros

Estas páginas exclusivas de root, em **/account/admin**, gerem o programa de parceiros. O lado do parceiro está descrito em [Portal de Parceiros](/pt/docs/partner-portal).

## Parceiros e candidaturas

| Página | Caminho | Utilização |
|---|---|---|
| Parceiros | `/account/admin/partners` | Lista dos parceiros ativos com empresa, nível e data de adesão. Filtre por nível e estado |
| Detalhe do parceiro | `/account/admin/partners/:id` | **Update tier**, suspender e reativar, aprovar a entrada no diretório público, substituir os limites das licenças de teste, lista de verificação de conformidade, membros, certificados e negócios |
| Candidaturas | `/account/admin/partner-applications` | Fila de pedidos de adesão. **Review** mostra os detalhes. **Approve** cria a organização do parceiro e envia por e-mail uma ligação de início de sessão. **Reject** exige um motivo que o candidato vê |

O nível efetivo recua para Registered quando um parceiro Silver ou superior não tem dois certificados válidos.

Um parceiro atinge um nível superior com as encomendas pagas dos últimos 12 meses e com certificados válidos. A lista e a página do parceiro mostram quem atingiu um nível e quem está abaixo do montante do seu. Decide uma pessoa. Um nível acima do atingido precisa de um motivo, e um nível inferior só começa depois do aviso prévio do acordo de revendedor. O parceiro recebe um e-mail e mantém o nível se voltar a atingir o montante antes desse dia.

## Negócios e propostas

| Página | Caminho | Utilização |
|---|---|---|
| Negócios | `/account/admin/partner-deals` | Fila de negócios registados. Um domínio registado por mais do que um parceiro é sinalizado como conflito. **Approve** inicia a janela de proteção de 90 dias. **Reject** exige um motivo. Uma proposta emitida mostra o estado da concessão com **Grant manually** quando necessário. A aprovação é recusada enquanto outro registo reservar o cliente. |
| Propostas | `/account/admin/partner-quotes` | Propostas emitidas entre parceiros, com validade e estado. O preço para o cliente e a margem do parceiro nunca são mostrados. O cliente só aparece com um negócio registado. Filtre por parceiro e por a licença ter sido concedida ou não |
| Detalhe da proposta | `/account/admin/partner-quotes/:id` | O que o parceiro encomenda e o que paga à Rediacc, negócio associado e cliente. Sem um negócio registado, o nome do cliente só abre depois de indicado um motivo, que fica registado |

Na página de detalhe da proposta, **Record payment and grant license** atualiza a subscrição do cliente para a edição proposta depois de o pagamento ter chegado. A concessão não pode ser desfeita, e uma licença de teste ativa é substituída.

## Serviços incluídos

A página do orçamento, `/account/admin/partner-quotes/:id`, lista os serviços incluídos. A Rediacc presta-os ou acorda uma remuneração fixa com um parceiro certificado:

1. Responda ao pedido de um parceiro, ou escolha um parceiro e selecione **Perguntar a este parceiro**. A outra parte tem de aceitar.
2. Quando o cliente tiver confirmado a prestação por escrito, selecione **O cliente confirmou** e registe o dia e onde está a confirmação.
3. Quando a fatura do parceiro estiver paga no banco, selecione **Fatura paga** e registe o dia e a referência bancária. O portal não envia dinheiro.

**Retirar** termina o acordo quando um parceiro não presta o serviço. A Rediacc presta-o então ou pergunta a outro parceiro. Os pedidos, as faturas por pagar e as prestações em atraso aparecem no topo de `/account/admin/partner-quotes`.

## Certificação

| Página | Caminho | Utilização |
|---|---|---|
| Banco de perguntas | `/account/admin/question-bank` | Crie e edite perguntas de exame por percurso, tema e dificuldade, com opções, resposta correta e explicação. **Deactivate** retira uma pergunta dos novos exames e mantém as tentativas anteriores consultáveis |
| Certificados | `/account/admin/certificates` | Certificações de todos os parceiros, filtráveis por parceiro. **Revoke** retira um certificado de imediato |
| Versões do catálogo | `/account/admin/catalog-versions` | Catálogos do construtor de ofertas publicados. **View** mostra uma versão. Publique uma nova colando o respetivo JSON, que é validado antes de ser guardado |

## Supervisão das licenças de teste

A página em **/account/admin/evals** lista as licenças de teste emitidas pelos parceiros, com parceiro, cliente, plano e datas de emissão e de expiração. Filtre por estado e por licenças que expiram em sete dias. **Revoke** termina uma licença de teste, suspende a subscrição do cliente e liberta uma das vagas do parceiro para licenças de teste.

## Gestão do programa de parceiros

A página **/account/admin/partner-program** gere o programa de indicação e a função de agente comercial. Tem separadores para os casos de hoje, parceiros, agentes, dinheiro, definições, interruptores e acordos. Cada parte está desligada até o operador a ligar, e um separador indica o interruptor necessário.

## Lista de hoje

O separador **Today** lista os casos que aguardam uma pessoa. Cada decisão precisa de um motivo, que o parceiro pode ler quando a resposta é não. Um candidato recusado pode ser autorizado a candidatar-se de novo.

| Caso | Decisão |
|---|---|
| Quer aderir | Aprovar ou recusar uma empresa |
| Primeiro pagamento | Uma verificação de cada parceiro antes do primeiro pagamento |
| Candidato a agente | Convidar para a entrevista ou recusar |
| Respostas anuais do agente | Aceitar ou registar que não são aceites |
| Suspender um parceiro | Suspender ou manter ativo |
| Pagamento retido | Libertar ou manter retido |
| Pergunta sobre um extrato | O parceiro tem razão, ou o extrato está certo. O valor do extrato é pago a tempo em qualquer dos casos |
| Oposição a uma fatura | Registar quem tinha razão. O documento já não é uma fatura, o parceiro envia a sua e o valor é pago na mesma |
| IVA por esclarecer ou número de pequena empresa da UE | Esclarecer o dado em falta ou verificar o número |
| Saldo abaixo de zero | Pedir o dinheiro ao parceiro ou descontá-lo em comissões posteriores |
| Recompensa por uma recomendação | Atribuí-la ou não, quando as duas contas se registaram a partir do mesmo endereço de internet |
| Um agente comunica um cliente | Contar ou não o cliente para o agente. Se outro parceiro tiver o cliente, perguntar primeiro a ambos e escolher a parte |
| Uma pausa termina em breve | Terminar a pausa ou deixá-la continuar por agora |
| Conflito de interesses | Falar com o parceiro e depois permitir a comissão ou reter o dinheiro |
| Vive sobretudo da Rediacc | Registar se o acordo ainda é adequado. O parceiro não perde nenhuma comissão |
| Pagamento ou reembolso do cliente de um parceiro | Registar se algo está errado. Nada mais acontece por si só |
| Obrigação de um país | Registá-la como feita ou por resolver. Nenhum pagamento espera por ela |
| Mudança ou factos alterados | Aceitar os novos países e respostas ou manter os anteriores. Nada termina por si só |
| De quem é a conta bancária? | Permitir pagamentos para a conta ou pedir outra. Antes da decisão não vai dinheiro para ela |

## Parceiros do programa e agentes

O separador **Partners** lista os parceiros com função, estado, versão do acordo, apresentações e comissões ainda por pagar, e mostra o limite de parceiros ativos. Cada linha oferece **Suspend**, **End the suspension**, **End the agreement** e **A customer forgot the code**. A ligação de um parceiro suspenso não conta novos clientes, e o dinheiro já ganho continua a ser pago. Ao levantar uma suspensão é possível creditar os registos feitos durante a pausa. Um acordo termina após o prazo de aviso, também quando o aviso chegou por carta ou e-mail, ou de imediato por um motivo grave. Um código esquecido é creditado desde o dia do registo, por isso convém perguntar primeiro ao cliente quem o trouxe. Uma suspensão tem uma duração máxima, e um caso no separador **Today** pergunta antes de ela terminar.

O separador **Agents** mostra as candidaturas e respostas. Uma ficha mostra o que foi verificado: com 10 trabalhadores ou mais e nada em aberto, falta um clique; com 3 a 9, os pontos em aberto vêm primeiro. Decide sempre uma pessoa. **Invite** só envia o convite quando a reserva cobre o que possa ser devido no fim do contrato.

## Dinheiro e reserva

O separador **Money** regista pagamentos e não envia nenhum. Primeiro faz-se a transferência no banco, depois **Mark as paid** regista a data e a referência bancária. A conta bancária pode ser mostrada aí, e cada consulta fica registada. Uma conta alterada confirma-se com o parceiro por um telefone ou endereço já conhecidos. **Recorded by mistake** anula um registo apenas quando o dinheiro não saiu do banco, e já não depois de emitido um extrato posterior. **Correct an amount** e **Count a customer of another region for a partner** acrescentam uma linha ao próximo extrato do parceiro. O separador lista também as faturas pagas às quais falta um dado para a comissão, e as recompensas por convidar um amigo, que podem ser retiradas. A reserva para agentes mostra o retido, o necessário e o livre, e o lançamento é registado depois de o dinheiro ter sido movido. Com o ID de um cliente, o separador mostra também a sua ligação de indicação. Esta pode ser desativada após uma violação das condições e voltar a ser ativada. Um caso decidido pode ser marcado como em litígio e é então guardado até a marca ser retirada.

O valor em euros é o do extrato, à sua taxa do Banco Central Europeu. A taxa é lida todos os dias, e uma em falta pode ser introduzida à mão. **Hold** retém um pagamento, e o parceiro lê o motivo. O separador mostra também o dinheiro cuja devolução foi pedida a parceiros e as comissões a parceiros no estrangeiro para a declaração do IVA. Um reembolso a um cliente é registado na [página das faturas](/pt/docs/admin-portal#invoices), e a comissão ajusta-se sozinha.

Os pagamentos só vão para uma conta em nome do parceiro ou da sua empresa. Se o titular não for nenhum dos nomes que conhecemos, os pagamentos esperam até decidir o caso **De quem é a conta bancária?** no separador **Hoje**. Uma conta anterior para a qual já se pagou pode continuar a ser usada. A mesma conta em dois parceiros também abre um caso, e nenhum dos dois fica a saber do outro. O primeiro pagamento para uma conta nova espera até sete dias, no máximo até ao dia em que é devido, mas sempre pelo menos dois dias após a alteração, e exige uma chamada ao parceiro, registada no separador. Até lá, a conta nova não é mostrada.

## Definições do programa

O separador **Settings** carrega primeiro a versão 1 a partir das condições escritas. Os países cujas regras foram lidas estão abertos nela, cada um com as suas condições. Cada alteração posterior é uma versão nova que começa de imediato ou numa data futura, e o histórico conserva as anteriores. O que já foi ganho não muda. Um país abre depois de lidas as suas regras no texto oficial, com data, leitor, ligação e quem pode aderir. Um parceiro mantém as definições incluídas na versão do acordo que assinou. Novos valores ou prazos só chegam aos parceiros através de um novo acordo, e o separador **Agreements** avisa enquanto as definições e o texto publicado diferirem.

## Interruptores

Antes de ligar, mostra-se o que tem de estar pronto. Desligar tem efeito imediato e não elimina nada. A classificação também pode ser pausada aqui. Um histórico no mesmo separador mostra quem ligou ou desligou cada parte. Enquanto a classificação está ligada, o separador lista também os nomes que os parceiros aceitaram mostrar. **Take back** retira um nome de imediato, por exemplo um que pertence a outra empresa. O parceiro lê o motivo, aparece como "Parceiro" e pode escolher outro nome.

| Interruptor | O que abre |
|---|---|
| Joining | Candidaturas de parceiros de indicação |
| Signing | Assinaturas de acordos |
| Sales agents | Candidaturas, convites e contratos de agentes |
| Reseller agreement | O acordo que os revendedores leem e assinam no portal |
| Calculators | A calculadora de remuneração |
| Recording earnings | Comissões registadas quando os clientes pagam |
| Payouts | Extratos e pagamentos |
| Invite a friend | Indique e ganhe para clientes |
| Interviews | Entrevistas de agentes |
| Leaderboard | A comparação entre parceiros |
| Partner chat | O chat com IA para parceiros |

## Acordos

O separador **Agreements** acrescenta um texto como rascunho e publica-o depois de lido. Um texto publicado nunca muda, e uma nova versão pode exigir nova assinatura. Os acordos de indicação são assinados automaticamente pela Rediacc. Os de agente são assinados à mão depois do agente. Os ficheiros assinados podem ser descarregados, e é possível guardar uma cópia de um serviço de assinatura externo. Um rascunho inclui no seu anexo os valores e prazos de uma versão das definições. Cada versão tem um texto em inglês e outro em alemão com as mesmas secções numeradas, e o PDF assinado contém os dois. Vale o texto em inglês, e um parceiro pode invocar o alemão onde for melhor para si.

## Entrevistas de agentes

A página **/account/admin/partner-program/interviews** lista as entrevistas com candidato, data, falada ou escrita, e estado. A vista de detalhe mostra as respostas sob cada pergunta com citações, as perguntas sem resposta e a conversa completa. Uma IA apenas organiza as palavras e não atribui pontuação. Uma pessoa aprova ou recusa com um motivo que o candidato vê.

## Relacionado

- [Portal de Administração](/pt/docs/admin-portal)
- [Portal de Parceiros](/pt/docs/partner-portal)
