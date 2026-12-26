---
title: "보안 규칙"
description: "Rediacc 리포지터리의 암호화, 자격 증명, 샌드박스, 호스트 보안 정책."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: ko
sourceHash: "92afe2bc30b4bc06"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# 보안 규칙

리포지터리는 저장 시 암호화되며 서로 격리됩니다. 애플리케이션과 운영자의 작업 방식에 영향을 주는 몇 가지 결과를 여기에 모았습니다.

## 암호화와 자격 증명

- 표준 리포지터리에는 **암호화가 필수**이며, 리포지터리마다 자체 키가 있습니다.
- **자격 증명은 CLI 구성에 있습니다.** 기본 구성은 `~/.config/rediacc/rediacc.json`입니다. 구성을 잃으면 암호화된 볼륨에 접근할 수 없게 되므로 백업해 두세요.
- **자격 증명을 커밋하지 마세요.** `env_file`, 리포지터리별 시크릿([리포지터리](/ko/docs/repositories-secrets) 참고), `up()`에서 생성한 시크릿을 사용하세요.
- **격리.** 각 리포지터리의 Docker 데몬, 네트워크, 스토리지는 같은 머신의 다른 모든 리포지터리와 분리되어 있습니다.

## 샌드박스

AI 에이전트는 기본적으로 포크 전용 모드로 작업합니다. 리포지터리마다 자체 SSH 키가 있고 모든 연결은 샌드박스 안에서 이루어집니다. 다른 리포지터리는 읽을 수 없고, 홈 디렉터리 쓰기는 리포지터리별로 분리되며, 경계는 커널이 강제합니다.

샌드박스 안에서 `sudo`는 `no new privileges flag is set`와 함께 실패합니다. 의도된 동작입니다. 샌드박스는 권한 상승을 금지하며, 리포지터리 소유자는 이미 리포지터리 안에서 필요한 모든 권한을 갖고 있습니다. 권한이 필요한 호스트 작업은 샌드박스 밖에서 하거나, `rdc repo up`으로 배포하는 Rediaccfile의 `up()`에서 실행하세요.

## 호스트 보안 정책

`rdc machine setup`은 사용자 정의 SELinux 정책이나 AppArmor 프로파일을 설치하지 않습니다. 컨테이너는 지원되는 모든 OS에서 호스트의 기본 정책 아래 실행됩니다. 컨테이너 계층에서 더 엄격한 격리가 필요한 호스트는 배포 전에 직접 구성해야 합니다.

| OS | 기본 정책 |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | 표준 Docker 컨테이너 프로파일을 사용하는 AppArmor |
| Fedora 43, Oracle Linux 10 | SELinux enforcing, 표준 컨테이너 컨텍스트, 추가 정책 없음 |
| Debian 13 | AppArmor를 쓸 수 있지만 모든 도메인에 강제되지는 않음. Docker 프로파일은 그대로 적용 |

유일한 예외는 `rediacc.checkpoint=true` 레이블이 붙은 컨테이너로, AppArmor 제한 없이 실행됩니다([라이브 마이그레이션 규칙](/ko/docs/rules-of-rediacc-criu) 참고). 설정이 SELinux 거부로 실패하면 [문제 해결](/ko/docs/troubleshooting)을 참고하세요.

## 관련 문서

- [Rediacc의 규칙](/ko/docs/rules-of-rediacc)
- [요구 사항](/ko/docs/requirements)
- [보안 모델](/ko/docs/security-model)
