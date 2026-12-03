---
title: Portal de Parceiros
description: Aderir ao programa de parceiros do Rediacc, gerir a equipa e o perfil do parceiro e obter a certificação.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: pt
sourceHash: "bb7fd0f2e7b2f0e9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portal de Parceiros

O portal de parceiros é a parte do portal web destinada aos membros do programa de parceiros do Rediacc, em **/account/partner**. Abrange a adesão ao programa, a certificação, a gestão de clientes e licenças de avaliação, e o registo de negócios e a criação de ofertas. Uma pessoa que pertença ao programa e a uma conta normal escolhe uma no início de sessão e pode alternar a partir da barra lateral. Uma conta fora do programa vê um aviso de que é necessário acesso de parceiro. Os clientes, os negócios e as ofertas estão descritos em [Clientes, negócios e ofertas do parceiro](/pt/docs/partner-portal-customers).

## Aderir ao programa

1. Abra a ligação no e-mail de convite. Leva a **/account/partner/invite/accept**.
2. A ligação junta-o à organização do parceiro e continua para o portal.

Uma ligação sem o seu token, uma que tenha expirado ou uma já utilizada mostra uma explicação. Um administrador do parceiro pode enviar um novo convite.

## Painel, equipa e perfil

| Página | Caminho | Utilização |
|---|---|---|
| Painel | `/account/partner` | Progresso do nível com os requisitos do nível seguinte, um aviso quando os certificados expiram em 30 dias, negócios recentes, conquistas e a sequência de exercícios |
| Equipa | `/account/partner/team` | Membros e convites pendentes. Os administradores do parceiro podem **Invite member** por e-mail profissional, **Remove** um membro e **Cancel** um convite. Os outros membros só veem a lista |
| Perfil público | `/account/partner/profile` | A entrada no diretório público Find a partner. A inclusão é opcional. Os campos são o nome de apresentação, a descrição, o URL do logótipo, os países, os idiomas e os serviços. **Save listing** guarda-os |

Um administrador aprova cada entrada, e alterar qualquer campo público envia-a de novo para aprovação. Só um administrador do parceiro pode editar.

## Obter a certificação

1. Abra **/account/partner/study**. Três percursos (vendas, técnico e clustering) são sequências de módulos.
2. Abra um módulo. A sua lição contém atividades interativas, e **Mark complete** é desbloqueado depois de todas as atividades terem sido tentadas.
3. Quando os módulos de um percurso estão concluídos, **Take the exam** passa a ser o passo seguinte.
4. Abra **/account/partner/exam/:track** e selecione **Start exam**. O exame tem 20 perguntas em 30 minutos. **Submit exam** classifica-o.
5. Uma pontuação de 10 ou mais aprova e emite um certificado standard. Uma pontuação de 17 ou mais emite o certificado Pro. Após uma falha, a vista de resultado recomenda módulos a rever.

O exercício diário em **/account/partner/drill** são cinco perguntas por dia, sem temporizador. Uma resposta errada não custa nada, cada resposta mostra uma explicação e o resumo mostra as sequências atual e mais longa.

## Certificados

A página em **/account/partner/certificates** lista os certificados com número, titular, percurso, datas e estado. **Download PDF** guarda um, e **Copy verification link** dá uma ligação que qualquer pessoa pode abrir. As datas de renovação determinam os avisos do painel.

A página pública em **/account/verify** verifica o número de um certificado, e **/account/verify/:certificateNumber** abre diretamente o resultado. Não é preciso iniciar sessão. Mostra o titular, o percurso, o programa, o estado e as datas, ou indica que o número não foi encontrado.

## Apoio às vendas

O índice em **/account/partner/enablement** reúne argumentos e guias: o que é o Rediacc, um elevator pitch, capacidades principais, um guia da primeira reunião, tratamento de objeções, posicionamento competitivo, um seletor de soluções, produto versus serviços e uma explicação dos preços. Cada tópico abre em **/account/partner/enablement/:slug**.

## Relacionado

- [Clientes, negócios e ofertas do parceiro](/pt/docs/partner-portal-customers)
- [Administração de parceiros](/pt/docs/admin-portal-partners)
- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
