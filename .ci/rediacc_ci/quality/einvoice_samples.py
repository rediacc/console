"""The invoice files for programs pass the official check tools.

WHAT IT CHECKS. `private/account/tests/unit/einvoice.test.ts` writes one XML and one hybrid PDF for each case of `private/account/tests/helpers/einvoice-samples.ts` (own VAT, reverse charge, One Stop Shop, export, two rates, discounts, credit notes, cancellations, other currencies), with the code that writes the real ones. Then:

  kosit    the KoSIT validator with its own configuration: the XML schema and the rules of
           EN 16931, on every XML
  cen      the newest rules of EN 16931 of the project of the Commission, on every XML
  mustang  the Mustang validator: PDF/A-3 (veraPDF inside), the attachment and its description, and
           the Factur-X rules of the profile, on every PDF

THE CONTROLS. Each tool also gets files that must fail: a total that is too high, a VAT number where the standard forbids one, and a page that claims a PDF/A level it does not have. A tool that accepts one of them makes the whole run void, exit 2.

THE TOOLS ARE NOT IN THE REPOSITORY. They are programs of others, downloaded once from their publishers into the temporary directory (`--tools` names another one) and compared with the digests below before anything runs. Java comes from there too, so the machine needs none (Linux on x64). A new edition is a new digest here.

WHY NOT AT RUN TIME. The rules need an XSLT 2.0 processor, for which a Worker has no room. The Worker itself checks the rules that our data could break (`private/account/src/services/einvoice/rules.ts`); this run shows that the check and the writer agree with the official ones. Only made-up data goes in, and nothing leaves the machine.

Usage: `python3 -m rediacc_ci.quality.einvoice_samples [--samples DIR] [--tools DIR] [--record]` with `.ci` on PYTHONPATH; `--samples` checks files that are there already.

THE RECORD. `--record` writes which samples passed, with the currency and the digest of each XML, to `private/account/src/services/einvoice/checked.json`, and only when every file passes. The switch for these files stays off for a price list that is missing there, and a test of the account server turns red when the writer gives another XML than the recorded one.

Exit 0 when every file passes, 1 when one does not, 2 when no verdict was possible.
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import typing

from rediacc_ci import log, paths
from rediacc_ci.core import https, xml_trusted
from rediacc_ci.well_known import GH_ORIGIN


class Tool(typing.NamedTuple):
    file: str
    url: str
    sha256: str


KOSIT = Tool(
    "kosit-1.6.3.jar",
    GH_ORIGIN + "/itplr-kosit/validator/releases/download/v1.6.3/validator-1.6.3-standalone.jar",
    "799e64befca97d4080e03608c80b85dd5a5ecc5f4ae4f35d1116ec2855b9a7c9",
)
KOSIT_RULES = Tool(
    "kosit-rules-2026-08-31.zip",
    GH_ORIGIN
    + "/itplr-kosit/validator-configuration-xrechnung/releases/download/v2026-08-31/xrechnung-3.0.2-validator-configuration-2026-08-31.zip",
    "2530cd107c414511c5d0462ec10f886910395abfca820db82e83d70bf01221a8",
)
# Release 1.3.17 with the repair of BR-CO-09, for which there is no release yet (EL_DEFECT below).
CEN_RULES = Tool(
    "en16931-cii-07682d7.xslt",
    "https://raw.githubusercontent.com/ConnectingEurope/eInvoicing-EN16931/07682d7185214989c903923664ae5cf233b4cf31/cii/xslt/EN16931-CII-validation.xslt",
    "3ebefcb77289c812547535482d7f3001e5732d5133f80e0581818d8db47881fe",
)
MUSTANG = Tool(
    "mustang-2.27.0.jar",
    GH_ORIGIN + "/ZUGFeRD/mustangproject/releases/download/core-2.27.0/Mustang-CLI-2.27.0.jar",
    "731ec37f62048202ca28b0d05c4e66ec96363acd547ae0c39fec1d979a83bb70",
)
JAVA = Tool(
    "java-21.0.13.1.tar.gz",
    GH_ORIGIN
    + "/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jre_x64_linux_hotspot_21.0.13.1_2.tar.gz",
    "18f44fab9065217f3ba61d0eef8a7b5f3c3713aa7293001b0d4ac10ede3850f0",
)

# Greek VAT numbers begin with EL (Directive 2006/112/EC, Art. 215), and the text of this rule allows it. Release 1.3.17 of the rules lost it from its list and refuses them; the project repaired that on 2026-12-20 (its issue 532). Mustang 2.27.0 still holds the release, so this one answer of it counts only for a file with such a number.
EL_DEFECT = "[BR-CO-09]"
EL_NUMBER = 'schemeID="VA">EL'

DOWNLOAD_TIMEOUT_S = 300
RUN_TIMEOUT_S = 600
SVRL = "{http://purl.oclc.org/dsdl/svrl}"
VARL = "{http://www.xoev.de/de/validator/varl/1}"


class Control(typing.NamedTuple):
    """A good file, the text in it that is changed, and what it becomes."""

    file: str
    good: str
    bad: str


XML_CONTROLS = (
    Control("estonian-domestic.xml", "<ram:GrandTotalAmount>1", "<ram:GrandTotalAmount>2"),
    Control("export-united-states.xml", 'schemeID="FC"', 'schemeID="VA"'),
)
PDF_CONTROL = Control("estonian-domestic.pdf", "conformance>B<", "conformance>A<")

# file name -> what is wrong with it, empty for a file that passes
Answers = dict[str, str]


class NoVerdictError(Exception):
    """The check itself could not run; the message says why."""


def fetched(tool: Tool, tools: pathlib.Path) -> pathlib.Path:
    """The file of a tool, downloaded once and compared with its digest on every run."""
    path = tools / tool.file
    if not path.exists():
        log.info("downloading %s" % tool.url)
        part = tools / (tool.file + ".part")
        try:
            with (
                https.urlopen(tool.url, timeout=DOWNLOAD_TIMEOUT_S) as answer,
                part.open("wb") as out,
            ):
                shutil.copyfileobj(answer, out)
        except OSError as exc:
            raise NoVerdictError("%s cannot be downloaded: %s" % (tool.url, exc)) from exc
        part.replace(path)
    with path.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    if digest != tool.sha256:
        path.unlink()
        raise NoVerdictError("%s has the digest %s, not the pinned one" % (tool.file, digest))
    return path


def unpacked(tool: Tool, tools: pathlib.Path) -> pathlib.Path:
    """The directory with the content of an archive; its digest is checked before it is opened."""
    archive = fetched(tool, tools)
    target = tools / (tool.file + ".d")
    if target.exists():
        return target
    part = tools / (tool.file + ".unpacking")
    shutil.rmtree(part, ignore_errors=True)
    part.mkdir()
    # `filter` exists for tar only; a zip has no links and no owners.
    shutil.unpack_archive(archive, part, filter=None if archive.suffix == ".zip" else "data")
    part.rename(target)
    return target


def java_of(tools: pathlib.Path) -> str:
    found = sorted(unpacked(JAVA, tools).glob("*/bin/java"))
    if not found:
        raise NoVerdictError("the Java archive holds no bin/java")
    return str(found[0])


def run(
    argv: list[str], *, cwd: pathlib.Path | None = None, env: dict[str, str] | None = None
) -> str:
    """What a command prints. Its exit code is no verdict here: each caller reads the answer of its tool."""
    try:
        done = subprocess.run(
            argv,
            cwd=cwd,
            env=env,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=RUN_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise NoVerdictError("%s: %s" % (argv[0], exc)) from exc
    return done.stdout + done.stderr


def write_samples(target: pathlib.Path) -> None:
    account = paths.repo_root() / "private" / "account"
    test = "tests/unit/einvoice.test.ts"
    if not (account / test).exists():
        raise NoVerdictError("private/account is not checked out, so there is nothing to check")
    said = run(
        ["npx", "vitest", "run", test, "--maxWorkers=2", "-t", "samples for the official"],
        cwd=account,
        env={**os.environ, "EINVOICE_SAMPLES_DIR": str(target)},
    )
    if not list(target.glob("*.xml")):
        raise NoVerdictError("the samples were not written:\n%s" % said[-2000:])


def kosit(java: str, tools: pathlib.Path, files: list[pathlib.Path], work: pathlib.Path) -> Answers:
    rules = unpacked(KOSIT_RULES, tools)
    out = work / "kosit"
    out.mkdir()
    options = ["-s", str(rules / "scenarios.xml"), "-r", str(rules), "-o", str(out)]
    said = run([java, "-jar", str(fetched(KOSIT, tools)), *options, *map(str, files)])
    answers = {}
    for file in files:
        report = out / ("%s-report.xml" % file.stem)
        if not report.exists():
            raise NoVerdictError("no answer of KoSIT on %s:\n%s" % (file.name, said[-2000:]))
        root = xml_trusted.fromstring(report.read_text(encoding="utf-8"))
        accepted = root.find("%sassessment/%saccept" % (VARL, VARL)) is not None
        errors = {
            node.get("code") or node.get("id") or "?"
            for node in root.iter(VARL + "message")
            if node.get("level") == "error"
        }
        answers[file.name] = "" if accepted else " ".join(sorted(errors)) or "rejected"
    return answers


def cen(java: str, tools: pathlib.Path, files: list[pathlib.Path], work: pathlib.Path) -> Answers:
    """The XSLT processor is the one inside the KoSIT jar."""
    rules = fetched(CEN_RULES, tools)
    (source, out) = (work / "cen-in", work / "cen-out")
    source.mkdir()
    out.mkdir()
    for file in files:
        shutil.copy(file, source / file.name)
    options = ["-s:%s" % source, "-xsl:%s" % rules, "-o:%s" % out]
    said = run([java, "-cp", str(fetched(KOSIT, tools)), "net.sf.saxon.Transform", *options])
    answers = {}
    for file in files:
        report = out / file.name
        if not report.exists():
            raise NoVerdictError("no report on %s:\n%s" % (file.name, said[-2000:]))
        root = xml_trusted.fromstring(report.read_text(encoding="utf-8"))
        if root.find(SVRL + "fired-rule") is None:
            raise NoVerdictError("no rule ran on %s" % file.name)
        broken = {node.get("id") or "?" for node in root.iter(SVRL + "failed-assert")}
        answers[file.name] = " ".join(sorted(broken))
    return answers


def mustang(java: str, tools: pathlib.Path, files: list[pathlib.Path]) -> Answers:
    start = [java, "-jar", str(fetched(MUSTANG, tools)), "--disable-file-logging", "--no-notices"]
    answers = {}
    for file in files:
        said = run([*start, "--action", "validate", "--source", str(file)])
        wrong = []
        for part in ("pdf", "xml"):
            found = re.search(
                r'<%s>.*?<summary status="(\w+)"/>\s*</%s>' % (part, part), said, re.DOTALL
            )
            if not found:
                raise NoVerdictError("no answer of Mustang on %s:\n%s" % (file.name, said[-2000:]))
            if found.group(1) != "valid":
                wrong.append(part)
        if not re.search(r'profileName="PDF/A-3b[^>]*isCompliant="true"', said):
            wrong.append("no PDF/A-3b")
        errors = [text.strip() for text in re.findall(r"<error[^>]*>([^<]{1,200})", said)]
        if wrong == ["xml"] and errors and all(text.startswith(EL_DEFECT) for text in errors):
            data = file.with_suffix(".xml")
            if data.exists() and EL_NUMBER in data.read_text(encoding="utf-8"):
                log.info("%s: the known defect of the older rules in Mustang" % file.name)
                (wrong, errors) = ([], [])
        answers[file.name] = " ".join(wrong + errors)
    return answers


def broken_copy(samples: pathlib.Path, target: pathlib.Path, control: Control) -> pathlib.Path:
    """A file that its tools have to refuse."""
    (good, bad) = (control.good.encode(), control.bad.encode())
    data = (samples / control.file).read_bytes()
    if data.count(good) != 1:
        raise NoVerdictError("the control does not fit %s any more" % control.file)
    copy = target / ("control-%s" % control.file)
    copy.write_bytes(data.replace(good, bad))
    return copy


def check(samples: pathlib.Path, tools: pathlib.Path, work: pathlib.Path) -> int:
    xmls = sorted(samples.glob("*.xml"))
    pdfs = sorted(samples.glob("*.pdf"))
    if not xmls or [file.stem for file in xmls] != [file.stem for file in pdfs]:
        raise NoVerdictError("%s does not hold one XML and one PDF for each case" % samples)
    java = java_of(tools)
    bad_xmls = [broken_copy(samples, work, control) for control in XML_CONTROLS]
    bad_pdf = broken_copy(samples, work, PDF_CONTROL)
    answers = {
        "kosit": kosit(java, tools, [*xmls, *bad_xmls], work),
        "cen": cen(java, tools, [*xmls, *bad_xmls], work),
        "mustang": mustang(java, tools, [*pdfs, bad_pdf]),
    }
    for tool, said in answers.items():
        for control in [bad_pdf] if tool == "mustang" else bad_xmls:
            if not said[control.name]:
                raise NoVerdictError("%s accepts %s: its answers are void" % (tool, control.name))
    failed = 0
    for xml in xmls:
        wrong = [
            "%s: %s" % (tool, what)
            for tool, said in answers.items()
            if (what := said[xml.stem + (".pdf" if tool == "mustang" else ".xml")])
        ]
        failed += bool(wrong)
        print("%-34s %s" % (xml.stem, "; ".join(wrong) or "passes %s" % ", ".join(answers)))
    print("%d cases, %d with an error; every control was refused" % (len(xmls), failed))
    return 1 if failed else 0


def write_record(samples: pathlib.Path) -> None:
    cases = {}
    for file in sorted(samples.glob("*.xml")):
        data = file.read_bytes()
        found = re.search(rb"<ram:InvoiceCurrencyCode>([A-Z]{3})<", data)
        if not found:
            raise NoVerdictError("%s names no currency" % file.name)
        cases[file.stem] = {
            "currency": found.group(1).decode(),
            "sha256": hashlib.sha256(data).hexdigest(),
        }
    day = datetime.datetime.now(tz=datetime.UTC).date().isoformat()
    record = {"checkedOn": day, "cases": cases}
    path = paths.repo_root() / "private/account/src/services/einvoice/checked.json"
    path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    log.info("recorded %d cases in %s" % (len(cases), path))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="einvoice_samples")
    parser.add_argument("--samples", type=pathlib.Path)
    parser.add_argument(
        "--tools",
        type=pathlib.Path,
        default=pathlib.Path(tempfile.gettempdir()) / "rediacc-einvoice-tools",
    )
    parser.add_argument("--record", action="store_true")
    args = parser.parse_args(argv)
    args.tools.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(prefix="einvoice-") as directory:
            work = pathlib.Path(directory)
            samples = args.samples
            if samples is None:
                samples = work / "samples"
                write_samples(samples)
            verdict = check(samples, args.tools.resolve(), work)
            if verdict == 0 and args.record:
                write_record(samples)
            return verdict
    except NoVerdictError as exc:
        log.error(str(exc))
        return 2


if __name__ == "__main__":
    sys.exit(main())
