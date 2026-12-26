---
title: Clientes, Negócios e Ofertas do Parceiro
description: Como os parceiros gerem clientes e licenças de teste, registam negócios e criam ofertas para clientes.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: pt
sourceHash: "8923f161751aa8d1"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Clientes, Negócios e Ofertas do Parceiro

Estas páginas em **/account/partner** tratam do trabalho comercial de um parceiro: clientes, licenças de teste, negócios registados e ofertas.

## Clientes

A página **/account/partner/customers** lista as organizações geridas pelo parceiro, com pesquisa por empresa ou contacto. Um endereço digitado não cria conta nem envia e-mail. O cliente liga-se ao aceitar uma ligação:

1. Selecionar **Adicionar cliente** e introduzir a empresa, um nome de contacto e, opcionalmente, um e-mail de contacto. O e-mail é só uma nota.
2. Copiar a ligação mostrada pelo portal e enviá-la ao cliente. Funciona uma vez, até à data indicada.
3. O cliente abre a ligação, inicia sessão com a sua própria conta e aceita. Só o proprietário da organização pode aceitar.

O cliente passa então a aparecer como aceite em vez de em espera. Enquanto espera, **Criar uma nova ligação** anula as ligações anteriores, e o e-mail de contacto pode ser anotado ou corrigido. Um cliente pertence a um só parceiro.

### Anular uma aceitação errada

Se aceitou a conta errada, um administrador parceiro abre a página do cliente e seleciona **Conta errada?**. O cliente volta a esperar, as ligações antigas deixam de funcionar e pode ser enviada uma nova. O portal recusa enquanto o cliente tiver uma licença de teste ativa (revogar primeiro), uma proposta emitida (arquivar primeiro) ou uma licença paga em vigor (contactar o suporte). O suporte trata também o caso de um cliente ligado antes de existirem as ligações de cliente.

## Licenças de teste

A página do cliente **/account/partner/customers/:id** mostra os contactos e as licenças de teste. As ações seguintes exigem um cliente que tenha aceitado.

- **Enviar ligação de início de sessão** envia ao cliente uma ligação de início de sessão por e-mail.
- **Emitir licença de teste** destina-se a um cliente que pondera seriamente o Enterprise. Dura o número de dias escolhido, até um máximo. Há uma licença de teste por cliente; se foi emitida por engano, pode ser revogada no prazo de 24 horas e emitida de novo. O parceiro tem um limite de licenças ativas ao mesmo tempo.
- Cada licença pode ser descarregada, reenviada ou revogada. Revogar termina o acesso do cliente.

Os clientes veem a sua licença de teste no separador Test licenses descrito em [Subscrição e licenciamento](/pt/docs/subscription-licensing).

## Negócios

Registar um negócio protege a margem do parceiro numa oportunidade durante 90 dias depois de o negócio ser aprovado. Durante esse período, só um registo aprovado pode reservar um cliente, identificado pelo domínio da empresa. Continua a ser possível submeter um segundo registo. O portal indica então que já existe um aprovado, e o segundo não pode ser aprovado enquanto o primeiro estiver válido.

1. Abra **/account/partner/deals/new**.
2. Escolha um cliente existente ou introduza um novo (empresa e domínio).
3. Introduza o valor e a moeda, uma data de fecho prevista suficientemente distante e uma descrição. As renovações não podem ser registadas como negócios novos.
4. Submeta para aprovação.

A lista em **/account/partner/deals** mostra o número, o cliente, o valor, o estado e a janela de proteção, filtrável por estado. A página de um negócio em **/account/partner/deals/:id** mostra a descrição, a linha cronológica do estado, a janela de proteção e as ofertas associadas. Enquanto o negócio está aprovado e dentro da sua janela, o desconto de negócio registado aplica-se às ofertas associadas. **Marcar como ganho** e **Marcar como perdido** só funcionam enquanto a janela está aberta.

## Ofertas

A página em **/account/partner/offers** lista as propostas para clientes com número de proposta, estado e última atualização. **Nova oferta** recebe um nome e um cliente. Uma linha pode ser aberta, duplicada, arquivada depois de emitida ou eliminada enquanto for rascunho.

O construtor em **/account/partner/offers/:id** tem as secções **Configuração**, **Capacidade** e **Reduções de funcionalidades**, uma para cada serviço (formação, suporte, migração, recuperação e segurança), **Serviços incluídos** e **Desconto**, e o `/account/partner/offers/:id/:section` abre uma delas. As edições são guardadas automaticamente, e um negócio registado é associado na secção **Desconto**. **Emitir orçamento** congela um instantâneo, atribui um número de proposta e torna a oferta só de leitura.

A proposta em **/account/partner/offers/:id/proposal** é a vista destinada ao cliente. **Transferir PDF** produz o documento a enviar.

## Serviços incluídos

Um negócio grande traz mais serviços sem custos: um pacote de segurança, mais lugares na formação pública em grupo e, nos maiores negócios, suporte 24/7. A secção **Serviços incluídos** do construtor mostra quais o negócio já tem e o que falta para o próximo. Os serviços da equipa Rediacc começam na data indicada no contrato assinado.

- São acrescentados automaticamente. A proposta indica cada um com o seu valor de tabela e diz quem o presta.
- O limiar mede-se pelo valor de tabela do negócio durante toda a vigência. O desconto do próprio parceiro não o altera.
- A Rediacc paga-os e presta-os. O parceiro não paga nada por eles nem ganha nada com eles.
- Um pacote maior que contém um pacote incluído custa apenas a diferença. O parceiro compra essa diferença ao seu preço de compra habitual.

Um parceiro com um certificado válido pode prestar pela Rediacc um pacote de segurança ou lugares de formação, por uma remuneração fixa:

1. Emita o orçamento, abra a secção **Serviços incluídos** e selecione **Pedir para o prestar**. As duas partes acordam isso em cada encomenda. A Rediacc também pode perguntar a um parceiro. Esse pedido aparece na página **Ofertas**.
2. Quando as duas partes chegam a acordo, a proposta indica o parceiro em nome da Rediacc. O parceiro presta o serviço no prazo de 90 dias após a encomenda.
3. Depois de o cliente confirmar a prestação, o parceiro envia a sua fatura e introduz o número na página **Ofertas**. A Rediacc paga no prazo de 30 dias.

## Relacionado

- [Portal de Parceiros](/pt/docs/partner-portal)
- [Administração de parceiros](/pt/docs/admin-portal-partners)
