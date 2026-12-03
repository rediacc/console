---
title: 몇 초 만에 뜨는 개발 환경
description: 프로덕션 리포지토리를 같은 데이터와 서비스를 가진, 격리되고 버릴 수 있는 개발 환경으로 몇 초 만에 포크합니다.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: ko
sourceHash: "4cab811ba82b6bcb"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# 몇 초 만에 뜨는 개발 환경

스테이징 환경은 수동 변경, 어긋난 버전, 오래된 데이터 때문에 프로덕션에서 벗어나기 마련입니다. [포크](/en/docs/repositories)는 이를 피합니다. 포크는 리포지토리의 쓰기 시 복사(copy-on-write) 복제본이라서 환경이 실제 데이터와 실제 서비스 정의에서 출발하고, 달라지기 전까지는 추가 디스크를 거의 쓰지 않습니다.

> 이 페이지는 고객 사례 연구가 아니라 활용 사례를 설명합니다.

## 포크가 개발자에게 주는 것

- **프로덕션과 동일.** 포크에는 포크하는 순간의 부모 파일, 데이터베이스, compose 정의가 그대로 들어 있습니다.
- **속도.** 1GB 리포지토리와 100GB 리포지토리의 포크 시간은 거의 같습니다. `--up`은 같은 단계에서 마운트하고 서비스를 시작합니다.
- **격리.** 포크는 자체 Docker 데몬, 루프백 주소, 네트워크 ID를 갖습니다. 포크에서 한 작업이 부모에 영향을 줄 수 없습니다.
- **낮은 비용.** 공유 블록은 한 번만 저장되므로 변경분만 공간을 차지합니다.
- **안전한 자격 증명.** [리포지토리 시크릿](/en/docs/repositories-secrets)은 포크로 복사되지 않으므로, 개발용 복사본이 외부 서비스에 대해 프로덕션 주체로 행동할 수 없습니다.

리포지토리 안의 파일에 기록된 자격 증명은 데이터와 함께 복사됩니다. [Rediacc가 격리하지 않는 것](/en/docs/ai-agents-safety#what-rediacc-does-not-isolate)을 참고하세요.

## 환경 만들기와 버리기

1. 리포지토리를 포크하고 시작합니다.

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. 출력에서 프록시 라우트를 읽거나 `rdc machine status server-1 --containers`를 실행합니다. 포크 라우트는 부모의 서브도메인 아래에 생깁니다. 예: `api-fork-feature-x.my-app.server-1.example.com`.
3. 포크에서 작업합니다. `rdc repo diff my-app:feature-x`로 바뀐 파일을 볼 수 있습니다.
4. 끝나면 제거합니다.

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

`rdc`는 명령줄 도구이므로 같은 명령을 스크립트나 CI 작업에서도 실행할 수 있습니다. 다음 단계에서 서비스가 준비될 필요가 없다면 `--up`에 `--no-wait`를 추가하세요.

## 가치 있는 상태 보존

유용하다고 판명된 포크는 이름 있는 커밋으로 고정해 두었다가 나중에 다시 체크아웃할 수 있습니다. [Git 방식 브랜칭](/en/docs/repo-branching)을 참고하세요.

## 관련 문서

- [리포지토리](/en/docs/repositories)
- [Git 방식 브랜칭](/en/docs/repo-branching)
- [rdc repo diff](/en/docs/repo-diff)
- [타임 트래블 복구](/en/docs/time-travel-recovery)
- [위험 없는 업그레이드](/en/docs/risk-free-upgrades)
