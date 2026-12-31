---
title: AI 에이전트를 위한 시크릿, 마스킹, 포크
description: --current 전제 조건, 마스킹 스텁, 리포지터리별 시크릿이 AI 에이전트가 자격 증명을 읽거나 바꾸지 못하게 하는 방식과, 포크가 여전히 물려받는 것.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: ko
sourceHash: "3b6944cdcea76b02"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

민감한 변경은 `passwd(1)` 규칙을 따릅니다. 시크릿을 바꾸려면 현재 값을 알고 있음을 증명해야 합니다. 사람과 에이전트가 같은 관문을 통과하며 키보드 우회는 없습니다. 시크릿은 읽을 때도 마스킹되므로, 에이전트는 값을 보지 않고도 값을 추적할 수 있습니다.

## `--current` 전제 조건

1. 호출자가 `--current -`로, 표준 입력을 통해 현재 평문을 전달합니다.
2. CLI가 이를 해시하고 해시를 저장된 값의 다이제스트와 비교합니다.
3. 일치하면 변경을 기록합니다. 불일치하면 거부하고 감사에 기록합니다.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-`는 표준 입력에서 값을 읽으므로 값이 셸 기록과 프로세스 목록에 남지 않습니다. 한 번의 호출은 값 하나만 읽으므로 이전 값을 먼저 제거하고, 그다음에 `--current null`로 값이 없음을 알립니다. 리포지터리별 시크릿의 경우 두 명령은 `rdc repo secret unset <repo> --key <KEY> --current -`와 `rdc repo secret set <repo> --key <KEY> --value - --current ""`입니다.

이전 값을 가진 적이 없는 에이전트는 관문을 만족시킬 수 없습니다. 이 관문은 조용한 교체를 막고, 평문을 알아내려는 탐색을 막고(다이제스트 응답에는 평문이 없음), 프로덕션 셸에서 테스트 값을 설정하는 실수를 잡아냅니다.

이전 값 없이 교체하려면 대화형 터미널의 사람이 `rdc config field rotate --pointer <pointer> --new -`를 실행하거나, `rdc repo secret set`에 `--rotate-secret`을 줍니다. 터미널이 없는 에이전트와 스크립트는 여전히 `--current`가 필요합니다.

호출자가 민감하게 다뤄야 하는 필드를 나열하려면 `rdc config field list --sensitive --output json`을 실행하세요. 각 포인터 템플릿과 그 종류(`secret`, `credential`, `pii`, `identifier`)를 돌려줍니다.

### 다음 작업 힌트

전제 조건 실패는 JSON 엔벨로프에 `errors[].next` 객체를 돌려줍니다. 에이전트는 명령을 지어내지 않고 `next.options[].run`을 사람에게 그대로 전달합니다. 교체 옵션은 사람이 실행하는 것이며 에이전트에게는 거부됩니다. 필드 구조는 [JSON 출력](/ko/docs/ai-agents-json-output#structured-next-action-hints)에 있습니다.

## 마스킹

`config show`, `config field get`, `config edit --dump --redacted` 같은 읽기는 시크릿 필드에 대해 스텁을 돌려줍니다.

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8자 접미사는 짧은 다이제스트입니다. 두 값을 구별해 주며 되돌릴 수 없습니다. `--reveal`은 대화형 터미널의 사람에게만 동작합니다. 에이전트는 거부되며, 모든 허용과 거부는 감사에 기록됩니다.

[웹 포털 채팅](/ko/docs/ai-console)은 모델이 도구 출력을 읽기 전에 그 안의 시크릿도 마스킹합니다. 마스킹 처리기는 대화에서 열린 시크릿의 정확한 값(`secret` 또는 `credential` 종류의 구성 필드와 등록된 리포지터리 시크릿)을 일반적인 표기 형태로 확장해 알고 있으며, 키-값 쌍, 명령줄 플래그, URL 안의 자격 증명처럼 알려진 시크릿 패턴과 일치하는 값도 마스킹합니다. 모델은 각 값 대신 스텁을 읽습니다.

두 번째 검사는 나가는 프롬프트 전체에서 알려진 값을 찾습니다. 첫 번째 마스킹을 빠져나간 값은 여기서 대체되며, 이 이벤트는 `secret_redacted_late`로 집계됩니다.

채팅을 읽는 사람에게는 실제 출력이 그대로 보입니다. 마스킹된 각 값은 "AI에게 숨김: " 뒤에 시크릿의 레이블이 붙은 칩으로 표시됩니다. 칩을 클릭하면 그 자리에 값이 나타납니다. 값은 페이지가 이미 가지고 있는 출력 사본에서 가져오며, 값을 가져오기 위한 요청은 보내지 않습니다.

채팅은 한계도 직접 밝힙니다. 알려진 시크릿은 AI에게 숨겨지지만, 모든 시크릿이 숨겨진다고 약속하는 것은 아닙니다. 마스킹 처리기에 값이나 패턴이 없는 시크릿은 평문 그대로 모델에 전달되므로, 가능하면 자격 증명을 파일과 명령 출력에 두지 마세요([리포지터리별 시크릿](/ko/docs/repositories-secrets)). 6자 미만의 시크릿이 항상 마스킹되는 것은 아닙니다.

## Rediacc가 격리하지 않는 것

포크는 부모 리포지터리의 정확한 사본으로 시작합니다. 코드, 데이터, `.env` 파일은 포크에서 동일합니다. 따라서 리포지터리 안에 있는 서드파티 서비스의 장기 자격 증명(결제 키, 클라우드 액세스 키)은 포크에서 일하는 에이전트가 읽을 수 있으며, 서드파티 서비스는 포크와 프로덕션을 구별할 수 없습니다.

| 경계 | 담당 |
|---|---|
| 리포지터리 데이터, 접근 범위, 에이전트 가드, 감사 로그, 배포 시점의 시크릿 주입 | Rediacc |
| 시크릿을 사용하는 애플리케이션 코드, 이미지에 포함된 자격 증명 | 리포지터리 개발자 |

기본 제공 완화책은 [리포지터리별 시크릿](/ko/docs/repositories-secrets)입니다. 이는 리포지터리 디스크와 따로 보관되고 포크로 복사되지 않으므로, 포크는 빈 시크릿 맵으로 부팅합니다. 같은 `--current` 관문이 이를 보호합니다. 한 리포지터리의 compose 파일은 다른 리포지터리의 시크릿을 참조할 수 없습니다.

남은 틈은 두 가지 관행으로 막습니다.

1. 프로덕션 자격 증명을 리포지터리 자체 파일에 두지 마세요. 이미지에 커밋된 `.env`나 `up()` 중에 볼륨에 기록한 자격 증명은 모든 포크로 복사됩니다. 기존의 것은 리포지터리별 시크릿으로 옮기세요.
2. 애플리케이션이 허용하는 곳에서는 포크의 아웃바운드 네트워크를 제한하세요. 새 포크에는 `registry` 정책이 적용됩니다. 포크 자체는 외부의 아무것에도 닿지 않고, 포크의 Docker 데몬만 이미지를 내려받습니다. 포크 자체는 머신의 네임 서버를 통해 이름을 조회할 수 있으며, `none`은 이것까지 차단합니다. `rdc repo policy set <fork> --egress`로 `none`으로 좁히거나 호스트 목록으로 넓힐 수 있습니다([포크 송신](/ko/docs/repositories-limits#fork-egress)).

## 관련 문서

- [AI 에이전트 안전](/ko/docs/ai-agents-safety)
- [감사 로그](/ko/docs/ai-agents-safety-audit)
- [암호화된 구성 저장소](/ko/docs/config-storage)
