---
title: "Java4Shell: o CPU qualificava, o servidor não tinha Java. Avalie a exposição antes de corrigir."
description: "O CVE-2026-114938 exige um CPU com AVX-512 VBMI e um JDK afetado. Verificar cada pré-condição transformou uma emergência à meia-noite numa verificação só de leitura, sem nada para corrigir e sem nada para fazer fork."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - java
  - docker
  - case-study
featured: true
language: pt
audience: "Equipas que executam contentores nos seus próprios servidores e fazem a triagem de CVE críticos sob pressão de tempo"
readerProblem: "Um aviso crítico cuja primeira pré-condição se verifica parece uma emergência, e corrigir tudo durante a noite tem o seu próprio risco."
benefit: "Verifique cada pré-condição antes de mudar o que quer que seja, para que a equipa corrija o que está exposto e deixe o resto em paz."
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
sourceHash: "8669c8d4cf9a06e1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Resumo.** Quando sai um CVE crítico, a primeira pré-condição que se verifica tende a decidir a resposta, e a equipa acaba a aplicar correções a meio da noite. No caso do Java4Shell, o CPU do nosso servidor qualificava, mas uma sondagem aos 43 contentores em execução não encontrou Java nenhum, por isso a resposta certa foi não mudar nada em produção.
>
> - A verificação do CPU disse **exposto**.
> - A verificação dos runtimes encontrou **0 runtimes Java em 43 contentores**, confirmado por uma sondagem de controlo que encontrou o que devia encontrar.
> - Sem nada vulnerável no servidor, não havia **nada para corrigir e nada para fazer fork**.

## O problema

A 17 de novembro, investigadores publicaram o **Java4Shell** (CVE-2026-114938), e a Oracle e o OpenJDK lançaram correções no mesmo dia. A falha é uma escrita fora dos limites na heap, no descodificador Base64 compilado pelo JIT do OpenJDK. Um atacante remoto sem conta pode transformá-la em corrupção de memória e, na aplicação certa, em execução de código.

Os detalhes que importam para a triagem:

- **Afetados:** OpenJDK 17.0.6 e posteriores, 21, 25 e 27, antes das builds com a correção. O Java 8 e o Java 11 padrão não são afetados.
- **Corrigidos:** 17.0.21.1, 21.0.13.1, 25.0.5.1 e 27.0.1.1. Um runtime que reporte `17.0.21` sem o `.1` continua vulnerável.
- **Pré-condições:** um CPU x86-64 com AVX-512 VBMI, um JIT que já tenha compilado o descodificador e um caminho na aplicação que descodifique Base64 a partir de input não confiável. ARM não é afetado.
- **Pontuação:** 9,2 em CVSS 4.0. Existe uma prova de conceito pública.
- **Mitigação:** arrancar a JVM com `-XX:-UseBASE64Intrinsics`.

Uma pré-condição de hardware é a mais fácil de verificar e a mais tentadora para parar por aí. Se o CPU qualifica, o instinto é "corrigir tudo o que é Java esta noite", e uma atualização apressada durante a noite é um risco por si só.

## O que muda

- **Todas as pré-condições são verificadas.** A cadeia quebra no primeiro elo que falha, não no primeiro que se verifica.
- **Um resultado vazio tem um controlo.** Uma sondagem que não encontra nada só merece confiança depois de a mesma sondagem encontrar algo que devia encontrar.
- **A produção só muda quando algo está exposto.** Quando o componente vulnerável não existe, o trabalho fica só de leitura. Um fork é o passo de segurança antes de uma alteração; sem alteração, não há nada para fazer fork.

## Como funciona na prática

![As três pré-condições: o CPU qualifica, a verificação do JDK falha, por isso o caminho de input nunca é alcançado](/img/blog-java4shell-preconditions.svg)

### 1. O CPU qualifica?

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

As quatro flags. Só por esta verificação, o servidor parecia exposto.

### 2. Há algum Java para corrigir?

O segundo elo é um JDK afetado. Os contentores de cada repositório foram interrogados, um repositório de cada vez, através de `rdc term connect <repo>`:

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

A procura por `libjvm.so` apanha JVM incluídas dentro da pasta de uma aplicação e fora do `PATH`, que é a forma como alguns produtos distribuem o seu JDK. O resultado foi vazio nos 43 contentores em execução. O host também não tinha Java, e os repositórios parados não tinham imagens com Java.

### 3. Provar o resultado vazio

O mesmo ciclo voltou a correr à procura de `python3`, que se sabia existir em alguns dos contentores. Encontrou Python em todos os sítios onde devia. A sondagem funciona; o servidor simplesmente não tinha Java.

### 4. Para as equipas que usam Java: tags fixadas versus tags flutuantes

![Fixada versus flutuante: a imagem fixada do Elasticsearch manteve um JDK de 2023, as tags flutuantes foram reconstruídas com a correção](/img/blog-java4shell-pinned-vs-floating.svg)

As imagens públicas mostram porque é que a tag importa. Três dias depois da correção, as imagens em tags flutuantes de versão principal (`cassandra:5.0`, `neo4j:5-community`, `solr:9-slim`) já tinham sido reconstruídas com JDK corrigidos. Uma fixação exata como `elasticsearch:8.11.0` continua a trazer o JDK 21.0.1 com que foi construída em novembro de 2023, e nenhuma reconstrução dessa tag o vai mudar.

As fixações exatas continuam a ser a escolha certa para aplicações que a equipa atualiza de propósito, porque tornam visível a versão em execução. A regra precisa de uma segunda metade: cada fixação precisa de um alarme que a assinale quando fica para trás.

Até existir uma versão corrigida para um produto fixado, a flag da JVM é a mitigação oficial. No Elasticsearch é mais uma palavra em `ES_JAVA_OPTS`:

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![O que a flag muda: o JIT mantém o descodificador Java simples em vez do intrínseco AVX-512](/img/blog-java4shell-intrinsic-flag.svg)

Uma flag num ficheiro compose é uma afirmação até a JVM em execução a confirmar. Um nó arrancado com estas opções listou a flag entre os seus argumentos da JVM:

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## Provas

Medido no nosso próprio servidor de produção a 20 de novembro:

| Verificação | Resultado |
|---|---|
| Flags de CPU exigidas pela falha | 4 de 4 presentes |
| Contentores em execução sondados | 43 |
| Runtimes Java encontrados | 0 |
| Sondagem de controlo para `python3` | Encontrado onde era esperado |
| Alterações feitas em produção | Nenhuma |

O trabalho foi conduzido por um agente de IA (Claude Code) através do `rdc`, com acesso concedido pelo operador antes de a sessão começar. Cada passo no servidor foi uma leitura.

## Limites

- **Este servidor não tinha Java; outros terão.** O resultado aplica-se ao servidor sondado. Uma equipa com cargas de trabalho Java precisa da correção ou da flag de mitigação.
- **Uma sondagem só vê aquilo que procura.** As verificações acima cobrem o `java` no `PATH` e ficheiros `libjvm.so` incluídos. Um runtime com outro nome precisa da sua própria procura.
- **A mitigação é temporária.** Retire a flag assim que a versão corrigida do fornecedor estiver instalada.
- **A alternativa `-XX:UseAVX=2` é mais abrangente.** Desliga todas as acelerações AVX-512, e uma JVM em ARM recusa-se a arrancar com ela, e é por isso que a flag mais específica é a melhor opção por omissão.

## Próximo passo

O Rediacc executa este tipo de verificação de exposição por equipa e por repositório; o [guia de avisos de segurança](/pt/docs/security-advisories) mostra como um caso passa de aviso a veredicto.
