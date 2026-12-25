---
title: "머신 간 복사"
description: "리포지터리를 다른 머신으로 푸시하고, 다시 풀하고, 푸시가 남긴 것을 나열하고, 머신 사이에서 리포지터리를 마이그레이션합니다."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: ko
sourceHash: "19df592b8f855896"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# 머신 간 복사

`rdc repo push`와 `rdc repo pull`은 구성에 이미 있는 두 머신 사이에서 암호화된 리포지터리를 SSH로 복사합니다. 복사 자체에는 계정 서버와 클라우드 스토리지가 관여하지 않습니다. 두 명령 모두 유효한 리포지터리 라이선스가 필요하며, 무료 라이선스로 충분합니다([각 작업에 필요한 것](/ko/docs/subscription-licensing-operations)). 특정 시점의 이력이 필요하면 대신 [스냅샷](/ko/docs/backup-restore-snapshots)을 사용하세요.

각 명령은 ref(`name`, `name:tag`, `name@machine`)로 지정한 리포지터리 하나에 작용합니다. 모든 리포지터리를 한 번에 처리하는 형태는 없습니다.

## 푸시

```bash
rdc repo push my-app --to server-1
```

이미지는 같은 GUID로 복사되므로 포크가 아니라 백업 또는 마이그레이션입니다. 독립된 복사본이 필요하면 먼저 `rdc repo fork`를 실행하고 포크를 푸시하세요. 첫 푸시는 이미지 전체를 보냅니다. 이후 푸시는 보관된 베이스 이미지를 기준으로 바뀐 블록만, 플래그 없이 보냅니다. 복사본은 실행 중인 리포지터리가 아니라 백업 산출물로 놓입니다. 이를 리포지터리로 바꾸려면 다음을 실행합니다.

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| 옵션 | 효과 |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | 대상. 스토리지 이름은 거부됩니다 |
| `--provision <provider>` | 대상이 없으면 클라우드 공급자로 만듭니다 |
| `--checkpoint` | `rediacc.checkpoint=true` 레이블이 붙은 컨테이너에 대해 먼저 CRIU 체크포인트를 만듭니다 |
| `--force` | 기존 백업을 덮어씁니다 |
| `--bwlimit <limit>` | `10M` 같은 전송 상한 |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | 베이스 이미지나 블록 델타 전략을 명시적으로 고릅니다 |

## 풀

```bash
rdc repo pull my-app --from server-1 --up
```

1. 리포지터리가 마운트되어 있으면 언마운트합니다. 풀은 디렉터리 기반이 아닌 한 마운트된 리포지터리를 덮어쓰기를 거부합니다.
2. 풀을 실행합니다. `--from-machine`, `--force`, `--bwlimit`, `--delta-base`, `--strategy`는 푸시와 같습니다.
3. 같은 명령에서 마운트와 배포까지 하려면 `--up`을 주고, 아니면 나중에 `rdc repo up`을 실행합니다.

## 푸시가 남긴 것 확인

```bash
rdc repo list --machine server-1
```

복사본은 자기 이름으로 나타납니다. 원시 GUID가 있는 두 번째 행은 다음 푸시를 증분으로 만들어 주는 보관된 베이스입니다. `rdc backup list --machine <machine>`은 예약 실행의 `hot/`과 `cold/` 폴더만 읽으므로 푸시한 복사본은 보여 주지 않습니다.

## 마이그레이션

```bash
rdc repo migrate my-app@server-1 --to server-2
```

마이그레이션은 두 단계로 전송합니다. 리포지터리가 실행되는 동안의 대량 복사와, 델타를 위한 짧은 정지입니다. 리포지터리를 옮기는 것이므로 이후 소스 이미지는 삭제됩니다. 유지하려면 `--keep-source`를 주세요. 푸시는 소스를 건드리지 않습니다.

| 옵션 | 효과 |
|--------|--------|
| `--provision <provider>` | `hetzner`나 `linode` 같은 공급자로 대상을 만듭니다 |
| `--checkpoint` | 프로세스 메모리도 함께 옮깁니다 |
| `--skip-dns` | DNS 레코드 갱신을 건너뜁니다 |
| `--bwlimit`, `--delta-base`, `--strategy` | 푸시와 같습니다 |

## 관련 문서

- [백업 및 복원](/en/docs/backup-restore)
- [백업 다운로드](/en/docs/backup-download)
- [리포지터리](/en/docs/repositories)
