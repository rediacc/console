---
title: "Git 방식 브랜칭"
description: "포크를 Git 커밋처럼 다룹니다. 포크를 불변 커밋으로 고정하고, 브랜치에 이름을 붙이고, 커밋을 쓰기 가능한 포크로 체크아웃하고, 이력을 따라갑니다."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: ko
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# Git 방식 브랜칭

Rediacc는 즉시 만들어지는 포크를 Git과 같은 이력으로 바꿉니다. **커밋**은 마운트를 거부하는, 바이트가 고정된 포크입니다. **브랜치**는 커밋을 가리키는 이름입니다. `rdc repo checkout`은 커밋을 다시 쓰기 가능한 포크로 바꾸고, `rdc repo merge`는 두 이력 갈래를 합칩니다.

커밋은 머신이 보관합니다. 브랜치 이름, `HEAD`, reflog는 로컬 CLI 구성이 보관하며, Git이 객체와 ref를 나누는 방식과 같습니다.

## 사용하는 때

- 보관할 가치가 있는 포크(예: 프로덕션 포크에서 AI 에이전트를 실행한 결과)를 고정하고 이름을 붙입니다.
- 위험한 마이그레이션 전에 커밋해서 바뀔 수 없는 롤백 지점을 만듭니다.
- [`rdc repo diff`](/ko/docs/repo-diff)로 두 커밋을 비교합니다.
- 검토를 마친 작업 갈래를 [`rdc repo merge`](/ko/docs/repo-branching-merge)로 다시 병합합니다.

버릴 복사본에는 평범한 `rdc repo fork`로 충분합니다. 커밋은 이름을 붙이거나 배포할 가치가 있는 상태에서 빛을 발합니다.

## 커밋

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

포크는 마운트되어 있어야 합니다. 커밋은 메시지, 작성자, 시각, 부모를 기록하며 작업 포크는 변함없이 계속됩니다. 불변 리포지터리를 커밋하는 것은 거부됩니다. 먼저 쓰기 가능한 포크로 체크아웃하세요.

## 브랜치

```bash
rdc repo branch my-app:work --branch staging
```

이 명령은 로컬 구성에 이름만 기록합니다. 포크에 커밋이 하나 이상 있어야 합니다.

## 체크아웃

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

첫 번째 형태는 `rdc repo commit`이 출력하는 전체 GUID로 커밋을 체크아웃합니다. 줄여 쓴 GUID는 찾지 못합니다. `--from`을 쓰면 첫 번째 인수는 그 작업 포크의 브랜치 이름입니다. 체크아웃은 리포지터리 크기와 관계없이 거의 즉시 끝납니다.

## 이력 따라가기

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log`는 아무것도 마운트하지 않고 커밋 시점에 기록된 부모 체인을 최신순으로 읽습니다. JSON 결과에는 `success`, `start`, `entries` 배열이 있습니다. 각 항목에는 `guid`, `parent`, `immutable`이 있고, 설정되어 있으면 `message`, `author`, `committed_at`도 있습니다.

## 불변 포크

`rdc repo fork --immutable`은 별도의 커밋 없이 한 번에 고정된 포크를 만듭니다. 두 머신에서 동일해야 하는 베이스로 [델타 전송](/ko/docs/repo-branching-delta)에 유용합니다.

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## 제한 사항

- 브랜치 이름, `HEAD`, reflog는 머신이 아니라 로컬 구성에 있습니다. 커밋을 푸시하면 커밋이 전달될 뿐 브랜치 이름은 전달되지 않습니다.
- 커밋은 마운트할 수 없습니다. 실행하거나 편집하려면 체크아웃하세요.
- 이력은 단일 부모 체인입니다. `log`는 조회한 머신에 메타데이터가 없는 커밋에서 멈춥니다.

## 관련 문서

- [병합과 정리](/ko/docs/repo-branching-merge)
- [델타 푸시와 풀](/ko/docs/repo-branching-delta)
- [rdc repo diff](/ko/docs/repo-diff)
- [리포지터리](/ko/docs/repositories)
- [브랜칭 튜토리얼](/ko/docs/tutorial-branching)
