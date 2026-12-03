---
title: "Hub 운영"
description: "대시보드와 감사 로그로 Hub 환경을 모니터링하고, 방치된 사용자별 데이터를 정리합니다."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: ko
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub 운영

이 페이지는 실행 중인 Hub의 운영 작업을 다룹니다. 대시보드, 감사 로그, 방치된 사용자 데이터 정리입니다. 설치는 [Hub](/en/docs/hub)를 참고하세요.

## 대시보드

사용자마다 Hub 도메인의 `/_hub/dashboard`에 대시보드가 있습니다. 실행 중인 환경의 상태와 템플릿, 각 라우트로 가는 원클릭 링크, 유휴 타이머, 사용자별 디스크 사용량과 컨테이너 및 이미지 수가 표시됩니다. 통계는 약 30초마다 갱신됩니다.

## 감사 로그

사용자별 데몬에서 사용자가 일으킨 컨테이너 또는 이미지 이벤트(create, start, stop, destroy, kill, pull, push)는 모두 `/var/log/rediacc/hub/<user>.log`에 JSON 한 줄로 추가됩니다.

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

로그는 체크포인트와 복원을 거쳐도 이어집니다. 크기는 `logrotate`로 제한하세요.

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## 방치된 데이터 정리

오래 가동한 호스트에는 사용자별 데이터 루트가 쌓입니다. 데몬이 사라졌고 기준(기본 30일)보다 오래된 것을 먼저 미리 보고 나서 삭제하세요.

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

매일 실행하려면 systemd 타이머(`OnCalendar=daily`, `Persistent=true`)로 예약하고, 그 서비스가 두 번째 명령을 실행하게 하세요.

## 사용자 환경 중지

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## 관련 문서

- [Hub](/en/docs/hub)
- [Hub 구성](/en/docs/hub-configuration)
- [Hub OAuth](/en/docs/hub-oauth)
- [백업 및 복원](/en/docs/backup-restore)
