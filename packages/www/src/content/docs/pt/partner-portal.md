---
title: Portal de Parceiros
description: Para que serve cada página do portal de parceiros do Rediacc, do painel e do programa de estudo aos clientes, negócios e propostas.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: pt
sourceHash: "80b3664c74935763"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portal de Parceiros

O portal de parceiros é a parte do portal web destinada aos membros do programa de parceiros do Rediacc, em **/account/partner**. Cobre quatro tarefas: aderir ao programa, obter certificação, gerir clientes e as respetivas licenças de avaliação, e registar negócios e criar propostas. Quem pertence ao programa e a uma conta normal escolhe uma delas ao iniciar sessão e pode alternar a partir da barra lateral. Uma conta fora do programa vê um aviso de que é necessário acesso de parceiro.

Cada secção abaixo corresponde a uma página, com a sua finalidade e as ações principais.

## Aceitar Convite de Parceiro

A página em **/account/partner/invite/accept** conclui um convite para integrar uma organização de parceiros. A ligação no e-mail do convite traz um token, e abri-la faz entrar no programa e continua para o portal. Uma ligação sem o token, expirada ou já utilizada mostra uma explicação, e um administrador de parceiros pode enviar um novo convite.

## Painel do Parceiro

O painel em **/account/partner** resume a situação do parceiro: progresso de nível com os requisitos do nível seguinte, um aviso quando há certificados a expirar em 30 dias, negócios recentes, conquistas obtidas e a sequência atual de exercícios diários. É o ponto de partida para decidir o que fazer a seguir, como renovar um certificado para manter um nível.

## Equipa de Parceiros

A página da equipa em **/account/partner/team** lista os membros da organização de parceiros e os convites pendentes. Os administradores de parceiros podem usar **Convidar membro** (por e-mail profissional), **Remover** um membro e **Cancelar** um convite. Os restantes membros só veem a lista.

## Perfil Público

A página de perfil em **/account/partner/profile** controla a presença da empresa no diretório público Encontrar um parceiro. A listagem é opcional. Os campos são nome a apresentar, descrição, URL do logótipo, países servidos, idiomas e serviços, e **Guardar listagem** grava-os. Um administrador aprova cada listagem, e alterar qualquer um dos campos públicos volta a enviá-la para aprovação. Só um administrador de parceiros pode editar.

## Programa de Estudo

A página de estudo em **/account/partner/study** lista as vias de vendas, técnica e de clustering, cada uma uma sequência de módulos. É o caminho para a certificação: primeiro concluem-se os módulos de uma via, e depois **Fazer o exame** passa a ser o passo seguinte. Cada módulo mostra o seu progresso, e uma via sem módulos publicados indica-o.

## Módulo de Estudo

A página de um módulo em **/account/partner/study/:track/:moduleId** contém o conteúdo da lição e as respetivas atividades interativas. **Marcar como concluído** fica disponível depois de todas as atividades terem sido experimentadas, e Anterior e Seguinte percorrem a via.

## Exercício Diário

O exercício em **/account/partner/drill** consiste em cinco perguntas rápidas por dia que mantêm o conhecimento do produto atualizado. Não há cronómetro e uma resposta errada não custa nada. Cada resposta mostra uma explicação, e o resumo mostra a pontuação e as sequências atual e mais longa. Depois de concluído o exercício do dia, a página pede que volte amanhã.

## Exame de Certificação

A página do exame em **/account/partner/exam/:track** executa o exame de uma via: 20 perguntas em 30 minutos, sendo necessárias 17 respostas corretas para passar. **Iniciar exame** começa o cronómetro e **Submeter exame** atribui a pontuação. A vista de resultado mostra a pontuação e recomenda módulos a rever após uma reprovação. Uma aprovação emite um certificado.

## Certificados

A página de certificados em **/account/partner/certificates** lista os certificados obtidos com número, titular, via, datas de emissão e de expiração e estado. **Descarregar PDF** guarda o certificado e **Copiar ligação de verificação** fornece uma ligação que qualquer pessoa pode abrir na página de verificação. As datas de renovação determinam os avisos de nível no painel.

## Verificar um Certificado

A página pública em **/account/verify** verifica o número de um certificado, e uma ligação da forma **/account/verify/:certificateNumber** abre diretamente o resultado. Não exige início de sessão e mostra o titular, a via, o programa, o estado, a data de emissão e a data de expiração, ou indica que o número não foi encontrado. Serve para um cliente que quer prova de que um parceiro está certificado.

## Apoio às Vendas

O índice de apoio em **/account/partner/enablement** reúne argumentos e guias para apresentar e vender o Rediacc: o que é o Rediacc, um discurso de elevador, capacidades principais, um guia para a primeira reunião, tratamento de objeções, posicionamento competitivo, um seletor de soluções, produto versus serviços e uma explicação de preços.

## Página de Apoio

Um guia em **/account/partner/enablement/:slug** mostra um desses temas por completo, com uma ligação de volta ao índice. Um slug desconhecido mostra um aviso de página não encontrada.

## Clientes

A página de clientes em **/account/partner/customers** lista as organizações que o parceiro gere, com pesquisa por empresa ou contacto. **Adicionar cliente** pede a empresa, o nome de um contacto e um e-mail de contacto opcional. Adicionar um cliente não envia nenhum e-mail: o contacto recebe uma ligação de início de sessão quando a primeira proposta é emitida. Um cliente pertence a um único parceiro, e um e-mail de contacto em falta pode ser acrescentado uma vez a partir da lista.

## Detalhe do Cliente

A página em **/account/partner/customers/:id** mostra os dados de contacto e as licenças de avaliação de um cliente. **Enviar ligação de início de sessão** envia ao cliente, por e-mail, uma ligação de acesso. **Emitir licença de avaliação** cria uma licença de avaliação para um número de dias à escolha, até um máximo, com uma licença ativa por cliente e um limite de licenças em simultâneo. Cada licença pode ser descarregada, reenviada por e-mail ao cliente ou revogada, o que termina o acesso do cliente. O cliente vê-as no separador Avaliações descrito em [Subscrição e Licenciamento](/pt/docs/subscription-licensing).

## Negócios

A página de negócios em **/account/partner/deals** lista os negócios registados com número, cliente, valor, estado e janela de proteção, com filtro por estado e pesquisa por cliente ou número. Registar um negócio protege a margem do parceiro numa oportunidade durante uma janela de 90 dias, depois de o negócio ser aprovado.

## Registar um Negócio

O formulário em **/account/partner/deals/new** submete uma oportunidade para aprovação. Pede um cliente existente ou novo (empresa e domínio), o valor e a moeda, uma data de fecho prevista com um número mínimo de dias de antecedência e uma descrição. As renovações não podem ser registadas como novos negócios.

## Detalhe do Negócio

A página em **/account/partner/deals/:id** mostra a descrição de um negócio, a cronologia de estados, a janela de proteção e as propostas associadas. Enquanto o negócio estiver aprovado e dentro da janela de proteção, o desconto de negócio registado aplica-se às propostas associadas. **Marcar como ganho** e **Marcar como perdido** registam o resultado, e só enquanto a janela de proteção ainda estiver aberta.

## Propostas

A página de propostas em **/account/partner/offers** lista as propostas a clientes com o número de cotação, o estado e a última atualização. **Nova proposta** pede um nome para a proposta e um cliente. Cada linha pode ser aberta, duplicada, arquivada depois de emitida, ou eliminada enquanto for rascunho.

## Construtor de Propostas

O construtor em **/account/partner/offers/:id** configura uma proposta uma secção de cada vez: configuração, capacidade, funcionalidades, formação, suporte, migração, recuperação, segurança, desbloqueios e desconto. O endereço `/account/partner/offers/:id/:section` abre uma secção específica. As alterações são guardadas automaticamente, e um negócio registado pode ser associado na secção de desconto. **Emitir cotação** congela um instantâneo, atribui um número de cotação e torna a proposta só de leitura.

## Proposta para o Cliente

A proposta em **/account/partner/offers/:id/proposal** é a apresentação de uma proposta destinada ao cliente. **Descarregar PDF** produz o documento a enviar, e **Voltar ao construtor** regressa ao construtor.
