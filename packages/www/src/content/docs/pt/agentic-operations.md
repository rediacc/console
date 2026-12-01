---
title: Operações agênticas
description: Deteções, o babysitter da equipa, conversas automatizadas, a janela sem supervisão e a chave de máquina com os seus riscos, etiquetas de stack e Partilhar feedback no portal web Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: pt
sourceHash: "17d41d0fb69cd96a"
sourceCommit: "22965a8093b04bca39db5ec0fa47924c44ed51c9"
---

# Operações agênticas

As operações agênticas transformam os problemas nas máquinas de uma equipa em trabalho que a equipa pode ver e tratar: um serviço parado, um contentor em ciclo de falhas, uma cópia de segurança falhada, um componente exposto ou um agente avariado abrem cada um uma conversa partilhada. As verificações que os encontram são determinísticas e não chamam nenhum modelo. Um modelo só corre depois do clique de uma pessoa.

## Deteções

Cada problema é uma deteção com uma fonte, um código, uma gravidade e um assunto. As fontes são advisory, health, backup, forensics e feedback. A gravidade é info, warning, error ou critical.

Cada código corresponde a uma classe de correção que decide a autonomia do agente:

- **Auto-safe.** Reparações de baixo risco, como reiniciar um contentor ou limpar imagens não usadas. Podem correr com um membro da equipa presente e dentro de uma janela sem supervisão.
- **Auto-with-backup.** Só corre depois de um snapshot bem-sucedido e só depois de uma pessoa responder ao cartão de pergunta.
- **Operator-only.** A conversa imprime o comando exato e nunca o executa.

Toda a estratégia de correção de um aviso fica fora das classes automáticas e é sempre perguntada. Consulte [Avisos de segurança](/pt/docs/security-advisories).

O servidor guarda códigos, gravidades, estados e assuntos com hash, pelo que as contagens e as listas de conversas sobrevivem a um recarregamento, ao dispositivo de outro membro e a um desbloqueio expirado. Os nomes de repositórios e contentores, as linhas de registo e todos os outros detalhes ficam no corpo encriptado da conversa e só são legíveis depois de a configuração ser desbloqueada.

Uma deteção está open, fixing, fixed, snoozed ou dismissed. Uma deteção que desaparece atualiza a sua conversa para resolvida e mantém-na.

As falhas de cópia de segurança chegam como um código de motivo de uma lista fixa, por exemplo armazenamento inacessível, autenticação falhada, quota excedida, snapshot falhado ou tempo esgotado. O detalhe em texto livre é encriptado na máquina para a chave pública da configuração e nunca sai dela em claro.

## O babysitter da equipa

Um administrador da equipa define o intervalo de verificação nas definições da equipa: desativado, a cada 15 minutos, 30 minutos, 1 hora ou 4 horas. O valor predefinido é desativado.

As verificações correm no navegador de um membro da equipa que tenha a consola aberta e desbloqueada. Sem esse membro, nada corre. Com um intervalo de 1 hora, um contentor que parou às 09:10 abre uma conversa até às 10:10.

Cada equipa tem uma concessão de verificação. Uma sessão desbloqueada reclama-a, renova-a a cada minuto e liberta-a ao bloquear ou fechar. A sessão de um segundo membro vê a concessão e fica inativa, pelo que uma verificação nunca corre duas vezes. Se o titular fechar o separador, a concessão expira e outra sessão desbloqueada assume.

Uma execução lê o estado das máquinas, o estado dos repositórios, a análise forense dos contentores que falham e o estado das cópias de segurança da equipa, associa cada resultado a uma deteção e envia ao servidor apenas códigos, gravidades e assuntos com hash.

## Conversas automatizadas

Cada deteção aberta, nova ou alterada, abre ou atualiza exatamente uma conversa automatizada. A conversa começa com texto determinístico construído a partir da deteção, por exemplo o contentor, o seu repositório, o código de saída e as últimas linhas do registo.

As conversas automatizadas são partilhadas com toda a equipa e listadas na secção **Automatizadas** do histórico de conversas, acima de Afixadas, com a gravidade e o estado de cada uma. Qualquer membro pode abrir uma e escrever-lhe.

Uma resposta é o clique de consentimento que inicia o modelo no fornecedor de IA desse membro. Uma correção auto-safe aparece como uma ação de um clique. Qualquer outra correção passa pelo cartão de pergunta, e um cartão marcado para o aprovador é respondido por um administrador da equipa. Consulte [Aprovações](/pt/docs/security-advisories#approvals).

Uma reclamação marca o membro que trabalha numa deteção, para que um segundo membro veja quem está a tratar dela e se junte à mesma conversa em vez de iniciar outra.

## A janela sem supervisão

Por predefinição, nada acontece enquanto ninguém está presente. Um administrador da equipa pode permitir que o agente continue a trabalhar durante uma janela fixa.

Ao desbloquear, o administrador assinala **Deixar o agente trabalhar enquanto ninguém estiver presente** e escolhe 8, 12 ou 24 horas. A caixa de perigo tem de ser assinalada primeiro. A caixa começa por assinalar, e a aceitação é registada com a versão do texto, a hora, o utilizador e a organização. Uma nova versão do texto volta a perguntar antes da utilização seguinte.

Durante a janela:

- O executor mantém a chave de configuração apenas em memória, nunca em disco, até a janela terminar.
- Executa as verificações no intervalo da equipa e aplica apenas correções auto-safe.
- Qualquer outra correção, qualquer estratégia de aviso e qualquer escolha que possa perder dados aguarda como cartão de pergunta na conversa automatizada, e os administradores da equipa recebem um aviso e um alerta.
- O executor envia um heartbeat a cada 2 minutos. Uma janela sem heartbeat durante 10 minutos é marcada como parada, abre-se uma deteção agent-stopped e são alertados o administrador que a abriu e os administradores da equipa.

No fim da janela, o executor não inicia trabalho novo e pergunta ao administrador que a abriu: continuar até a tarefa atual terminar, ou remover o contentor já. Continuar deixa a tarefa em curso terminar durante no máximo 2 horas e depois remove o contentor. Em ambos os casos a chave é descartada e o histórico de conversas do agente é mantido.

### Riscos

Enquanto ninguém vigia, o agente pode parar um serviço, apagar dados que uma correção toca ou aplicar uma alteração errada. A Rediacc usa IA, e a IA pode cometer erros. Os Termos da Rediacc aplicam-se a tudo o que o agente faz numa janela.

O modo permanece desativado em todas as instalações até o texto de consentimento em vigor ser marcado como revisto pela Rediacc. Até lá, a opção fica desativada com esse motivo.

Os passos que perdem dados nunca são cobertos por uma janela, uma autorização ou uma concessão. Cada um faz a sua própria pergunta quando é executado.

## A chave de máquina permanente

Um proprietário da organização pode optar, em alternativa, por uma chave guardada na máquina que desbloqueia uma cópia da chave da organização para verificações sem supervisão e sem janela. Tem o mesmo limite auto-safe e a mesma barreira de revisão.

O seu texto de perigo é mais rigoroso: a chave na máquina pode ler todas as configurações da organização até ser revogada. A aceitação é registada em separado, a chave é listada com um botão Revogar, e uma chave roubada é uma violação de que o proprietário é informado através do aviso de violação existente. Deve ser ativada apenas numa máquina de confiança física e administrativa.

## Etiquetas de stack

As etiquetas de stack nomeiam os componentes que um repositório executa, por exemplo nginx, postgres ou php. Indicam à Rediacc que alertas de segurança dizem respeito ao repositório, para que uma correção urgente chegue primeiro à equipa certa e o agente parta do componente certo. São guardadas sem encriptação.

As etiquetas vêm de uma lista fixa de componentes que os avisos usam. Há duas formas de as definir:

- **Propor etiquetas.** Um clique num repositório inicia uma breve conversa com o agente, que lê os ficheiros compose, as imagens, os processos em execução e os gestores de pacotes. Um documento que apenas menciona uma tecnologia não é prova: uma etiqueta precisa de um processo em execução, uma camada de imagem ou um pacote instalado. Cada etiqueta proposta traz uma linha de evidência.
- **Escolher manualmente.** Qualquer componente da lista pode ser adicionado ou removido sem o agente.

A proposta é mostrada antes de se guardar o que quer que seja. Cada etiqueta é aprovada, editada ou rejeitada.

## Partilhar feedback

**Partilhar feedback** está no menu mais do compositor, com o seu próprio ícone. Quando um executor falha, um turno dá erro ou ocorre um erro de página, a conversa mostra um pequeno cartão a perguntar se se quer partilhar feedback. Não há nenhuma chamada ao modelo até o cartão ser clicado.

O agente entrevista o utilizador através de cartões de pergunta: o que era esperado, o que correu mal e como poderia ser melhor. Depois redige um relatório com os detalhes sensíveis removidos. O rascunho pode ser editado, e nada é enviado à Rediacc até ser aprovado. Uma conversa que continha uma falha real produz sempre um rascunho que nomeia a falha.

## A nota de IA

Uma linha sob a barra da conversa diz «A Rediacc usa IA e pode cometer erros.» e liga a esta página.
