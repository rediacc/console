---
title: 구성 스토리지 등록과 동기화
description: "CLI를 구성 스토리지에 연결하세요. 브라우저가 없는 서버에서도 (머신 시크릿으로) 연결할 수 있고, 오프라인 읽기와 버전 복원이 가능합니다."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: ko
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# 등록과 동기화

`rdc vault enable`은 활성 CLI 구성을 암호화된 저장소에 연결합니다. 연결되고 나면 명령을 실행할 때마다 구성이 동기화되고, 읽기는 오프라인에서도 동작하며, 이전 버전을 복원할 수 있습니다.

## CLI 연결

1. `rdc auth login`으로 로그인합니다.
2. `rdc vault enable`을 실행합니다. CLI가 링크와 `7KQ2-M9XD-P4RT` 같은 **페어링 코드**를 출력합니다.
3. 같은 계정으로 로그인한 브라우저에서 링크를 열고 터미널에 표시된 페어링 코드를 입력합니다.
4. 잠금 해제 키로 잠금을 해제합니다.
5. CLI가 기기 키를 OS 키링에 저장하고 성공을 알립니다.

요청은 10분 뒤에 만료되며 Ctrl+C로 취소할 수 있습니다. CLI와 브라우저는 서로 직접 통신하지 않으므로, 브라우저가 없는 서버, 브라우저가 Windows에 있는 WSL, 휴대폰에서도 동작합니다. 바뀐 링크는 페어링 코드 비교에서 실패하며 아무것도 공개되지 않습니다.

저장소가 비어 있으면 enable은 로컬 구성으로 저장소를 채우고, 왕복이 되는지 확인하기 위해 다시 가져옵니다. 포털에서 처음 설정한 직후처럼 서버 사본이 아직 비어 있으면, CLI가 로컬 구성을 서버 사본에 업로드할지 묻습니다. 저장소에 이미 내용이 있으면 enable이 이를 기준으로 조정하며, `--force`를 주지 않는 한 실제로 갈라진 경우 중단합니다. `--config-id <id>`는 기존 구성에 연결합니다.

## 헤드리스 머신

브라우저가 없는 서버나 CI 러너는 머신 시크릿으로 등록합니다.

1. 저장소의 잠금이 풀린 상태에서 **머신 시크릿** 페이지에서 시크릿을 발급합니다. `RM1-` 시크릿은 id와 함께 한 번만 표시되며 포털에서 선택한 팀으로 범위가 정해집니다.
2. 같은 팀에서 `config:enroll` 범위의 API 토큰을 만듭니다. 다른 팀의 토큰으로는 이 시크릿을 등록할 수 없습니다.
3. 등록합니다.

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

시크릿은 `REDIACC_MACHINE_SECRET`, 그다음 표준 입력, 그다음 숨김 프롬프트 순으로 읽으며 명령줄 인수로는 절대 받지 않습니다. 머신 시크릿은 그것을 발급한 구성원으로서 동작합니다. 폐기하면 새 등록과 그 토큰이 중단됩니다.

## 오프라인 읽기와 쓰기

- **읽기는 오프라인에서 동작합니다.** 암호화된 캐시에서 읽으며, 캐시된 버전과 시각을 알리는 오래됨 경고가 나옵니다.
- **쓰기에는 서버가 필요하며** 실패하면 닫힌 채로 끝납니다. 명령이 성공했다면 변경이 서버에 있다는 뜻입니다.
- 두 머신의 **동시 편집**은 풀, 재생, 푸시로 병합되므로 다른 곳에서 동시에 한 편집이 덮어쓰이지 않습니다.
- `remote` 블록이 없는 **로컬 구성**은 완전히 오프라인으로 동작합니다.

## 봉인된 로컬 캐시

원격 저장소를 활성화한 설정은 기본적으로 디스크에서 봉인됩니다. 캐시 파일의 모든 시크릿은 OS 키링(Secret Service, Keychain, DPAPI 또는 Linux 커널 키링)에 보관된 무작위 키로 암호문 형태로 저장됩니다. 머신 이름과 저장소 이름 같은 공개 필드는 읽을 수 있는 상태로 남으므로 목록 조회에는 키가 필요하지 않습니다.

- **봉인은 다음 쓰기 때 이루어집니다.** 기존 원격 설정은 캐시 새로 고침을 포함해 다음에 저장될 때 봉인되며, `.bak` 사본은 봉인된 바이트로 덮어쓰입니다. 로컬 설정은 이 방식으로 봉인되지 않습니다.
- **마스터 비밀번호는 선택 사항입니다.** `rdc config master-password set`은 키링 키 위에 비밀번호를 추가하고, `change`와 `remove`로 관리합니다. 비밀번호는 프롬프트나 `--password-file`에서 읽으며, 값을 받는 플래그로는 읽지 않습니다.
- **봉인 끄기.** `rdc config seal off`는 설정을 봉인하지 않은 상태로 두고, `rdc config seal on`은 다시 봉인하며, `rdc config seal status`는 상태를 보여 줍니다.
- **키링 키를 잃어버린 경우**(예: Linux 커널 키링을 비우는 재부팅 이후) CLI는 저장소에서 설정을 다시 가져와 새 키로 봉인하고 알림을 한 번 출력합니다. 오프라인에서도 목록 조회는 동작하며, 시크릿 읽기는 `rdc vault refresh`를 안내합니다. 저장된 API 토큰은 키를 잃은 뒤에는 읽을 수 없으므로 `rdc auth login`을 실행해야 합니다.
- **`REDIACC_SECRET_STORE=file`은 봉인을 끕니다.** 키가 설정 옆에 평문으로 놓이게 되므로, 쓰기는 알림과 함께 봉인 없이 계속되고 `rdc config seal on`은 실패합니다.
- **저장소 비활성화**(`rdc vault disable` 또는 `--local`)는 설정의 봉인을 해제하고 키링 항목을 삭제합니다.

## 동기화되는 것

기기 로컬 필드인 `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer`, `account.e2ePublicKey`를 제외하고, 구성의 모든 것이 동기화됩니다.

## 버전과 복원

서버는 구성마다 최근 50개 버전을 보관합니다.

```bash
rdc vault versions
rdc vault restore <version>
```

복원은 이전 내용을 현재 버전 위에 새 버전으로 게시하며, 모든 기기는 다음 풀에서 이를 받습니다. `rdc vault status`는 연결 상태를 보여 주고 `rdc vault disable`은 연결을 끊습니다.

## 관련 문서

- [구성 스토리지](/ko/docs/config-storage)
- [키와 복구](/ko/docs/config-storage-keys)
- [구성 구조](/ko/docs/architecture-config)
