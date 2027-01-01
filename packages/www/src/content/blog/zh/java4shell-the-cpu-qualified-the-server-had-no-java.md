---
title: "Java4Shell：CPU 符合条件，服务器上却没有 Java。打补丁之前，先确认是否真的暴露。"
description: "CVE-2026-114938 需要支持 AVX-512 VBMI 的 CPU 和受影响的 JDK。逐一核对每个前提条件，让一场午夜紧急事件变成了一次只读检查：没有需要打的补丁，也没有需要 fork 的仓库。"
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - java
  - docker
  - case-study
featured: true
language: zh
audience: "在自己的服务器上运行容器、需要在时间压力下研判严重 CVE 的团队"
readerProblem: "一份严重安全公告，只要第一个前提条件对上了，看起来就像紧急事件，而连夜给所有东西打补丁本身也有风险。"
benefit: "在改动任何东西之前先核对每一个前提条件，只给真正暴露的部分打补丁，其余的保持不动。"
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
sourceHash: "8669c8d4cf9a06e1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **TL;DR.** 一个严重 CVE 发布时，第一个对上的前提条件往往就决定了结论，团队最后只好半夜打补丁。对于 Java4Shell，我们服务器的 CPU 符合条件，但对全部 43 个运行中的容器进行探测后，一个 Java 都没找到，所以正确的应对是：生产环境不做任何改动。
>
> - CPU 检查的结论是：**已暴露**。
> - 运行时检查的结果是：**43 个容器中有 0 个 Java 运行时**，并且一次对照探测确实找到了该找到的东西，证明结果可信。
> - 服务器上没有任何易受攻击的组件，所以**没有需要打的补丁，也没有需要 fork 的仓库**。

## 问题所在

11 月 17 日，研究人员公布了 **Java4Shell**（CVE-2026-114938），Oracle 和 OpenJDK 当天就发布了修复。这个漏洞是 OpenJDK 中经 JIT 编译的 Base64 解码器里的一个堆越界写入。无需账户的远程攻击者可以借此造成内存损坏，在合适的应用中还能进一步实现代码执行。

研判时真正重要的细节：

- **受影响版本：** OpenJDK 17.0.6 及之后的版本、21、25 和 27，在修复构建之前的版本。标准的 Java 8 和 Java 11 不受影响。
- **已修复版本：** 17.0.21.1、21.0.13.1、25.0.5.1 和 27.0.1.1。报告为 `17.0.21` 而没有 `.1` 的运行时仍然存在漏洞。
- **前提条件：** 支持 AVX-512 VBMI 的 x86-64 CPU、已经编译了该解码器的 JIT，以及一条解码不可信输入中 Base64 的应用路径。ARM 不受影响。
- **评分：** CVSS 4.0 下为 9.2。概念验证代码已公开。
- **缓解措施：** 启动 JVM 时加上 `-XX:-UseBASE64Intrinsics`。

硬件前提条件最容易检查，也最容易让人就此止步。CPU 一旦符合，本能反应就是“今晚把所有 Java 都打上补丁”，而仓促的夜间升级本身就是一种风险。

## 带来的改变

- **每个前提条件都要核对。** 链条在第一个不成立的环节就断了，而不是在第一个成立的环节就下结论。
- **空结果要有对照。** 一次什么都没找到的探测，只有在同样的探测能找到它该找到的东西之后，才值得信任。
- **只有存在暴露时才改动生产环境。** 当易受攻击的组件根本不存在时，所有工作都保持只读。fork 是改动之前的安全步骤；没有改动，也就没有需要 fork 的东西。

## 实际操作

![三个前提条件：CPU 符合，JDK 检查不成立，因此根本走不到输入路径这一步](/img/blog-java4shell-preconditions.svg)

### 1. CPU 是否符合条件？

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

四个标志都有。仅凭这一项检查，服务器看起来是暴露的。

### 2. 有没有需要打补丁的 Java？

第二个环节是受影响的 JDK。我们通过 `rdc term connect <repo>` 一次一个仓库地询问每个仓库的容器：

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

搜索 `libjvm.so` 可以找出捆绑在应用目录里、不在 `PATH` 上的 JVM，有些产品就是这样附带自己的 JDK 的。全部 43 个运行中的容器结果都为空。宿主机上也没有 Java，已停止的仓库里也没有包含 Java 的镜像。

### 3. 证明空结果可信

同样的循环再跑一次，这次查找 `python3`，我们知道其中一些容器装有它。凡是应该有 Python 的地方都找到了。探测本身没问题，服务器上只是确实没有 Java。

### 4. 对于确实运行 Java 的团队：固定标签与浮动标签

![固定与浮动：固定版本的 Elasticsearch 镜像仍带着 2023 年的 JDK，浮动标签已带着修复重新构建](/img/blog-java4shell-pinned-vs-floating.svg)

公开镜像说明了标签为什么重要。修复发布三天后，使用浮动主版本标签的镜像（`cassandra:5.0`、`neo4j:5-community`、`solr:9-slim`）都已用打过补丁的 JDK 重新构建。而像 `elasticsearch:8.11.0` 这样的精确固定版本，仍然带着它在 2023 年 11 月构建时的 JDK 21.0.1，这个标签也不会再重新构建。

对于团队会有计划地升级的应用，精确固定版本仍然是对的，因为它让正在运行的版本一目了然。但这条规则还需要后半句：每一个固定版本都需要一个告警，在它落后时发出提醒。

在固定版本的产品发布修复版本之前，JVM 标志就是官方的缓解措施。对 Elasticsearch 来说，只需在 `ES_JAVA_OPTS` 里多加一个词：

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![这个标志改变了什么：JIT 继续使用普通的 Java 解码器，而不是 AVX-512 内建实现](/img/blog-java4shell-intrinsic-flag.svg)

compose 文件里的标志，在运行中的 JVM 确认之前只是一个说法。一个用这些选项启动的节点，在其 JVM 参数中列出了这个标志：

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## 实测证据

11 月 20 日在我们自己的生产服务器上测量：

| 检查项 | 结果 |
|---|---|
| 漏洞所需的 CPU 标志 | 4 个中具备 4 个 |
| 探测的运行中容器 | 43 |
| 找到的 Java 运行时 | 0 |
| 针对 `python3` 的对照探测 | 在预期位置找到 |
| 对生产环境做的改动 | 无 |

整个过程由一个 AI 智能体（Claude Code）通过 `rdc` 完成，访问权限由运维人员在会话开始前授予。服务器上的每一步都是只读操作。

## 局限

- **这台服务器没有 Java，别的服务器会有。** 结论只适用于被探测的那台服务器。有 Java 工作负载的团队，需要打补丁或使用缓解标志。
- **探测只能看到它要找的东西。** 上面的检查覆盖了 `PATH` 上的 `java` 和捆绑的 `libjvm.so` 文件。换了名字的运行时需要单独搜索。
- **缓解措施是临时的。** 厂商的修复版本部署之后，请移除这个标志。
- **`-XX:UseAVX=2` 这个替代方案影响面更大。** 它会关闭所有 AVX-512 加速，而且 ARM 上的 JVM 带着它会拒绝启动，所以范围更窄的那个标志是更好的默认选择。

## 下一步

Rediacc 会按团队、按仓库运行这类暴露检查；[安全公告指南](/zh/docs/security-advisories)展示了一个案例如何从公告走到结论。
