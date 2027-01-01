---
title: Operações Agênticas
description: Deteções, o vigilante da equipa, chats automatizados, etiquetas de stack e Enviar feedback no portal web do Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: pt
sourceHash: "65ce84b8bfcd76de"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

As operações agênticas transformam os problemas nas máquinas de uma equipa em trabalho que a equipa pode ver e tratar. Cada problema que as verificações encontram, como um contentor parado ou uma cópia de segurança em atraso, abre um chat partilhado. Um aviso de segurança abre antes um caso, e o seu chat começa quando um membro seleciona **Corrigir com IA**. As verificações que encontram os problemas são determinísticas e não chamam nenhum modelo. Um modelo só corre depois do clique de uma pessoa.

## Deteções

Cada problema é uma deteção com uma origem (advisory, health, backup, forensics ou feedback), um código, uma gravidade (info, warning, error ou critical) e um assunto. Uma deteção está aberta, em correção, corrigida, adiada ou dispensada. Quando uma deteção desaparece, o respetivo chat é marcado como resolvido e mantido.

Cada código corresponde a uma classe de correção que limita a autonomia do agente:

- **Auto-safe.** Reparações de baixo risco, como reiniciar um contentor ou limpar imagens não utilizadas. Correm com um membro da equipa presente e dentro de uma [janela autónoma](/pt/docs/agentic-operations-unattended).
- **Auto-with-backup.** Só corre depois de um snapshot bem-sucedido e de uma pessoa responder ao cartão de pergunta.
- **Operator-only.** O chat mostra o comando exato e nunca o executa.

As correções de avisos nunca são automáticas ([Avisos de Segurança](/pt/docs/security-advisories)).

O servidor guarda apenas códigos, gravidades, estados e assuntos com hash. Os nomes dos repositórios, dos contentores e as linhas de registo ficam no corpo do chat encriptado, legível apenas com a configuração desbloqueada. Uma falha de cópia de segurança chega como um código de motivo, e o seu detalhe em texto livre é encriptado na máquina.

## Ativar o vigilante da equipa

1. Um administrador da equipa abre as definições da equipa.
2. Defina o intervalo de verificação: desativado (o predefinido), 15 minutos, 30 minutos, 1 hora ou 4 horas.

As verificações correm no navegador de um membro da equipa que tenha a consola aberta e desbloqueada, e nada corre sem esse membro. Com um intervalo de 1 hora, um contentor que parou às 09:10 abre um chat até às 10:10. Só uma sessão desbloqueada corre verificações de cada vez.
## Chats automatizados

Cada deteção aberta, nova ou alterada, abre ou atualiza um chat, que começa com texto determinístico, como o contentor, o código de saída e as últimas linhas de registo. Os chats automatizados são partilhados com a equipa e listados na secção **Automáticas** do histórico de chats, acima dos Fixados.

Uma resposta é o clique de consentimento que inicia o modelo do fornecedor de IA em uso. Para uma correção automática segura, **Corrigir** marca a deteção como estando a ser corrigida para toda a equipa e abre o seu chat. O assistente pergunta-lhe antes de alguns passos, e outros passos podem correr sem uma pergunta ([Chat do assistente](/pt/docs/ai-console#assistant-chat)).

## Etiquetas de Stack

As etiquetas de stack nomeiam os componentes que um repositório executa, como nginx, postgres ou php. Encaminham os alertas de segurança para a equipa certa. São guardadas sem encriptação e vêm de uma lista fixa de componentes.

1. Selecione **Propor etiquetas** num repositório. Uma breve conversa com o agente lê os ficheiros compose, as imagens e os processos em execução. Uma etiqueta precisa de um processo em execução, de uma camada de imagem ou de um pacote instalado como evidência, e cada uma traz uma linha dessa evidência.
2. Aprove, edite ou rejeite cada etiqueta. Nada é guardado antes disso.
3. Ou adicione e remova componentes da lista manualmente, sem o agente.

## Partilhar Feedback

**Enviar feedback** está no menu de mais do compositor. Após uma falha do executor, um turno falhado ou um erro de página, o chat mostra também um cartão que o oferece, e nenhuma chamada ao modelo acontece até o cartão ser clicado. O agente faz algumas perguntas e depois redige um relatório com os detalhes sensíveis removidos. Nada é enviado até o rascunho ser aprovado.

Uma linha por baixo da barra de chat diz "Rediacc uses AI and can make mistakes." e liga a esta página.

## Relacionado

- [Janela autónoma e chave da máquina](/pt/docs/agentic-operations-unattended)
- [Avisos de Segurança](/pt/docs/security-advisories)
- [IA no Portal Web](/pt/docs/ai-console)
