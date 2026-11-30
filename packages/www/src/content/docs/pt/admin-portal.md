---
title: Portal de Administração
description: Para que serve cada página do portal de administração do Rediacc, do painel e das subscrições aos parceiros, cotações e banco de perguntas.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: pt
sourceHash: "bc5fd4d3fe00da96"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portal de Administração

O portal de administração é a parte do portal web reservada ao root, em **/account/admin**. Destina-se ao operador de um servidor de contas: o próprio Rediacc no serviço alojado, ou o root de uma implementação on-premise, que serve as mesmas páginas. Os clientes e os parceiros nunca o veem.

Cada secção abaixo corresponde a uma página, com a sua finalidade e as ações principais. Os certificados de delegação, os certificados on-premise, os incidentes de segurança, a administração do armazenamento de configuração e a política de versões têm documentação própria: consulte [Cadeia de Licenças](/pt/docs/license-chain), [On-Premise](/pt/docs/on-premise), [Resposta a Incidentes de Segurança](/pt/docs/security-incident-response), [Armazenamento de Configuração](/pt/docs/config-storage) e [Canais de Lançamento](/pt/docs/release-channels).

## Painel de Administração

O painel em **/account/admin** apresenta o estado da instalação num relance: total de clientes, subscrições e máquinas, parceiros de design, subscrições por plano e por estado, e as ativações de máquinas mais recentes. É a primeira paragem para verificar se o serviço está saudável.

## Atividade

A página de atividade em **/account/admin/activity** é o registo de eventos de toda a instalação. Os filtros restringem-no por categoria, tipo, ID de cliente e ID de subscrição. Cada linha mostra o cliente, a subscrição, o autor e a origem, e **Ver detalhes** abre o evento completo. Serve para saber quem fez o quê e quando.

## Subscrições

A página de subscrições em **/account/admin/subscriptions** lista todas as subscrições com o respetivo cliente, organização, plano, estado, número de máquinas e expiração. Pesquise por e-mail ou ID e filtre por plano e estado. **Ver** abre uma subscrição, **Criar nova** inicia uma subscrição manual, e uma subscrição pode ser eliminada a partir da lista.

## Criar Subscrição

O formulário em **/account/admin/subscriptions/new** emite uma subscrição à mão, para negócios fechados fora do checkout de autosserviço. Pede o e-mail ou ID do cliente, um tipo (subscrição, avaliação ou perpétua), o máximo de ativações e uma expiração opcional.

## Detalhe da Subscrição

A página em **/account/admin/subscriptions/:id** mostra uma subscrição: informação do plano, funcionalidades e limites de recursos, os contadores mensais de emissão de licenças de repositório e as máquinas ativadas com o seu último registo. **Editar** altera os limites e **Eliminar** remove a subscrição.

## Detalhe do Cliente

A página em **/account/admin/customers/:id** mostra os dados de registo, a função e as subscrições de um cliente. Abrange também duas ações de suporte. **Desbloquear conta** levanta um bloqueio de início de sessão, e a definição de auditoria da consola torna visível o histórico de auditoria de um cliente a partir de uma data escolhida, independentemente do plano.

## Créditos de IA

A página em **/account/admin/ai-credits** controla o serviço de IA do Rediacc. O interruptor global pausa ou retoma a IA para todas as organizações. Por organização, a página mostra o saldo, **Bloquear IA** e **Desbloquear IA** controlam o acesso, e **Atribuir créditos** acrescenta um lote com um montante, uma referência de pagamento e uma expiração em meses. Um lote pode ser reembolsado.

## Faturas

A página em **/account/admin/invoices** arquiva as faturas de todos os clientes. Os totais mostram o número de faturas, as faturas pagas e a receita. Pesquise por número de fatura, filtre por estado (paga, em aberto, anulada ou incobrável) e **Regenerar PDF** reconstrói o documento de uma fatura.

## Resumo de Contactos

A página em **/account/admin/contact** conta os envios do formulário de contacto: o total, os últimos sete dias e uma divisão por assunto. É o resumo que antecede a lista de envios.

## Mensagens de Contacto

A página em **/account/admin/contact/submissions** lista cada mensagem do formulário de contacto do site, com nome, assunto, origem e idioma. Os filtros abrangem o estado (nova, lida, respondida, arquivada) e o assunto, e uma mensagem pode ser marcada com o seu estado ou eliminada.

## Resumo de Feedback

A página em **/account/admin/feedback** resume os relatórios enviados pelo comando `rdc feedback`: o número de impressões digitais distintas e o total de ocorrências, com uma ligação para os relatórios.

## Relatórios de Feedback

A página em **/account/admin/feedback/reports** lista os relatórios agrupados por impressão digital, com o comando, o erro, as ocorrências, os autores, as organizações, as versões e a primeira e a última vez visto. O estado de um grupo altera-se aqui, e um grupo corrigido regista a versão que o corrigiu.

## Newsletter

A página em **/account/admin/newsletter** mostra o crescimento da newsletter: subscritores por origem, a taxa de conversão e as transferências de materiais de captação.

## Subscritores da Newsletter

A página em **/account/admin/newsletter/subscribers** lista os subscritores com origem, idioma e estado (pendente, confirmado ou subscrição cancelada). Filtre por estado ou origem e elimine um subscritor.

## Materiais de Captação

A página em **/account/admin/newsletter/lead-magnets** lista as transferências dos recursos com acesso restrito do site, com o material e a data.

## Tokens de API Root

A página em **/account/admin/root-tokens** emite tokens com âmbito root que permitem a um agente atuar como root a partir de um único IP associado, por trás de uma sessão TOTP. Um token tem um nome e uma expiração em dias. O segredo é mostrado uma só vez na criação, e um limite de tokens ativos obriga a revogar um antes de emitir outro. A tabela mostra o IP associado, a última utilização e a expiração, e **Revogar** termina um token.

## Parceiros

A página em **/account/admin/partners** é a lista de parceiros ativos com empresa, nível e data de adesão, filtrável por nível e estado. Abrir uma linha leva ao detalhe do parceiro.

## Detalhe do Parceiro

A página em **/account/admin/partners/:id** gere um parceiro. **Atualizar nível** atribui um nível, e o nível efetivo regressa a Registado quando um nível Silver ou superior não tem dois certificados válidos. A página inclui ainda suspender e reativar, a aprovação da listagem no diretório público, exceções aos limites das licenças de avaliação, a lista de verificação de conformidade, os membros, os certificados (com revogação) e os negócios.

## Candidaturas de Parceiros

A página em **/account/admin/partner-applications** é a fila de candidaturas para aderir ao programa. **Rever** mostra os dados do candidato. **Aprovar** cria a organização de parceiros e envia ao candidato, por e-mail, uma ligação de início de sessão, e **Rejeitar** exige um motivo que o candidato vê.

## Negócios de Parceiros

A página em **/account/admin/partner-deals** é a fila de negócios registados. Um domínio registado por mais de um parceiro é assinalado como conflito. **Aprovar** inicia a janela de proteção de 90 dias, **Rejeitar** exige um motivo, e uma cotação emitida mostra o estado da sua concessão com **Conceder manualmente** quando necessário.

## Cotações de Parceiros

A página em **/account/admin/partner-quotes** lista as cotações emitidas por todos os parceiros com cliente, valor total do contrato, margem e validade, filtráveis por parceiro e por a licença ter sido concedida ou não.

## Detalhe da Cotação de Parceiro

A página em **/account/admin/partner-quotes/:id** mostra o resumo da proposta, a economia do parceiro, o negócio associado e o cliente. **Registar pagamento e conceder licença** atualiza a subscrição do cliente para a edição cotada assim que o pagamento chega. A concessão não pode ser anulada, e uma licença de avaliação ativa fica substituída.

## Banco de Perguntas

A página em **/account/admin/question-bank** gere as perguntas dos exames de certificação por via, tema e dificuldade. As perguntas são criadas e editadas com as suas opções, resposta correta e explicação. **Desativar** retira uma pergunta dos novos exames sem a eliminar, para que as tentativas anteriores continuem a ser resolvidas.

## Certificados de Parceiros

A página em **/account/admin/certificates** lista as certificações detidas por todos os parceiros, filtráveis por parceiro. **Revogar** retira de imediato um certificado ao seu titular.

## Versões do Catálogo

A página em **/account/admin/catalog-versions** lista os catálogos publicados do construtor de propostas. **Ver** mostra o conteúdo de uma versão, e um novo catálogo publica-se colando o seu JSON, que é validado antes de ser guardado.

## Supervisão de Avaliações

A página em **/account/admin/evals** supervisiona as licenças de avaliação emitidas por parceiros, com parceiro, cliente, plano e datas de emissão e de expiração. Os filtros abrangem o estado e as licenças que expiram em sete dias. **Revogar** termina uma avaliação, suspende a subscrição de avaliação do cliente e liberta uma das vagas de avaliação do parceiro.

## Pedidos de Alteração de Nome

A página em **/account/admin/name-changes** analisa as alterações do nome a apresentar pedidas pelos membros. **Aprovar** atualiza o nome de imediato, e **Rejeitar** exige uma nota a explicar o motivo.
