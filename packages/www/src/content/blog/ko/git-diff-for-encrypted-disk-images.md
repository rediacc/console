---
title: "AI 에이전트나 동료가 실행 중인 앱에서 바꾼 내용을 수락하기 전에 확인하기"
description: "rdc repo diff는 포크에서 바뀐 모든 파일을 git status 문법으로 보여 줍니다. 실행 중인 앱의 변경이 프로덕션에 닿기 전에 리뷰를 거치게 됩니다."
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: ko
audience: "AI 에이전트나 동료에게 프로덕션 복사본을 수정하게 하고, 적용 전에 결과를 리뷰해야 하는 팀"
readerProblem: "에이전트나 동료가 실행 중인 앱의 복사본에서 작업한 뒤, 정확히 어떤 파일, 설정, 데이터가 바뀌었는지 아무도 말할 수 없습니다."
benefit: "포크에서 바뀐 모든 것을 git 스타일의 파일 목록으로 보여 주며, 비용은 앱의 크기가 아니라 변경의 크기를 따릅니다."
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **요약.** AI 에이전트나 동료에게 프로덕션 복사본에서 작업하게 한 팀은 마지막에 같은 질문을 받습니다. 정확히 무엇이 바뀌었나요? `rdc repo diff`는 git 사용자에게 익숙한 파일 목록(A, M, D, R)으로 답합니다. 비용은 변경을 따르므로, 같은 수정을 한 1 GB 앱과 100 GB 앱은 같은 시간이 걸립니다.

## 문제

실행 중인 앱의 포크는 위험한 변경을 시도하기에 안전한 곳입니다. AI 에이전트가 수정을 시도하고, 동료가 업그레이드를 테스트하고, 점검을 위해 복원본을 올립니다. 어려운 부분은 그다음입니다. 무언가를 프로덕션으로 되돌리기 전에, 그 작업이 무엇을 건드렸는지 누군가는 알아야 합니다.

diff가 없으면 선택지가 좋지 않습니다. 두 복사본을 마운트해 모든 파일을 손으로 비교하는 방법은 앱이 커질수록 오래 걸립니다. 에이전트가 직접 쓴 요약을 믿는 방법도 있지만, 그것은 주장이지 증거가 아닙니다. 아니면 리뷰를 건너뛰고 승격하는 방법인데, "작은 수정"이 아무도 보지 못한 설정 변경을 함께 배포하는 것이 바로 이런 경우입니다.

## 달라지는 점

- **실행 중인 인프라를 위한 리뷰 단계.** 포크가 브랜치이고, diff가 리뷰입니다. 변경 내용을 수락하기 전에 볼 수 있습니다.
- **익숙한 출력.** 추가, 수정, 삭제, 이름 변경된 파일을 `git status --short` 문법으로 보여 주며, 요청하면 파일별 크기와 텍스트 diff도 보여 줍니다.
- **비용은 변경을 따릅니다.** 이 명령은 두 복사본이 공유하지 않는 부분만 비교하므로, 큰 앱의 작은 변경도 빠르게 끝납니다.
- **어디서 실행해도 안전합니다.** diff는 읽기 전용이며, 두 복사본을 모두 가진 머신에서 실행됩니다.

모든 옵션은 [repo diff 레퍼런스](/ko/docs/repo-diff)에 있습니다.

## 실제 모습

에이전트가 `orders` 앱을 포크해 포크에서 수정을 적용하고 멈췄습니다. 리뷰는 명령 하나로 시작합니다.

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

에이전트 자신을 위해서는 같은 결과를 JSON으로 받을 수 있습니다. 그러면 승인을 요청하기 전에 자기 변경 내용을 직접 보고할 수 있습니다.

```bash
rdc repo diff orders:fix-checkout -o json
```

다른 보기도 같은 리뷰에 쓰입니다.

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### 에이전트 리뷰

승격하기 전에 diff를 보여 주는 에이전트라면 팀이 프로덕션 가까이에 둘 수 있습니다. 영향 범위가 주장이 아니라 직접 확인할 수 있는 대상이 됩니다. 리뷰어는 목록을 읽고, 중요한 텍스트 diff를 열어 본 뒤, 포크를 승인하거나 삭제합니다.

### 복구 리허설

같은 명령으로 프로덕션을 건드리지 않고 복원을 점검할 수 있습니다. 백업을 별도 복사본으로 복원한 뒤 실행 중인 앱과 diff를 비교하세요. 목록을 보면 복원이 기대한 파일들을 되살렸는지, 백업 이후 무엇이 달라졌는지 알 수 있습니다. 백업이 애초에 복원되는지 정기적으로 확인하려면 `rdc backup verify orders --restore-test`가 복원부터 복사본 삭제까지 한 번에 처리합니다([백업 검증](/ko/docs/backup-restore-verify)).

## 증거

- **크기가 시간을 정하지 않습니다.** 비용은 변경된 블록 수를 따르므로, 같은 수정을 한 1 GB 리포지터리와 100 GB 리포지터리는 같은 시간이 걸립니다([repo diff 레퍼런스](/ko/docs/repo-diff)).
- **1 GB 리포지터리의 파일 하나.** 위 출력은 파일 하나를 수정한 1 GB 테스트 리포지터리(여기서는 `orders`으로 이름을 바꿈)에서 실제로 실행한 결과입니다. diff는 정확히 그 파일을 보고했습니다.
- **기본값은 정확성.** 변경으로 표시된 각 파일은 양쪽의 내용을 비교해 확인합니다. 드문 오탐보다 속도가 중요할 때는 `--fast`로 이 확인을 건너뜁니다.

## 한계

- **관련된 복사본끼리만.** 포크와 그 부모처럼 양쪽이 공통 조상을 가져야 합니다. 관련 없는 두 리포지터리는 비교할 수 없습니다. 관련 없는 이력 사이의 `git diff`가 별 의미가 없는 것과 같습니다.
- **텍스트 diff만.** `--content`는 텍스트 파일에 대해 unified diff를 보여 줍니다. 바이너리 파일은 `Binary files differ`로 표시됩니다.
- **이름 변경은 파일의 정체성을 따릅니다.** 삭제된 뒤 새 이름으로 다시 만들어진 파일은 이름 변경이 아니라 삭제 하나와 추가 하나로 표시됩니다.
- **변경이 잦으면 느려집니다.** 무작위 쓰기를 많이 겪은 파일 시스템은 바뀐 바이트가 적어도 스캔이 밀리초가 아니라 초 단위로 길어집니다. 그래도 앱의 크기와는 무관합니다.

## 다음 단계

[repo diff 레퍼런스](/ko/docs/repo-diff)를 따라 앱을 포크하고, 파일 하나를 바꾼 뒤 diff를 실행해 보세요.
