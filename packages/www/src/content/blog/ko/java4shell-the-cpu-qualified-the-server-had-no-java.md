---
title: "Java4Shell: CPU는 조건을 충족했지만 서버에는 Java가 없었습니다. 패치 전에 노출 여부부터 확인하세요."
description: "CVE-2026-114938은 AVX-512 VBMI CPU와 영향받는 JDK가 모두 있어야 합니다. 모든 전제 조건을 확인하자 한밤중의 비상 상황이 읽기 전용 점검으로 바뀌었고, 패치할 것도 포크할 것도 없었습니다."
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
language: ko
audience: "자체 서버에서 컨테이너를 운영하며 시간 압박 속에서 치명적인 CVE를 분류해야 하는 팀"
readerProblem: "첫 번째 전제 조건이 맞아떨어지는 치명적인 보안 권고는 비상 상황처럼 보이고, 밤중에 모든 것을 패치하는 일에는 그 자체의 위험이 따릅니다."
benefit: "무엇이든 바꾸기 전에 모든 전제 조건을 확인해, 실제로 노출된 것만 패치하고 나머지는 그대로 둡니다."
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
sourceHash: "8669c8d4cf9a06e1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **요약.** 치명적인 CVE가 나오면 처음 맞아떨어진 전제 조건 하나가 결론을 정해 버리기 쉽고, 팀은 결국 한밤중에 패치하게 됩니다. Java4Shell의 경우 우리 서버의 CPU는 조건을 충족했지만, 실행 중인 컨테이너 43개를 모두 조사해 보니 Java가 하나도 없었습니다. 그래서 올바른 대응은 프로덕션을 바꾸지 않는 것이었습니다.
>
> - CPU 점검 결과는 **노출됨**이었습니다.
> - 런타임 점검에서는 **컨테이너 43개에서 Java 런타임 0개**가 나왔고, 찾아야 할 것을 제대로 찾아낸 대조 점검으로 이를 확인했습니다.
> - 서버에 취약한 것이 없었으므로 **패치할 것도, 포크할 것도 없었습니다**.

## 문제

11월 17일 연구자들이 **Java4Shell**(CVE-2026-114938)을 공개했고, Oracle과 OpenJDK는 같은 날 수정판을 내놓았습니다. 이 버그는 OpenJDK의 JIT 컴파일된 Base64 디코더에서 발생하는 힙 범위 밖 쓰기입니다. 계정이 없는 원격 공격자가 이를 메모리 손상으로, 조건이 맞는 애플리케이션에서는 코드 실행으로 이어지게 할 수 있습니다.

분류에 중요한 세부 사항은 다음과 같습니다.

- **영향 범위:** 수정 빌드 이전의 OpenJDK 17.0.6 이상, 21, 25, 27. 표준 Java 8과 Java 11은 영향받지 않습니다.
- **수정 버전:** 17.0.21.1, 21.0.13.1, 25.0.5.1, 27.0.1.1. `.1` 없이 `17.0.21`로 표시되는 런타임은 여전히 취약합니다.
- **전제 조건:** AVX-512 VBMI를 지원하는 x86-64 CPU, 디코더를 이미 컴파일한 JIT, 그리고 신뢰할 수 없는 입력의 Base64를 디코딩하는 앱 경로. ARM은 영향받지 않습니다.
- **점수:** CVSS 4.0 기준 9.2. 개념 증명 코드가 공개되어 있습니다.
- **완화책:** JVM을 `-XX:-UseBASE64Intrinsics`로 시작합니다.

하드웨어 전제 조건은 확인하기 가장 쉽고, 그래서 거기서 멈추고 싶은 유혹도 가장 큽니다. CPU가 조건을 충족하면 "오늘 밤 Java는 전부 패치하자"는 생각이 먼저 들지만, 서두른 야간 업그레이드는 그 자체로 위험합니다.

## 달라지는 점

- **모든 전제 조건을 확인합니다.** 사슬은 처음 맞아떨어지는 고리가 아니라 처음 실패하는 고리에서 끊깁니다.
- **빈 결과에는 대조 점검을 붙입니다.** 아무것도 찾지 못한 점검은 같은 점검이 찾아야 할 것을 찾아낸 뒤에야 믿을 수 있습니다.
- **프로덕션은 무언가가 노출되었을 때만 바뀝니다.** 취약한 구성 요소가 없으면 작업은 읽기 전용으로 끝납니다. 포크는 변경 전의 안전 단계이므로, 변경이 없으면 포크할 것도 없습니다.

## 실제 모습

![세 가지 전제 조건: CPU는 충족, JDK 점검에서 실패, 따라서 입력 경로까지 가지 않음](/img/blog-java4shell-preconditions.svg)

### 1. CPU가 조건을 충족하는가?

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

플래그 네 개가 모두 있었습니다. 이 점검만 보면 서버는 노출된 것처럼 보였습니다.

### 2. 패치할 Java가 있는가?

두 번째 고리는 영향받는 JDK입니다. `rdc term connect <repo>`로 리포지터리를 하나씩 열어 각 리포지터리의 컨테이너에 물었습니다.

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

`libjvm.so` 검색은 `PATH`에 없고 앱 폴더 안에 번들된 JVM까지 잡아냅니다. 일부 제품은 이런 방식으로 JDK를 함께 배포합니다. 실행 중인 컨테이너 43개 모두에서 결과는 비어 있었습니다. 호스트에도 Java가 없었고, 중지된 리포지터리에도 Java 이미지가 없었습니다.

### 3. 빈 결과를 증명하기

같은 루프로 이번에는 일부 컨테이너에 있는 것으로 알려진 `python3`을 찾았습니다. 있어야 할 곳에서 모두 Python을 찾았습니다. 점검 방법은 제대로 동작했고, 서버에 그냥 Java가 없었던 것입니다.

### 4. Java를 실제로 쓰는 팀이라면: 고정 태그와 유동 태그

![고정과 유동: 고정된 Elasticsearch 이미지는 2023년 JDK를 유지했고, 유동 태그는 수정판으로 다시 빌드됨](/img/blog-java4shell-pinned-vs-floating.svg)

공개 이미지를 보면 태그가 왜 중요한지 알 수 있습니다. 수정판이 나오고 사흘 뒤, 유동 메이저 태그(`cassandra:5.0`, `neo4j:5-community`, `solr:9-slim`)의 이미지는 패치된 JDK로 다시 빌드되어 있었습니다. 반면 `elasticsearch:8.11.0` 같은 정확한 고정 태그는 2023년 11월 빌드 당시의 JDK 21.0.1을 여전히 담고 있으며, 그 태그를 아무리 다시 받아도 바뀌지 않습니다.

팀이 의도적으로 업그레이드하는 앱에는 정확한 고정 태그가 여전히 맞습니다. 실행 중인 버전이 눈에 보이기 때문입니다. 다만 이 원칙에는 나머지 절반이 필요합니다. 모든 고정 태그에는 뒤처졌을 때 알려 주는 경보가 있어야 합니다.

고정된 제품에 대한 수정 릴리스가 나오기 전까지는 JVM 플래그가 공식 완화책입니다. Elasticsearch라면 `ES_JAVA_OPTS`에 한 단어만 더하면 됩니다.

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![플래그가 바꾸는 것: JIT가 AVX-512 인트린식 대신 일반 Java 디코더를 유지함](/img/blog-java4shell-intrinsic-flag.svg)

compose 파일 안의 플래그는 실행 중인 JVM이 확인해 주기 전까지는 주장일 뿐입니다. 이 옵션으로 시작한 노드는 JVM 인수 목록에 플래그를 보여 주었습니다.

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## 증거

11월 20일 자체 프로덕션 서버에서 측정했습니다.

| 점검 | 결과 |
|---|---|
| 버그에 필요한 CPU 플래그 | 4개 중 4개 있음 |
| 조사한 실행 중인 컨테이너 | 43개 |
| 발견된 Java 런타임 | 0개 |
| `python3` 대조 점검 | 예상한 곳에서 발견 |
| 프로덕션에 가한 변경 | 없음 |

작업은 AI 에이전트(Claude Code)가 `rdc`를 통해 수행했으며, 접근 권한은 세션 시작 전에 운영자가 부여했습니다. 서버에서의 모든 단계는 읽기였습니다.

## 한계

- **이 서버에는 Java가 없었지만, 다른 서버에는 있을 것입니다.** 이 결과는 조사한 서버에만 해당합니다. Java 워크로드가 있는 팀은 패치나 완화 플래그가 필요합니다.
- **점검은 찾으려는 것만 봅니다.** 위의 점검은 `PATH`의 `java`와 번들된 `libjvm.so` 파일을 다룹니다. 다른 이름의 런타임은 따로 찾아야 합니다.
- **완화책은 임시입니다.** 공급업체의 수정 릴리스를 배포하면 플래그를 제거하세요.
- **`-XX:UseAVX=2` 대안은 범위가 더 넓습니다.** 모든 AVX-512 가속을 끄고, ARM JVM은 이 옵션으로 시작하지 않습니다. 그래서 범위가 좁은 플래그가 더 나은 기본값입니다.

## 다음 단계

Rediacc는 이런 노출 점검을 팀별, 리포지터리별로 실행합니다. 보안 권고가 판정에 이르는 과정은 [보안 권고 가이드](/ko/docs/security-advisories)에 나와 있습니다.
