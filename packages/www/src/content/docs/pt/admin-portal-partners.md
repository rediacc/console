---
title: Administração de Parceiros
description: Como os administradores root gerem parceiros, candidaturas, negócios, propostas, certificados, exames e licenças de avaliação.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: pt
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Administração de Parceiros

Estas páginas exclusivas de root, em **/account/admin**, gerem o programa de parceiros. O lado do parceiro está descrito em [Portal de Parceiros](/pt/docs/partner-portal).

## Parceiros e candidaturas

| Página | Caminho | Utilização |
|---|---|---|
| Parceiros | `/account/admin/partners` | Lista dos parceiros ativos com empresa, nível e data de adesão. Filtre por nível e estado |
| Detalhe do parceiro | `/account/admin/partners/:id` | **Update tier**, suspender e reativar, aprovar a entrada no diretório público, substituir os limites de avaliação, lista de verificação de conformidade, membros, certificados e negócios |
| Candidaturas | `/account/admin/partner-applications` | Fila de pedidos de adesão. **Review** mostra os detalhes. **Approve** cria a organização do parceiro e envia por e-mail uma ligação de início de sessão. **Reject** exige um motivo que o candidato vê |

O nível efetivo recua para Registered quando um parceiro Silver ou superior não tem dois certificados válidos.

## Negócios e propostas

| Página | Caminho | Utilização |
|---|---|---|
| Negócios | `/account/admin/partner-deals` | Fila de negócios registados. Um domínio registado por mais do que um parceiro é sinalizado como conflito. **Approve** inicia a janela de proteção de 90 dias. **Reject** exige um motivo. Uma proposta emitida mostra o estado da concessão com **Grant manually** quando necessário |
| Propostas | `/account/admin/partner-quotes` | Propostas emitidas entre parceiros, com cliente, valor total do contrato, margem e validade. Filtre por parceiro e por a licença ter sido concedida ou não |
| Detalhe da proposta | `/account/admin/partner-quotes/:id` | Resumo da proposta, economia do parceiro, negócio associado e cliente |

Na página de detalhe da proposta, **Record payment and grant license** atualiza a subscrição do cliente para a edição proposta depois de o pagamento ter chegado. A concessão não pode ser desfeita, e uma licença de avaliação ativa é substituída.

## Certificação

| Página | Caminho | Utilização |
|---|---|---|
| Banco de perguntas | `/account/admin/question-bank` | Crie e edite perguntas de exame por percurso, tema e dificuldade, com opções, resposta correta e explicação. **Deactivate** retira uma pergunta dos novos exames e mantém as tentativas anteriores consultáveis |
| Certificados | `/account/admin/certificates` | Certificações de todos os parceiros, filtráveis por parceiro. **Revoke** retira um certificado de imediato |
| Versões do catálogo | `/account/admin/catalog-versions` | Catálogos do construtor de ofertas publicados. **View** mostra uma versão. Publique uma nova colando o respetivo JSON, que é validado antes de ser guardado |

## Supervisão das avaliações

A página em **/account/admin/evals** lista as licenças de avaliação emitidas pelos parceiros, com parceiro, cliente, plano e datas de emissão e de expiração. Filtre por estado e por licenças que expiram em sete dias. **Revoke** termina uma avaliação, suspende a subscrição de teste do cliente e liberta uma das vagas de avaliação do parceiro.

## Relacionado

- [Portal de Administração](/pt/docs/admin-portal)
- [Portal de Parceiros](/pt/docs/partner-portal)
