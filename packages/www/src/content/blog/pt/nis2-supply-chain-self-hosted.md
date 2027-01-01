---
title: "O Artigo 21(2)(d) é uma Questão de Fornecedores. O Auto-Alojamento Encurta a Resposta."
description: "O Artigo 21(2)(d) da NIS2 coloca no registo de fornecedores cada fornecedor que está no caminho dos dados. Quando as cópias de segurança e as cópias da produção correm nos servidores do próprio cliente e a chave fica com o cliente, o registo encurta e as perguntas difíceis tornam-se mais fáceis."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - supply-chain
  - self-hosted
  - sovereignty
  - compliance
featured: false
language: pt
audience: "CISOs e responsáveis de procurement em entidades essenciais ou importantes ao abrigo da NIS2 que estão a renovar contratos de cópias de segurança, de DR ou de tratamento de dados."
readerProblem: "Cada fornecedor SaaS no caminho dos dados acrescenta quatro entradas ao registo de fornecedores que o comprador tem de avaliar, monitorizar e conseguir substituir."
benefit: "Cópias de segurança, restauros e cópias da produção que correm nos servidores do próprio cliente, com a chave de encriptação na posse do cliente, para que o fornecedor de software seja uma entrada de licença e não um subcontratante de tratamento de dados."
proofSource:
  - packages/www/src/content/docs/en/architecture.md
  - packages/www/src/content/docs/en/architecture-config.md
  - packages/www/src/content/docs/en/config-storage.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/docs/en/legal-data-sovereignty.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
sourceHash: "73c45bc6de08dde5"
sourceCommit: "ba89aed61ae17a5a809f928bf9a9d4416d45f863"
translatedFrom: en
---

> **Resumo.** O Artigo 21(2)(d) da NIS2 transforma os fornecedores que estão no caminho dos dados numa questão ao nível da administração, e a maioria das soluções de cópias de segurança coloca quatro deles no registo de fornecedores de uma só vez. Quando o plano de dados corre nos servidores do próprio cliente e o cliente detém a chave, o fornecedor de software sai do caminho dos dados e o registo encolhe.
>
> - **Para quem é:** CISOs e responsáveis de procurement a renegociar acordos de cópias de segurança, de DR ou de tratamento de dados.
> - **O problema:** um fornecedor SaaS de cópias de segurança traz para o registo a sua aplicação, a sua cloud, a sua custódia de chaves e os seus subcontratantes, e o comprador só consegue negociar um contrato.
> - **O resultado:** a relação com o fornecedor passa a ser uma licença de software. O fornecedor de servidores continua no registo, como já estava.
> - **Um número:** no registo ilustrativo abaixo, a secção de cópias de segurança passa de um fornecedor crítico com quatro subcontratantes para uma entrada crítica de IaaS e uma licença não crítica.

## O problema

Em 2020, a Blackbaud, um fornecedor SaaS para organizações sem fins lucrativos e escolas, viu o seu ambiente de cópias de segurança ser comprometido. Mais de 13.000 organizações clientes foram notificadas após o facto. Os acordos que se seguiram incluíram 49,5 milhões de dólares pagos aos procuradores-gerais estaduais e uma coima de 3 milhões de dólares da SEC por divulgações enganosas. Cada um desses clientes tinha um Acordo de Tratamento de Dados, muitos tinham lido o relatório SOC 2 e muitos tinham o fornecedor num registo de riscos com um nível e um responsável. Nada disso travou a cascata, porque os dados estavam do lado do fornecedor.

### O que o 21(2)(d) pede

A diretiva pede às entidades que adotem medidas que incluam a "segurança da cadeia de abastecimento, incluindo aspetos de segurança respeitantes às relações entre cada entidade e os respetivos fornecedores ou prestadores de serviços diretos".

Há dois pontos que importam para um comprador. Primeiro, o dever recai sobre a entidade, não sobre o fornecedor: a ISO 27001 ou o SOC 2 de um fornecedor são um contributo para a avaliação de risco, não um substituto dela. Segundo, a prática esperada é mais abrangente do que o contrato. O Regulamento de Execução (UE) 2024/2690 da Comissão descreve um registo de fornecedores de TIC, classificados por criticidade, avaliados quanto ao risco para as operações e para os dados e reavaliados com uma periodicidade definida, incluindo os fornecedores dos próprios fornecedores. Na prática, cada fornecedor com acesso lógico aos dados de produção tem de estar listado, classificado, monitorizado e ser substituível. "Substituível" é onde a maioria das soluções falha.

### As quatro camadas por trás de um contrato SaaS

Quando um produto SaaS de cópias de segurança escreve um registo, há quatro camadas que lhe tocam:

1. **A aplicação do fornecedor.** O código que recebe e encaminha os dados, gerido e atualizado pelo fornecedor.
2. **A cloud do fornecedor.** A região do hyperscaler ou o datacenter onde corre, muitas vezes ao abrigo de um acordo de subcontratação.
3. **A custódia de chaves do fornecedor.** As chaves que protegem os dados em repouso. Normalmente na posse do fornecedor; as "chaves geridas pelo cliente" vivem muitas vezes num KMS de cloud que o IAM do fornecedor consegue chamar.
4. **Os subcontratantes do fornecedor.** Ferramentas de CDN, observabilidade, faturação e suporte que podem transportar os dados ou metadados sobre eles.

Cada camada é uma entrada no registo com o seu próprio histórico de incidentes. Renovar o contrato SaaS renova as quatro, e só a primeira é negociável. Os produtos SaaS de cópias de segurança modernos melhoraram a separação de chaves e oferecem chaves fornecidas pelo cliente (BYOK) nos planos mais caros, mas a forma em quatro camadas é a mesma: uma violação em qualquer camada atinge todos os clientes ao mesmo tempo, porque os dados de todos os clientes estão do mesmo lado da fronteira.

## O que muda

Com o Rediacc, o plano de dados corre em servidores que o cliente controla. A ferramenta de linha de comandos corre no posto de trabalho do operador e chega às máquinas do próprio cliente por SSH; o componente no servidor do cliente faz o trabalho aí. O operador nunca inicia sessão na infraestrutura do Rediacc para fazer cópias de segurança, restaurar ou copiar um repositório. A arquitetura está descrita em [Arquitetura](/pt/docs/architecture).

Para o registo, daqui resultam três coisas:

- **Nenhuma cloud do Rediacc no caminho dos dados.** As cópias de segurança vão para uma segunda máquina que o cliente controla, ou para o armazenamento de cópias de segurança alojado pelo Rediacc, que só recebe dados encriptados.
- **A chave fica com o cliente.** A credencial de encriptação de cada repositório é guardada na configuração do operador e, com a ferramenta de linha de comandos utilizada como aqui descrito, nunca é enviada ao Rediacc em forma legível ([Ficheiro de configuração](/pt/docs/architecture-config)). Não há custódia de chaves por terceiros, o que também significa que o Rediacc não consegue recuperar uma credencial perdida.
- **O armazenamento da configuração não consegue ler a configuração.** Quando a configuração é sincronizada através do servidor de conta, é encriptada no cliente e o servidor guarda dados que não consegue abrir ([Armazenamento da configuração](/pt/docs/config-storage)).

Para os operadores em auto-alojamento, a relação com o Rediacc é uma licença de software, não um acordo de tratamento de dados. Um fornecedor SaaS pode oferecer chaves geridas pelo cliente; não pode oferecer "não estamos no caminho dos dados".

## Como funciona na prática

Uma linha ilustrativa do registo, escrita para mostrar a forma da mudança. A empresa, o fornecedor e os números são inventados: um fabricante com 280 trabalhadores classificado como entidade importante.

| Campo | Antes: cópias de segurança SaaS |
|---|---|
| Fornecedor | Acme Backup SaaS |
| Nível | Crítico |
| Dados tratados | Base de dados de produção, dados pessoais de clientes, registos financeiros |
| Subcontratantes | AWS (eu-central-1), Datadog, Stripe, Zendesk |
| Custódia de chaves | Gerida pelo fornecedor (chaves fornecidas pelo cliente não incluídas no plano atual) |
| Plano de saída | "Exportação de dados em CSV no prazo de 30 dias após a cessação" |

| Campo | Depois: auto-alojado num fornecedor de IaaS |
|---|---|
| Fornecedores | (1) [Rediacc](/pt/legal-information), licença de software; (2) o fornecedor de IaaS |
| Nível | (1) Não crítico, sem plano de dados; (2) Crítico, plano de dados sob controlo do cliente |
| Dados tratados | (1) Nenhuns; (2) Volumes encriptados, chaves na posse do cliente |
| Subcontratantes | (1) Nenhum em uso auto-alojado; (2) os indicados no DPA do fornecedor de IaaS |
| Custódia de chaves | Cliente |
| Plano de saída | `rdc repo pull orders --from-machine backup-1` a partir da segunda máquina, ou `rdc backup restore orders@server-1 -m server-1 --as orders-restored` a partir de um snapshot guardado |

A entrada crítica passa para o fornecedor de IaaS, uma relação que a maioria das equipas já avalia e para a qual já tem um DPA. O fornecedor de software passa a ser uma entrada de licença.

## Provas

- **Caminho dos dados:** o posto de trabalho, o servidor do cliente e o destino de cópias de segurança do cliente são os únicos sítios por onde os dados do repositório passam numa instalação auto-alojada ([Arquitetura](/pt/docs/architecture)).
- **Custódia de chaves:** as credenciais dos repositórios vivem na configuração do operador; o armazenamento sincronizado da configuração só guarda dados encriptados no cliente ([Armazenamento da configuração](/pt/docs/config-storage)).
- **Mapeamento por artigo:** o que o Rediacc cobre e não cobre em cada artigo da NIS2 e da DORA é público em [NIS2 e DORA](/pt/docs/legal-nis2-dora).

## Limites

O auto-alojamento muda a lista de fornecedores; não a elimina.

- **Os outros fornecedores continuam lá.** O fornecedor de hardware ou de IaaS, o hipervisor, o sistema operativo, o registo de contentores e cada imagem base continuam a ser entradas no registo.
- **Ainda sem certificações.** O Rediacc não tem hoje ISO 27001, SOC 2 nem BSI C5. O argumento do caminho dos dados reduz o que essas certificações teriam de cobrir, mas não as substitui para um comprador que as exige como condição.
- **A GRC fica com a equipa.** O Rediacc mantém um log local encadeado por hash das alterações de configuração, recusas e revelações feitas através do `rdc`, que o `rdc config audit verify` verifica ([Log de auditoria](/pt/docs/ai-agents-safety-audit)). Não fornece um registo de fornecedores, um quadro de controlos nem recolha de provas; isso continua a vir de uma plataforma de GRC.
- **As opções alojadas são uma escolha.** As equipas que optam pelo armazenamento de cópias de segurança alojado pelo Rediacc ou pela consola alojada acrescentam o Rediacc como prestador de serviços para essa parte. Os backups alojados continuam encriptados. A consola alojada [abre partes da configuração](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e trata comandos e os seus resultados em forma legível enquanto trabalha.
- **Uma credencial perdida está perdida.** Sem custódia por terceiros, a cópia de segurança das credenciais é responsabilidade do cliente.

### Seis perguntas para qualquer fornecedor "preparado para a NIS2"

1. **Onde está a chave dos nossos dados em repouso?** "No nosso HSM" ou "num KMS que conseguimos chamar" coloca o fornecedor na cadeia de chaves.
2. **Quem, no fornecedor, conseguiria tecnicamente ler os nossos dados, ignorando o contrato?** Não quem está autorizado; quem conseguiria, com o log de auditoria desligado.
3. **O restauro é testado numa cópia real da produção ou em dados sintéticos?** O segundo caso testa a integridade dos ficheiros, não a recuperação (ver [eficácia contínua](/pt/blog/nis2-effectiveness-without-theatre)).
4. **O rasto de auditoria indica se foi um humano ou um agente de IA a agir?** A atividade dos agentes está a crescer depressa, e um log que não os distingue vai ser lido como uma lacuna.
5. **Que subcontratantes têm acesso lógico, incluindo a metadados?** As ferramentas de faturação, observabilidade e suporte costumam ver metadados, que podem revelar a estrutura mesmo quando o conteúdo está encriptado.
6. **O que acontece ao caminho dos dados se o fornecedor for comprado por um comprador de fora da UE?** Uma garantia de residência hoje não é uma promessa para daqui a três anos.

Um fornecedor que responde a quatro das seis e assume abertamente as outras duas é mais credível do que um que responde às seis com toda a confiança.

## Próximo passo

Desenhe as quatro camadas do atual fornecedor de cópias de segurança e aplique-lhe as seis perguntas, depois compare com o mapa por artigo em [NIS2 e DORA](/pt/docs/legal-nis2-dora). A residência dos dados é abordada em [Soberania dos dados](/pt/docs/legal-data-sovereignty), e o lado dos custos está em [a fatura real](/pt/blog/nis2-the-real-bill).
