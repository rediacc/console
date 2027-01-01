---
title: Avisos do Portal e Notificações por E-mail
description: A página Avisos para alertas de licença, cópias de segurança e conta, e a página Notificações que define que e-mails o portal envia.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: pt
sourceHash: "bb35d442e0f794b3"
sourceCommit: "0e8161e5b7993fab22099313991f98621e821318"
---

# Avisos do Portal e Notificações por E-mail

O portal comunica eventos em dois locais. Os Avisos são a lista, dentro do portal, de alertas de licença, cópias de segurança e conta. A página Notificações define quais desses eventos chegam também por e-mail.

## Avisos

A página Avisos em **/account/notices** serve para saber o que precisa de atenção sem esperar por um e-mail: uma licença perto do prazo de renovação, uma cópia de segurança que falhou, um certificado prestes a expirar. Os avisos são conservados durante 180 dias. O sino no cabeçalho do portal mostra o número de avisos por ler e abre os mais recentes, e Ver todos leva à página completa.

Ações principais:

- **Marcar como lido** limpa o estado de não lido de um aviso. **Marcar tudo como lido**, no sino, limpa-o para todos.
- **Dispensar** retira um aviso da lista.
- **Ver detalhes** expande um aviso que agrupa vários repositórios ou licenças. Os nomes dos repositórios aparecem depois de o armazenamento de configuração ser desbloqueado, e até lá cada item mostra os primeiros 8 carateres do seu GUID.
- **Abrir a cronologia** aparece num aviso de anomalia forense e salta para a cronologia do repositório afetado.
- **Seguinte** recua mais no histórico.

Um aviso de licença lista cada licença com as datas de renovação e de expiração definitiva. O `rdc plan status` mostra o comando exato que renova cada uma. Uma licença cujo repositório já não existe é removida com `rdc plan retire <guid>` ou com Dispensar na página Plano.

### Pop-ups

Um novo aviso aparece também como pop-up no canto inferior direito do portal, num único separador do navegador de cada vez. Os avisos que já existiam antes da primeira visita num navegador não aparecem como pop-up.

- **Marcar como lido** limpa o aviso e a contagem do sino.
- **Fechar** oculta o pop-up e deixa o aviso por ler.
- Os pop-ups de informação e de alerta ocultam-se após 10 segundos, em pausa ao passar o rato e ao focar. Os críticos ficam até haver uma ação.
- No máximo três aparecem em simultâneo, e um `+N more` abre o sino.

O interruptor **Mostrar os novos avisos como pop-ups**, em **No portal** na página Notificações, desativa os pop-ups. O sino não muda.

## Notificações

A página Notificações em **/account/notifications** serve para escolher que e-mails o portal envia. As preferências são por membro, e cada interruptor aplica-se de imediato.

A página tem três grupos:

- **Segurança.** As alterações de palavra-passe, e-mail e autenticação de dois fatores são sempre enviadas e mostram o selo Obrigatório. Os inícios de sessão em novos dispositivos, as aprovações de dispositivos da CLI, a criação de tokens de API, os bloqueios por falhas de início de sessão e as sessões revogadas podem ser desativados.
- **Organização e produto.** Convites aceites, alterações de funções e equipas, lembretes de renovação e expiração de repositórios, lembretes de renovação de licenças, estado das cópias de segurança, expiração de certificados, de licenças de teste e de certificados de delegação, e avisos de anomalias forenses. Um evento só é enviado quando a função do membro o torna relevante.
- **Newsletter.** Subscrever ou Cancelar subscrição controla as novidades do produto e o correio da newsletter, independentemente dos e-mails da conta indicados acima.
