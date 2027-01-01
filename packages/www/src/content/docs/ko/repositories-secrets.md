---
title: "리포지터리 시크릿"
description: "리포지터리 이미지에 기록하지 않고 배포 시점의 자격 증명을 컨테이너에 주입하고, 포크에는 넘어가지 않게 합니다."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: ko
sourceHash: "f0f7cffdf2673779"
sourceCommit: "8a6c49a43d4fee1fa44aa4e2ccea0ba31c3ca8c0"
---

# 리포지터리 시크릿

리포지터리별 시크릿은 암호화된 리포지터리 이미지에 기록되지 않고 컨테이너에 전달되는 배포 시점의 자격 증명입니다. 리포지터리의 데이터와 따로 보관되므로 포크는 이를 물려받지 않습니다. 포크는 비어 있는 시크릿 맵으로 시작하며, 외부 서비스에 대해 프로덕션 주체로 행동할 수 없습니다.

시크릿은 쓰기 전용입니다. `get`은 사람이든 에이전트든 값이 아니라 SHA-256 다이제스트를 돌려줍니다. 잊어버린 값은 비밀번호 관리자에서 찾아 교체합니다.

설정, 배포, 확인, 교체를 안내에 따라 해 보려면 [시크릿 관리 튜토리얼](/ko/docs/tutorial-managing-secrets)을 참고하세요.

## 시크릿 관리

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. 새 키는 `--current ""`로 **설정**합니다.
2. 기존 키를 **해제**하려면 `--current -`를 쓰고, 현재 값을 알고 있다는 증명으로 그 값을 표준 입력으로 넘깁니다. 키를 **덮어쓰려면** 먼저 해제한 다음 새 값을 설정합니다.
3. 이전 값을 몰라도 **교체**하려면 대신 `--rotate-secret`을 넘깁니다. 교체로 감사에 기록됩니다. `--current`와 `--rotate-secret`은 함께 쓸 수 없습니다.

`-`는 표준 입력에서 값을 읽으므로 값이 셸 기록과 프로세스 목록에 남지 않습니다. 한 번의 호출은 값 하나만 읽기 때문에 덮어쓰기에는 명령 두 개가 필요합니다. 시크릿은 절대로 명령줄에 쓰지 않습니다. 위의 `DB_HOST`는 주소이며 시크릿이 아니므로 값을 거기에 써도 됩니다.

## 전달 모드

| 모드 | 전달 방식 | 용도 |
|---|---|---|
| `env` | `REDIACC_SECRET_<KEY>`로 내보내며, compose에서는 `${REDIACC_SECRET_<KEY>}`로 참조 | 애플리케이션이 이미 환경에서 읽는 연결 문자열 |
| `file` | 호스트의 메모리 기반 파일에 기록하고 compose `secrets:`로 마운트하여 `/run/secrets/<name>`에서 읽음 | 민감한 모든 것. 값이 `docker inspect`나 프로세스 환경에 나타나지 않음 |

둘을 모두 쓰는 compose 파일:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

소문자 이름(`stripe_live_key`)은 컨테이너 안의 파일 이름입니다. 호스트 경로 끝의 대문자는 `secret set`에 준 `--key`와 일치합니다. `renet compose`가 `${REDIACC_NETWORK_ID}`를 채워 넣습니다.

## 격리 규칙

- 다른 리포지터리의 시크릿 디렉터리를 가리키는 compose의 `secrets:`, `configs:`, `env_file:` 경로는 거부되며, `--unsafe`로도 재정의되지 않습니다.
- Rediaccfile 샌드박스는 자기 리포지터리의 시크릿만 읽을 수 있습니다.
- `rdc repo fork`는 시크릿을 복사하지 않습니다. 포크에 `rdc repo secret set`을 실행해 포크 자신의 시크릿을 주세요.

## 에이전트

`repo secret list`와 `repo secret get`은 AI 에이전트에게 MCP 도구로 제공되며 이름과 다이제스트만 돌려줍니다. `set`과 `unset`은 CLI에만 있으며, 여기서 에이전트는 사람과 같은 `--current` 관문을 마주합니다. 관문이 거부하면 JSON 오류의 `errors[].next.options[].run`에 명령이 들어 있고, 에이전트는 이를 사용자에게 그대로 전달합니다. [AI 에이전트 안전](/ko/docs/ai-agents-safety)을 참고하세요.

## 관련 문서

- [리포지터리](/ko/docs/repositories)
- [서비스](/ko/docs/services)
- [명령 치트 시트](/ko/docs/rdc-cheat-sheet#per-repo-secrets)
