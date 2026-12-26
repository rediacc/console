---
title: "Regiões de Dados"
description: "Onde os dados da conta são guardados, o que é garantido por região e como funciona a residência regional dos dados."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: pt
sourceHash: "5f34880b7a0065fa"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

# Regiões de Dados

Uma conta é criada numa região de dados, e os seus dados são guardados no armazenamento dessa região. A escolha é permanente: uma conta não pode mudar para outra região, e não existe nenhum caminho de migração. A região deve seguir o local onde os dados têm de residir legalmente, não o local onde estão hoje os servidores.

## Regiões

| Região | Domínio | Localização |
|---|---|---|
| Europa (UE) | `eu.rediacc.cloud` | União Europeia |
| Estados Unidos (EUA) | `us.rediacc.cloud` | Leste da América do Norte |
| Ásia-Pacífico | `asia.rediacc.cloud` | Ásia-Pacífico |

A localização é uma região da Cloudflare, não uma cidade de centro de dados, e a Cloudflare, uma empresa norte-americana, não promete uma cidade.

O produto corre nos domínios `rediacc.cloud`. A documentação e o site de marketing estão em `www.rediacc.com`, cujo seletor de região sugere uma região a partir da localização do visitante no registo e reencaminha para a região da conta no início de sessão, após uma contagem decrescente curta e cancelável. As empresas com implementação própria usam a opção "Enterprise customer?" do seletor. Só o domínio do e-mail é enviado para encontrar a região, e o endereço apenas preenche previamente a página de início de sessão.

## O que fica na região

- **Dados da conta:** e-mail, nome, organização, pertença a equipas, nomes de máquinas e o registo de auditoria. São legíveis na Cloudflare.
- **Registos de faturação e de subscrição:** plano, ativações e emissões de licenças.
- **Blobs de configuração encriptados:** encriptados no cliente, ilegíveis para o servidor.
- **Backups alojados:** encriptados antes do envio com chaves detidas pelo cliente.
- **E-mail transacional:** redefinições de palavra-passe, ligações mágicas e notificações, enviados a partir de um endpoint regional. A Ásia-Pacífico usa o endpoint da UE.

## O que é global

- **Artefactos de lançamento da CLI:** binários públicos numa CDN global.
- **Site de marketing e documentação:** servidos em todo o mundo a partir de localizações de borda.

## Infraestrutura por região

| Componente | UE | EUA | Ásia-Pacífico |
|---|---|---|---|
| Base de dados | Sugestão Europa de Leste | Sugestão Leste da América do Norte | Sugestão Ásia-Pacífico |
| Armazenamento de configuração, cópias de segurança e auditoria | Jurisdição da UE (garantida) | Sem jurisdição (melhor esforço) | Sem jurisdição (melhor esforço) |
| E-mail | Frankfurt | Virgínia | Frankfurt |

Na região da UE, o armazenamento de configurações, cópias de segurança e registo de auditoria está sujeito a uma jurisdição garantida, que a Cloudflare impõe como restrição rigorosa. A localização da base de dados e o armazenamento dos EUA e da Ásia-Pacífico usam sugestões de localização, que são de melhor esforço. A Cloudflare não garante que corram na região sugerida.

A Cloudflare continua a ser uma empresa norte-americana sujeita à lei dos EUA. Qualquer plano com conta também pode executar o serviço de conta no seu próprio servidor: consulte [Instalação On-Premise](/pt/docs/on-premise).

Cada região tem a sua própria base de dados e o seu próprio armazenamento, e não há consultas entre regiões. Três fluxos de dados atravessam-nas. O e-mail da Ásia-Pacífico sai do endpoint da UE. A telemetria de todas as regiões vai para um endpoint na UE. Se uma organização tiver aceitado o texto sobre a Rediacc AI, os seus chats seguem pela rede mundial da Cloudflare até à Anthropic. A Anthropic pode tratá-los nos Estados Unidos, na Europa, na Ásia e na Austrália, e armazena dados nos Estados Unidos. O [Acordo de Tratamento de Dados](/pt/data-processing-agreement) tem os pormenores.

## Encriptação da configuração

Os blobs de configuração são encriptados no cliente antes do envio, pelo que o servidor guarda apenas texto cifrado. Uma chave da organização encripta todas as configurações, e cada membro abre-a com uma passkey ou um código de recuperação. O servidor nunca tem essa chave. Consulte [Armazenamento de Configuração](/pt/docs/config-storage).

## Para revisão de conformidade

- Uma conta de utilizador existe numa única região.
- Cada região tem a sua própria base de dados e o seu próprio bucket de armazenamento.
- O Rediacc só armazena a chave da organização em forma selada e não a consegue abrir. O serviço de comandos alojado recebe as chaves das partes da configuração que abre ([que partes e durante quanto tempo](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Relacionado

- [Conformidade com o RGPD](/pt/docs/legal-gdpr)
- [Soberania dos Dados](/pt/docs/legal-data-sovereignty)
- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Gestão de Conta](/pt/docs/account-management)
