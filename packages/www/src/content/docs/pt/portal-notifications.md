---
title: Avisos do Portal e Notificações por E-mail
description: A página Avisos para alertas de licença, cópias de segurança e conta, e a página Comunicações que define que e-mails o portal envia.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: pt
sourceHash: "166a19dc03fabb1f"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Avisos do Portal e Notificações por E-mail

O portal comunica eventos em dois locais. Os Avisos são a lista, dentro do portal, de alertas de licença, cópias de segurança e conta. As Comunicações definem quais desses eventos chegam também por e-mail.

## Avisos

A página Avisos em **/account/notices** serve para saber o que precisa de atenção sem esperar por um e-mail: uma licença perto do prazo de renovação, uma cópia de segurança que falhou, um certificado prestes a expirar. Os avisos são conservados durante 180 dias. O sino no cabeçalho do portal mostra o número de avisos por ler e abre os mais recentes, e Ver todos leva à página completa.

Ações principais:

- **Marcar como lido** e **Marcar tudo como lido** limpam o estado de não lido.
- **Dispensar** retira um aviso da lista.
- **Mostrar itens** expande um aviso que agrupa vários repositórios ou licenças. Os nomes dos repositórios aparecem depois de o armazenamento de configuração ser desbloqueado, e até lá cada item mostra os primeiros 8 carateres do seu GUID.
- **Abrir a cronologia** aparece num aviso de anomalia forense e salta para a cronologia do repositório afetado.
- **Carregar mais** recua mais no histórico.

Um aviso de licença lista cada licença com as datas de renovação e de expiração definitiva e o comando exato que a renova, como `rdc plan status`. Uma licença cujo repositório já não existe é removida com `rdc plan retire <guid>` ou com Dispensar na página Plano.

## Comunicações

A página Comunicações em **/account/notifications** serve para escolher que e-mails o portal envia. As preferências são por membro, e cada interruptor aplica-se de imediato.

A página tem três grupos:

- **Segurança.** As alterações de palavra-passe, e-mail e autenticação de dois fatores são sempre enviadas e mostram o selo Obrigatório. Os inícios de sessão em novos dispositivos, as aprovações de dispositivos da CLI, a criação de tokens de API, os bloqueios por falhas de início de sessão e as sessões revogadas podem ser desativados.
- **Organização e produto.** Convites aceites, alterações de funções e equipas, lembretes de renovação e expiração de repositórios, lembretes de renovação de licenças, estado das cópias de segurança, expiração de certificados, de avaliações e de certificados de delegação, e avisos de anomalias forenses. Um evento só é enviado quando a função do membro o torna relevante.
- **Newsletter.** Subscrever ou Cancelar subscrição controla as novidades do produto e o correio da newsletter, independentemente dos e-mails da conta indicados acima.
