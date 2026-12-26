---
title: "리포지터리 마이그레이션"
description: "짧은 중단으로 리포지터리를 다른 머신으로 옮기고, 실패한 작업 뒤에 남은 잔여물을 정리합니다."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: ko
sourceHash: "43077971f9f377e3"
sourceCommit: "56c804ff06f0195b2f8e3d6748a08b1097e9fdf1"
---

# 리포지터리 마이그레이션

`rdc repo migrate`는 리포지터리를 한 머신에서 다른 머신으로 옮깁니다. 첫 번째 사본은 앱이 실행되는 동안 만들어집니다. 그런 다음 앱이 멈추고, 그 이후의 변경 사항이 뒤따라 전송되며, 새 머신에서 앱이 시작됩니다. 중단 시간은 앱 종료, 이 마지막 복사, 새 머신에서의 시작을 합한 것으로, 보통 수 초에서 몇 분입니다.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## 마이그레이션 진행 과정

1. **사전 복사.** 리포지터리가 소스에서 계속 실행되는 동안 데이터를 전송합니다.
2. **전환.** 리포지터리가 소스에서 멈추고, 마지막 패스로 남은 변경을 동기화한 다음, 대상에서 리포지터리가 시작됩니다.
3. **스위치.** `--skip-dns`를 주지 않으면 라우팅이 새 머신을 가리키고 DNS가 갱신됩니다.

기본적으로 이동이 성공하면 소스 이미지는 삭제됩니다. 보관하려면 `--keep-source`를 주세요.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## 옵션

| 옵션 | 설명 |
|---|---|
| `--to <place>` | 대상 머신 또는 클러스터 |
| `--provision <provider>` | 먼저 클라우드 공급자(예: `hetzner`, `linode`)로 대상을 프로비저닝 |
| `--checkpoint` | 현재는 허용되지 않습니다. 대상 머신에서 앱은 디스크에서 새로 시작됩니다 |
| `--bwlimit <limit>` | 전송 상한. 예: `12.5M`, `12Mi`, `100Mbps` |
| `--skip-dns` | DNS 레코드를 변경하지 않음 |
| `--keep-source` | 이동에 성공한 뒤에도 소스 이미지를 보관 |
| `--delta-base <guid>`, `--strategy <strategy>` | 전환 델타의 고급 제어. [델타 전송](/en/docs/repo-branching-delta) 참고 |

## 푸시와 마이그레이션 비교

| | `repo push` | `repo migrate` |
|---|---|---|
| 동작 | 복사 | 이동 |
| 이후 소스 | 그대로 | `--keep-source`가 없으면 제거 |
| 다운타임 | 없음 | 짧은 전환 |
| DNS 갱신 | 아니요 | 예(`--skip-dns` 제외) |
| 일반적 용도 | 백업, 스테이징 복제 | 머신 교체 |

## 잔여물 정리

리포지터리를 삭제했거나 실패한 작업에서 복구한 뒤에는 고아가 된 마운트 디렉터리와 잠금 파일이 남을 수 있습니다. 미리 보고 나서 제거하세요.

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

일치하는 리포지터리 이미지가 없는 리소스만 제거되며, 비어 있지 않은 마운트 디렉터리는 제거되지 않습니다. 전체 옵션은 [정리](/en/docs/pruning)를 참고하세요.

## 관련 문서

- [리포지터리](/en/docs/repositories)
- [라이브 마이그레이션 튜토리얼](/en/docs/tutorial-live-migration)
- [마이그레이션 가이드](/en/docs/migration)
