---
title: Armazenamento de Configuração
description: Sincronização encriptada da configuração da CLI entre dispositivos e membros da equipa, com chaves de desbloqueio, aprovações e configurações por equipa
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: pt
sourceHash: "4c513bd346920baf"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Armazenamento de Configuração

O armazenamento de configuração mantém as configurações da CLI de uma organização sincronizadas entre dispositivos e membros da equipa. As configurações são encriptadas no dispositivo antes do envio, pelo que o servidor guarda apenas texto cifrado e nunca tem uma chave que abra alguma. A página [Segurança](/pt/docs/config-storage-security) explica contra o que isso protege e contra o que não protege.

## Como funciona

- **Chave da organização.** Uma chave encripta as configurações de todas as equipas. Cada membro tem uma cópia selada.
- **Chaves de desbloqueio.** Uma passkey PRF ou o código de recuperação. Qualquer uma abre a configuração.
- **Chaves de aprovação.** Qualquer passkey. Assina os comandos perigosos e nunca abre a configuração.

O desbloqueio é por dispositivo. Depois de um desbloqueio, o trabalho diário com a CLI não exige nenhum toque na passkey.

## Configurar

Pré-requisitos: autenticação de dois fatores na conta, um fornecedor de passkeys com suporte PRF (ou um telemóvel por QR) e Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+.

1. Abra **Config Storage** na barra lateral do portal e clique em **Set Up Config Storage**.
2. Registe uma chave de desbloqueio e clique em **Create config store**.
3. Guarde o **kit de recuperação**. A configuração não termina sem ele.
4. Adicione uma segunda chave de desbloqueio, para que perder um dispositivo não signifique ficar bloqueado.
5. Ligue a CLI:

```bash
rdc vault enable
```

O comando imprime uma ligação e um código de emparelhamento. Abra a ligação num navegador com sessão iniciada na mesma conta, confirme o código e desbloqueie. Os detalhes estão em [Inscrição e sincronização](/pt/docs/config-storage-sync).

## Chaves de desbloqueio e chaves de aprovação

Por omissão, uma passkey faz os dois papéis quando consegue desbloquear. Um membro ou a organização inteira pode exigir uma chave de aprovação separada. A compatibilidade das passkeys e o kit de recuperação estão em [Chaves e recuperação](/pt/docs/config-storage-keys).

## Aprovações

Um comando perigoso altera ou elimina dados numa máquina ou num repositório.

- **Modo seguro (predefinido).** Cada comando perigoso pede um toque na chave de aprovação, válido uma só vez para esse comando.
- **Dangerously allow.** Desativado por omissão. Um proprietário ou administrador ativa-o para a organização, e depois um membro liga-o durante 15 minutos a 8 horas. Um aviso permanece visível até terminar.
- **Pergunta sempre.** Os repositórios grand, as eliminações de repositórios inteiros e todos os comandos propostos por uma IA perguntam em todos os modos.

## Configurações por equipa

Uma definição da organização decide quantas configurações uma equipa pode ter. Um proprietário ou administrador altera-a na página Config Storage depois de confirmar a sua identidade.

| Definição | Comportamento |
|---|---|
| **One** (predefinido) | Cada equipa tem uma única configuração. |
| **Several** | Uma equipa pode ter mais do que uma. |

- As organizações que já tinham várias configurações para uma equipa começam em **Several**. Voltar a **One** é recusado enquanto alguma equipa tiver mais do que uma.
- A primeira configuração de uma equipa é a sua **predefinida**, e a consola abre-a. Eliminar a predefinida promove a configuração restante mais antiga da equipa.
- Em **One**, o `rdc vault enable` numa equipa que já tem uma configuração oferece-se para a associar. Sem terminal, termina com um erro que indica o id da configuração. Execute de novo com `--config-id <id>` para associar.

## Nomear configurações

Uma configuração pode ter um nome, como `prod-eu`. O nome é encriptado no navegador ou na CLI antes do envio, por isso o servidor guarda apenas texto cifrado e nunca o lê. Os nomes são únicos dentro de uma equipa, comparados sem distinguir maiúsculas nem espaços a mais, e têm de 1 a 64 caracteres. Uma configuração sem nome mostra o seu id curto.

```bash
rdc vault enable --name prod-eu
```

- **Nome existente.** A CLI associa-se à configuração com esse nome na equipa, sem perguntar.
- **Nome novo.** A CLI cria uma configuração com esse nome.
- **Nome já usado.** O comando termina e indica o id da configuração existente. Escolha outro nome ou passe `--config-id <id>` para associar.
- **Predefinição.** Sem `--name`, usa-se o nome da configuração local.

No portal, **Name it** dá nome a uma configuração sem nome e renomear altera-o. Uma mudança de chave volta a encriptar todos os nomes.

## Ainda não disponível

O isolamento por equipa (um armazenamento e uma chave separados por equipa) e a escolha de outra configuração predefinida a partir do portal ainda não estão disponíveis. Até lá, as configurações de todas as equipas partilham uma só chave da organização, e o âmbito por equipa é um controlo de acesso do lado do servidor e não um isolamento criptográfico.

## Relacionado

- [Chaves e recuperação](/pt/docs/config-storage-keys), passkeys, kit de recuperação, membros e mudança de chave
- [Inscrição e sincronização](/pt/docs/config-storage-sync), inscrição sem interface, leituras offline, versões
- [Segurança](/pt/docs/config-storage-security), proteção, limites e resolução de problemas
- [Modelo de Segurança](/pt/docs/security-model), quem pode ver o quê
- [Consola Web](/pt/docs/web-console), desbloqueio no navegador
