---
title: "델타 푸시와 풀"
description: "양쪽 머신에 있는 불변 베이스를 이용해 리포지터리에서 바뀐 블록만 머신 사이로 전송합니다."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: ko
sourceHash: "d8c930220364651e"
sourceCommit: "b389db63c496da16f6b73e9c0f0b6bf3becb1395"
---

# 델타 푸시와 풀

같은 불변 베이스가 두 머신에 있으면 `rdc repo push`와 `rdc repo pull`은 암호화된 이미지 전체 대신 바뀐 블록만 옮깁니다. 몇 블록만 바뀐 1GB 리포지터리는 수 MB만 전송합니다.

## 자동 델타

일반적인 경우에는 플래그가 필요 없습니다. 전체 푸시가 끝나면 CLI가 푸시한 이미지를 두 머신에 불변 베이스로 남기고 기록해 둡니다. 그 리포지터리의 다음 푸시부터는 델타만 보냅니다.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

기존 포크를 전체 다시 푸시하려면 이미지 전체를 교체하므로 `--force`가 필요합니다.

## 베이스 고정

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>`는 두 머신에 모두 있는 불변 커밋을 지정합니다. 양쪽에서 동일해야 하며, 커밋이나 `--immutable` 포크가 이를 보장합니다.
- `--strategy <auto|physical|shared>`는 바뀐 블록을 찾는 방식을 정합니다. 거의 모든 경우 `auto`가 맞습니다.
- `pull --force`는 기존 로컬 리포지터리를 덮어씁니다.

## 제한 사항

- 델타 전송은 머신 사이에서만 동작합니다. 클라우드 오브젝트 스토리지로의 푸시는 항상 이미지 전체를 보냅니다.
- 베이스가 두 머신에 있어야 하고 바이트 단위로 동일해야 합니다.

실제 실행 예는 [델타 전송 튜토리얼](/ko/docs/tutorial-delta-transfer)을 참고하세요.

## 관련 문서

- [Git 방식 브랜칭](/ko/docs/repo-branching)
- [리포지터리 마이그레이션](/ko/docs/repositories-migrate)
