---
title: "O Que os Compradores Nos Disseram no Primeiro Ciclo de Auditoria NIS2"
description: "As entidades NIS2 do mercado intermédio pagam muitas vezes cinco ferramentas sobrepostas e continuam sem conseguir mostrar testes de correções ou de recuperação na produção atual. Um mapa das rubricas que um único plano de controlo auto-alojado pode substituir e das que ficam no orçamento."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - buyer-guide
  - compliance
  - cost
  - mid-market
featured: false
language: pt
audience: "CFOs, CISOs e compradores em entidades NIS2 do mercado intermédio que estão a renovar contratos de cópias de segurança, DR, dados de teste ou conformidade."
readerProblem: "O orçamento de conformidade paga cinco ferramentas sobrepostas, três contratos e dois logs de auditoria, e as lacunas sobre as quais um auditor pergunta continuam abertas."
benefit: "Cópias de segurança, DR, cópias da produção para testes e restauro num único produto auto-alojado, com menos entradas no registo, e uma lista clara do que fica no orçamento."
proofSource:
  - packages/www/src/content/docs/en/backup-restore.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/cross-backup.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
sourceHash: "c4870fd87350c849"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> **Resumo.** As entidades NIS2 do mercado intermédio pagam muitas vezes cinco ferramentas de segurança e de dados que se sobrepõem, e continuam sem conseguir mostrar a um auditor um teste de correções ou de recuperação na produção atual. Substituir a parte desse conjunto que diz respeito ao plano de dados por um único produto auto-alojado elimina até quatro rubricas e as respetivas entradas no registo, enquanto os custos de GRC, certificação, formação, testes de intrusão e SOC ficam.
>
> - **Para quem é:** CFOs, CISOs e compradores a renegociar contratos de cópias de segurança, DR, dados de teste ou conformidade.
> - **O problema:** cópias de segurança, DR, dados de teste, testes de intrusão e GRC são comprados em separado, sobrepõem-se e deixam as mesmas lacunas abertas.
> - **O resultado:** um produto para cópias de segurança, DR, cópias da produção e restauro, uma entrada no registo para ele e uma lista clara do que fica no orçamento.
> - **Um número:** um repositório de produção de 128 GB foi copiado em 7,2 segundos de ponta a ponta no [nosso teste do PocketOS](/pt/blog/i-tested-rediacc-against-the-pocketos-incident), e é isso que torna acessíveis os testes semanais com dados reais.

## O problema

Em dezembro de 2025, o BSI alemão emitiu 47 notificações formais a entidades que considerava abrangidas pela NIS2 mas não registadas, e a ANSSI em França e a ACN em Itália iniciaram exercícios semelhantes. A primeira vaga de entidades do mercado intermédio entrou no seu primeiro ciclo de auditoria NIS2 com um conjunto de ferramentas de segurança comprado antes de a NIS2 aparecer nos slides de quem quer que fosse.

### O número macro

O estudo de 2024 da Frontier Economics para a Comissão Europeia estimou o custo anual direto da conformidade com a NIS2 em toda a UE em 31,2 mil milhões de euros, distribuídos por cerca de 160.000 entidades. Por organização, isso fica entre 150.000 e 250.000 euros, com o setor e a dimensão a determinar a variação. Cerca de 35 a 45 por cento vai para ferramentas; pessoal, formação, certificação e auditoria levam quase todo o resto. Nenhum fornecedor de ferramentas reduz a parte do pessoal e da certificação, por isso uma proposta que promete reduzir para metade os custos da NIS2 está normalmente a fazer as contas apenas à rubrica das ferramentas.

### O conjunto de cinco ferramentas

Um conjunto típico do mercado intermédio tem cinco categorias. Intervalos anuais típicos para o mercado intermédio:

1. **Cópias de segurança.** 15.000 a 60.000 euros. Normalmente a rubrica mais antiga.
2. **Site de DR ou DR como serviço.** 8.000 a 35.000 euros. Raramente testado; o runbook é mais esperança do que hábito.
3. **Dados de teste ou mascaramento.** 25.000 a 90.000 euros para ferramentas licenciadas. Muitas equipas dispensam-no e confiam antes no staging.
4. **Testes de intrusão.** 15.000 a 80.000 euros, autónomos ou conduzidos por pessoas. A maioria das equipas testa uma ou duas vezes por ano.
5. **Plataforma de GRC.** 12.000 a 60.000 euros, para o registo de fornecedores, a atestação de controlos e a recolha de provas.

Os cinco contratos raramente comunicam entre si. Os logs de auditoria são separados, os planos de saída são escritos em separado e as revisões de fornecedores são feitas por pessoas diferentes.

### Onde se sobrepõem e onde deixam lacunas

As cópias de segurança sobrepõem-se ao DR (a maioria dos fornecedores de cópias de segurança vende DR) e aos dados de teste (as funcionalidades de montagem instantânea cobrem parte da necessidade de dados de teste). Os testes de intrusão e os testes autónomos são vendidos tanto como alternativas como complementos. A GRC integra-se com tudo, com profundidades variáveis, o que levanta a questão de saber que provas são as canónicas.

As lacunas importam mais, porque são as lacunas que a NIS2 põe a descoberto:

- **Validação de correções com dados reais de produção.** As ferramentas de cópias de segurança testam numa cópia recuperada; as ferramentas de mascaramento perdem a configuração; os testes de intrusão costumam visar o staging.
- **Provas contínuas de eficácia.** O Artigo 21(2)(f) espera mais do que um teste anual, e nenhuma das cinco categorias produz provas semanais por omissão (ver [eficácia contínua](/pt/blog/nis2-effectiveness-without-theatre)).
- **Proliferação no registo.** Cada fornecedor traz o seu próprio DPA, os seus subcontratantes e o seu plano de saída (ver o [artigo sobre a cadeia de abastecimento](/pt/blog/nis2-supply-chain-self-hosted)).
- **Notificação do Artigo 23.** Os relatórios de 24 horas, 72 horas e um mês precisam de um SIEM, de um SOC e de uma pessoa que saiba submetê-los.

## O que muda

O Rediacc cobre as categorias do plano de dados com um único produto que corre nos servidores do próprio cliente:

- **Cópias de segurança.** Snapshots agendados, a quente ou a frio, para uma segunda máquina ou para o armazenamento alojado pelo Rediacc, que só recebe dados encriptados. Depois da primeira execução só são enviados os dados alterados, e a retenção é definida por repositório ([Cópias de segurança e restauro](/pt/docs/backup-restore)).
- **DR.** As mesmas cópias de segurança restauram em qualquer máquina com um Linux suportado e acessível por SSH, e o `rdc repo migrate orders --to spare` move um repositório entre máquinas. O site de DR pode ser outro servidor alugado ou um rack nas próprias instalações, sem nenhuma cloud de um fornecedor de DR no caminho dos dados ([Estratégia de cópias de segurança cruzadas](/pt/docs/cross-backup)).
- **Cópias da produção para testes.** Um fork é uma cópia completa de um repositório (dados, configurações, contentores) feita em segundos e isolada do original ([Atualizações sem risco](/pt/docs/risk-free-upgrades)).
- **Um restauro comprovado.** O `rdc backup verify orders --restore-test` restaura um snapshot com um nome descartável e compara-o, por isso a prova é um restauro que funcionou e não um ficheiro que foi enviado ([Verificar e reparar cópias de segurança](/pt/docs/backup-restore-verify)).

São quatro categorias (cópias de segurança, DR, dados de teste, restauro instantâneo) numa licença, num conjunto de decisões de atualização e numa entrada no registo.

## Como funciona na prática

Um cenário ilustrativo. A empresa e todos os números são inventados para mostrar a forma da mudança, não são resultados medidos: um fabricante com 250 trabalhadores classificado como entidade importante, produção em 4 a 6 servidores, uma equipa de segurança de três pessoas.

**Antes:**

- Licença de cópias de segurança, 24.000 euros por ano
- DR como serviço do mesmo fornecedor, 12.000 euros por ano
- Um script caseiro de dump e cópia para dados de teste, sem custo de licença mas com meio dia de trabalho de um engenheiro de duas em duas semanas
- Teste de intrusão anual, 22.000 euros
- Plataforma de GRC, 18.000 euros por ano

**Depois:**

- Uma subscrição Rediacc para as cargas de trabalho auto-alojadas (os planos estão na [página de preços](/pt/pricing))
- Os servidores de IaaS existentes para o primário e o secundário, já no orçamento
- O teste de intrusão e a plataforma de GRC ficam como estavam
- O script de dados de teste é retirado, e o meio dia quinzenal do engenheiro passa para um exercício semanal numa cópia nova da produção

Neste cenário, a secção do plano de dados no registo de fornecedores desce de cinco entradas para duas (a licença de software e o fornecedor de IaaS), e a história da recuperação passa de um teste anual para restauros semanais marcados como `proven`. Cada conjunto de contratos é diferente; vale a pena fazer este exercício com os contratos reais antes de qualquer decisão.

## Provas

- **Velocidade da cópia:** 7,2 segundos de ponta a ponta para um repositório de produção de 128 GB ([teste do PocketOS](/pt/blog/i-tested-rediacc-against-the-pocketos-incident)). O hardware e a organização alteram o valor.
- **Provas de restauro:** o estado `proven` só é definido por uma verificação que abriu conteúdo real com a frase-passe ([Verificar e reparar cópias de segurança](/pt/docs/backup-restore-verify)).
- **Cobertura por artigo:** o mapeamento público do que o Rediacc faz em cada artigo da NIS2 e da DORA está em [NIS2 e DORA](/pt/docs/legal-nis2-dora).

## Limites

A coluna da direita é mais longa do que a da esquerda. É essa a forma honesta do que a NIS2 custa.

| Eliminado pelo Rediacc | Continua no orçamento, rubrica a rubrica |
|---|---|
| Licença do fornecedor de cópias de segurança | Plataforma de GRC para o registo de fornecedores, a atestação de controlos, a recolha de provas e o apoio às auditorias SOC 2 ou ISO 27001 |
| Contrato de site de DR ou DR como serviço | Auditorias de certificação (ISO 27001, SOC 2, BSI C5); o próprio Rediacc ainda não está certificado |
| Licença de dados de teste ou de mascaramento | Formação e sensibilização do pessoal (Artigo 21(2)(g)) |
| Licença de recuperação instantânea no fornecedor de cópias de segurança | MFA para toda a empresa; o Rediacc oferece 2FA com aplicação de autenticação para o seu próprio portal, não uma plataforma de MFA empresarial |
| | Testes de intrusão; o Rediacc fornece o ambiente alvo, não os testes |
| | SIEM e SOC para o Artigo 23; nos planos pagos o Rediacc acrescenta uma cronologia do incidente (os registos de fluxos e os rascunhos assinados dos relatórios faseados estão planeados), não a camada operacional de notificação |
| | O fornecedor de IaaS; o Rediacc corre sobre a infraestrutura, não em vez dela |
| | As pessoas que gerem o programa |

O mascaramento também não é substituído quando uma equipa precisa de dados anonimizados para programadores fora da fronteira de confiança da produção: um fork é uma cópia da produção, com os dados da produção. Um comprador que conclua que o Rediacc substitui a plataforma de GRC vai desiludir o auditor; as duas fazem trabalhos diferentes.

## Próximo passo

Liste as três maiores rubricas de segurança e infraestrutura do ano passado, faça-as corresponder às cinco categorias acima e verifique quais das que dizem respeito ao plano de dados seriam cobertas por [Cópias de segurança e restauro](/pt/docs/backup-restore) e pela [Estratégia de cópias de segurança cruzadas](/pt/docs/cross-backup). As condições comerciais estão em [Subscrição e licenciamento](/pt/docs/subscription-licensing).
