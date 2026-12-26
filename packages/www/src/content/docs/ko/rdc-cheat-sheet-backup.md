---
title: 백업 치트 시트
description: "rdc 백업, 복원, 보존, 일정, 마이그레이션 명령 빠른 참조."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: ko
sourceHash: "5b16280c66b92352"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# 백업 치트 시트

스냅샷, 복원, 보존, 일정, 머신 간 리포지터리 이동에 쓰는 명령입니다. 스냅샷은 청크 저장소로 가며, 계정 서버와 라이선스가 있는 리포지터리가 필요합니다. 모든 옵션은 명령에 `--help`를 붙여 확인하세요. 일반 명령은 [RDC CLI 치트 시트](/ko/docs/rdc-cheat-sheet)에 있습니다.

## 스냅샷과 복원

| 명령 | 설명 |
|---------|-------------|
| `rdc backup snapshot <repo>` | 스냅샷 업로드: 먼저 전체 목록, 이후에는 바뀐 데이터 |
| `rdc backup snapshot <repo> --dry-run` | 업로드될 내용을 보고 |
| `rdc backup manifests <repo> -o json` | 저장된 스냅샷을 리포지터리, 머신과 함께 나열 |
| `rdc backup browse <repo>` | 리포지터리에 들어 있는 파일 나열 |
| `rdc backup verify <repo>` | 청크 저장소와 대조해 백업 검증 |
| `rdc backup usage` | 할당량 대비 저장된 바이트 |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | 스냅샷을 새 이름으로 복원하고 시작 |
| `rdc backup snapshots delete <repo> <snapshot-id>` | 스냅샷 하나 삭제. 다음 가비지 컬렉션이 그 데이터를 비움 |

## 보존

| 명령 | 설명 |
|---------|-------------|
| `rdc backup retention <repo>` | 리포지터리 계보에 적용되는 정책 표시 |
| `rdc backup retention preview <repo>` | 다음 정리에서 삭제될 대상 표시 |
| `rdc backup retention set <repo> --keep-daily 7` | 정책 선언. `--stream <id>`는 한 스트림으로 제한 |
| `rdc backup retention clear <repo>` | 정책을 제거해 모든 스냅샷을 유지 |

## 전략과 일정

전략은 대상, 일정, 모드를 묶습니다. `backup schedule`은 묶인 전략을 타이머로 머신에 배포합니다.

| 명령 | 설명 |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | 전략 생성 또는 갱신 |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | 전략 조회 또는 삭제 |
| `rdc backup schedule -m <machine>` | 전략 배포. `--dry-run`은 타이머를 미리 보여 줌 |
| `rdc backup run [<name>] -m <machine>` | 전략을 지금 실행 |
| `rdc backup status [<name>] -m <machine>` | 타이머 상태, 최근 결과, 백업이 중단된 리포지터리 |
| `rdc backup cancel [<name>] -m <machine>` | 실행 중인 백업 취소 |

## 머신 간 리포지터리 이동

| 명령 | 설명 |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | 백업 산출물로 다른 머신에 복사 |
| `rdc repo pull <repo>@<machine> --from <machine>` | 다른 머신에서 풀. `--up`은 시작까지 수행 |
| `rdc repo migrate <repo> --to <machine>` | 리포지터리를 옮기고 DNS를 갱신 |
| `--checkpoint` | 이 버전에서는 허용되지 않습니다. 앱은 디스크에서 시작됩니다 |
| `--provision <provider>` | 클라우드 공급자에 대상을 생성 |
| `--bwlimit <limit>` | `10M` 같은 전송 대역폭 제한 |
| `--skip-dns` | 마이그레이션에서 DNS를 그대로 둠 |

푸시한 복사본은 백업 산출물입니다. `rdc backup restore`로 부팅하세요.

## 관련 문서

- [백업 및 복원](/ko/docs/backup-restore)
- [백업 대상](/ko/docs/backup-destinations)
- [RDC CLI 치트 시트](/ko/docs/rdc-cheat-sheet)
