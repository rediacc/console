---
title: Modelo de Segurança
description: Quem pode ver o quê no armazenamento de configuração, como as chaves são delimitadas, como os comandos perigosos são aprovados, a que os agentes podem aceder e o que é recuperável.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: pt
sourceHash: "40c46bd4e0729add"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Modelo de Segurança

Esta página explica o que o armazenamento de configuração protege, que chave abre o quê, como os comandos perigosos são aprovados e a que cada tipo de chamador pode aceder. Para os passos de configuração, veja [Armazenamento de Configuração](/pt/docs/config-storage); para sessões e tokens, veja [Segurança da Conta e API](/pt/docs/account-security).

## A regra

Uma chave da organização (a CEK) encripta as configurações de todas as equipas. O servidor guarda apenas texto cifrado e nunca detém a CEK, o segredo de desbloqueio de um membro nem a chave privada de um membro, pelo que nunca desencripta uma configuração.

## Quem pode ver o quê

![Hierarquia de chaves](/img/security-key-hierarchy.svg)

*O servidor detém as chaves do SDK e da frase-passe da organização; só os membros abrem a CEK.*

![Quem pode ver o conteúdo da configuração](/img/security-who-can-see.svg)

*O que cada tipo de atacante consegue ler.*

Uma configuração guardada é encriptada em três camadas. A camada exterior e a interior são geridas por chaves do servidor. A camada do meio é a chave própria da configuração sob a CEK, que só os membros abrem: a chave de desbloqueio de um membro abre a sua chave privada pessoal, e esta abre a sua cópia selada da CEK.

| O atacante detém | Vê o conteúdo da configuração | Porquê |
|---|---|---|
| Apenas uma cópia da base de dados | Não | Os blobs de configuração vivem no armazenamento de objetos, não na base de dados |
| A base de dados e o armazenamento de objetos | Não | A camada da frase-passe da organização precisa de um segredo do Worker, e a camada da CEK precisa da chave de desbloqueio de um membro |
| Um comprometimento total do servidor | Não | As camadas do servidor caem, mas não há CEK, segredo de desbloqueio nem chave privada no servidor |
| O dispositivo de um membro removido | O que já foi descarregado | A próxima troca de chave não lhe dá nada |
| Um URL de agente divulgado | Uma configuração, como esse utilizador | Ver [Agentes e MCP remoto](#agents-and-remote-mcp) |

O servidor continua a ver metadados (ids de configuração, equipas, versões, carimbos de data/hora, tamanhos de blob) e pode recusar, atrasar ou eliminar pedidos. Cada blob está associado ao seu armazém, configuração, equipa e versão, pelo que o servidor não consegue trocar nem editar um sem ser detetado, e a CLI recusa uma versão mais antiga do que uma que já viu.

## Âmbito das chaves

![Âmbito das chaves](/img/security-key-scope.svg)

*Um armazém e uma CEK por organização; as equipas são controlo de acesso, não chaves separadas.*

- Um armazém de configuração por organização e uma CEK por armazém. As equipas são controlo de acesso do lado do servidor, não isolamento criptográfico.
- Cada membro tem um par de chaves pessoal. A CEK é selada com a sua metade pública, e cada chave de desbloqueio do membro (passkeys com PRF e o código de recuperação) abre a metade privada.
- Cada configuração tem a sua própria chave de conteúdo sob a CEK. Uma concessão a um agente leva a chave de conteúdo de uma só configuração, pelo que nenhuma outra se abre com ela.
- A política de autorização de cada configuração é um registo separado, sob uma chave derivada da CEK.
- Um segredo de máquina inscreve uma máquina headless e atua como o membro que o gerou.

## Funções das passkeys

| Função | Passkey | Finalidade |
|---|---|---|
| Chave de desbloqueio | Uma passkey com PRF: chave de segurança, telemóvel, Porta-chaves do iCloud, Google Password Manager, 1Password | Abre a configuração |
| Chave de aprovação | Qualquer passkey, incluindo o Bitwarden | Assina aprovações; nunca abre a configuração |

Por predefinição, uma passkey faz as duas coisas quando consegue desbloquear. Um membro, ou a organização, pode exigir uma chave de aprovação separada. Cada membro guarda o código de recuperação e uma segunda chave de desbloqueio.

## Aprovações

- **Modo seguro (predefinição).** Um toque por comando perigoso. Cada aprovação assina exatamente esse comando e vale uma vez.
- **Dangerously allow.** A organização ativa-o (desligado por predefinição). Um membro liga-o por um período de 15 minutos a 8 horas; enquanto estiver ligado, aparece uma faixa, e termina quando a configuração bloqueia.
- **Pergunta sempre.** Repositórios grand, eliminação de repositórios inteiros e todos os comandos propostos por uma IA.
- **Rotinas agendadas.** As verificações de segurança e CVE, os backups e as verificações de estado aplicam apenas os tipos de correção que um administrador aprovou previamente, nas máquinas e repositórios aprovados para eles; tudo o resto espera por uma pessoa.

## Troca de chave

Trocar a CEK sela a nova chave para todos os membros atuais automaticamente, volta a encriptar cada configuração, o seu histórico e a sua política, e substitui o segredo do próprio servidor. Os membros removidos não recebem nada. Os administradores comparam um código de verificação curto com cada membro para confirmar que o servidor entregou a chave real do membro. Uma organização pode optar, em alternativa, por voltar a convidar todos os membros após uma troca de chave.

## O serviço de comandos

O serviço de comandos executa comandos para a [consola web](/pt/docs/web-console) (ver [Proxy e Executor](/pt/docs/proxy-and-executor)).

- O navegador verifica a chave assinada do serviço, fixada na aplicação web e na CLI, antes de selar o que quer que seja para ele.
- O que o navegador sela fica associado à sessão, à organização e ao destino. As sessões terminam após 30 minutos de inatividade e, no máximo, às 8 horas.
- Cada comando e a sua saída são selados de ponta a ponta. O serviço alojado recebe apenas o que cada comando precisa, e o trabalho sem supervisão recebe apenas as máquinas e repositórios aprovados para ele.
- Uma máquina sem identidade de anfitrião registada é recusada até um administrador a registar uma vez (analisar e depois confirmar).

O serviço alojado só vê o que um comando precisa, durante minutos. Um serviço autoalojado e a CLI correm nos próprios anfitriões da organização, pelo que nenhum sistema da Rediacc vê um segredo.

## Acesso às máquinas

As pessoas chegam às máquinas com passes de máquina de curta duração: certificados SSH de cerca de 8 horas emitidos por uma autoridade que os administradores detêm. Um membro removido perde o acesso às máquinas quando o seu passe expira, ou de imediato através do corte de emergência.

## Agentes e MCP remoto

![Fluxo do MCP remoto](/img/security-remote-mcp-flow.svg)

*Uma chamada de cliente passa pelo Worker de MCP até ao executor da organização; uma concessão expirada devolve o cliente para voltar a autorizar.*

Uma concessão a um agente é o titular da chave por trás de um URL de MCP remoto. Leva a chave de conteúdo de uma configuração e as chaves de política da configuração da equipa da concessão e da configuração ao nível da organização, nunca a CEK, pelo que um agente lê exatamente o que a sua pessoa lê.

- **Duração.** Um URL vive 7 dias por predefinição e 30 no máximo, e depois expira ou é revogado. Uma concessão expirada é recusada e o cliente volta a autorizar.
- **Âmbito.** Uma concessão chega a uma configuração e pertence a uma região (eu, us ou asia). Um URL apresentado a outra região é recusado, com a região correta indicada, e nunca é reencaminhado. As instalações on-premise são uma única região.
- **Política.** Um agente só atua onde a adesão voluntária de uma pessoa e o teto da política o permitem em conjunto, e cada comando perigoso que propõe aguarda a aprovação de uma pessoa. Um agente não pode editar a política, ler valores secretos nem alargar a sua própria concessão.
- **Raio de impacto.** Um URL divulgado atua como esse utilizador na sua única configuração até expirar ou ser revogado.

A saída das ferramentas chega ao fornecedor de modelos que o utilizador liga, que a Rediacc não escolhe.

### On-premise

Não há Cloudflare no caminho. Os segredos do Worker da cloud passam a ser variáveis de ambiente ou configuração no anfitrião do cliente, pelo que o acesso ao anfitrião substitui a fronteira dos segredos do Worker da tabela acima, e as chamadas de ferramentas correm no próprio serviço de comandos do cliente.

## Política

![Teto da política](/img/security-policy-ceiling.svg)

*Um agente só atua onde a adesão humana e a intersecção das políticas da organização e da equipa o permitem em conjunto.*

A política é um registo separado, selado por entrada de configuração com dados autenticados que associam armazém, configuração, equipa, versão e geração da chave. O servidor não a consegue ler, e um registo repetido ou trocado falha a sua etiqueta de integridade.

Só um proprietário ou administrador da organização escreve a política da organização, e só um administrador de equipa (ou um proprietário ou administrador) escreve a política dessa equipa. Uma escrita exige 2FA, uma sessão elevada e uma aprovação. Todos os membros e todos os serviços de comandos que os servem leem-na. Uma chave que a organização bloqueia é ignorada na política de uma equipa.

## No navegador

- A CEK fica dentro de um worker em segundo plano e não pode ser exportada.
- As páginas mostram os segredos mascarados e revelam um valor de cada vez, durante 2 minutos.
- Uma política de segurança de conteúdo estrita só permite scripts da própria origem da aplicação web.

O que nenhum desenho consegue impedir: as ferramentas de programador no próprio navegador desbloqueado de uma pessoa, um script que corre na página enquanto está desbloqueada, uma aplicação web maliciosa servida por um servidor não fiável e as extensões do navegador com acesso à página.

## O que é recuperável

![Caminhos de desbloqueio e recuperação](/img/security-unlock-recovery.svg)

*Todos os métodos de desbloqueio terminam na CEK, e o kit de recuperação é obrigatório.*

| Situação | Recuperação |
|---|---|
| Dispositivo perdido | Desbloquear com a segunda chave de desbloqueio e depois adicionar um substituto |
| Chaves de desbloqueio perdidas | Desbloquear com o kit de recuperação e depois inscrever uma nova passkey |
| Kit perdido | Regenerá-lo a partir de uma chave de desbloqueio que funcione; a impressão antiga deixa de servir |
| Tudo perdido | Um proprietário ou administrador volta a adicionar o membro |
| O último titular de chave perde tudo | Irrecuperável, e por isso se pede uma segunda chave de desbloqueio e um segundo titular de chave |
| Membro removido | As suas chaves e tokens desaparecem de imediato; a próxima troca de chave não lhe dá nada |

O servidor recusa eliminar uma chave de desbloqueio, remover um membro ou aceitar a saída de um membro se isso deixasse menos de dois titulares de chave e nenhum código de recuperação.
