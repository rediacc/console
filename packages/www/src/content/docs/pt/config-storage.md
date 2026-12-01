---
title: Armazenamento de Configuração
description: Sincronização de configuração encriptada no dispositivo, com chaves de desbloqueio, chaves de aprovação e kit de recuperação
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: pt
sourceHash: "d7d21ab1892d2c84"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Armazenamento de Configuração

O armazenamento de configuração mantém as configurações da CLI de uma organização sincronizadas entre dispositivos e membros da equipa. Uma chave da organização encripta no dispositivo as configurações de todas as equipas, e o servidor guarda apenas texto cifrado. O servidor nunca detém a chave da organização, pelo que nunca desencripta uma configuração. A secção [Segurança](#security) explica exatamente contra o que isto protege e contra o que não protege.

## Como as chaves se combinam

- **Chave da organização.** Uma chave por organização abre todas as configurações. Cada membro tem a sua própria cópia selada.
- **Par de chaves pessoal.** Cada membro tem um par de chaves pessoal. A chave da organização é selada com a sua metade pública, e as chaves de desbloqueio do membro abrem a metade privada.
- **Chaves de desbloqueio.** Uma passkey com suporte PRF ou o código de recuperação. Qualquer uma das chaves de desbloqueio de um membro abre a configuração.
- **Chaves de aprovação.** Qualquer passkey. Uma chave de aprovação assina as aprovações de comandos perigosos e nunca abre a configuração.

## Chaves de desbloqueio e chaves de aprovação

| Função | Que passkeys | O que faz |
|------|----------------|--------------|
| **Chave de desbloqueio** | Uma passkey que consegue produzir um segredo PRF: uma YubiKey ou outra chave de segurança FIDO2, um telemóvel através de QR, o Porta-chaves do iCloud, Google Password Manager, 1Password | Abre a configuração |
| **Chave de aprovação** | Qualquer passkey, incluindo o Bitwarden | Aprova ações perigosas com uma assinatura |
| **Código de recuperação** | Um código gerado `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` num kit impresso ou descarregado | Abre a configuração quando não há nenhuma passkey à mão |

Por predefinição, uma passkey faz as duas coisas quando consegue desbloquear. Um membro pode exigir para si uma chave de aprovação separada, e uma organização pode exigi-la a todos, para que um portátil desbloqueado nunca baste, por si só, para aprovar um comando perigoso.

Cada membro guarda o código de recuperação e acrescenta uma segunda chave de desbloqueio, como uma chave de segurança ao lado do telemóvel, para que perder um dispositivo não signifique ficar de fora. As chaves de desbloqueio adicionam-se e removem-se na página Armazenamento de Configuração sem voltar a encriptar nada. Uma organização que queira desbloqueio apenas por hardware ativa a política **exigir passkey**, que admite apenas passkeys e códigos de recuperação.

O desbloqueio é por dispositivo: um dispositivo novo desbloqueia-se uma vez e, a partir daí, as operações diárias da CLI funcionam sem tocar numa passkey nem escrever um código de recuperação.

## Pré-requisitos

- **Autenticação de dois fatores** ativada na conta
- Uma **chave de desbloqueio**: um fornecedor de passkeys com suporte PRF no dispositivo, ou um telemóvel através de QR
- **Navegador**: Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+

## Configuração

1. Abra **Armazenamento de Configuração** na barra lateral e clique em **Configurar Armazenamento de Configuração**.
2. A lista de requisitos verifica o navegador, a 2FA e o estado da sessão.
3. Registe uma chave de desbloqueio e clique em **Criar armazenamento de configuração**. O navegador cria a chave da organização e o par de chaves pessoal e sela ambos antes de qualquer coisa chegar ao servidor.
4. Guarde o **kit de recuperação**. A configuração não termina sem ele.
5. Adicione uma segunda chave de desbloqueio e, se a organização exigir uma separada, uma chave de aprovação.

### Telemóvel através de QR

Um computador de secretária sem autenticador PRF local pode usar um telemóvel: o navegador mostra um código QR, o telemóvel aprova o pedido de passkey através de WebAuthn híbrido, e o resultado PRF desbloqueia como uma passkey local. Se um resultado PRF não abrir a chave, a página pede para voltar a inscrever a passkey em vez de comunicar um erro de desencriptação. O PRF híbrido requer iOS 18.4+ ou um Android recente.

### Kit de recuperação

Cada membro recebe um kit de recuperação na inscrição: o nome do armazenamento, o e-mail da conta, a data de criação, o código em grupos, um QR do código e os passos de recuperação. Uma verificação de gravação pede os últimos 4 carateres do código, ou a leitura do respetivo QR, antes de a inscrição continuar. Um desbloqueio com o código de recuperação notifica todos os membros do armazenamento, e o membro fica depois com o código ou substitui-o.

### Rede de segurança

O servidor recusa eliminar uma chave de desbloqueio, remover um membro ou aceitar a saída de um membro quando isso deixaria o armazenamento com menos de dois titulares de chave e sem código de recuperação. Os segredos de máquina e as concessões a agentes não contam como titulares de chave. Se o último titular de chave perder todas as chaves de desbloqueio e o kit, o armazenamento não pode ser recuperado.

## Compatibilidade de Fornecedores PRF

| Fornecedor | Chave de desbloqueio (PRF) | Chave de aprovação | Plataformas |
|----------|:----------------:|:------------:|-----------|
| YubiKey / chaves de segurança FIDO2 | ✅ | ✅ | Windows 11, macOS, Linux |
| Porta-chaves do iCloud | ✅ | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | ✅ | Android |
| 1Password | ✅ | ✅ | Android, iOS |
| Dashlane | ✅ | ✅ | Multiplataforma |
| Extensão do Bitwarden | ❌ | ✅ | Multiplataforma |
| Windows Hello | ❌ | ✅ | Windows |

## Aprovações

Um comando perigoso é aquele que altera ou elimina dados numa máquina ou repositório.

- **Modo seguro (predefinição).** Cada comando perigoso pede um toque com a chave de aprovação. A aprovação cobre exatamente esse comando, uma só vez: um parâmetro alterado ou uma segunda execução volta a perguntar.
- **Dangerously allow.** Desligado por predefinição; um proprietário ou administrador da organização ativa-o para a organização. Um membro liga-o então por um período de 15 minutos a 8 horas com uma aprovação. Uma faixa permanece em todas as páginas até terminar, e termina mais cedo se a configuração bloquear.
- **Pergunta sempre.** As alterações a repositórios grand, a eliminação de repositórios inteiros e todos os comandos propostos por uma IA pedem aprovação em qualquer modo.
- **Rotinas agendadas.** As verificações de segurança e CVE, os backups e as verificações de estado correm por si só apenas para os tipos de correção que um administrador aprovou para elas, nas máquinas e repositórios aprovados para elas. Tudo o resto espera por uma pessoa.

## Membros

Os membros são geridos em **Armazenamento de Configuração → Membros**.

- **Adicionar um membro.** O novo membro cria um par de chaves pessoal no navegador. O navegador desbloqueado de um administrador sela-lhe a chave da organização.
- **Código de verificação.** A página de membros mostra um código de verificação curto para cada membro, e o membro vê o mesmo código na sua própria página de chaves. Comparar os dois confirma que a chave entregue pelo servidor é a do próprio membro.
- **Remover um membro.** As chaves e os tokens do membro são eliminados de imediato (exige 2FA e reautenticação). Depois da próxima troca de chave, não recebe nada.

As configurações no armazenamento são delimitadas por equipa, e essa delimitação é **controlo de acesso do lado do servidor, não isolamento criptográfico**: uma chave da organização encripta as configurações de todas as equipas, e o servidor faz cumprir que equipas um membro pode ler.

## Troca de chave

Trocar a chave da organização (na página Armazenamento de Configuração, ou com `rdc vault rotate-key`):

- Sela a chave nova para todos os membros atuais automaticamente. Os membros mantêm as chaves de desbloqueio e o código de recuperação e não precisam de um novo convite.
- Volta a encriptar cada configuração, o seu histórico e a sua política, e substitui o segredo do próprio servidor.
- Não dá nada aos membros removidos.
- Termina os segredos de máquina e as concessões a agentes, que são emitidos de novo.

Uma organização pode optar, em alternativa, por **voltar a convidar após uma troca de chave**: a chave nova vai só para o administrador, e cada um dos outros membros volta a juntar-se através de um convite.

## Inscrição headless do CLI

Uma máquina sem navegador (um servidor, um runner de CI, um serviço de comandos autoalojado) inscreve-se com um segredo de máquina:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Requisitos:

- Um **segredo de máquina** gerado na página Segredos de máquina enquanto o armazenamento está desbloqueado. O segredo `RM1-` é mostrado uma única vez com o seu id, e o seu âmbito é a organização, uma equipa ou uma configuração.
- Um **token de API com o âmbito `config:enroll`**.

O segredo vem de `REDIACC_MACHINE_SECRET`, senão da entrada padrão, senão de um pedido oculto; nunca é um argumento da linha de comandos. Um segredo de máquina atua como o membro que o gerou, e revogá-lo na página Segredos de máquina interrompe as novas inscrições e os seus tokens.

## Como as chaves chegam à CLI

`rdc vault enable` entrega uma chave de dispositivo à CLI através do servidor da conta. A CLI e o navegador nunca falam entre si, por isso funciona da mesma forma num servidor sem navegador, no WSL com o navegador no Windows ou com um telemóvel.

1. Inicie sessão na CLI com `rdc auth login`. O servidor associa o pedido a essa conta.
2. A CLI imprime uma ligação e um **código de emparelhamento** como `7KQ2-M9XD-P4RT`. A ligação guarda os seus segredos depois do `#`, que os navegadores nunca enviam a um servidor.
3. Abra a ligação num navegador com sessão iniciada na mesma conta e escreva o código de emparelhamento do terminal.
4. Desbloqueie com uma chave de desbloqueio. O navegador sela uma chave de dispositivo para a CLI, e o servidor retransmite um blob que não consegue ler.
5. A CLI guarda a chave de dispositivo no porta-chaves do sistema operativo e indica o sucesso.

O pedido expira ao fim de 10 minutos, e **Ctrl+C** na CLI cancela-o. O código de emparelhamento é derivado da chave dentro da ligação, pelo que uma ligação trocada falha a comparação e nada é libertado.

## Ativação e leituras offline

`rdc vault enable` liga a configuração ativa ao armazenamento. Quando o armazenamento está vazio, a ativação preenche-o a partir da configuração local e volta a descarregá-la para provar o percurso completo. Quando o armazenamento já tem conteúdo, a ativação concilia-se com ele e aborta perante uma divergência real, a menos que `--force` seja passado.

Depois de ativada, a configuração mantém uma cache de leitura encriptada:

- **As leituras funcionam offline**, com um aviso de desatualização em stderr que indica a versão e a hora em cache.
- **As escritas exigem o servidor e falham em fechado.** Se um comando de escrita teve êxito, a alteração está no servidor.
- **As edições concorrentes** a partir de duas máquinas resolvem-se com pull, repetição e push, pelo que uma edição simultânea noutro lado não é substituída.
- **Uma configuração local** (sem bloco `remote`) funciona totalmente offline.

## O que é sincronizado

Tudo numa configuração é sincronizado, incluindo o ID de rede de cada repositório, exceto estes campos locais do dispositivo: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier` e os campos de início de sessão `account.accountServer` e `account.e2ePublicKey`.

## Versões e restauro

O servidor guarda as últimas 50 versões de cada configuração.

```bash
rdc vault versions
rdc vault restore <version>
```

Um restauro publica o conteúdo antigo como uma versão nova por cima da atual, e cada dispositivo recebe-a no seu próximo pull.

## No navegador

- A chave da organização fica dentro de um worker em segundo plano do navegador e não pode ser exportada. Um único desbloqueio serve todos os separadores abertos.
- As páginas mostram os segredos mascarados. Revela-se um valor de cada vez, durante 2 minutos.
- A configuração bloqueia a pedido, ao terminar a sessão ou após o tempo de inatividade que o membro escolher (de 5 minutos a 4 horas, 30 por predefinição), limitado pelo máximo da organização. Um bloqueio termina também as sessões de comandos e o Dangerously allow.

## Segurança

**O que está protegido.** As configurações guardadas são confidenciais perante um comprometimento do armazenamento e do código do servidor: o servidor não tem chave da organização, nem segredo de desbloqueio, nem chave privada. Cada configuração está associada ao seu armazenamento, equipa e versão, pelo que o servidor não consegue trocar nem alterar nenhuma sem ser detetado.

**O que nenhum desenho consegue impedir.** As ferramentas de programador no próprio navegador desbloqueado de uma pessoa, um script que corre na página enquanto está desbloqueada, uma aplicação web maliciosa servida por um servidor não fiável e as extensões do navegador com acesso à página.

| O servidor pode | O servidor não pode |
|---|---|
| Ver ids de configuração, equipas, números de versão, carimbos de data/hora, tamanhos de blob, número e tipo de campos e endereços IP dos clientes | Ver nomes de máquinas, repositórios ou armazenamentos (estão ocultos) nem qualquer valor de configuração |
| Recusar, atrasar ou eliminar configurações e o seu histórico | Servir o conteúdo de uma configuração como se fosse de outra, nem editá-lo, sem que o dispositivo o detete |
| Servir uma versão antiga a um dispositivo que nunca viu uma mais recente | Servir à CLI uma versão mais antiga do que uma que já viu |

Outras salvaguardas:

- **Eliminar exige conhecimento.** Remover um valor confirmado exige provar que o valor era conhecido, pelo que um agente com acesso parcial não consegue descartar campos em silêncio.
- **Tokens rotativos.** Cada pedido roda o token de configuração; um token fica associado ao endereço IP da sua primeira utilização e expira ao fim de 7 dias.
- **Revogação.** Remover um membro elimina as suas chaves e tokens de imediato; o que já descarregou permanece no seu dispositivo, e a próxima troca de chave impede que uma chave que tenha guardado abra versões posteriores.

## Resolução de problemas

| Erro | Causa | Solução |
|-------|-------|-----|
| PRF não suportado | A passkey não consegue produzir um segredo PRF | Use-a como chave de aprovação; desbloqueie com um fornecedor PRF ou com um telemóvel através de QR |
| X25519 não suportado | Versão do navegador demasiado antiga | Atualize para Chrome 133+, Edge 133+, Firefox 130+ ou Safari 17+ |
| Já configurado | Já existe um armazenamento para a organização | Gira-o em /account/config-storage |
| Token expirado | Sem atividade durante 7 dias, ou a máquina mudou de rede | Renova-se através do início de sessão; caso contrário, execute `rdc auth login` ou `rdc vault enable` |
| A configuração voltou numa versão mais antiga | O servidor devolveu uma cópia mais antiga do que a que este dispositivo já viu | Tente de novo e comunique se persistir |
| Não é possível remover o último membro | Bloquearia o armazenamento de forma permanente | Adicione primeiro outro membro |
| Aprovação recusada | O comando mudou depois da aprovação, ou a aprovação já foi usada | Execute o comando de novo e aprove-o |

## Relacionados

- [Modelo de Segurança](/pt/docs/security-model), quem pode ver o quê, âmbito das chaves, aprovações e recuperação
- [Consola Web](/pt/docs/web-console), desbloqueio no navegador e execução de comandos
- [Proxy e Executor](/pt/docs/proxy-and-executor), como o serviço de comandos executa um comando
