---
title: Portal de Administração
description: Para que servem as páginas exclusivas de root do portal de administração do Rediacc, do painel e das subscrições aos clientes, créditos de IA e faturas.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: pt
sourceHash: "7260bc5e08ebd1b7"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portal de Administração

O portal de administração é a parte do portal web exclusiva de root, em **/account/admin**. Destina-se ao operador de um servidor de conta: o Rediacc no serviço alojado, ou o root de uma instalação on-premise, que serve as mesmas páginas. Os clientes e parceiros nunca o veem. Esta página trata da instalação e da administração de subscrições e clientes. A administração de parceiros e as páginas de contactos, feedback e newsletter têm páginas próprias.

## Instalação e subscrições

| Página | Caminho | Utilização |
|---|---|---|
| Painel | `/account/admin` | Clientes, subscrições e máquinas, subscrições por plano e estado, e as ativações de máquinas mais recentes. A primeira paragem para verificar o estado do serviço |
| Atividade | `/account/admin/activity` | Registo de eventos de toda a instalação. Filtre por categoria, tipo, ID de cliente e ID de subscrição, e abra **View details** para ver um evento |
| Subscrições | `/account/admin/subscriptions` | Todas as subscrições com cliente, plano, estado, número de máquinas e expiração. Pesquisar, filtrar, **View**, **Create New** e eliminar |
| Nova subscrição | `/account/admin/subscriptions/new` | Emita uma subscrição manualmente: e-mail ou ID do cliente, tipo (subscription ou perpetual), máximo de ativações e expiração opcional |
| Detalhe da subscrição | `/account/admin/subscriptions/:id` | Plano, funcionalidades, limites de recursos, contadores mensais de emissão e máquinas ativadas com a última verificação. **Edit** altera os limites, **Delete** remove a subscrição |

## Clientes e suporte

A página do cliente em **/account/admin/customers/:id** mostra os dados de registo, a função e as subscrições. **Unlock Account** limpa um bloqueio de início de sessão. A definição de auditoria da consola torna visível o histórico de auditoria de um cliente a partir de uma data escolhida, independentemente do plano.

A página em **/account/admin/name-changes** analisa os pedidos de nome de apresentação dos membros. **Approve** aplica o nome de imediato. **Reject** exige uma nota que o membro vê.

## Créditos de IA

A página em **/account/admin/ai-credits** controla o serviço Rediacc AI.

1. Use o interruptor global para pausar ou retomar a IA em todas as organizações.
2. Por organização, consulte o saldo e use **Block AI** ou **Unblock AI**.
3. Selecione **Grant credits** para adicionar um lote com um montante, uma referência de pagamento e uma expiração em meses. Um lote pode ser reembolsado.

## Faturas

A página em **/account/admin/invoices** arquiva as faturas de todos os clientes, com o número de faturas, as faturas pagas e a receita. Pesquise por número de fatura, filtre por estado (paid, open, void ou uncollectible) e use **Regenerate PDF** para reconstruir um documento. Na linha de uma fatura aberta regista-se um pagamento que chegou ao banco, na totalidade ou em parte, com o dia e a referência bancária. Na linha de uma fatura regista-se também um reembolso, depois de o dinheiro ter sido enviado no banco, com o valor, o dia e o motivo. Se um parceiro apresentou o cliente, a comissão ajusta-se sozinha. O motivo decide se um agente comercial mantém a comissão.

A página **/account/admin/contract-notices** mostra os cancelamentos e as declarações de livre resolução. Cada um conta a partir do momento em que chegou. Associe-o a uma conta e execute-o, ou responda ao cliente por escrito. Depois de uma livre resolução, a página mostra quanto dinheiro é devolvido e até que dia: envie-o pelo banco e registe depois o reembolso na fatura com o motivo «Livre resolução». Uma declaração que chegou por carta ou e-mail é registada na mesma página.

O cartão **Prova de aceitação** na mesma página encontra o que foi aceite com um endereço de e-mail: as versões dos Termos de Serviço, os e-mails sobre novos termos e os consentimentos para os modos sem supervisão, cada um com a sua data. Também funciona depois de a conta ter sido eliminada, porque uma conta eliminada só pode ser encontrada pelo seu endereço. Cada pesquisa exige uma nova verificação de identidade, e o registo de atividade anota quem pesquisou, sem o endereço.

Cada reembolso cria uma nota de crédito, que o cliente recebe por e-mail. Um pagamento estornado não cria nenhuma, porque o preço continua em dívida. O cartão **Vendas a empresas da UE** mostra as vendas cujo IVA é devido pelo cliente, por número de IVA, com o prazo da lista e um ficheiro CSV. Por baixo estão as notas de crédito e as faturas anuladas do período.

O cartão **Créditos de serviço** regista uma recuperação com as suas horas, a causa e uma eventual exceção, e calcula o crédito. Uma pessoa confirma-o. Um crédito compensa primeiro as faturas vencidas, reduz depois as próximas faturas no máximo para metade cada uma e nunca é pago em dinheiro. O tempo acordado de cada nível está desligado até o nosso próprio teste cronometrado desse nível ser aí registado.

A lista **Vencidas** mostra o que está por pagar, os dias de atraso e o último lembrete, com **Registar um pagamento** ao lado de cada fatura.

Com um pagamento pode anotar quem pagou. Se não foi o cliente, escolha um motivo breve e o pagamento conta de imediato. O dinheiro só volta para a conta de onde veio: o formulário de reembolso mostra-a e pede a sua confirmação, e outra conta precisa de um motivo. Para uma pessoa particular são obrigatórios o nome e pelo menos os últimos quatro dígitos da conta, ou um motivo breve se o banco não os mostrar. Se uma fatura foi paga a partir de várias contas, a uma conta não volta mais do que dela veio.

## Países

A página **Países** em **/account/admin/countries** lista cada país e zona com o plano gratuito, os planos pagos para empresas e para particulares, e se os parceiros podem aderir. Procure pelo nome, ou mostre apenas os locais fechados, os que ainda não estão abertos ou as encomendas em espera. **Detalhes** mostra tudo sobre um lugar e contém as suas ações.

**Excluir um país** fecha tudo, os planos pagos ou os planos pagos para particulares. Escolha até três motivos que os visitantes leem e adicione uma nota que só os utilizadores root veem. Antes de guardar, o formulário mostra as palavras públicas e quantas encomendas em espera, propostas abertas e contratos em curso são afetados. Conta de imediato para novas encomendas, propostas e contas. Os contratos em curso não são alterados. **Abrir de novo** repõe o estado anterior.

**Histórico** mostra quem alterou uma linha, quando e como. Cada alteração pode ser anulada. Um local fechado por lei só abre com um motivo escrito. Cada alteração pede uma nova verificação de identidade. Cada encomenda guarda o estado do seu país no dia da encomenda.

## Tokens de API root

A página em **/account/admin/root-tokens** emite tokens com âmbito root para um agente que atua como root a partir de um IP associado, atrás de uma sessão TOTP.

1. Introduza um nome e uma expiração em dias e crie o token.
2. Copie o segredo. É mostrado uma única vez.
3. Revogue um token não utilizado antes de emitir outro, se o limite de tokens ativos tiver sido atingido.

A tabela mostra o IP associado, a última utilização e a expiração, e **Revoke** termina um token.

## Relacionado

- [Administração de parceiros](/pt/docs/admin-portal-partners)
- [Administração de contactos, feedback e newsletter](/pt/docs/admin-portal-inbox)
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Instalação On-Premise](/pt/docs/on-premise)
- [Resposta a Incidentes de Segurança](/pt/docs/security-incident-response)
- [Armazenamento de Configuração](/pt/docs/config-storage)
