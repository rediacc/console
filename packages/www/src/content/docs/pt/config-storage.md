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
sourceHash: "3e4b39aca00657ee"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Armazenamento de Configuração

O armazenamento de configuração mantém as configurações da CLI de uma organização sincronizadas entre dispositivos e membros da equipa. As configurações são encriptadas no dispositivo antes do envio, pelo que o servidor guarda apenas texto cifrado e nunca tem uma chave que abra alguma. A página [Segurança](/pt/docs/config-storage-security) explica contra o que isso protege e contra o que não protege.

## Como funciona

- **Chave da organização.** Uma chave encripta as configurações de todas as equipas, a menos que o [isolamento por equipa](#team-isolation) esteja ativo. Cada membro tem uma cópia selada.
- **Formas de desbloquear.** Uma chave de desbloqueio, que é uma passkey que abre o cofre, ou o código de recuperação. Qualquer uma das duas opções abre a configuração.
- **Chaves de aprovação.** Qualquer passkey. Assina os comandos perigosos e nunca abre a configuração.

O desbloqueio é por dispositivo. Depois de um desbloqueio, o trabalho diário com a CLI não exige nenhum toque na passkey.

## Configurar

Pré-requisitos: autenticação de dois fatores na conta, um fornecedor de passkeys com suporte PRF (ou um telemóvel por QR) e Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+.

1. Abra **Cofre** nas definições do portal e clique em **Configurar o cofre**.
2. Registe uma chave de desbloqueio e clique em **Criar armazenamento de configuração**.
3. Guarde o **kit de recuperação**. A configuração não termina sem ele.
4. Adicione uma chave de aprovação separada noutro dispositivo, para que as aprovações continuem a funcionar se um dispositivo se perder.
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
- **Permitir por sua conta e risco.** Desativado por omissão. Um proprietário ou administrador ativa-o para a organização, e depois um membro liga-o durante 15 minutos a 8 horas. Um aviso permanece visível até terminar.
- **Não abrangido.** Os repositórios grand e as eliminações de repositórios inteiros também perguntam enquanto Permitir por sua conta e risco está ligado, e Permitir por sua conta e risco não abrange os comandos que uma IA propõe. A IA pergunta-lhe antes de alguns passos, e outros passos podem correr sem uma pergunta.

## Configurações por equipa

Uma definição da organização decide quantas configurações uma equipa pode ter. Um proprietário ou administrador altera-a na página Cofre depois de confirmar a sua identidade.

| Definição | Comportamento |
|---|---|
| **Uma** (predefinido) | Cada equipa tem uma única configuração. |
| **Várias** | Uma equipa pode ter mais do que uma. |

- As organizações que já tinham várias configurações para uma equipa começam em **Várias**. Voltar a **Uma** é recusado enquanto alguma equipa tiver mais do que uma.
- A primeira configuração de uma equipa é a sua **predefinida**, e a consola abre-a. Eliminar a predefinida promove a configuração restante mais antiga da equipa.
- Em **Uma**, o `rdc vault enable` numa equipa que já tem uma configuração oferece-se para a associar. Sem terminal, termina com um erro que indica o id da configuração. Execute de novo com `--config-id <id>` para associar.

## Nomear configurações

Uma configuração pode ter um nome, como `prod-eu`. O nome é encriptado no navegador ou na CLI antes do envio, por isso o servidor guarda apenas texto cifrado e nunca o lê. Os nomes são únicos dentro de uma equipa, comparados sem distinguir maiúsculas nem espaços a mais, e têm de 1 a 64 caracteres. Uma configuração sem nome mostra o seu id curto.

```bash
rdc vault enable --name prod-eu
```

- **Nome existente.** A CLI associa-se à configuração com esse nome na equipa, sem perguntar.
- **Nome novo.** A CLI cria uma configuração com esse nome.
- **Nome já usado.** O comando termina e indica o id da configuração existente. Escolha outro nome ou passe `--config-id <id>` para associar.
- **Predefinição.** Sem `--name`, usa-se o nome da configuração local.

No portal, **Dar nome** dá nome a uma configuração sem nome e renomear altera-o. Uma mudança de chave volta a encriptar todos os nomes.

## Alterações de outros membros

Quando outro membro faz push, o portal toma conhecimento da nova versão em cinco minutos, ou de imediato ao receber o foco, e todos os leitores veem quem a escreveu.

- **Toast.** Um portal desbloqueado carrega sozinho a versão mais recente e mostra um toast como `v43 by <name>, 2 min ago: machines/x changed`, com os dois primeiros caminhos alterados e a contagem dos restantes. Uma alteração da própria pessoa, feita noutro computador ou com a CLI, aparece como `v43 by you, outside this tab`. Quando o nome não é conhecido, aparece `a member of the organization`.
- **Bloqueado.** Um portal bloqueado não carrega nada e mostra `Config changed (v43 by <name>). Unlock to load.`, uma vez por versão, com as mesmas palavras para uma alteração da própria pessoa.
- **Fusão no editor.** O editor de configuração nunca substitui alterações não guardadas. Mostra um banner a indicar que existe uma versão mais recente e faz a fusão ao guardar: as edições de campos diferentes combinam-se, e um campo alterado nos dois lados é listado para que cada linha mantenha a edição própria ou adote a outra versão. Guardar fica desativado até cada linha ser escolhida e o resultado passar a verificação do esquema.
- **CLI.** O `rdc vault status` mostra a versão em cache e a do servidor, com quem a escreveu e quando. Offline, imprime `serverVersion: unknown`. Um push que continua em conflito após três tentativas indica a versão do servidor e o autor e remete para `rdc vault refresh`.

## Isolamento por equipa

Por predefinição, as configurações de todas as equipas partilham uma chave da organização, e o servidor decide quem lê cada equipa. Com o isolamento por equipa ativo, cada equipa tem o seu próprio armazenamento de configurações e a sua própria chave, por isso um membro de uma equipa não tem nenhuma chave para as configurações de outra equipa.

A passagem de uma organização para um armazenamento por equipa não está disponível nesta versão. Uma organização que já tinha passado mantém os armazenamentos das equipas e pode voltar atrás.

### O que os membros veem

- **Portal.** O desbloqueio seguinte abre os armazenamentos das equipas do membro. Quando o membro abre um armazenamento pela primeira vez, o portal pede o seu código do cofre, que um proprietário ou administrador lê em voz alta numa chamada ou pessoalmente.
- **CLI.** O primeiro comando após a alteração informa que a configuração mudou de sítio. Se o dispositivo já tiver acesso ao armazenamento da equipa, basta executar o comando novamente. Caso contrário, a mensagem mostra o comando `rdc vault enable` a executar.

### Desativar

Só um proprietário o pode fazer, em `/account/config-storage/isolation` no portal, com **Desativar o isolamento de equipas**. O navegador move cada versão guardada de volta para o armazenamento da organização e elimina os armazenamentos das equipas. Antes disso, o proprietário escreve o código de cada membro que só tinha o armazenamento de uma equipa. A página mostra depois a ligação com a qual esses membros abrem o armazenamento da organização.

As configurações de equipa ficam só de leitura até a mudança terminar. Se o separador fechar, volta-se a abrir a página: ela continua com as equipas que faltam.

### O que não protege

- **Cópias anteriores.** Quem tinha a chave da organização antes da alteração continua a poder abrir cópias feitas antes dela, como uma cache offline ou uma cópia de segurança. O isolamento protege o que é escrito depois.
- **A configuração ao nível da organização.** Não está isolada, por isso um segredo que uma equipa não pode ver não deve estar lá.
- **Proprietários e administradores.** Podem abrir o armazenamento de todas as equipas.
- **Um servidor hostil.** Fornece o código do portal, pelo que poderia ler o que o navegador decifra.

Após a alteração, [muda-se a chave da organização](/pt/docs/config-storage-keys#change-the-organization-key), para que a chave antiga de ex-membros deixe de abrir a configuração ao nível da organização.

## Ainda não disponível

- Escolher no portal outra configuração predefinida.
- A passagem de uma organização para um armazenamento de configurações por equipa.

## Relacionado

- [Chaves e recuperação](/pt/docs/config-storage-keys), passkeys, kit de recuperação, membros e mudança de chave
- [Inscrição e sincronização](/pt/docs/config-storage-sync), inscrição sem interface, leituras offline, versões
- [Segurança](/pt/docs/config-storage-security), proteção, limites e resolução de problemas
- [Modelo de Segurança](/pt/docs/security-model), quem pode ver o quê
- [Consola Web](/pt/docs/web-console), desbloqueio no navegador
