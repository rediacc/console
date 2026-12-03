---
title: Portal de Administração
description: Para que servem as páginas exclusivas de root do portal de administração do Rediacc, do painel e das subscrições aos clientes, créditos de IA e faturas.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: pt
sourceHash: "baa85db010a4abe1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portal de Administração

O portal de administração é a parte do portal web exclusiva de root, em **/account/admin**. Destina-se ao operador de um servidor de contas: o Rediacc no serviço alojado, ou o root de uma instalação on-premise, que serve as mesmas páginas. Os clientes e parceiros nunca o veem. Esta página trata da instalação e da administração de subscrições e clientes. A administração de parceiros e as páginas de contactos, feedback e newsletter têm páginas próprias.

## Instalação e subscrições

| Página | Caminho | Utilização |
|---|---|---|
| Painel | `/account/admin` | Clientes, subscrições e máquinas, subscrições por plano e estado, e as ativações de máquinas mais recentes. A primeira paragem para verificar o estado do serviço |
| Atividade | `/account/admin/activity` | Registo de eventos de toda a instalação. Filtre por categoria, tipo, ID de cliente e ID de subscrição, e abra **View details** para ver um evento |
| Subscrições | `/account/admin/subscriptions` | Todas as subscrições com cliente, plano, estado, número de máquinas e expiração. Pesquisar, filtrar, **View**, **Create New** e eliminar |
| Nova subscrição | `/account/admin/subscriptions/new` | Emita uma subscrição manualmente para um negócio fechado fora do checkout: e-mail ou ID do cliente, tipo (subscription, trial ou perpetual), máximo de ativações e expiração opcional |
| Detalhe da subscrição | `/account/admin/subscriptions/:id` | Plano, funcionalidades, limites de recursos, contadores mensais de emissão e máquinas ativadas com a última verificação. **Edit** altera os limites, **Delete** remove a subscrição |

## Clientes e suporte

A página do cliente em **/account/admin/customers/:id** mostra os dados de registo, a função e as subscrições. **Unlock Account** limpa um bloqueio de início de sessão. A definição de auditoria da consola torna visível o histórico de auditoria de um cliente a partir de uma data escolhida, independentemente do plano.

A página em **/account/admin/name-changes** analisa os pedidos de nome de apresentação dos membros. **Approve** aplica o nome de imediato. **Reject** exige uma nota que o membro vê.

## Créditos de IA

A página em **/account/admin/ai-credits** controla o serviço de IA do Rediacc.

1. Use o interruptor global para pausar ou retomar a IA em todas as organizações.
2. Por organização, consulte o saldo e use **Block AI** ou **Unblock AI**.
3. Selecione **Grant credits** para adicionar um lote com um montante, uma referência de pagamento e uma expiração em meses. Um lote pode ser reembolsado.

## Faturas

A página em **/account/admin/invoices** arquiva as faturas de todos os clientes, com o número de faturas, as faturas pagas e a receita. Pesquise por número de fatura, filtre por estado (paid, open, void ou uncollectible) e use **Regenerate PDF** para reconstruir um documento.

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
