---
title: "O Que a Conformidade Realmente Exige"
description: "Como a arquitetura autoalojada do Rediacc se relaciona com os principais quadros de conformidade e onde a responsabilidade continua a ser do cliente."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: pt
sourceHash: "3ac5b816ec5cb564"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

O Rediacc corre nas máquinas do próprio cliente. Os dados dos repositórios ficam nessas máquinas durante forks e implementações, e o cliente é simultaneamente responsável pelo tratamento e subcontratante desses dados. O Rediacc é o subcontratante do que [o serviço de comandos alojado](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e o chat com IA leem, quando o cliente os utiliza. Os backups alojados são guardados encriptados, e o cliente detém as chaves. As páginas desta secção relacionam as capacidades técnicas do Rediacc com regulamentos específicos, com ligações para o texto oficial.

Estas páginas descrevem como a arquitetura apoia um requisito. Nenhuma delas é aconselhamento jurídico ou uma certificação. As políticas, os procedimentos, a formação e as auditorias de terceiros continuam a ser trabalho do cliente.

## Quadros de referência

| Quadro | Âmbito | Página |
|-----------|-------|------|
| RGPD | Proteção de dados na UE | [RGPD](/pt/docs/legal-gdpr) |
| SOC 2 | Critérios de serviços de confiança | [SOC 2](/pt/docs/legal-soc2) |
| HIPAA | Informações de saúde dos EUA | [HIPAA](/pt/docs/legal-hipaa) |
| CCPA | Direitos de privacidade da Califórnia | [CCPA](/pt/docs/legal-ccpa) |
| ISO 27001 | Controlos de segurança da informação | [ISO 27001](/pt/docs/legal-iso27001) |
| PCI DSS | Dados de cartões de pagamento | [PCI DSS](/pt/docs/legal-pci-dss) |
| NIS2 e DORA | Cibersegurança e resiliência financeira da UE | [NIS2 e DORA](/pt/docs/legal-nis2-dora) |
| Leis de residência de dados | PIPL, LGPD, KVKK, PIPA e outras | [Soberania dos Dados](/pt/docs/legal-data-sovereignty) |

## Bases comuns

Todas as páginas de quadros de referência remetem para as mesmas capacidades.

- **Encriptação em repouso.** Cada repositório é encriptado em repouso com a sua própria chave. As credenciais dos repositórios são guardadas na configuração do cliente.
- **Isolamento.** Cada repositório corre no seu próprio daemon Docker com a sua própria rede, pelo que os contentores de repositórios diferentes não comunicam.
- **Forks locais.** O `rdc repo fork` faz uma cópia na mesma máquina em segundos, sem transferência pela rede.
- **Backup encriptado.** O `rdc repo push` e o `rdc repo pull` movem volumes encriptados por SSH. Consulte [Destinos de Backup](/pt/docs/backup-destinations).
- **Registo de auditoria.** A autenticação, os tokens de API, as operações do armazenamento de configuração, o licenciamento e as operações de máquinas pela CLI ficam registados. Os administradores da organização leem-nos na página de atividade do portal; uma exportação é fornecida a pedido através do suporte.
- **Armazenamento de configuração opcional.** As configurações são encriptadas no cliente antes do envio, e o servidor guarda apenas texto cifrado. Consulte [Armazenamento de Configuração](/pt/docs/config-storage).
- **Provas de incidentes.** Os planos pagos acrescentam relógios de incidentes. Os registos de fluxos de rede por repositório estão planeados e ainda não estão disponíveis nas contas alojadas pela Rediacc. Consulte [Resposta a Incidentes](/pt/docs/incident-response).

## O que não está abrangido

O serviço de conta (portal, licenciamento, registo de auditoria, armazenamento de configuração) é operado pelo Rediacc na Cloudflare, uma empresa norte-americana, e trata dados da conta, como e-mails de membros e eventos de auditoria. A região escolhida decide onde esses dados vivem: consulte [Regiões de Dados](/pt/docs/data-regions).

## Aceitação dos Termos

A página Termos de Serviço em **/account/terms** regista que um membro aceitou os Termos de Serviço em vigor. Aparece quando entra em vigor uma nova versão. Uma conta que já aceitou vê a versão aceite com um controlo **Continuar**.

- **Aceitar e continuar** guarda a aceitação da versão atual e regressa à página pedida.
- **Consultar** abre os Termos de Serviço e a Política de Privacidade publicados, a partir do aviso de atualização e do cartão Legal nas definições da conta. O cartão lista também todas as versões publicadas e a data da aceitação do membro.

## Relacionado

- [Arquitetura](/pt/docs/architecture)
- [Repositórios](/pt/docs/repositories)
- [Segurança da Conta](/pt/docs/account-security)
