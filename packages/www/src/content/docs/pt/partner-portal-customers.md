---
title: Clientes, Negócios e Ofertas do Parceiro
description: Como os parceiros gerem clientes e licenças de avaliação, registam negócios e criam ofertas para clientes.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: pt
sourceHash: "6a8cec7bd6e668fa"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Clientes, Negócios e Ofertas do Parceiro

Estas páginas em **/account/partner** tratam do trabalho comercial de um parceiro: clientes, avaliações, negócios registados e ofertas.

## Clientes

A página em **/account/partner/customers** lista as organizações que o parceiro gere, com pesquisa por empresa ou contacto.

1. Selecione **Add customer** e introduza a empresa, o nome de um contacto e, opcionalmente, o e-mail do contacto.
2. Adicionar não envia nenhum e-mail. O contacto recebe uma ligação de início de sessão quando a primeira oferta é emitida.
3. Um e-mail de contacto em falta pode ser acrescentado uma vez a partir da lista.

Um cliente pertence a um único parceiro.

## Licenças de avaliação

A página do cliente em **/account/partner/customers/:id** mostra os dados de contacto e as licenças de avaliação.

- **Send login link** envia ao cliente uma ligação de início de sessão por e-mail.
- **Issue eval license** cria uma avaliação para um número de dias escolhido, até um máximo. Cada cliente tem uma licença ativa, e o parceiro tem um limite de licenças em simultâneo.
- Cada licença pode ser transferida, reenviada por e-mail ou revogada. Revogar termina o acesso do cliente.

Os clientes veem as avaliações no separador Trials descrito em [Subscrição e Licenciamento](/pt/docs/subscription-licensing).

## Negócios

Registar um negócio protege a margem do parceiro numa oportunidade durante 90 dias depois de o negócio ser aprovado.

1. Abra **/account/partner/deals/new**.
2. Escolha um cliente existente ou introduza um novo (empresa e domínio).
3. Introduza o valor e a moeda, uma data de fecho prevista suficientemente distante e uma descrição. As renovações não podem ser registadas como negócios novos.
4. Submeta para aprovação.

A lista em **/account/partner/deals** mostra o número, o cliente, o valor, o estado e a janela de proteção, filtrável por estado. A página de um negócio em **/account/partner/deals/:id** mostra a descrição, a linha cronológica do estado, a janela de proteção e as ofertas associadas. Enquanto o negócio está aprovado e dentro da sua janela, o desconto de negócio registado aplica-se às ofertas associadas. **Mark won** e **Mark lost** só funcionam enquanto a janela está aberta.

## Ofertas

A página em **/account/partner/offers** lista as propostas para clientes com número de proposta, estado e última atualização. **New offer** recebe um nome e um cliente. Uma linha pode ser aberta, duplicada, arquivada depois de emitida ou eliminada enquanto for rascunho.

O construtor em **/account/partner/offers/:id** tem secções para configuração, capacidade, funcionalidades, formação, suporte, migração, recuperação, segurança, desbloqueios e desconto, e o `/account/partner/offers/:id/:section` abre uma delas. As edições são guardadas automaticamente, e um negócio registado é associado na secção de desconto. **Issue quote** congela um instantâneo, atribui um número de proposta e torna a oferta só de leitura.

A proposta em **/account/partner/offers/:id/proposal** é a vista destinada ao cliente. **Download PDF** produz o documento a enviar.

## Relacionado

- [Portal de Parceiros](/pt/docs/partner-portal)
- [Administração de parceiros](/pt/docs/admin-portal-partners)
