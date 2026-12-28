"""Static regression contract for bounded, reusable training materials."""

from pathlib import Path
from datetime import date
import html
from html.parser import HTMLParser
import http.server
import io
import json
import os
import random
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import zipfile
from concurrent.futures import ThreadPoolExecutor
import xml.etree.ElementTree as ET
from types import SimpleNamespace


ROOT = Path(__file__).resolve().parents[2]
APPSEC = ROOT / "appsec-lections"
JUICE_COMPOSE = APPSEC / "lab" / "juice-shop" / "compose.yaml"
OLD_LAB = (
    APPSEC
    / "downloads"
    / "day-01"
    / "participant-materials"
    / "Training Lab - Материалы для участников"
    / "md"
    / "4. Лабник. Безопасность приложений.md"
)


def install_deterministic_archive_helper(fixture_root: Path) -> None:
    project = fixture_root / "_PROJECT"
    project.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / "_PROJECT" / "deterministic-archive.ps1", project)


def install_release_builder(project: Path) -> None:
    shutil.copy2(ROOT / "_PROJECT" / "build-release.ps1", project / "build-release.ps1")
    shutil.copy2(ROOT / "_PROJECT" / "deterministic-archive.ps1", project / "deterministic-archive.ps1")


def pulled_images(text: str) -> list[str]:
    """Образы из всех команд docker pull; команда без понятного образа даёт пустую строку."""
    text = re.sub(r"[\\`]\r?\n", " ", text)
    images = []
    for match in re.finditer(r"\bdocker(?:\.exe)?\b([^\n|;&]*?)\bpull\b([^\n`|;&]*)", text, re.I):
        words = [word.strip("\"'") for word in match.group(2).split()]
        names = [word for word in words if not word.startswith("-")]
        images.extend(names or [""])
    return images


def page_text(html_text: str) -> str:
    """Текст страницы без разметки: команда не прячется за тегами и сущностями."""
    return html.unescape(re.sub(r"<[^>]+>", " ", html_text))


def published_texts() -> dict[str, str]:
    """Страницы, методички и колоды, которые видит читатель (без закрытых папок дня 1)."""
    closed = ("lab-results", "participant-materials", "program-and-environment")
    found = {}
    for path in sorted(APPSEC.rglob("*")):
        relative = path.relative_to(APPSEC)
        if path.suffix not in {".html", ".md", ".js"} or relative.parts[0] in {"_build", "release"}:
            continue
        if relative.parts[:2] == ("downloads", "day-01") and relative.parts[2] in closed:
            continue
        text = path.read_text(encoding="utf-8")
        found[relative.as_posix()] = page_text(text) if path.suffix == ".html" else text
    return found


def memory_lab_problems(vulnerable: str, fixed: str) -> list[str]:
    """Чем программы ЛР_11 нарушают обещание выполнять только безобидные команды."""
    # Склейка строк через обратную косую черту и «//» внутри кавычек не должны прятать код.
    piece = re.compile(r'"(?:\\.|[^"\\\n])*"|/\*.*?\*/|//[^\n]*', re.S)

    def code(source: str) -> str:
        joined = re.sub(r"\\\r?\n", "", source)
        without_comments = piece.sub(lambda match: match.group(0) if match.group(0)[0] == '"' else " ", joined)
        return re.sub(r"\s+", " ", without_comments)

    vulnerable, fixed = code(vulnerable), code(fixed)
    problems = []
    common = set("include stdio h stdlib string static const char int return if NULL main void name cmd system printf fflush "
                 "stdout fgets sizeof stdin fprintf stderr strcspn n".split())
    allowed = {
        "vuln.c": common | set("struct session harmless run_harmless for size_t i strcmp s".split()),
        "fixed.c": common | set("fixed_command strchr next getchar EOF while snprintf".split()),
    }
    for name, text in (("vuln.c", vulnerable), ("fixed.c", fixed)):
        names = set(re.findall(r"[A-Za-z_]\w*", re.sub(r'"(?:\\.|[^"\\])*"', " ", text)))
        if names - allowed[name]:
            problems.append(f"{name}: неожиданные имена: {', '.join(sorted(names - allowed[name]))}")
    for name, text in (("vuln.c", vulnerable), ("fixed.c", fixed)):
        if text.count("system") != 1:
            problems.append(f"{name}: вызов system() должен быть один")
        extra = re.search(r"\b(popen|_popen|exec\w*|_exec\w*|spawn\w*|_spawn\w*|posix_spawn\w*|fork|WinExec|ShellExecute\w*|"
                          r"CreateProcess\w*|dlsym|syscall|asm|__asm\w*|gets|socket|connect)\s*\(|#\s*define", text)
        if extra:
            problems.append(f"{name}: лишняя возможность: {extra.group(0)}")
        if sorted(re.findall(r"#\s*include\s*(\S+)", text)) != ["<stdio.h>", "<stdlib.h>", "<string.h>"]:
            problems.append(f"{name}: неожиданный заголовок")
    if 'static const char *const harmless[] = { "echo hello", "date", "uname -s" };' not in vulnerable:
        problems.append("vuln.c: список безобидных команд изменён")
    if (
        "static int run_harmless(const char *cmd) { "
        "for (size_t i = 0; i < sizeof harmless / sizeof harmless[0]; i++) { "
        "if (strcmp(cmd, harmless[i]) == 0) { return system(cmd); } } "
    ) not in vulnerable:
        problems.append("vuln.c: команда выполняется без сверки со списком")
    if 'static const char fixed_command[] = "echo hello";' not in fixed or "system(fixed_command)" not in fixed:
        problems.append("fixed.c: выполняется не постоянная команда")
    return problems


class CanonicalJuiceShopLabTests(unittest.TestCase):
    def assert_foreign_compose_project_is_not_deleted(self, stop_script: Path) -> None:
        """A same-name foreign Compose project must be rejected before `down`."""
        with tempfile.TemporaryDirectory(prefix="appsec-compose-collision-") as temp_name:
            temp = Path(temp_name)
            fake_log = temp / "docker-commands.log"
            fake_docker = temp / "docker.cmd"
            fake_docker.write_text(
                "@echo off\r\n"
                "echo %*>>\"%DOCKER_FAKE_LOG%\"\r\n"
                "if \"%1\"==\"ps\" (echo foreign-container& exit /b 0)\r\n"
                "if \"%1\"==\"container\" if \"%2\"==\"inspect\" "
                "(echo [{\"Config\":{\"Labels\":{\"expert.pikov.lab\":\"foreign\","
                "\"expert.pikov.config\":\"foreign\"}}}]& exit /b 0)\r\n"
                "exit /b 0\r\n",
                encoding="ascii",
            )
            env = os.environ.copy()
            env["PATH"] = str(temp) + os.pathsep + env.get("PATH", "")
            env["DOCKER_FAKE_LOG"] = str(fake_log)
            result = subprocess.run(
                [
                    "powershell",
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(stop_script),
                ],
                cwd=stop_script.parent,
                env=env,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=30,
                check=False,
            )
            commands = fake_log.read_text(encoding="utf-8", errors="replace") if fake_log.exists() else ""
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("foreign", (result.stdout + result.stderr).lower())
        command_lines = [line.strip().lower() for line in commands.splitlines() if line.strip()]
        self.assertFalse(any(line.startswith("compose ") for line in command_lines), commands)

    def assert_builder_rejects_stray_file(self, builder: Path, directory: Path) -> None:
        # Never place a mutation fixture in the shared checkout: a concurrent
        # release/reviewer must not observe a transient secret-like file, and
        # interruption of the test process must not leave one behind.
        with tempfile.TemporaryDirectory(prefix="appsec-builder-stray-") as temp_name:
            temp = Path(temp_name)
            install_deterministic_archive_helper(temp)
            site = temp / "appsec-lections"
            for relative in (
                Path("downloads/day-01"),
                Path("downloads/day-02"),
                Path("materials"),
                Path("lab"),
            ):
                shutil.copytree(
                    APPSEC / relative,
                    site / relative,
                    ignore=shutil.ignore_patterns("*.zip", "__pycache__"),
                )
            (site / "_build").mkdir(parents=True)
            for builder_name in ("build-materials-zip.ps1", "build-day-02-materials.ps1", "archive-executables.ps1"):
                shutil.copy2(APPSEC / "_build" / builder_name, site / "_build" / builder_name)

            temp_builder = site / "_build" / builder.name
            temp_directory = site / directory.relative_to(APPSEC)
            stray = temp_directory / ".release-regression.env"
            self.assertFalse(stray.exists(), f"test collision: {stray}")
            stray.write_text("SHOULD_NOT_SHIP=1\n", encoding="utf-8")
            try:
                result = subprocess.run(
                    [
                        "pwsh",
                        "-NoProfile",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-File",
                        str(temp_builder),
                    ],
                    cwd=temp,
                    encoding="utf-8",
                    errors="replace",
                    capture_output=True,
                    timeout=60,
                    check=False,
                )
            finally:
                stray.unlink(missing_ok=True)
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("Unexpected public source file", result.stdout + result.stderr)

    def test_day_one_builder_rejects_reparse_author_material(self) -> None:
        author_names = (
            "день-1-методический-конспект.md",
            "день-1-слайды-AppSec-OWASP-и-ИИ.md",
            "источники-и-версии.md",
            "каталог-материалов-дня-1.md",
            "методика-преподавателя-день-1.md",
            "права-и-атрибуция.md",
            "практикум-безопасность-приложений-методичка.md",
            "чек-лист-слушателя.md",
            "шаблон-отчёта-лабораторной-работы.md",
        )
        with tempfile.TemporaryDirectory(prefix="appsec-day1-reparse-") as temp_name:
            temp = Path(temp_name)
            install_deterministic_archive_helper(temp)
            site = temp / "appsec-lections"
            (site / "_build").mkdir(parents=True)
            shutil.copy2(APPSEC / "_build" / "build-materials-zip.ps1", site / "_build")
            shutil.copy2(APPSEC / "_build" / "archive-executables.ps1", site / "_build")
            shutil.copytree(APPSEC / "downloads" / "day-01" / "transcripts", site / "downloads" / "day-01" / "transcripts")
            shutil.copytree(APPSEC / "lab" / "juice-shop", site / "lab" / "juice-shop")
            materials = site / "materials"
            materials.mkdir()
            for name in author_names[1:]:
                shutil.copy2(APPSEC / "materials" / name, materials / name)
            secret = temp / "outside-secret.md"
            secret.write_text("SECRET_MUST_NOT_SHIP\n", encoding="utf-8")
            os.symlink(secret, materials / author_names[0])

            result = subprocess.run(
                ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(site / "_build" / "build-materials-zip.ps1")],
                cwd=temp,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("Day 1 author material must not be a reparse point", result.stdout + result.stderr)

    def test_day_two_builder_rejects_reparse_author_material(self) -> None:
        author_names = (
            "день-2-методический-конспект.md",
            "практикум-день-2-набор-заданий.md",
            "источники-и-версии-день-2.md",
            "день-2-веб-слайды-AppSec-SSDLC-и-ИИ.md",
        )
        with tempfile.TemporaryDirectory(prefix="appsec-day2-reparse-") as temp_name:
            temp = Path(temp_name)
            install_deterministic_archive_helper(temp)
            site = temp / "appsec-lections"
            (site / "_build").mkdir(parents=True)
            shutil.copy2(APPSEC / "_build" / "build-day-02-materials.ps1", site / "_build")
            shutil.copy2(APPSEC / "_build" / "archive-executables.ps1", site / "_build")
            shutil.copytree(APPSEC / "downloads" / "day-02" / "transcripts", site / "downloads" / "day-02" / "transcripts")
            shutil.copytree(APPSEC / "downloads" / "day-02" / "participant-materials", site / "downloads" / "day-02" / "participant-materials")
            materials = site / "materials"
            materials.mkdir()
            for name in author_names[1:]:
                shutil.copy2(APPSEC / "materials" / name, materials / name)
            secret = temp / "outside-secret.md"
            secret.write_text("SECRET_MUST_NOT_SHIP\n", encoding="utf-8")
            os.symlink(secret, materials / author_names[0])

            result = subprocess.run(
                ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(site / "_build" / "build-day-02-materials.ps1")],
                cwd=temp,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("Day 2 author material must not be a reparse point", result.stdout + result.stderr)

    def test_day_one_builder_fails_closed_on_an_unreviewed_file(self) -> None:
        self.assert_builder_rejects_stray_file(
            APPSEC / "_build" / "build-materials-zip.ps1",
            APPSEC / "downloads" / "day-01" / "transcripts",
        )

    def test_day_two_builder_fails_closed_on_an_unreviewed_file(self) -> None:
        self.assert_builder_rejects_stray_file(
            APPSEC / "_build" / "build-day-02-materials.ps1",
            APPSEC / "downloads" / "day-02" / "participant-materials",
        )

    def test_compose_closes_the_lab_boundary(self) -> None:
        text = JUICE_COMPOSE.read_text(encoding="utf-8")
        required = (
            "bkimminich/juice-shop@sha256:",
            "alpine@sha256:28bd5fe8b56d1bd048e5babf5b10710ebe0bae67db86916198a6eec434943f8b",
            '127.0.0.1:3000:8080',
            "loopback-proxy:",
            'command: ["nc", "-lk", "-p", "8080", "-e", "nc", "juice-shop", "3000"]',
            "pull_policy: never",
            'restart: "no"',
            "internal: true",
            "com.docker.network.bridge.gateway_mode_ipv4: isolated",
            "cap_drop:",
            "- ALL",
            "no-new-privileges:true",
            "pids_limit:",
            "mem_limit:",
            "cpus:",
            "healthcheck:",
            "condition: service_healthy",
        )
        for marker in required:
            with self.subTest(marker=marker):
                self.assertIn(marker, text)

        app_block = text.split("  juice-shop:", 1)[1].split("  loopback-proxy:", 1)[0]
        self.assertNotIn("ports:", app_block, "the vulnerable app must not publish a host port")
        self.assertEqual(1, text.count("    ports:"), "only the loopback proxy may publish a port")
        for forbidden in ("0.0.0.0:", "privileged:", "network_mode: host", "/var/run/docker.sock"):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, text)
        self.assertEqual("- isolated", app_block.split("networks:", 1)[1].split("cap_drop:", 1)[0].strip())
        self.assertIn("ingress:", text)
        self.assertIn("com.docker.network.bridge.host_binding_ipv4: 127.0.0.1", text)

        practice = (APPSEC / "practice.html").read_text(encoding="utf-8")
        self.assertIn("lab/juice-shop/compose.yaml", practice)
        self.assertIn("lab/juice-shop/start.ps1", practice)
        self.assertIn("lab/juice-shop/stop.ps1", practice)
        for obsolete_command in ("docker run ", "&lt;проверенный-тег&gt;"):
            with self.subTest(obsolete_command=obsolete_command):
                self.assertNotIn(obsolete_command, practice)
        # Скачивать разрешено только те образы, которые закреплены в compose.yaml.
        pinned = sorted(re.findall(r"^\s+image:\s+(\S+@sha256:[0-9a-f]{64})\s*$", text, re.M))
        self.assertEqual(2, len(pinned))
        texts = published_texts()
        for name in ("practice.html", "lab/juice-shop/README.md"):
            with self.subTest(pull_commands_in=name):
                self.assertEqual(pinned, sorted(pulled_images(texts[name])))
        for name, body in texts.items():
            with self.subTest(unpinned_pull_in=name):
                self.assertEqual([], [image for image in pulled_images(body) if image not in pinned])
        for unsafe_shortcut in (
            "docker compose -f appsec-lections/lab/juice-shop/compose.yaml up",
            "docker compose -f appsec-lections/lab/juice-shop/compose.yaml down",
            "port juice-shop 3000",
        ):
            with self.subTest(unsafe_shortcut=unsafe_shortcut):
                self.assertNotIn(unsafe_shortcut, practice)

        readme = (APPSEC / "lab" / "juice-shop" / "README.md").read_text(encoding="utf-8")
        self.assertIn("Docker Engine 28.0.0", readme)

    def test_pull_command_check_sees_every_spelling(self) -> None:
        for sample in (
            "docker pull example:latest", "docker pull  example:latest", "docker\tpull\texample:latest",
            "docker pull --quiet example:latest", "docker image pull example:latest",
            "docker --context lab pull 'example:latest'", "docker.exe pull example:latest",
            "docker pull \\\n  example:latest", "docker pull `\n  example:latest",
            "Docker pull example:latest",
            page_text("<code>docker&nbsp;pull <b>example:latest</b></code>"),
        ):
            with self.subTest(sample=sample):
                self.assertEqual(["example:latest"], pulled_images(sample))
        self.assertEqual(["a", "b"], pulled_images("docker pull a\ndocker pull b\n"))
        self.assertEqual([""], pulled_images("docker compose pull"))
        self.assertEqual([], pulled_images("Docker Engine 28, загрузите образы"))

    def test_stands_are_started_and_stopped_only_by_scripts(self) -> None:
        # Голый docker compose не сверяет владельца проекта и не проверяет адрес порта.
        def raw_command(text: str) -> str | None:
            joined = re.sub(r"[\\`]\r?\n", " ", text)
            actions = r"(?:up|down|start|stop|restart|rm|kill|create|run)\b"
            found = re.search(rf'''\bdocker(?:\.exe)?(?:-|\s+(?:--?[\w-]+(?:(?:\s+|=)(?:"[^"\n]*"|'[^'\n]*'|[^\s"'-]\S*))?\s+)*)(?:compose(?:\.exe)?\b[^\n]*?\s|container\s+)?{actions}''', joined, re.I)
            return found.group(0) if found else None

        for sample in (
            "docker compose --project-name x -f y.yaml up -d --wait", "docker-compose down", "docker compose restart",
            "docker compose -f y.yaml \\\n  up -d", "docker compose -f y.yaml `\n  down --volumes",
            "docker run -p 3000:3000 example", "docker container rm -f example",
            "docker.exe compose down --volumes", "docker --context default compose up -d", "Docker compose up",
            "docker --context  default compose up -d", 'docker --config "C:/Program Files/Docker" compose up -d',
        ):
            with self.subTest(sample=sample):
                self.assertIsNotNone(raw_command(sample))
        self.assertIsNone(raw_command("docker compose --project-name appsec-day2-ssrf -f docker-compose.yml logs internal"))
        texts = published_texts()
        self.assertGreater(len(texts), 25)
        for name, body in texts.items():
            with self.subTest(text=name):
                self.assertIsNone(raw_command(body))
        practice = html.unescape((APPSEC / "practice.html").read_text(encoding="utf-8"))
        for command in ("bash lab/juice-shop/start.sh", "bash lab/juice-shop/stop.sh"):
            self.assertIn(f"<code>{command}</code>", practice)
        for name in ("lab/juice-shop/README.md", "downloads/day-02/participant-materials/lr-ssrf/README.md"):
            for command in ("bash start.sh", "bash stop.sh"):
                with self.subTest(text=name, command=command):
                    self.assertIn(f"```bash\n{command}\n```", texts[name])

    def test_archives_carry_linux_scripts_ready_to_run(self) -> None:
        downloads = APPSEC / "downloads"
        lab, ssrf = APPSEC / "lab" / "juice-shop", SsrfFixtureTests.fixture_root()
        expected = {
            "day-01-edited-transcript-and-summaries.zip": {},
            "day-01-canonical-safe-package.zip": {
                f"lab/juice-shop/{name}": lab / name for name in ("start.sh", "stop.sh")
            },
            "day-02-edited-transcript-and-protocol.zip": {},
            **{
                archive: {f"participant-materials/lr-ssrf/{name}": ssrf / name for name in ("start.sh", "stop.sh")}
                for archive in ("day-02-laboratory-materials.zip", "day-02-public-materials.zip")
            },
        }
        self.assertEqual(set(expected), {path.name for path in downloads.glob("*.zip")})
        for archive, scripts in expected.items():
            with self.subTest(archive=archive), zipfile.ZipFile(downloads / archive) as package:
                self.assertIsNone(package.testzip())
                entries = {item.filename: item for item in package.infolist()}
                self.assertEqual(set(scripts), {name for name in entries if name.endswith(".sh")})
                for name, item in entries.items():
                    executable = name in scripts
                    self.assertEqual(0o100755 if executable else 0o100644, item.external_attr >> 16, name)
                    if executable:
                        self.assertEqual(3, item.create_system, name)
                        body = package.read(name)
                        self.assertTrue(body.startswith(b"#!/usr/bin/env bash\n"), name)
                        self.assertNotIn(b"\r", body, name)
                        self.assertEqual(scripts[name].read_bytes(), body, name)

    def test_day_one_wrappers_validate_ownership_before_cleanup(self) -> None:
        lab = APPSEC / "lab" / "juice-shop"
        compose = (lab / "compose.yaml").read_text(encoding="utf-8")
        readme = (lab / "README.md").read_text(encoding="utf-8")
        start = (lab / "start.ps1").read_text(encoding="utf-8")
        stop = (lab / "stop.ps1").read_text(encoding="utf-8")
        for marker in ("expert.pikov.lab", "expert.pikov.config"):
            self.assertIn(marker, compose)
            self.assertIn(marker, stop)
        self.assertIn("& $StopScript -ValidateOnly", start)
        self.assertLess(stop.index("\nAssert-OwnedProjectObjects\nif"), stop.index("'down'"))
        self.assertIn(".\\start.ps1", readme)
        self.assertIn(".\\stop.ps1", readme)
        self.assertNotIn("docker compose -f compose.yaml down", readme)
        self.assert_foreign_compose_project_is_not_deleted(lab / "stop.ps1")

    def test_public_pages_offer_only_the_canonical_day_one_package(self) -> None:
        unsafe_archives = (
            "day-01-public-materials.zip",
            "day-01-laboratory-materials-and-reports.zip",
        )
        pages = [
            APPSEC / "index.html",
            APPSEC / "day-01.html",
            APPSEC / "practice.html",
            APPSEC / "rights.html",
            APPSEC / "materials" / "каталог-материалов-дня-1.md",
        ]
        for page in pages:
            text = page.read_text(encoding="utf-8")
            for archive in unsafe_archives:
                with self.subTest(page=page.name, archive=archive):
                    self.assertNotRegex(
                        text,
                        rf'href=["\'][^"\']*{re.escape(archive)}|\]\([^)]*{re.escape(archive)}',
                    )

        canonical_assets = (
            "day-01-canonical-safe-package.zip",
            "day-01-SHA256SUMS.md",
            "day-01-manifest.json",
        )
        for page in (pages[0], pages[1], pages[3], pages[4]):
            text = page.read_text(encoding="utf-8")
            for asset in canonical_assets:
                with self.subTest(page=page.name, asset=asset):
                    self.assertRegex(
                        text,
                        rf'href=["\'][^"\']*{re.escape(asset)}|\]\([^)]*{re.escape(asset)}',
                    )

        public_claims = "\n".join(
            (APPSEC / name).read_text(encoding="utf-8")
            for name in ("index.html", "day-01.html", "materials/каталог-материалов-дня-1.md")
        )
        for obsolete_claim in (
            "Заполненный пример карточки входит в",
            "Для пакетов опубликованы контрольные суммы",
            "программа, учебный пакет и результаты выполненных лабораторных работ",
            "программа, учебные документы, слайды и\nрезультаты лабораторных работ",
        ):
            with self.subTest(obsolete_claim=obsolete_claim):
                self.assertNotIn(obsolete_claim, public_claims)

    def test_legacy_markdown_contains_no_resource_exhaustion_or_host_escape_recipe(self) -> None:
        text = OLD_LAB.read_text(encoding="utf-8")
        forbidden = (
            "a: &a [",
            'requests.get(url',
            '"8080:8080"',
            "(void)system(",
            "A'*64 + 'id",
        )
        for marker in forbidden:
            with self.subTest(marker=marker):
                self.assertNotIn(marker, text)

    def test_release_cannot_republish_quarantined_day_one_archives(self) -> None:
        unsafe_archives = (
            "day-01-public-materials.zip",
            "day-01-laboratory-materials-and-reports.zip",
        )
        canonical_indexes = ("day-01-SHA256SUMS.md", "day-01-manifest.json")
        builder = (APPSEC / "_build" / "build-materials-zip.ps1").read_text(encoding="utf-8")
        release_builder = (ROOT / "_PROJECT" / "build-release.ps1").read_text(encoding="utf-8")
        allowlist = re.search(
            r"\$script:ReviewedNestedDistributables\s*=\s*@\{.*?"
            r"'appsec-lections'\s*=\s*@\((?P<body>.*?)\n\s*\)",
            release_builder,
            flags=re.DOTALL,
        )
        self.assertIsNotNone(allowlist)
        for filename in (*unsafe_archives, *canonical_indexes):
            with self.subTest(filename=filename):
                self.assertIn(filename, builder)
        for filename in unsafe_archives:
            with self.subTest(filename=filename):
                self.assertNotIn(filename, allowlist.group("body"))
                self.assertFalse((APPSEC / "downloads" / filename).exists())
        for filename in (
            "day-01-edited-transcript-and-summaries.zip",
            "day-01-canonical-safe-package.zip",
            "day-01-SHA256SUMS.md",
            "day-01-manifest.json",
            "lab\\juice-shop\\README.md",
        ):
            with self.subTest(filename=filename):
                self.assertIn(filename, allowlist.group("body"))

        for archive in (APPSEC / "release").glob("appsec-lections.pikov.expert-release-*.zip"):
            with zipfile.ZipFile(archive) as package:
                names = {Path(name.replace("\\", "/")).name for name in package.namelist()}
            for filename in unsafe_archives:
                with self.subTest(archive=archive.name, filename=filename):
                    self.assertNotIn(filename, names)

        safe_package = APPSEC / "downloads" / "day-01-canonical-safe-package.zip"
        with zipfile.ZipFile(safe_package) as package:
            safe_names = {name.replace("\\", "/") for name in package.namelist() if not name.endswith("/")}
        for required in (
            "lab/juice-shop/compose.yaml",
            "lab/juice-shop/README.md",
            "lab/juice-shop/start.ps1",
            "lab/juice-shop/start.sh",
            "lab/juice-shop/stop.ps1",
            "lab/juice-shop/stop.sh",
        ):
            with self.subTest(required=required):
                self.assertIn(required, safe_names)
        self.assertFalse(
            {name for name in safe_names if Path(name).suffix.lower() in {".doc", ".docx", ".pdf", ".exe"}}
        )
        manifest = json.loads((APPSEC / "downloads" / "day-01-manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(safe_names, {item["path"] for item in manifest["files"]})

    def test_release_quarantines_legacy_day_one_source_directories(self) -> None:
        release_builder = (ROOT / "_PROJECT" / "build-release.ps1").read_text(encoding="utf-8")
        quarantined = (
            r"downloads\day-01\lab-results",
            r"downloads\day-01\participant-materials",
            r"downloads\day-01\program-and-environment",
        )
        self.assertIn("QuarantinedNestedDirectories", release_builder)
        for relative_dir in quarantined:
            with self.subTest(relative_dir=relative_dir):
                self.assertIn(relative_dir, release_builder)

        for archive in (APPSEC / "release").glob("appsec-lections.pikov.expert-release-*.zip"):
            with zipfile.ZipFile(archive) as package:
                names = {name.replace("/", "\\") for name in package.namelist()}
            for relative_dir in quarantined:
                prefix = relative_dir + "\\"
                with self.subTest(archive=archive.name, relative_dir=relative_dir):
                    self.assertFalse(any(name.startswith(prefix) for name in names))


class SsrfFixtureTests(unittest.TestCase):
    @staticmethod
    def fixture_root() -> Path:
        return (
            APPSEC
            / "downloads"
            / "day-02"
            / "participant-materials"
            / "lr-ssrf"
        )

    def test_every_service_has_runtime_limits(self) -> None:
        compose = (self.fixture_root() / "docker-compose.yml").read_text(encoding="utf-8")
        for service in ("gateway", "app", "internal"):
            block = re.search(
                rf"^  {service}:\n(?P<body>.*?)(?=^  [a-z][\w-]*:|^networks:)",
                compose,
                flags=re.MULTILINE | re.DOTALL,
            )
            self.assertIsNotNone(block, service)
            for marker in ("pids_limit:", "mem_limit:", "cpus:"):
                with self.subTest(service=service, marker=marker):
                    self.assertIn(marker, block.group("body"))
        self.assertIn("com.docker.network.bridge.host_binding_ipv4: 127.0.0.1", compose)
        self.assertIn("com.docker.network.bridge.gateway_mode_ipv4: isolated", compose)

    def test_all_python_images_are_pinned_to_one_verified_digest(self) -> None:
        from_lines = []
        for service in ("gateway", "app", "internal"):
            dockerfile = (self.fixture_root() / service / "Dockerfile").read_text(encoding="utf-8")
            match = re.search(
                r"^FROM python:3\.12-alpine@sha256:([0-9a-f]{64})$",
                dockerfile,
                flags=re.MULTILINE,
            )
            self.assertIsNotNone(match, service)
            from_lines.append(match.group(1))
        self.assertEqual(1, len(set(from_lines)), "all three services must use the same verified base image")

    def test_alternate_host_port_is_used_by_the_demo_request(self) -> None:
        readme = (self.fixture_root() / "README.md").read_text(encoding="utf-8")
        start = (self.fixture_root() / "start.ps1").read_text(encoding="utf-8")
        self.assertIn("$LabPort", readme)
        self.assertIn("http://127.0.0.1:$LabPort/fetch", readme)
        self.assertNotIn("-Uri 'http://127.0.0.1:8080/fetch'", readme)
        self.assertIn("Docker Engine 28.0.0", readme)
        self.assertIn("-lt 28", start)
        self.assertIn("'config', '--quiet'", start)
        self.assertIn(".\\start.ps1 -LabPort 8080", readme)

    def test_readme_describes_the_actual_three_service_flow(self) -> None:
        readme = (self.fixture_root() / "README.md").read_text(encoding="utf-8")
        self.assertNotIn("двухконтейнерный", readme)
        self.assertIn("браузер → gateway → app → internal", readme)

    def test_public_pages_describe_and_link_the_complete_three_service_fixture(self) -> None:
        practice = (APPSEC / "practice.html").read_text(encoding="utf-8")
        teachers = (APPSEC / "for-teachers.html").read_text(encoding="utf-8")
        deck = (APPSEC / "assets" / "day-02-reconstructed-slides.js").read_text(encoding="utf-8")
        slides = (APPSEC / "materials" / "день-2-веб-слайды-AppSec-SSDLC-и-ИИ.md").read_text(encoding="utf-8")
        protocol = (
            APPSEC / "downloads" / "day-02" / "transcripts" / "Протокол-дня-02-редактированный.md"
        ).read_text(encoding="utf-8")

        for label, text in {
            "practice": practice,
            "deck": deck,
            "slides": slides,
            "protocol": protocol,
        }.items():
            with self.subTest(label=label):
                self.assertNotRegex(text, r"двухконтейнер|из двух контейнер|два контейнера")
                self.assertRegex(text, r"тр[ёе]х(?:сервис| контейнер)")

        package_href = 'href="downloads/day-02-laboratory-materials.zip"'
        self.assertIn(package_href, practice)
        self.assertIn(package_href, teachers)
        self.assertNotIn(
            'href="downloads/day-02/participant-materials/lr-ssrf/README.md"',
            practice + teachers,
        )

    def test_public_package_descriptions_match_the_actual_archive_contents(self) -> None:
        index = (APPSEC / "index.html").read_text(encoding="utf-8")
        day_two = (APPSEC / "day-02.html").read_text(encoding="utf-8")
        self.assertIn("отредактированные стенограмма и протокол", index)
        self.assertIn("Markdown-версия веб‑колоды", day_two)
        self.assertNotIn("Стенограмма, конспект, веб‑колода, практикум", day_two)

    def test_ssrf_wrappers_validate_ownership_before_cleanup(self) -> None:
        lab = self.fixture_root()
        compose = (lab / "docker-compose.yml").read_text(encoding="utf-8")
        readme = (lab / "README.md").read_text(encoding="utf-8")
        start = (lab / "start.ps1").read_text(encoding="utf-8")
        stop = (lab / "stop.ps1").read_text(encoding="utf-8")
        self.assertIn("name: appsec-day2-ssrf", compose)
        for marker in ("expert.pikov.lab", "expert.pikov.config"):
            self.assertIn(marker, compose)
            self.assertIn(marker, stop)
        self.assertIn("& $StopScript -ValidateOnly", start)
        self.assertLess(stop.index("\nAssert-OwnedProjectObjects\nif"), stop.index("'down'"))
        self.assertIn(".\\start.ps1", readme)
        self.assertIn(".\\stop.ps1", readme)
        self.assertNotIn("docker compose down --volumes", readme)
        CanonicalJuiceShopLabTests().assert_foreign_compose_project_is_not_deleted(lab / "stop.ps1")


class SiteHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        self.send_response(self.server.reply_status)
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *_args) -> None:
        pass


# Подставной docker помнит контейнеры, сети и тома между вызовами. Список образов
# и адрес порта он берёт из файлов стенда, а не из полученных аргументов.
# Незнакомая команда – ошибка, а не молчаливый успех.
FAKE_DOCKER = r'''
import json, os, re, sys
from pathlib import Path

# Настоящий docker и в Windows заканчивает строки одним LF.
sys.stdout.reconfigure(newline="\n")
here = Path(__file__).resolve().parent
args = sys.argv[1:]
with open(here / "docker.log", "a", encoding="utf-8") as log:
    log.write(json.dumps(args) + "\n")
setup = json.loads((here / "setup.json").read_text(encoding="utf-8"))
if setup["mode"] == "warnings":
    # Так docker предупреждает, например, о недоступном файле настроек: код при этом 0.
    print("WARNING: Error loading config file", file=sys.stderr, flush=True)
store = here / "objects.json"
objects = json.loads(store.read_text(encoding="utf-8"))
mode = setup["mode"]
LISTS = {("ps",): ("container", "{{.ID}}"), ("network", "ls"): ("network", "{{.ID}}"), ("volume", "ls"): ("volume", "{{.Name}}")}


def save():
    store.write_text(json.dumps(objects), encoding="utf-8")


def find(kind, name):
    for item in objects:
        if item["kind"] == kind and item["id"] == name:
            return item
    sys.exit("Error response from daemon: No such " + kind + ": " + name)


def listing(command):
    kind, template = LISTS[command]
    rest = args[len(command):]
    show_all = "--all" in rest
    rest = [item for item in rest if item != "--all"]
    if rest != ["--filter", "label=com.docker.compose.project=" + setup["project"], "--format", template]:
        sys.exit("fake docker: unexpected list arguments: " + repr(args))
    for item in objects:
        if item["kind"] == kind and (kind != "container" or show_all or item["running"]):
            print(item["id"])


def inspect(kind):
    if args[2] != "--format":
        item = find(kind, args[2])
        body = {"Labels": item["labels"]}
        print(json.dumps([{"Config": body} if kind == "container" else body]))
        return
    item = find(kind, args[4])
    path = ".Config.Labels" if kind == "container" else ".Labels"
    text = re.sub(
        r'\{\{index ' + re.escape(path) + r' "([^"]+)"\}\}',
        lambda match: (item["labels"] or {}).get(match.group(1), ""),
        args[3],
    )
    if "{{" in text:
        sys.exit("template parsing error: " + args[3])
    print(text)


def published(compose):
    # Любая запись ports, которую тест не понимает, – ошибка: лишний порт не должен пройти молча.
    # Пустые строки и комментарии список не заканчивают.
    compose = re.sub(r'^[ \t]*(?:#[^\n]*)?\n', '', compose, flags=re.M)
    for block in re.findall(r'^ +ports:[^\n]*\n((?: +-[^\n]*\n)*)', compose, re.M):
        lines = block.splitlines()
        if not lines or any(not re.fullmatch(r' +- "\S+:(?:\d+|\$\{SSRF_LAB_PORT:-\d+\}):8080"', line) for line in lines):
            sys.exit("fake docker: unexpected ports: " + repr(block))
    found = re.findall(r'^\s+- "(\S+):(\d+|\$\{SSRF_LAB_PORT:-\d+\}):8080"$', compose, re.M)
    if not found:
        sys.exit("fake docker: no published port in the compose file")
    result = []
    for address, port in found:
        if port.startswith("$"):
            port = os.environ.get("SSRF_LAB_PORT") or port[len("${SSRF_LAB_PORT:-"):-1]
        result.append(address + ":" + port)
    return result


if args[:1] == ["version"]:
    if mode == "no-daemon":
        sys.exit("Cannot connect to the Docker daemon")
    print("27.5.1" if mode == "old-engine" else "28.1.1")
elif args[:2] == ["image", "inspect"]:
    # Идентификатор образа в overlay2 – это digest конфигурации, поэтому сверяются RepoDigests.
    if args[2:4] != ["--format", "{{json .RepoDigests}}"]:
        sys.exit("fake docker: unexpected image inspect: " + repr(args))
    if mode == "missing-image" or args[4] not in setup["images"]:
        sys.exit("Error response from daemon: No such image: " + args[4])
    name = args[4].split("@")[0]
    print(json.dumps([name + "@sha256:" + "0" * 64 if mode == "wrong-digest" else args[4]]))
elif args[:1] == ["ps"]:
    listing(("ps",))
elif tuple(args[:2]) in LISTS:
    listing(tuple(args[:2]))
elif args[:1] in (["container"], ["network"], ["volume"]) and args[1:2] == ["inspect"]:
    inspect(args[0])
elif args[:1] == ["port"] and len(args) == 2:
    for address in find("container", args[1])["ports"]:
        print("8080/tcp -> " + address)
elif args == ["compose", "version"]:
    print("Docker Compose version v2.35.1")
elif args[:2] == ["compose", "--project-name"] and args[2] == setup["project"] and args[3] == "-f":
    compose = Path(args[4]).read_text(encoding="utf-8")
    action = args[5:]
    if action == ["config", "--quiet"]:
        if mode == "bad-config":
            sys.exit("yaml: line 3: mapping values are not allowed in this context")
    elif action[0] == "up" and "--detach" in action:
        # Настоящий Compose пишет ход работы в поток ошибок и завершается с кодом 0.
        print(" Container appsec-lab  Running", file=sys.stderr)
        if mode == "build-fails":
            sys.exit("boom: failed to solve: process did not complete successfully")
        objects[:] = [item for item in objects if item["kind"] != "container"]
        for kind, name, ports in (
            ("container", "c-app", []), ("container", "c-gateway", published(compose)), ("network", "n-lab", []),
        ):
            objects.append({"kind": kind, "id": name, "labels": setup["labels"], "running": mode != "up-fails", "ports": ports})
        save()
        if mode in ("up-fails", "up-fails-late"):
            sys.exit("boom: failed to solve: process did not complete successfully")
    elif action == ["stop"]:
        for item in objects:
            item["running"] = False
        save()
    elif action[0] == "down":
        if mode in ("down-fails",):
            sys.exit("boom: network has active endpoints")
        if "--volumes" not in action:
            sys.exit("fake docker: down without --volumes")
        if mode != "stuck":
            objects[:] = []
        save()
    else:
        sys.exit("fake docker: unexpected compose command: " + repr(args))
else:
    sys.exit("fake docker: unexpected command: " + repr(args))
'''


def find_bash() -> str | None:
    """Bash из Git for Windows: в PATH первым может стоять bash из WSL, он здесь не подходит."""
    if os.name != "nt":
        return shutil.which("bash")
    git = shutil.which("git")
    for parent in Path(git).resolve().parents if git else ():
        candidate = parent / "usr" / "bin" / "bash.exe"
        if candidate.is_file():
            return str(candidate)
    return None


class LabScriptRuntimeTests(unittest.TestCase):
    """Сценарии стендов выполняются целиком, вместо Docker – подставная команда.

    Пары start.ps1/stop.ps1 и start.sh/stop.sh проходят одни и те же случаи.
    """

    STANDS = {
        "juice-shop": APPSEC / "lab" / "juice-shop",
        "lr-ssrf": APPSEC / "downloads" / "day-02" / "participant-materials" / "lr-ssrf",
    }
    COMPOSE = {"juice-shop": "compose.yaml", "lr-ssrf": "docker-compose.yml"}
    PROJECT = {"juice-shop": "appsec-day1-juice-shop", "lr-ssrf": "appsec-day2-ssrf"}

    def labels(self, stand: str) -> dict[str, str]:
        project = self.PROJECT[stand]
        return {"expert.pikov.lab": project, "expert.pikov.config": project + "-v1"}

    def container(self, stand: str, running: bool = True, **changes) -> dict:
        item = {"kind": "container", "id": "c-before", "labels": self.labels(stand), "running": running, "ports": []}
        return {**item, **changes}

    def shells(self, with_pwsh: bool = False) -> list[str]:
        bash = find_bash()
        self.assertIsNotNone(bash, "для сценариев .sh нужен bash (в Windows – из Git for Windows)")
        if os.name != "nt":
            return ["bash"]
        self.assertIsNotNone(shutil.which("powershell"), "Windows PowerShell 5.1 обязателен для этой проверки")
        return ["powershell", *(["pwsh"] if with_pwsh and shutil.which("pwsh") else []), "bash"]

    def cases(self, with_pwsh: bool = False):
        for stand in self.STANDS:
            for shell in self.shells(with_pwsh):
                yield stand, shell

    ports_taken: set[int] = set()
    ports_lock = threading.Lock()

    @classmethod
    def free_port(cls) -> int:
        """Свободный порт, который не достанется ни соседнему случаю, ни чужой программе.

        Порты выше 32767 система сама раздаёт программам: такой порт могут занять между выбором и запуском.
        """
        with cls.ports_lock:
            for port in random.sample(range(20000, 32000), 500):
                with socket.socket() as probe:
                    try:
                        probe.bind(("127.0.0.1", port))
                    except OSError:
                        continue
                if port not in cls.ports_taken:
                    cls.ports_taken.add(port)
                    return port
        raise RuntimeError("нет свободного порта от 20000 до 32000")

    @staticmethod
    def flat(text: str) -> str:
        """Windows PowerShell переносит сообщение об ошибке по ширине окна."""
        return re.sub(r"\s+", "", text)

    def run_script(
        self, stand: str, script: str, shell: str, *, mode: str = "", objects=(), edit_script=None,
        edit_compose=None, arguments=None, serve: str = "after-up", status: int = 200, attempts: int = 30,
    ):
        with tempfile.TemporaryDirectory(prefix="appsec-stand-") as temp_name:
            temp = Path(temp_name)
            lab = temp / "lab"
            lab.mkdir()
            for source in self.STANDS[stand].iterdir():
                if source.is_file():
                    shutil.copy2(source, lab / source.name)
            port = self.free_port()
            name = script + (".sh" if shell == "bash" else ".ps1")

            def edit(path: Path, change) -> None:
                before = path.read_bytes().decode("utf-8")
                after = change(before)
                self.assertTrue(before != after, f"в {path.name} нечего менять")
                path.write_bytes(after.encode("utf-8"))

            compose = lab / self.COMPOSE[stand]
            if stand == "juice-shop":
                # Порт 3000 на компьютере может быть занят, поэтому в копии он заменён свободным.
                for path in (lab / "start.sh", lab / "start.ps1", compose):
                    edit(path, lambda text: re.sub(r"(?<![0-9])3000(?=[/:' \r\n]|$)(?!\"\])", str(port), text))
            elif arguments is None and script == "start":
                arguments = ["--port", str(port)] if shell == "bash" else ["-LabPort", str(port)]
            if attempts != 30:
                edit(lab / name, lambda text: text.replace("1..30", f"1..{attempts}"))
            if edit_script:
                edit(lab / name, edit_script)
            if edit_compose:
                edit(compose, edit_compose)

            (temp / "fake_docker.py").write_text(FAKE_DOCKER, encoding="utf-8")
            (temp / "objects.json").write_text(
                json.dumps(objects).replace("<port>", str(port)), encoding="utf-8"
            )
            images = re.findall(r"^\s+image:\s+(\S+)\s*$", JUICE_COMPOSE.read_text(encoding="utf-8"), re.M)
            (temp / "setup.json").write_text(json.dumps({
                "mode": mode, "project": self.PROJECT[stand], "labels": self.labels(stand), "images": images,
            }), encoding="utf-8")
            python = Path(sys.executable).as_posix()
            fake = (temp / "fake_docker.py").as_posix()
            (temp / "docker.cmd").write_text(f'@"{sys.executable}" -S -E -X utf8 "{fake}" %*\r\n', encoding="utf-8")
            shim = temp / "docker"
            shim.write_bytes(f'#!/bin/sh\nexec "{python}" -S -E -X utf8 "{fake}" "$@"\n'.encode("utf-8"))
            shim.chmod(0o755)
            env = {key: value for key, value in os.environ.items() if key.upper() not in ("PSMODULEPATH", "SSRF_LAB_PORT")}
            search = [str(temp)]
            if shell == "bash":
                bash = find_bash()
                search.append(str(Path(bash).parent))
                # Как на странице practice.html: путь от корня архива. CDPATH не должен увести в другую папку.
                command = [bash, f"lab/{name}"]
                env["CDPATH"] = "."
            else:
                command = [shell, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(lab / name)]
            env["PATH"] = os.pathsep.join([*search, env.get("PATH", "")])
            log = temp / "docker.log"

            def commands() -> list[list[str]]:
                if not log.exists():
                    return []
                return [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines() if line.strip()]

            def start_server():
                server = http.server.HTTPServer(("127.0.0.1", port), SiteHandler)
                server.reply_status = status
                threading.Thread(target=server.serve_forever, daemon=True).start()
                return server

            server = start_server() if serve == "before" else None
            process = subprocess.Popen(
                [*command, *(arguments or [])],
                cwd=temp if shell == "bash" else lab, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                encoding="utf-8", errors="replace",
            )
            try:
                deadline = time.monotonic() + 60
                while serve == "after-up" and process.poll() is None and time.monotonic() < deadline:
                    if any("up" in item for item in commands()):
                        server = start_server()
                        break
                    time.sleep(0.05)
                output, _ = process.communicate(timeout=90)
            finally:
                if process.poll() is None:
                    process.kill()
                    process.communicate()
                if server:
                    server.shutdown()
                    server.server_close()
            log_items = commands()
            return SimpleNamespace(
                code=process.returncode, output=output, flat=self.flat(output), port=port, commands=log_items,
                ups=sum("up" in item for item in log_items), downs=sum("down" in item for item in log_items),
                left=json.loads((temp / "objects.json").read_text(encoding="utf-8")),
            )

    def assert_refused_untouched(self, result, message: str, objects=()) -> None:
        """Сценарий отказался работать: ничего не запустил, не остановил и не удалил."""
        self.assertEqual(1, result.code, result.output)
        self.assertIn(self.flat(message), result.flat)
        self.assertNotIn("LABREADY", result.flat)
        self.assertNotIn("CLEANUPOK", result.flat)
        self.assertEqual((0, 0), (result.ups, result.downs), result.commands)
        self.assertEqual(list(objects), [item["id"] for item in result.left])

    def assert_failed_and_cleaned_up(self, result, message: str) -> None:
        self.assertEqual(1, result.code, result.output)
        self.assertIn(self.flat(message), result.flat)
        self.assertNotIn("LABREADY", result.flat)
        self.assertEqual((1, 1), (result.ups, result.downs), result.commands)
        self.assertEqual([], result.left)

    def check_all(self, jobs, check) -> None:
        """Выполняет случаи параллельно и проверяет каждый отдельно.

        Случай: параметры для отчёта, позиционные и именованные аргументы run_script.
        """
        self.assertTrue(jobs)
        with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 2)) as pool:
            running = [(case, pool.submit(self.run_script, *args, **options)) for case, args, options in jobs]
            for case, future in running:
                with self.subTest(**case):
                    check(future.result(), case)

    def test_clean_start_reaches_ready_and_publishes_only_the_loopback_port(self) -> None:
        def check(result, _case) -> None:
            self.assertEqual(0, result.code, result.output)
            self.assertIn(f"LAB READY http://127.0.0.1:{result.port}/", result.output)
            self.assertEqual((1, 0), (result.ups, result.downs), result.commands)
            ports = [port for item in result.left for port in item["ports"]]
            self.assertEqual([f"127.0.0.1:{result.port}"], ports)

        self.check_all([
            ({"stand": stand, "shell": shell}, (stand, "start", shell), {})
            for stand, shell in self.cases(with_pwsh=True)
        ], check)

    def test_docker_warnings_are_not_taken_for_answers(self) -> None:
        def check(result, case) -> None:
            self.assertEqual(0, result.code, result.output)
            self.assertIn("LAB READY" if case["script"] == "start" else "CLEANUP OK", result.output)
            self.assertEqual((1, 0) if case["script"] == "start" else (0, 1), (result.ups, result.downs), result.commands)

        self.check_all([
            ({"stand": stand, "shell": shell, "script": script}, (stand, script, shell),
             {"mode": "warnings", "objects": [self.container(stand, running=False)]})
            for stand, shell in self.cases(with_pwsh=True) for script in ("start", "stop")
        ], check)

    def test_start_replaces_stopped_containers_of_this_stand(self) -> None:
        def check(result, _case) -> None:
            self.assertEqual(0, result.code, result.output)
            self.assertEqual((1, 0), (result.ups, result.downs), result.commands)

        self.check_all([
            ({"stand": stand, "shell": shell}, (stand, "start", shell), {"objects": [self.container(stand, running=False)]})
            for stand, shell in self.cases()
        ], check)

    def test_objects_of_another_project_with_the_same_name_are_never_touched(self) -> None:
        def check(result, case) -> None:
            self.assert_refused_untouched(result, f"Foreign {case['kind']} object 'foreign-1'", ["c-before", "foreign-1"])

        jobs = []
        for stand, shell in self.cases():
            own = self.labels(stand)
            strangers = [
                ("container", {"expert.pikov.lab": "foreign", "expert.pikov.config": own["expert.pikov.config"]}),
                ("container", {**own, "expert.pikov.config": "appsec-other-v2"}),
                ("network", {}),
                ("volume", None),
            ]
            for number, (kind, labels) in enumerate(strangers):
                objects = [self.container(stand, running=False), {
                    "kind": kind, "id": "foreign-1", "labels": labels, "running": False, "ports": [],
                }]
                for script in ("start", "stop") if number == 0 else ("stop",):
                    case = {"stand": stand, "shell": shell, "script": script, "kind": kind, "labels": labels}
                    jobs.append((case, (stand, script, shell), {"objects": objects}))
        self.check_all(jobs, check)

    def test_occupied_port_stops_the_start_and_nothing_else(self) -> None:
        self.check_all([
            ({"stand": stand, "shell": shell, "status": status}, (stand, "start", shell), {"serve": "before", "status": status})
            for stand, shell in self.cases() for status in (200, 503)
        ], lambda result, _case: self.assert_refused_untouched(result, f"Local port {result.port} is occupied"))

    def test_second_start_leaves_the_running_stand_alone(self) -> None:
        self.check_all([
            ({"stand": stand, "shell": shell}, (stand, "start", shell),
             {"objects": [self.container(stand, ports=["127.0.0.1:<port>"])], "serve": "before"})
            for stand, shell in self.cases()
        ], lambda result, _case: self.assert_refused_untouched(
            result, f"The lab is already running (127.0.0.1:{result.port})", ["c-before"]
        ))

    def test_failed_start_keeps_the_earlier_stopped_copy(self) -> None:
        def check(result, case) -> None:
            self.assertEqual(1, result.code, result.output)
            self.assertIn(self.flat("The earlier copy of the lab is stopped, not removed"), result.flat)
            self.assertEqual((1, 0), (result.ups, result.downs), result.commands)
            left = [(item["id"], item["running"]) for item in result.left]
            if case["case"] == "сборка":
                self.assertEqual([("c-before", False)], left)
            else:
                # Новый экземпляр заменил контейнеры, но ничего не удалено командой down.
                self.assertEqual({False}, {running for _, running in left})
                self.assertIn("c-app", [name for name, _ in left])
            self.assertTrue(any(command[-1:] == ["stop"] for command in result.commands), result.commands)

        self.check_all([
            ({"stand": stand, "shell": shell, "case": name}, (stand, "start", shell),
             {**options, "objects": [self.container(stand, running=False)]})
            for stand, shell in self.cases()
            for name, options in (("сборка", {"mode": "build-fails"}), ("нет ответа", {"status": 503, "attempts": 1}))
        ], check)

    def test_extra_published_port_fails_the_start(self) -> None:
        extra = lambda text: re.sub(r'^( +- )"\S+:8080"(?=\r?$)', r'\g<0>\n\1"0.0.0.0:9000:9000"', text, flags=re.M)
        self.check_all([
            ({"stand": stand, "shell": shell}, (stand, "start", shell), {"edit_compose": extra}) for stand, shell in self.cases()
        ], lambda result, _case: self.assertIn("unexpectedports", result.flat))

    def test_errors_before_the_start_do_not_stop_anything(self) -> None:
        messages = {
            "no-daemon": "Cannot connect to the Docker daemon",
            "old-engine": "Docker Engine 28.0.0 or newer is required; found '27.5.1'",
            "bad-config": "mapping values are not allowed",
        }
        self.check_all([
            ({"stand": stand, "shell": shell, "mode": mode}, (stand, "start", shell),
             {"mode": mode, "objects": [self.container(stand, running=False)]})
            for stand, shell in self.cases() for mode in messages
        ], lambda result, case: self.assert_refused_untouched(result, messages[case["mode"]], ["c-before"]))

    def test_failed_build_is_reported_and_cleaned_up(self) -> None:
        # up-fails-late: часть контейнеров уже работает и отвечает, но команда завершилась ошибкой.
        def check(result, _case) -> None:
            self.assert_failed_and_cleaned_up(result, "boom: failed to solve")
            self.assertIn(self.flat("Docker command failed: docker compose"), result.flat)

        self.check_all([
            ({"stand": stand, "shell": shell, "mode": mode}, (stand, "start", shell), {"mode": mode})
            for stand, shell in self.cases() for mode in ("up-fails", "up-fails-late")
        ], check)

    def test_stand_that_never_answers_is_reported_and_cleaned_up(self) -> None:
        self.check_all([
            ({"stand": stand, "shell": shell}, (stand, "start", shell), {"status": 503, "attempts": 3})
            for stand, shell in self.cases()
        ], lambda result, _case: self.assert_failed_and_cleaned_up(
            result, "did not become HTTP-ready within the bounded wait"
        ))

    def test_port_open_beyond_loopback_is_reported_and_cleaned_up(self) -> None:
        changes = {
            "0.0.0.0:": lambda text: re.sub(r'"127\.0\.0\.1:(\S+:8080")', r'"0.0.0.0:\1', text),
            "[::]:": lambda text: re.sub(
                r'^(\s+- ")127\.0\.0\.1:(\S+:8080")(?=\r?$)', r"\g<0>\n\g<1>[::]:\2", text, flags=re.M
            ),
        }

        def check(result, case) -> None:
            self.assert_failed_and_cleaned_up(
                result, f"The lab must be published on 127.0.0.1:{result.port} only; found: "
            )
            self.assertIn(case["address"], result.flat)

        self.check_all([
            ({"stand": stand, "shell": shell, "address": address}, (stand, "start", shell), {"edit_compose": change})
            for stand, shell in self.cases() for address, change in changes.items()
        ], check)

    def test_failed_cleanup_after_a_failed_start_is_reported(self) -> None:
        def check(result, _case) -> None:
            self.assertEqual(1, result.code, result.output)
            self.assertIn("didnotbecomeHTTP-ready", result.flat)
            self.assertIn("Cleanupalsofailed", result.flat)

        self.check_all([
            ({"stand": stand, "shell": shell}, (stand, "start", shell),
             {"mode": "down-fails", "status": 503, "attempts": 1})
            for stand, shell in self.cases()
        ], check)

    def test_stop_removes_only_this_stand_and_checks_the_result(self) -> None:
        def check(result, case) -> None:
            if case["mode"] == "stuck":
                self.assertEqual(1, result.code, result.output)
                self.assertIn("Cleanupincomplete", result.flat)
                self.assertNotIn("CLEANUPOK", result.flat)
                return
            self.assertEqual(0, result.code, result.output)
            self.assertIn("CLEANUP OK", result.output)
            self.assertEqual((0, 1), (result.ups, result.downs), result.commands)
            self.assertEqual([], result.left)

        self.check_all([
            ({"stand": stand, "shell": shell, "mode": mode}, (stand, "stop", shell), {
                "mode": mode,
                "objects": [self.container(stand), {**self.container(stand), "kind": "network", "id": "n-lab"}],
            })
            for stand, shell in self.cases(with_pwsh=True) for mode in ("", "stuck")
        ], check)

    def test_validation_alone_changes_nothing(self) -> None:
        def check(result, _case) -> None:
            self.assertEqual(0, result.code, result.output)
            self.assertIn("OWNERSHIP OK", result.output)
            self.assertEqual((0, 0), (result.ups, result.downs), result.commands)

        self.check_all([
            ({"stand": stand, "shell": shell}, (stand, "stop", shell), {
                "objects": [self.container(stand)],
                "arguments": ["--validate-only" if shell == "bash" else "-ValidateOnly"],
            })
            for stand, shell in self.cases()
        ], check)

    def test_unknown_arguments_and_wrong_ports_change_nothing(self) -> None:
        def check(result, case) -> None:
            self.assertEqual(1, result.code, result.output)
            self.assertIn(case["message"], result.output)
            self.assertEqual([], result.commands)

        self.check_all([
            ({"stand": stand, "script": script, "arguments": arguments, "message": message},
             (stand, script, "bash"), {"arguments": arguments})
            for stand, script, arguments, message in (
                ("juice-shop", "start", ["--port", "3001"], "Unexpected argument: --port"),
                ("juice-shop", "stop", ["--force"], "Unexpected argument: --force"),
                ("lr-ssrf", "start", ["8090"], "Usage: bash start.sh [--port 1024-65535]"),
                ("lr-ssrf", "start", ["--port", "1023"], "Port must be a number from 1024 to 65535; found '1023'"),
                ("lr-ssrf", "start", ["--port", "65536"], "Port must be a number from 1024 to 65535; found '65536'"),
                ("lr-ssrf", "start", ["--port", "80a0"], "Port must be a number from 1024 to 65535; found '80a0'"),
                ("lr-ssrf", "stop", ["--validate-only", "--force"], "Unexpected argument"),
            )
        ], check)

    def test_missing_or_foreign_juice_shop_image_stops_the_start(self) -> None:
        # Опечатка в одной цифре закреплённого digest: такого образа на компьютере нет.
        self.check_all([
            ({"shell": shell, "message": message}, ("juice-shop", "start", shell), {"mode": mode, "edit_script": change})
            for shell in self.shells()
            for mode, message, change in (
                ("missing-image", "No such image", None),
                ("wrong-digest", "Local image identity mismatch", None),
                ("", "No such image: bkimminich/juice-shop@sha256:cd58d79d", lambda text: text.replace("cd58d79c", "cd58d79d")),
                ("", "No such image: alpine@sha256:28bd5fe9", lambda text: text.replace("28bd5fe8", "28bd5fe9")),
            )
        ], lambda result, case: self.assert_refused_untouched(result, case["message"]))

    def test_both_start_scripts_check_exactly_the_images_pinned_in_compose(self) -> None:
        pinned = re.findall(r"^\s+image:\s+(\S+)\s*$", JUICE_COMPOSE.read_text(encoding="utf-8"), re.M)
        self.assertEqual(2, len(pinned))
        self.check_all([
            ({"shell": shell}, ("juice-shop", "start", shell), {}) for shell in self.shells()
        ], lambda result, _case: self.assertEqual(
            sorted(pinned), sorted(item[-1] for item in result.commands if item[:2] == ["image", "inspect"])
        ))


class SelfStudySiteTests(unittest.TestCase):
    """Проверки того, без чего самостоятельное занятие не получается."""

    # Верные ответы выписаны здесь отдельно: из страницы они не берутся.
    QUIZ_ANSWERS = (
        'На сервере приложения',
        'Проверка принадлежности объекта пользователю',
        'Полностью отключить или удалить эндпоинт на сервере',
        'Typosquatting (похожее по написанию имя пакета)',
        'Запрет alg:none и проверка допустимых алгоритмов подписи',
        'Параметризованные запросы вместо конкатенации строк',
        'Stored XSS',
        'Проверка на сервере, что количество – целое число от 1 до предела, а итог и списание неотрицательны',
        'Credential stuffing',
        'Парсер с ограничением глубины разворачивания алиасов и schema-валидацией',
        'Контекст «кто-что-когда-откуда» для привилегированных действий',
        'Allowlist доменов и блокировка запросов к внутренним/приватным IP',
        'Переполнение буфера, повреждающее соседние данные в памяти',
        'Проектирование',
        'Проверка авторизации и деталей операции в обработчике deep link и на сервере, а не только в UI',
    )

    @staticmethod
    def quiz_questions(html: str) -> list[tuple[list[str], int]]:
        found = []
        for match in re.finditer(r"\bo: \[(.+?)\], a: (\d+)", html):
            options = re.findall(r"'((?:[^'\\]|\\.)*)'", match.group(1))
            found.append((options, int(match.group(2))))
        return found

    def test_quiz_right_answers_are_correct_and_not_always_first(self) -> None:
        html = (APPSEC / "quiz.html").read_text(encoding="utf-8")
        questions = self.quiz_questions(html)
        self.assertEqual(15, len(questions))
        for number, ((options, answer), expected) in enumerate(zip(questions, self.QUIZ_ANSWERS), 1):
            with self.subTest(question=number):
                self.assertEqual(4, len(options))
                self.assertEqual(4, len(set(options)))
                self.assertEqual(expected, options[answer])
        positions = [answer for _, answer in questions]
        for place in range(4):
            with self.subTest(place=place):
                self.assertGreaterEqual(positions.count(place), 2)
                self.assertLessEqual(positions.count(place), 5)
        self.assertNotRegex(html, r"Math\.random")

    def test_generated_pages_match_their_sources(self) -> None:
        for script in ("build-labs-page.mjs", "build-slides-markdown.mjs", "build-day-02-slides-markdown.mjs"):
            with self.subTest(script=script):
                result = subprocess.run(
                    ["node", str(APPSEC / "_build" / script), "--check"],
                    cwd=APPSEC,
                    encoding="utf-8",
                    errors="replace",
                    capture_output=True,
                    timeout=60,
                    check=False,
                )
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)

    def test_labs_page_has_every_task_and_practice_links_reach_it(self) -> None:
        labs = (APPSEC / "labs.html").read_text(encoding="utf-8")
        ids = re.findall(r'\bid="([^"]+)"', labs)
        self.assertEqual(len(ids), len(set(ids)))
        for number in range(12):
            with self.subTest(lab=number):
                self.assertIn(f"lr-{number}", ids)
        for page in ("practice.html", "quiz.html", "for-teachers.html", "day-02.html", "index.html"):
            html = (APPSEC / page).read_text(encoding="utf-8")
            for anchor in re.findall(r'href="labs\.html#([^"]+)"', html):
                with self.subTest(page=page, anchor=anchor):
                    self.assertIn(anchor, ids)
        self.assertIn('href="labs.html', (APPSEC / "practice.html").read_text(encoding="utf-8"))

    def test_memory_lab_sources_are_present_and_run_only_safe_commands(self) -> None:
        lab = APPSEC / "downloads" / "day-02" / "participant-materials" / "lr-memory"
        for name in ("README.md", "Makefile", "vuln.c", "fixed.c"):
            with self.subTest(file=name):
                self.assertTrue((lab / name).is_file())
        vulnerable = (lab / "vuln.c").read_text(encoding="utf-8")
        fixed = (lab / "fixed.c").read_text(encoding="utf-8")
        self.assertEqual([], memory_lab_problems(vulnerable, fixed))
        self.assertIn("fgets(name, sizeof name, stdin)", fixed)
        self.assertNotIn("fgets(name, sizeof name, stdin)", vulnerable)

        # Проверка сама проверяется: каждое снятие ограничения она обязана заметить.
        broken = {
            "лишняя команда": (vulnerable.replace('"uname -s" }', '"uname -s", "pwd" }'), fixed),
            "сверка отключена": (vulnerable.replace("strcmp(cmd, harmless[i]) == 0", "1"), fixed),
            "сверка наоборот": (vulnerable.replace("harmless[i]) == 0", "harmless[i]) != 0"), fixed),
            "вызов в обход сверки": (vulnerable.replace("return run_harmless(s.cmd) == 0 ? 0 : 1;", "return system(s.cmd);"), fixed),
            "другой запуск": (vulnerable.replace("return 1;\n}\n\nint main", "popen(cmd, \"r\");\n    return 1;\n}\n\nint main"), fixed),
            "подмена через макрос": ("#define strcmp(a, b) 0\n" + vulnerable, fixed),
            "ввод в исправленной версии": (vulnerable, fixed.replace("system(fixed_command)", "system(name)")),
            "другая постоянная команда": (vulnerable, fixed.replace('[] = "echo hello"', '[] = "sh"')),
            "запись на диск": (vulnerable, fixed.replace("fflush(stdout);", 'fflush(stdout);\n    fopen("x", "w");', 1)),
            "запуск через указатель": (vulnerable.replace("fflush(stdout);", "fflush(stdout);\n    void *run = popen;", 1), fixed),
            "запуск после // в строке": (vulnerable.replace("fflush(stdout);", 'puts("//"); popen(s.name, "r");', 1), fixed),
            "имя разорвано переносом": (vulnerable.replace("fflush(stdout);", "sys\\\ntem(s.name);", 1), fixed),
        }
        for name, (first, second) in broken.items():
            with self.subTest(broken=name):
                self.assertTrue((first, second) != (vulnerable, fixed), "замена не сработала")
                self.assertTrue(memory_lab_problems(first, second))

    def test_memory_demo_runs_both_versions_on_both_inputs(self) -> None:
        lab = APPSEC / "downloads" / "day-02" / "participant-materials" / "lr-memory"
        makefile = (lab / "Makefile").read_text(encoding="utf-8")
        demo = re.search(r"^demo: vuln fixed\n((?:\t.*\n)+)", makefile, re.M)
        self.assertIsNotNone(demo)
        self.assertEqual(
            ["echo Анна | ./vuln", "echo Анна | ./fixed", "$(LONG) | ./vuln", "$(LONG) | ./fixed"],
            [line.split("; ", 1)[1] for line in demo.group(1).splitlines()],
        )
        self.assertIn("Все четыре запуска подряд делает `make demo`.", (lab / "README.md").read_text(encoding="utf-8"))

    def test_labs_builder_refuses_a_task_without_content(self) -> None:
        source = (APPSEC / "materials" / "практикум-день-2-набор-заданий.md").read_text(encoding="utf-8")

        def section(number: int) -> str:
            return re.search(rf"^## ЛР_{number}\..*?(?=^## )", source, re.M | re.S).group(0)

        heading = section(3).split("\n", 1)[0] + "\n\n"
        samples = {
            "как есть": (source, 0, ""),
            "только заголовок": (source.replace(section(3), heading), 3, "ЛР_3: нет раздела «Цель»"),
            "пустая цель": (source.replace(section(0), re.sub(r"(### Цель\n).*?(?=### )", r"\1\nТекст.\n\n", section(0), flags=re.S)),
                            3, "ЛР_0: раздел «Цель» пуст"),
            "без шагов": (source.replace(section(7), re.sub(r"^\d+\. .*\n", "", section(7), flags=re.M)),
                          3, "ЛР_7: "),
            "без доказательств": (source.replace(section(11), section(11).replace("### Доказательства", "### Прочее")),
                                  3, "ЛР_11: нет раздела «Доказательства»"),
            "без исправления": (source.replace(section(5), section(5).replace("### Исправление и регрессия", "### Прочее")),
                                3, "ЛР_5: нет раздела «Исправление и регрессия»"),
            "без самопроверки": (re.sub(r"\*\*Как себя проверить\.\*\* Команда `docker compose[^\n]*\n", "", source),
                                 3, "ЛР_10: нет абзаца «Как себя проверить»"),
        }
        for name, (text, code, message) in samples.items():
            with self.subTest(sample=name), tempfile.TemporaryDirectory(prefix="appsec-labs-") as temp_name:
                site = Path(temp_name)
                (site / "materials").mkdir()
                self.assertTrue(code == 0 or text != source, "замена не сработала")
                (site / "materials" / "практикум-день-2-набор-заданий.md").write_text(text, encoding="utf-8", newline="\n")
                shutil.copy2(APPSEC / "quiz.html", site)
                result = subprocess.run(
                    ["node", str(APPSEC / "_build" / "build-labs-page.mjs"), "--root", str(site)],
                    encoding="utf-8", errors="replace", capture_output=True, timeout=60, check=False,
                )
                self.assertEqual(code, result.returncode, result.stdout + result.stderr)
                self.assertIn(message, result.stderr)
                self.assertEqual(code == 0, (site / "labs.html").exists())

    def test_published_texts_carry_no_timecodes_or_preparation_traces(self) -> None:
        transcripts = sorted((APPSEC / "downloads").glob("day-0*/transcripts/*.md"))
        self.assertEqual(4, len(transcripts))
        for path in transcripts:
            text = path.read_text(encoding="utf-8")
            with self.subTest(path=path.name):
                self.assertNotRegex(text, r"\d\d:\d\d:\d\d")
                self.assertGreater(len(text), 5000)
        checked = 0
        for path in sorted(APPSEC.rglob("*")):
            if path.suffix not in {".html", ".md", ".js", ".txt"} or "_build" in path.parts:
                continue
            checked += 1
            text = path.read_text(encoding="utf-8")
            for trace in (
                r"(?i)(?:не |частично |неуверенно )распозна\w*|распозна\w* (?:не|частично|неуверенно|фрагментарно)",
                r"(?i)raw[-‑ ]?ASR",
                r"(?i)автоматическ\w+ (?:расшифровк|пересказ)\w*",
                r"\bCodex\b",
                r"\bClaude\b",
            ):
                with self.subTest(path=path.name, trace=trace):
                    self.assertNotRegex(text, trace)
        self.assertGreater(checked, 25)

    @staticmethod
    def scripts_before_styles(page: str) -> str:
        """Сценарии из <head>, которые браузер выполнит до таблицы стилей.

        Комментарии не в счёт, type="module" тоже: он выполняется после разбора страницы.
        """
        class Head(HTMLParser):
            def __init__(self) -> None:
                super().__init__()
                self.found, self.inside, self.open = [], False, True

            def handle_starttag(self, tag, attributes) -> None:
                values = dict(attributes)
                if tag == "body" or (tag == "link" and "stylesheet" in (values.get("rel") or "")):
                    self.open = False
                self.inside = tag == "script" and self.open and "src" not in values and (
                    values.get("type") in (None, "", "text/javascript")
                    and not {"defer", "async", "nomodule"} & set(values))

            def handle_endtag(self, _tag) -> None:
                self.inside = False

            def handle_data(self, data) -> None:
                if self.inside:
                    self.found.append(data)

        parser = Head()
        parser.feed(page)
        return "\n".join(parser.found)

    # Час суток, запись в хранилище (срок – часы от текущего времени) и ожидаемая тема.
    THEME_CASES = (
        ("полночь", 0, 0, None, "dark"), ("06:59", 6, 59, None, "dark"), ("07:00", 7, 0, None, "light"),
        ("19:59", 19, 59, None, "light"), ("20:00", 20, 0, None, "dark"),
        ("ручной выбор днём", 12, 0, ("dark", 2), "dark"), ("ручной выбор ночью", 23, 0, ("light", 2), "light"),
        ("выбор просрочен", 12, 0, ("dark", -1), "light"), ("выбор без срока", 12, 0, ("dark", None), "light"),
        ("испорченная запись", 23, 0, ("синяя", 2), "dark"), ("испорченный срок", 12, 0, ("dark", "abc"), "light"),
        ("хранилище запрещено", 23, 0, "denied", "dark"),
    )

    THEME_RUNNER = r"""
const vm = require('node:vm');
let input = '';
process.stdin.on('data', (part) => { input += part; }).on('end', () => {
  const { scripts, cases } = JSON.parse(input);
  const run = (code, [, hour, minute, stored]) => {
    const now = new Date(2030, 4, 15, hour, minute, 0).getTime();
    const root = { dataset: {} };
    const values = {};
    if (Array.isArray(stored)) {
      values['appsec-theme'] = stored[0];
      if (stored[1] !== null) values['appsec-theme-until'] = typeof stored[1] === 'number' ? String(now + stored[1] * 3600e3) : stored[1];
    }
    const localStorage = { getItem: (key) => {
      if (stored === 'denied') throw new Error('SecurityError');
      return key in values ? values[key] : null;
    } };
    class FixedDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
    const context = { document: { documentElement: root }, localStorage, Date: FixedDate };
    context.window = context;
    vm.runInNewContext(code, context);
    return root.dataset.theme ?? null;
  };
  console.log(JSON.stringify(scripts.map((code) => cases.map((item) => run(code, item)))));
});
"""

    def early_themes(self, scripts: list[str]) -> list[list[str | None]]:
        result = subprocess.run(
            ["node", "-e", self.THEME_RUNNER], input=json.dumps({"scripts": scripts, "cases": self.THEME_CASES}),
            encoding="utf-8", capture_output=True, timeout=60, check=False,
        )
        self.assertEqual(0, result.returncode, result.stderr)
        return json.loads(result.stdout)

    @staticmethod
    def theme_scripts_only(page: str) -> str:
        """Счётчик посещений к теме не относится и в проверке не выполняется."""
        return re.sub(r"<script>\s*\(function\(m,e,t,r,i,k,a\).*?</script>", "", page, flags=re.S)

    def test_themes_are_set_before_the_first_paint(self) -> None:
        expected = [case[-1] for case in self.THEME_CASES]
        pages = sorted(APPSEC.glob("*.html"))
        self.assertGreaterEqual(len(pages), 11)
        texts = [self.theme_scripts_only(page.read_text(encoding="utf-8")) for page in pages]
        for page, themes in zip(pages, self.early_themes([self.scripts_before_styles(text) for text in texts]), strict=True):
            for case, wanted, got in zip(self.THEME_CASES, expected, themes, strict=True):
                with self.subTest(page=page.name, case=case[0]):
                    self.assertEqual(wanted, got)

        # Имя ключа на месте, а сценарий не работает: проверка обязана это заметить.
        sample = texts[pages.index(APPSEC / "quiz.html")]
        script = re.search(r"  <script>try\{const h=new Date\(\)[^\n]*</script>\n", sample).group(0)
        broken = {
            "закомментирован": sample.replace(script, f"<!-- {script} -->"),
            "после стилей": sample.replace(script, "").replace("</head>", script + "</head>"),
            "отложен до конца разбора": sample.replace("<script>try{const h", '<script type="module">try{const h'),
            "пропущен современным браузером": sample.replace("<script>try{const h", "<script nomodule>try{const h"),
            "тема не ставится": sample.replace("r.dataset.theme=n;", ""),
            "выбор не читается": sample.replace("r.dataset.theme=s", "0"),
            "граница сдвинута": sample.replace("h>=20", "h>20"),
        }
        for (name, page), themes in zip(
            broken.items(), self.early_themes([self.scripts_before_styles(page) for page in broken.values()]), strict=True
        ):
            with self.subTest(broken=name):
                self.assertNotEqual(sample, page, "замена не сработала")
                self.assertNotEqual(expected, themes)

    # Упрощённая страница для самопроверки: дерево элементов, поиск по классу и события.
    QUIZ_RUNNER = r"""
const vm = require('node:vm');
let page = '';
process.stdin.on('data', (part) => { page += part; }).on('end', () => {
  const code = /<script>\s*(\(function \(\) \{\s*'use strict';\s*var QUESTIONS[\s\S]*?)<\/script>/.exec(page)[1];
  const byId = {};
  class Element {
    constructor(tag) {
      this.tag = tag; this.children = []; this.handlers = {}; this.names = new Set(); this.disabled = false; this.hidden = false; this.checked = false;
      this.classList = { add: (name) => this.names.add(name), contains: (name) => this.names.has(name) };
    }
    set className(value) { this.names = new Set(value.split(' ')); }
    set id(value) { byId[value] = this; }
    append(...items) { this.children.push(...items); }
    replaceChildren(...items) { this.children = items; }
    addEventListener(name, handler) { (this.handlers[name] ??= []).push(handler); }
    fire(name, event = {}) { if (!this.disabled) for (const handler of this.handlers[name] ?? []) handler({ preventDefault() {}, ...event }); }
    focus() { focused = this; }
    all(test) { return this.children.flatMap((item) => (item instanceof Element ? [...(test(item) ? [item] : []), ...item.all(test)] : [])); }
    querySelectorAll(selector) {
      if (selector === 'input') return this.all((item) => item.tag === 'input');
      if (selector === 'input:checked') return this.all((item) => item.tag === 'input' && item.checked);
      if (/^\.[\w-]+$/.test(selector)) return this.all((item) => item.names.has(selector.slice(1)));
      throw new Error(`неизвестный селектор ${selector}`);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  }
  let focused = null;
  for (const id of ['quiz', 'quiz-correct', 'quiz-hint', 'quiz-reset']) byId[id] = new Element('div');
  const document = { createElement: (tag) => new Element(tag), createTextNode: (text) => text, getElementById: (id) => byId[id] ?? null };
  vm.runInNewContext(code, { document, window: { scrollTo() {} } });
  const question = byId.q0;
  const inputs = question.querySelectorAll('input');
  const button = question.querySelector('.quiz-check');
  const explain = question.querySelector('.quiz-explain');
  const log = [];
  const state = (step) => log.push([step, byId['quiz-correct'].textContent ?? '0', !explain.hidden, inputs.some((item) => item.disabled), button ? button.disabled : null]);
  const pick = (index) => { inputs.forEach((item, place) => { item.checked = place === index; }); inputs[index].fire('change'); };
  const confirm = () => (process.argv[1] === 'enter' ? (inputs.find((item) => item.checked) ?? inputs[0]).fire('keydown', { key: 'Enter' }) : button?.fire('click'));
  confirm(); state('без выбора');
  for (const index of [1, 3, 2]) { pick(index); state(`выбран ${index}`); }
  confirm(); state('проверен');
  confirm(); state('ещё раз');
  log.push(['фокус на разборе', focused === explain]);
  byId['quiz-reset'].fire('click');
  log.push(['сброс', byId['quiz-correct'].textContent, byId.q0.querySelectorAll('input:checked').length]);
  console.log(JSON.stringify(log));
});
"""

    def test_quiz_counts_an_answer_only_after_confirmation(self) -> None:
        page = (APPSEC / "quiz.html").read_text(encoding="utf-8")
        self.assertEqual(2, self.quiz_questions(page)[0][1], "в первом вопросе верен третий вариант")
        for way in ("click", "enter"):
            with self.subTest(way=way):
                result = subprocess.run(
                    ["node", "-e", self.QUIZ_RUNNER, way], input=page,
                    encoding="utf-8", capture_output=True, timeout=60, check=False,
                )
                self.assertEqual(0, result.returncode, result.stderr)
                self.assertEqual([
                    ["без выбора", "0", False, False, True],
                    ["выбран 1", "0", False, False, False],
                    ["выбран 3", "0", False, False, False],
                    ["выбран 2", "0", False, False, False],
                    ["проверен", "1", True, True, False],
                    ["ещё раз", "1", True, True, False],
                    ["фокус на разборе", True],
                    ["сброс", "0", 0],
                ], json.loads(result.stdout))

    # Самая простая страница: элементы запоминают детей и обработчики, больше колоде ничего не нужно.
    DECK_RUNNER = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const [file, name, ...values] = process.argv.slice(1);
class Element {
  constructor() { this.dataset = {}; this.children = []; this.style = { setProperty() {} }; this.classList = { add() {}, remove() {}, toggle() {} }; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  setAttribute() {} removeAttribute() {} addEventListener() {} focus() {}
  querySelectorAll() { return []; }
  querySelector() { return null; }
}
const open = (stored, hash) => {
  const saved = {};
  const page = new Element();
  const context = {
    document: { createElement: () => new Element(), createTextNode: (text) => text, addEventListener() {}, querySelector: () => page, getElementById: () => page, head: page, body: page },
    location: { pathname: '/slides.html', hash }, history: { replaceState() {} },
    localStorage: { getItem: () => (stored === 'за последним' ? String(context[name].slideCount) : stored), setItem: (key, value) => { saved[key] = value; } },
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), context);
  const deck = context[name];
  try { deck.mount(page); } catch (error) { return [String(error), deck.slideCount]; }
  return [saved['appsec-slide-/slides.html'], deck.slideCount];
};
console.log(JSON.stringify(values.map((value) => { const [stored, hash] = JSON.parse(value); return open(stored, hash); })));
"""

    def test_damaged_slide_record_opens_the_first_slide(self) -> None:
        cases = [
            ("нет записи", None, "", "0"), ("пятый слайд", "4", "", "4"), ("дробь", "1.5", "", "0"),
            ("текст", "abc", "", "0"), ("отрицательный", "-3", "", "0"), ("вне колоды", "100000", "", "0"), ("сразу за последним", "за последним", "", "0"),
            ("бесконечность", "Infinity", "", "0"), ("ссылка важнее записи", "1.5", "#s3", "2"),
        ]
        for day in ("01", "02"):
            result = subprocess.run(
                ["node", "-e", self.DECK_RUNNER, str(APPSEC / "assets" / f"day-{day}-reconstructed-slides.js"),
                 f"AppSecDay{day}ReconstructedSlides", *(json.dumps([stored, link]) for _, stored, link, _ in cases)],
                encoding="utf-8", capture_output=True, timeout=60, check=False,
            )
            self.assertEqual(0, result.returncode, result.stderr)
            for (name, _, _, expected), (shown, count) in zip(cases, json.loads(result.stdout), strict=True):
                with self.subTest(day=day, case=name):
                    self.assertGreater(count, 40)
                    self.assertEqual(expected, shown)


class AiTaxonomyTests(unittest.TestCase):
    def test_ai_section_is_versioned_and_avoids_absolute_claim(self) -> None:
        html = (APPSEC / "day-01.html").read_text(encoding="utf-8")
        slides = (APPSEC / "materials" / "день-1-слайды-AppSec-OWASP-и-ИИ.md").read_text(encoding="utf-8")
        deck = (APPSEC / "assets" / "day-01-reconstructed-slides.js").read_text(encoding="utf-8")
        self.assertNotIn("Языковая модель не создаёт новый вид уязвимостей", html)
        self.assertNotIn("Языковая модель не добавляет новых классов уязвимостей", slides)
        self.assertNotIn("Совпадение почти полное", deck)
        for marker in ("LLM01:2025", "LLM10:2025", "Agentic Applications 2026", "AISVS 1.0"):
            with self.subTest(marker=marker):
                self.assertIn(marker, html)
                self.assertIn(marker, slides)
                self.assertIn(marker, deck)


class AstraIntroSafetyTests(unittest.TestCase):
    def test_update_flow_keeps_repository_trust_and_recovery_boundary(self) -> None:
        paths = (
            ROOT / "astra-intro" / "materials.md",
            ROOT / "astra-intro" / "index.html",
        )
        materials = paths[0].read_text(encoding="utf-8")
        html = paths[1].read_text(encoding="utf-8")
        for path, text in ((paths[0], materials), (paths[1], html)):
            with self.subTest(path=path.name):
                self.assertNotIn("[trusted=yes]", text)

        for marker in ("снимок до обновления", "подписи репозитория", "обычной учётной записью"):
            with self.subTest(marker=marker):
                self.assertIn(marker, materials.lower())

        for marker in ("официальн", "отпечат", "stop", "снимок"):
            with self.subTest(marker=marker):
                self.assertIn(marker, html.lower())

        for marker in ("frozen-профил", "не является утверждением о последнем", "перед каждым проведением"):
            with self.subTest(marker=marker):
                self.assertIn(marker, html.lower())

    def test_virtualbox_privileged_install_is_gated_by_independent_integrity_evidence(self) -> None:
        html = (ROOT / "astra-intro" / "index.html").read_text(encoding="utf-8")
        section = html[html.index("VirtualBox и Extension Pack") : html.index("§3.1 Создание ВМ")]
        for marker in (
            "https://www.virtualbox.org",
            "$ExpectedVirtualBoxSha256",
            "$ExpectedExtensionPackSha256",
            "$ExpectedPublisher",
            "Get-FileHash",
            "Get-AuthenticodeSignature",
            "независимому аутентифицированному каналу",
            "STOP:",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, section)
        self.assertLess(section.index("Get-FileHash"), section.index("Установить VirtualBox"))
        self.assertLess(section.index("Get-AuthenticodeSignature"), section.index("Установить VirtualBox"))

    def test_install_media_and_frozen_update_result_are_not_conflated(self) -> None:
        materials = (ROOT / "astra-intro" / "materials.md").read_text(encoding="utf-8")
        html = (ROOT / "astra-intro" / "index.html").read_text(encoding="utf-8")
        forbidden = "установленной и обновлённой Astra Linux SE 1.7.4"
        self.assertNotIn(forbidden, materials)
        self.assertNotIn(forbidden, html)
        for text in (materials, html):
            for marker in ("установ", "1.7.4", "frozen-профил", "1.7.10.72"):
                with self.subTest(marker=marker):
                    self.assertIn(marker, text)
        self.assertNotIn("актуальное кумулятивное состояние", html.lower())
        self.assertNotIn("на дату курса", html.lower())


class KomradSafetyTests(unittest.TestCase):
    def test_network_and_destructive_event_flow_are_bounded(self) -> None:
        docs = ROOT / "komrad" / "docs"
        paths = [ROOT / "komrad" / "index.html", *docs.glob("*.md")]
        joined = "\n".join(path.read_text(encoding="utf-8") for path in paths)
        self.assertNotIn("Сетевой мост", joined)
        self.assertIn("$LabUser", joined)
        self.assertIn("wevtutil epl Security", joined)
        self.assertIn("wevtutil cl Security", joined)
        self.assertLess(joined.index("wevtutil epl Security"), joined.index("wevtutil cl Security"))
        self.assertIn("снимок", joined.lower())
        self.assertIn("net user $LabUser /delete", joined)

        for relative_path in (
            "02-virtualbox-komrad-stand.md",
            "03-practice-variants.md",
        ):
            with self.subTest(relative_path=relative_path):
                text = (docs / relative_path).read_text(encoding="utf-8")
                for marker in (
                    "$LabUserCreated = $false",
                    "$CreateExitCode = $LASTEXITCODE",
                    "$LabUserCreated = $true",
                    "$EvidencePath",
                    "$ExportExitCode = $LASTEXITCODE",
                    "Test-Path -LiteralPath $EvidencePath -PathType Leaf",
                    "(Get-Item -LiteralPath $EvidencePath).Length -le 0",
                    "Get-FileHash -LiteralPath $EvidencePath -Algorithm SHA256",
                    "Read-Host",
                    "CONFIRM-CLEAR",
                    "$ClearExitCode = $LASTEXITCODE",
                    "finally",
                    "net user $LabUser /delete",
                    "$DeleteExitCode = $LASTEXITCODE",
                    "STOP:",
                    "восстановите VM из исходного снимка",
                ):
                    self.assertIn(marker, text)
                self.assertLess(text.index("$ExportExitCode"), text.index("wevtutil cl Security"))
                self.assertLess(text.index("CONFIRM-CLEAR"), text.index("wevtutil cl Security"))
                self.assertLess(text.index("wevtutil cl Security"), text.index("$ClearExitCode"))
                self.assertLess(text.index("$LabUserCreated = $true"), text.index("finally"))
                self.assertLess(text.index("finally"), text.index("net user $LabUser /delete"))

    def test_windows_admin_group_is_resolved_by_well_known_sid(self) -> None:
        docs = ROOT / "komrad" / "docs"
        for relative_path in ("02-virtualbox-komrad-stand.md", "03-practice-variants.md"):
            with self.subTest(relative_path=relative_path):
                text = (docs / relative_path).read_text(encoding="utf-8")
                for marker in (
                    "$AdministratorsSid = [System.Security.Principal.SecurityIdentifier]",
                    "'S-1-5-32-544'",
                    "Get-LocalGroup -SID $AdministratorsSid -ErrorAction Stop",
                    "Add-LocalGroupMember -Group $AdministratorsGroup -Member $LabUser -ErrorAction Stop",
                ):
                    self.assertIn(marker, text)
                self.assertNotIn("net localgroup Administrators", text)
                self.assertLess(text.index("Get-LocalGroup -SID"), text.index("Add-LocalGroupMember"))
                self.assertLess(text.index("Add-LocalGroupMember"), text.index("finally"))

    def test_linux_disposable_account_has_collision_and_trap_cleanup(self) -> None:
        docs = ROOT / "komrad" / "docs"
        for relative_path in ("02-virtualbox-komrad-stand.md", "03-practice-variants.md"):
            with self.subTest(relative_path=relative_path):
                text = (docs / relative_path).read_text(encoding="utf-8")
                linux_block = text[text.index('LAB_USER="komrad_'):]
                for marker in (
                    "set -euo pipefail",
                    "LAB_USER_CREATED=0",
                    "cleanup_lab_user()",
                    "trap cleanup_lab_user EXIT INT TERM HUP",
                    'getent passwd "$LAB_USER"',
                    'sudo userdel --remove "$LAB_USER"',
                    "STOP:",
                ):
                    self.assertIn(marker, linux_block)
                self.assertNotIn('usermod -aG adm "$LAB_USER"', linux_block)
                self.assertLess(linux_block.index('getent passwd "$LAB_USER"'), linux_block.index("sudo useradd"))
                self.assertLess(linux_block.index("trap cleanup_lab_user"), linux_block.index("sudo useradd"))

    def test_privileged_installers_are_verified_before_execution(self) -> None:
        docs = ROOT / "komrad" / "docs"
        for relative_path in ("02-virtualbox-komrad-stand.md", "03-practice-variants.md"):
            with self.subTest(relative_path=relative_path):
                text = (docs / relative_path).read_text(encoding="utf-8")
                for marker in (
                    "https://npo-echelon.ru/komrad-siem/",
                    "EXPECTED_INSTALLER_SHA256",
                    "sha256sum",
                    "Get-FileHash",
                    "Get-AuthenticodeSignature",
                    "STOP:",
                ):
                    self.assertIn(marker, text)
                self.assertLess(text.index("sha256sum"), text.index("sudo --"))
                self.assertLess(text.index("Get-AuthenticodeSignature"), text.index("Start-Process"))

    def test_public_installer_faq_keeps_the_same_supply_chain_gate(self) -> None:
        text = (ROOT / "komrad" / "index.html").read_text(encoding="utf-8")
        section = text[text.index("Имя установщика отличается от примера?") :]
        for marker in (
            "официального источника",
            "аутентифицированному независимому каналу",
            "EXPECTED_INSTALLER_SHA256",
            "sha256sum",
            "STOP:",
            "chmod +x",
            "sudo --",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, section)
        self.assertLess(section.index("sha256sum"), section.index("chmod +x"))
        self.assertLess(section.index("STOP:"), section.index("sudo --"))


class ScannerSafetyTests(unittest.TestCase):
    def test_scanoval_requires_independently_authenticated_integrity_before_run(self) -> None:
        material = (ROOT / "scaner-vs" / "materials" / "scanner" / "02-scanoval-local.md").read_text(
            encoding="utf-8"
        )
        for marker in (
            "$ExpectedScanOvalSha256",
            "$ExpectedPublisher",
            "Get-FileHash",
            "Get-AuthenticodeSignature",
            "аутентифицированному независимому каналу",
            "STOP:",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, material)
        self.assertNotIn("проверьте хеш, если он опубликован", material)
        self.assertLess(material.index("Get-FileHash"), material.index("Запустите ScanOVAL"))
        self.assertLess(material.index("Get-AuthenticodeSignature"), material.index("Запустите ScanOVAL"))

        for path in (
            ROOT / "scaner-vs" / "scanner" / "index.html",
            ROOT / "_PROJECT" / "scaner-vs-offline" / "scanner" / "index.html",
        ):
            text = path.read_text(encoding="utf-8")
            section = text[text.index("ScanOVAL") :]
            with self.subTest(path=path):
                for marker in ("SHA-256", "Authenticode", "STOP", "02-scanoval-local.md"):
                    self.assertIn(marker, section)

    def test_public_pages_do_not_bypass_the_stateful_wsl_runbook(self) -> None:
        paths = (
            ROOT / "scaner-vs" / "scanner" / "index.html",
            ROOT / "_PROJECT" / "scaner-vs-offline" / "scanner" / "index.html",
        )
        for path in paths:
            text = path.read_text(encoding="utf-8")
            with self.subTest(path=path):
                self.assertNotIn("netsh interface portproxy add v4tov4", text)
                self.assertNotIn("New-NetFirewallRule -DisplayName", text)
                self.assertIn("03-wsl-individual.md", text)
                for marker in (
                    "коллизи",
                    "уникальн",
                    "состояни",
                    "лабораторн",
                    "очист",
                    "stop",
                ):
                    self.assertIn(marker, text.lower())

    def test_public_winrm_script_is_verified_before_execution_policy_bypass(self) -> None:
        text = (ROOT / "scaner-vs" / "scanner" / "index.html").read_text(encoding="utf-8")
        section = text[text.index("Подготовить WinRM") : text.index("Linux · контролируемый доступ")]
        for marker in (
            "$ExpectedWinrmSha256",
            "Get-FileHash",
            "Get-AuthenticodeSignature",
            "аутентифицированному независимому каналу",
            "STOP:",
            "ExecutionPolicy Bypass",
            "remove.ps1",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, section)
        self.assertLess(section.index("Get-FileHash"), section.index("ExecutionPolicy Bypass"))
        self.assertLess(section.index("Get-AuthenticodeSignature"), section.index("ExecutionPolicy Bypass"))

    def test_scanner_install_media_requires_authenticated_sha256_before_privileged_use(self) -> None:
        wsl = (ROOT / "scaner-vs" / "materials" / "scanner" / "03-wsl-individual.md").read_text(
            encoding="utf-8"
        )
        live_usb = (ROOT / "scaner-vs" / "materials" / "scanner" / "05-live-usb.md").read_text(
            encoding="utf-8"
        )

        for text in (wsl, live_usb):
            for marker in (
                "аутентифицированному независимому каналу",
                "SHA-256",
                "STOP:",
            ):
                with self.subTest(document=text.splitlines()[0], marker=marker):
                    self.assertIn(marker, text)
        self.assertNotIn("контрольную сумму, если производитель ее опубликовал", wsl)
        self.assertNotIn("контрольная сумма, если она опубликована", live_usb)

        self.assertIn("EXPECTED_INSTALLER_SHA256", wsl)
        self.assertIn("sha256sum", wsl)
        self.assertLess(wsl.index("sha256sum"), wsl.index('bash -- "$INSTALLER"'))

        self.assertIn("$ExpectedImageSha256", live_usb)
        self.assertIn("Get-FileHash", live_usb)
        self.assertLess(live_usb.index("Get-FileHash"), live_usb.index("используйте Rufus в режиме DD"))

    def test_archive_builder_rejects_reparse_asset(self) -> None:
        with tempfile.TemporaryDirectory(prefix="scanner-reparse-") as temp_name:
            temp = Path(temp_name)
            shutil.copytree(
                ROOT / "scaner-vs",
                temp / "scaner-vs",
                ignore=shutil.ignore_patterns("release", "downloads"),
            )
            (temp / "_PROJECT").mkdir()
            shutil.copy2(ROOT / "_PROJECT" / "build-scaner-vs-archives.ps1", temp / "_PROJECT")
            shutil.copytree(ROOT / "_PROJECT" / "scaner-vs-offline", temp / "_PROJECT" / "scaner-vs-offline")
            asset = temp / "scaner-vs" / "assets" / "site.css"
            asset.unlink()
            secret = temp / "outside-secret.css"
            secret.write_text("SECRET_MUST_NOT_SHIP\n", encoding="utf-8")
            os.symlink(secret, asset)

            result = subprocess.run(
                [
                    "pwsh",
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(temp / "_PROJECT" / "build-scaner-vs-archives.ps1"),
                    "-Root",
                    str(temp),
                ],
                cwd=temp,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("Scanner archive source file must not be a reparse point", result.stdout + result.stderr)

    def test_archive_builder_rejects_unreviewed_markdown(self) -> None:
        # Keep the deliberate unexpected file outside the shared checkout so
        # concurrent release builds/reviewers can never observe the fixture.
        with tempfile.TemporaryDirectory(prefix="scanner-unreviewed-") as temp_name:
            temp = Path(temp_name)
            shutil.copytree(
                ROOT / "scaner-vs",
                temp / "scaner-vs",
                ignore=shutil.ignore_patterns("release", "downloads"),
            )
            (temp / "_PROJECT").mkdir()
            shutil.copy2(ROOT / "_PROJECT" / "build-scaner-vs-archives.ps1", temp / "_PROJECT")
            shutil.copytree(ROOT / "_PROJECT" / "scaner-vs-offline", temp / "_PROJECT" / "scaner-vs-offline")
            stray = temp / "scaner-vs" / "materials" / "scanner" / ".release-regression.md"
            self.assertFalse(stray.exists(), f"test collision: {stray}")
            stray.write_text("# This file must never be published implicitly.\n", encoding="utf-8")
            try:
                result = subprocess.run(
                    [
                        "powershell",
                        "-NoProfile",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-File",
                        str(temp / "_PROJECT" / "build-scaner-vs-archives.ps1"),
                        "-Root",
                        str(temp),
                    ],
                    cwd=temp,
                    encoding="utf-8",
                    errors="replace",
                    capture_output=True,
                    timeout=60,
                    check=False,
                )
            finally:
                stray.unlink(missing_ok=True)

        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("Unexpected scanner archive source file", result.stdout + result.stderr)

    def test_wsl_network_cleanup_uses_per_run_names(self) -> None:
        text = (ROOT / "scaner-vs" / "materials" / "scanner" / "03-wsl-individual.md").read_text(encoding="utf-8")
        for marker in (
            "$LabId",
            "$RuleName",
            "-Name $RuleName",
            "отказаться от создания",
            "function Remove-ScannerVsLabRule",
            "$PortProxyCreated",
            "$FirewallCreated",
            "catch",
            "$LASTEXITCODE",
            "$proxyDeleteExitCode -ne 0",
            "-ErrorAction SilentlyContinue",
            "Cleanup неполон",
            "$OwnershipToken",
            "$OwnershipDescription",
            "-Description $OwnershipDescription",
            "-LocalAddress $HostAddress",
            "[System.Net.IPAddress]::TryParse",
            "Get-NetFirewallAddressFilter",
            "маркер владения",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, text)
        self.assertNotIn('-DisplayName "Allow Scanner UI"', text)
        self.assertNotIn("utf8NoBOM", text, "Windows PowerShell 5.1 does not support this encoding name")
        powershell_blocks = "\n".join(re.findall(r"```powershell\n(.*?)\n```", text, flags=re.DOTALL))
        self.assertNotIn("portproxy reset", powershell_blocks)

        creation_block = re.search(
            r"```powershell\n(?P<body>\$LabId.*?\n)```",
            text,
            flags=re.DOTALL,
        )
        self.assertIsNotNone(creation_block)
        rollback = creation_block.group("body")
        for marker in (
            "$rollbackRuleStillExists",
            "$rollbackProxyStillExists",
            "if ($rollbackRuleStillExists -or $rollbackProxyStillExists)",
            "сохранён для ручного восстановления",
        ):
            with self.subTest(rollback_marker=marker):
                self.assertIn(marker, rollback)
        self.assertLess(
            rollback.index("$rollbackProxyStillExists"),
            rollback.rindex("Remove-Item -LiteralPath $StatePath"),
        )

        cleanup = re.search(
            r"function Remove-ScannerVsLabRule \{(?P<body>.*?)\n\}",
            text,
            flags=re.DOTALL,
        )
        self.assertIsNotNone(cleanup)
        cleanup_body = cleanup.group("body")
        self.assertIn("[regex]::Escape([string]$State.WslAddress)", cleanup_body)
        self.assertIn("$createdProxy -and -not $createdRule", cleanup_body)
        self.assertLess(cleanup_body.index("маркер владения"), cleanup_body.index("portproxy delete"))
        self.assertLess(cleanup_body.index("Get-NetFirewallAddressFilter"), cleanup_body.index("portproxy delete"))
        self.assertLess(cleanup_body.index("portproxy delete"), cleanup_body.index("Remove-NetFirewallRule"))

    def test_wsl_network_setup_rejects_existing_https_listener_before_mutation(self) -> None:
        text = (ROOT / "scaner-vs" / "materials" / "scanner" / "03-wsl-individual.md").read_text(
            encoding="utf-8"
        )
        creation_block = re.search(
            r"```powershell\n(?P<body>\$LabId.*?\n)```",
            text,
            flags=re.DOTALL,
        )
        self.assertIsNotNone(creation_block)
        body = creation_block.group("body")
        for marker in (
            "Get-NetTCPConnection -State Listen -ErrorAction Stop",
            "@($HostAddress, '0.0.0.0', '::',",
            "занят существующим TCP listener",
            "$labPrefixLength -lt 24",
            "лабораторной IPv4-подсетью /24-/32",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, body)
        self.assertLess(body.index("Get-NetTCPConnection"), body.index("portproxy add"))
        self.assertLess(body.index("$labPrefixLength -lt 24"), body.index("New-NetFirewallRule"))

    def test_wsl_network_setup_persists_atomic_pending_state_before_mutation(self) -> None:
        text = (ROOT / "scaner-vs" / "materials" / "scanner" / "03-wsl-individual.md").read_text(
            encoding="utf-8"
        )
        creation_block = re.search(
            r"```powershell\n(?P<body>\$LabId.*?\n)```",
            text,
            flags=re.DOTALL,
        )
        self.assertIsNotNone(creation_block)
        body = creation_block.group("body")
        for marker in (
            "function Write-ScannerVsLabState",
            "[System.IO.File]::Move",
            "[System.IO.File]::Replace",
            "if (Test-Path -LiteralPath $StatePath)",
            "Коллизия state file",
            "Write-ScannerVsLabState -State $State -Create",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, body)

        initial_state = body.index("Write-ScannerVsLabState -State $State -Create")
        proxy_add = body.index("portproxy add")
        proxy_flag = body.index("$State.PortProxyCreated = $true")
        firewall_add = body.index("New-NetFirewallRule")
        firewall_flag = body.index("$State.FirewallCreated = $true")
        state_updates = [
            match.start()
            for match in re.finditer(r"Write-ScannerVsLabState -State \$State(?! -Create)", body)
        ]
        self.assertGreaterEqual(len(state_updates), 2)
        self.assertLess(initial_state, proxy_add)
        self.assertLess(proxy_add, proxy_flag)
        self.assertLess(proxy_flag, state_updates[0])
        self.assertLess(state_updates[0], firewall_add)
        self.assertLess(firewall_add, firewall_flag)
        self.assertLess(firewall_flag, state_updates[1])

    def test_live_usb_write_is_instructor_only_and_disk_identity_guarded(self) -> None:
        text = (ROOT / "scaner-vs" / "materials" / "scanner" / "05-live-usb.md").read_text(encoding="utf-8")
        for marker in ("только преподаватель", "Get-Disk", "SerialNumber", "IsBoot", "IsSystem"):
            with self.subTest(marker=marker):
                self.assertIn(marker, text)
        self.assertNotIn("через `dd`", text)


class PpkLeastPrivilegeTests(unittest.TestCase):
    def test_example_does_not_grant_dac_bypass(self) -> None:
        text = (ROOT / "ppk" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("cap_dac_read_search", text.lower())
        for marker in ("CAP_NET_BIND_SERVICE", "выделенной учётной записи", "не выполняйте дословно"):
            with self.subTest(marker=marker):
                self.assertIn(marker, text)

    def test_cyclonedx_release_and_vendor_metric_are_time_scoped(self) -> None:
        text = (ROOT / "ppk" / "index.html").read_text(encoding="utf-8")
        self.assertIn('datetime="2025-10-21"', text)
        self.assertIn("21 октября 2025", text)
        self.assertNotIn("марте 2026", text)
        self.assertNotIn("релиз марта 2026", text)
        self.assertNotIn("<h3>85% уязвимостей — в транзитивных зависимостях</h3>", text)
        for marker in ("показатель CodeScoring", "не является универсальной оценкой", "методики подсчёта"):
            with self.subTest(marker=marker):
                self.assertIn(marker, text)


class PentestProgramBoundaryTests(unittest.TestCase):
    def test_public_dvwa_quick_start_uses_only_canonical_bounded_wrappers(self) -> None:
        html = (ROOT / "pentest" / "practice.html").read_text(encoding="utf-8")
        for marker in (
            "dvwa-preflight.ps1",
            "dvwa-start.ps1",
            "dvwa-stop.ps1",
            "lab/dvwa-compose.yml",
            "трёхсервис",
            "digest",
            "CLEANUP OK",
            "STOP:",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, html)
        for forbidden in (
            "vulnerables/web-dvwa",
            ":latest",
            "docker pull ",
            "docker run ",
            "--restart unless-stopped",
            "одноразовом Docker-контейнере",
            "кража <code>document.cookie</code>",
        ):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, html)
        self.assertLess(html.index("dvwa-preflight.ps1"), html.index("dvwa-start.ps1"))
        self.assertLess(html.index("dvwa-start.ps1"), html.index("dvwa-stop.ps1"))
        self.assertIn("Reflected XSS: синтетический alert-маркер без доступа к cookies/storage", html)

    def test_masscan_example_requires_signed_roe_and_exact_allowlist(self) -> None:
        html = (ROOT / "pentest" / "index.html").read_text(encoding="utf-8")
        section = html[html.index('data-screen-label="42 Этапы 3-4') : html.index('data-screen-label="43 Этапы 5-6')]
        for marker in (
            "SIGNED_ROE",
            "AUTHORIZED_CIDR",
            "AUTHORIZED_PORTS",
            "roe-allowlist.txt",
            "grep -Fx",
            "STOP:",
            "--rate 100",
            'masscan</span> --rate 100 -p"$AUTHORIZED_PORTS" "$AUTHORIZED_CIDR"',
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, section)
        for forbidden in ("0.0.0.0/0", "--rate 5000", "-p1-65535"):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, html)
        self.assertLess(section.index("grep -Fx"), section.index('<span class="kw">masscan</span>'))

    def test_nmap_example_uses_the_same_validated_bounded_allowlist(self) -> None:
        html = (ROOT / "pentest" / "index.html").read_text(encoding="utf-8")
        section = html[html.index('data-screen-label="42 Этапы 3-4') : html.index('data-screen-label="43 Этапы 5-6')]
        for marker in (
            "SIGNED_ROE",
            "AUTHORIZED_CIDR",
            "AUTHORIZED_PORTS",
            "grep -Fx",
            "STOP:",
            "--version-light",
            "--max-rate 100",
            'nmap</span> -sS -sV --version-light -T3 --max-rate 100 -p"$AUTHORIZED_PORTS" "$AUTHORIZED_CIDR"',
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, section)
        for forbidden in ("10.0.0.0/16", "203.0.113.0/24", "-p-", "-T4", "-sC"):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, section)
        self.assertLess(section.index("grep -Fx"), section.index("nmap</span>"))

    def test_metasploitable_import_requires_trusted_source_and_sha256(self) -> None:
        html = (ROOT / "pentest" / "index.html").read_text(encoding="utf-8")
        section = html[html.index('data-screen-label="76 Metasploitable 2"') : html.index('data-screen-label="77 Сценарий практики"')]
        for marker in (
            "https://docs.rapid7.com/metasploit/metasploitable-2/",
            "https://sourceforge.net/projects/metasploitable/",
            "$MetasploitableZip",
            "$ExpectedMetasploitableSha256",
            "Get-FileHash",
            "STOP:",
            "Expand-Archive",
            "Host-only",
            "аутентифицированному независимому каналу",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, section)
        self.assertLess(section.index("Get-FileHash"), section.index("Expand-Archive"))
        self.assertLess(section.index("STOP:"), section.index("Expand-Archive"))
        self.assertNotIn("unzip</span> metasploitable", section)

    def test_teaching_ci_images_are_pinned_to_reviewed_digest(self) -> None:
        expected = "python:3.12@sha256:3b524c305ebbec824b8b8f65b72d0f82527eae50c32998160f0a9fca5337f594"
        for folder in ("27-07-2026", "29-07-2026"):
            path = ROOT / folder / "code" / ".gitlab-ci.yml"
            text = path.read_text(encoding="utf-8")
            with self.subTest(path=path):
                self.assertIn(f"image: {expected}", text)
                self.assertNotRegex(text, r"(?m)^\s*image:\s*python:3\.12\s*$")

    def test_hands_on_claims_are_conditioned_on_roe_and_runbook(self) -> None:
        text = (ROOT / "new-courses" / "pentest-02.html").read_text(encoding="utf-8")
        for marker in (
            "справочная программа (reference-only)",
            "Rules of Engagement (RoE)",
            "runbook",
            "STOP-критерии",
            "письменного разрешения",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, text)

        for marker in (
            "справочная программа (reference-only)",
            "RoE-check перед каждым модулем",
            "не наследуется как общее разрешение",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, text)


class AppsecOwaspMappingTests(unittest.TestCase):
    def test_practicum_does_not_claim_unimplemented_a10_2025_lab(self) -> None:
        paths = (
            APPSEC / "index.html",
            APPSEC / "practice.html",
            APPSEC / "day-02.html",
            APPSEC / "materials" / "практикум-день-2-набор-заданий.md",
            APPSEC / "downloads" / "day-02" / "transcripts" / "Протокол-дня-02-редактированный.md",
        )
        forbidden = (
            "весь OWASP Top 10",
            "всему OWASP Top 10",
            "A01→A10",
            "ЛР_1–ЛР_10 идут по порядку OWASP Top 10:2025",
        )
        for path in paths:
            text = path.read_text(encoding="utf-8")
            for marker in forbidden:
                with self.subTest(path=path.name, marker=marker):
                    self.assertNotIn(marker, text)

        for path in (APPSEC / "practice.html", APPSEC / "day-02.html", paths[3]):
            text = path.read_text(encoding="utf-8")
            for marker in ("A01–A09:2025", "A10:2021"):
                with self.subTest(path=path.name, marker=marker):
                    self.assertIn(marker, text)


class UniversalLecturePresentationTests(unittest.TestCase):
    def _run_minimal_release(
        self,
        relative_path: str,
        *,
        symlink_target: Path | None = None,
        initialize_git: bool = False,
    ) -> subprocess.CompletedProcess[str]:
        with tempfile.TemporaryDirectory(prefix="release-boundary-") as temp_name:
            temp = Path(temp_name)
            root = temp / "site"
            project = root / "_PROJECT"
            lecture = root / "lecture"
            project.mkdir(parents=True)
            lecture.mkdir()
            install_release_builder(project)
            (project / "build-astra-hardening-labs.ps1").write_text(
                "param([switch]$Check)\nWrite-Output 'ASTRA FIXTURE OK'\nreturn\n", encoding="utf-8"
            )
            registry = {
                "updated": "2026-08-15",
                "lectures": [
                    {
                        "folder": "lecture",
                        "domain": "lecture",
                        "url": "https://lecture.example.test/",
                        "title": "Boundary fixture",
                    }
                ],
            }
            (project / "lectures.json").write_text(
                json.dumps(registry, ensure_ascii=False), encoding="utf-8"
            )
            (root / "index.html").write_text("<!doctype html><title>root</title>\n", encoding="utf-8")
            (lecture / "index.html").write_text("<!doctype html><title>lecture</title>\n", encoding="utf-8")
            if initialize_git:
                subprocess.run(["git", "init", "--quiet", str(root)], check=True, capture_output=True)
                subprocess.run(["git", "-C", str(root), "add", "."], check=True, capture_output=True)
            candidate = lecture / Path(relative_path)
            candidate.parent.mkdir(parents=True, exist_ok=True)
            if symlink_target is None:
                candidate.write_text("runtime secret\n", encoding="utf-8")
            else:
                try:
                    os.symlink(symlink_target, candidate)
                except OSError as error:
                    self.skipTest(f"file symlinks are unavailable: {error}")

            return subprocess.run(
                [
                    "pwsh",
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(project / "build-release.ps1"),
                    "-Root",
                    str(root),
                    "-ReleaseDate",
                    "2026-08-15",
                    "-FailOnIssues",
                ],
                cwd=root,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )

    def test_release_builder_rejects_reparse_source(self) -> None:
        with tempfile.TemporaryDirectory(prefix="release-external-") as external_name:
            secret = Path(external_name) / "outside-secret.txt"
            secret.write_text("must not ship\n", encoding="utf-8")
            result = self._run_minimal_release("assets/outside-secret.txt", symlink_target=secret)
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("reparse point", (result.stdout + result.stderr).lower())

    def test_release_builder_rejects_high_risk_runtime_artifact(self) -> None:
        result = self._run_minimal_release("code/components.db")
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("high-risk release source file", (result.stdout + result.stderr).lower())

    def test_release_builder_rejects_untracked_broad_selector_artifact(self) -> None:
        result = self._run_minimal_release("private-note.txt", initialize_git=True)
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("untracked repository artifact", (result.stdout + result.stderr).lower())

    def test_release_builder_rejects_untracked_source_even_at_a_formerly_reviewed_path(self) -> None:
        with tempfile.TemporaryDirectory(prefix="release-untracked-hash-") as temp_name:
            root = Path(temp_name) / "site"
            project = root / "_PROJECT"
            lecture = root / "lecture"
            project.mkdir(parents=True)
            lecture.mkdir()
            install_release_builder(project)
            (project / "build-astra-hardening-labs.ps1").write_text(
                "param([switch]$Check)\nWrite-Output 'ASTRA FIXTURE OK'\nreturn\n", encoding="utf-8"
            )
            (project / "lectures.json").write_text(
                json.dumps(
                    {
                        "updated": "2026-08-15",
                        "lectures": [
                            {
                                "folder": "lecture",
                                "domain": "lecture",
                                "url": "https://lecture.example.test/",
                                "title": "Hash fixture",
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            (root / "index.html").write_text("<!doctype html><title>root</title>\n", encoding="utf-8")
            (lecture / "index.html").write_text("<!doctype html><title>lecture</title>\n", encoding="utf-8")
            subprocess.run(["git", "init", "--quiet", str(root)], check=True, capture_output=True)
            subprocess.run(["git", "-C", str(root), "add", "."], check=True, capture_output=True)
            (root / "course-map.html").write_text("UNREVIEWED REPLACEMENT\n", encoding="utf-8")
            result = subprocess.run(
                ["pwsh", "-NoProfile", "-File", str(project / "build-release.ps1"), "-Root", str(root)],
                cwd=root,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("untracked repository artifact", (result.stdout + result.stderr).lower())

    def test_release_policy_has_no_persistent_untracked_allowlist(self) -> None:
        script = (ROOT / "_PROJECT" / "build-release.ps1").read_text(encoding="utf-8")
        self.assertNotIn("ApprovedUntrackedReleaseArtifacts", script)

    def test_release_builder_refreshes_git_gate_after_course_builders(self) -> None:
        with tempfile.TemporaryDirectory(prefix="release-builder-toctou-") as temp_name:
            root = Path(temp_name) / "site"
            project = root / "_PROJECT"
            lecture = root / "lecture"
            build_dir = lecture / "_build"
            project.mkdir(parents=True)
            build_dir.mkdir(parents=True)
            install_release_builder(project)
            (project / "build-astra-hardening-labs.ps1").write_text(
                "param([switch]$Check)\nWrite-Output 'ASTRA FIXTURE OK'\nreturn\n", encoding="utf-8"
            )
            (build_dir / "build-materials-zip.ps1").write_text(
                "[System.IO.File]::WriteAllText((Join-Path $PSScriptRoot '..\\undeclared.html'), 'BUILDER LEAK')\n",
                encoding="utf-8",
            )
            (project / "lectures.json").write_text(
                json.dumps(
                    {
                        "updated": "2026-08-15",
                        "lectures": [
                            {
                                "folder": "lecture",
                                "domain": "lecture",
                                "url": "https://lecture.example.test/",
                                "title": "Builder TOCTOU fixture",
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            (root / "index.html").write_text("<!doctype html><title>root</title>\n", encoding="utf-8")
            (lecture / "index.html").write_text("<!doctype html><title>lecture</title>\n", encoding="utf-8")
            subprocess.run(["git", "init", "--quiet", str(root)], check=True, capture_output=True)
            subprocess.run(["git", "-C", str(root), "add", "."], check=True, capture_output=True)
            result = subprocess.run(
                ["pwsh", "-NoProfile", "-File", str(project / "build-release.ps1"), "-Root", str(root)],
                cwd=root,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )
        self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
        self.assertIn("untracked repository artifact", (result.stdout + result.stderr).lower())

    def test_post_build_gate_rejects_quarantine_and_runtime_artifacts(self) -> None:
        with tempfile.TemporaryDirectory(prefix="release-post-build-gate-") as temp_name:
            temp = Path(temp_name)
            archive_path = temp / "malicious-release.zip"
            with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                archive.writestr("index.html", "<!doctype html><title>fixture</title>\n")
                archive.writestr("downloads/day-01/lab-results/private.md", "private\n")
                archive.writestr("code/components.db", b"SQLite format 3\x00")
                archive.writestr("index.html.orig", "backup\n")
            release_index = temp / "release-index.json"
            release_index.write_text(
                json.dumps(
                    [
                        {
                            "domain": "fixture.pikov.expert",
                            "archivePath": str(archive_path),
                        }
                    ]
                ),
                encoding="utf-8",
            )
            result = subprocess.run(
                [
                    "pwsh",
                    "-NoProfile",
                    "-File",
                    str(ROOT / "_PROJECT" / "test-public-release-independence.ps1"),
                    "-Root",
                    str(ROOT),
                    "-ReleaseIndex",
                    str(release_index),
                ],
                cwd=ROOT,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )
        output = (result.stdout + result.stderr).lower()
        self.assertNotEqual(0, result.returncode, output)
        for marker in ("downloads/day-01/lab-results", "components.db", "index.html.orig"):
            with self.subTest(marker=marker):
                self.assertIn(marker, output)

    def test_post_build_gate_preserves_outer_policy_context_for_nested_archives(self) -> None:
        with tempfile.TemporaryDirectory(prefix="release-nested-policy-") as temp_name:
            temp = Path(temp_name)
            deep_buffer = io.BytesIO()
            with zipfile.ZipFile(deep_buffer, "w", compression=zipfile.ZIP_DEFLATED) as deep:
                deep.writestr("participant-materials/deep-secret.md", "deep secret\n")
            nested_buffer = io.BytesIO()
            with zipfile.ZipFile(nested_buffer, "w", compression=zipfile.ZIP_DEFLATED) as nested:
                nested.writestr("lab-results/student-report.md", "report\n")
                nested.writestr("program-and-environment/prepare.sh", "#!/bin/sh\n")
                nested.writestr("nested.zip", deep_buffer.getvalue())
            transcript_buffer = io.BytesIO()
            with zipfile.ZipFile(
                transcript_buffer, "w", compression=zipfile.ZIP_DEFLATED
            ) as transcript:
                transcript.writestr("participant-materials/transcript-secret.md", "secret\n")
            archive_path = temp / "malicious-release.zip"
            with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                archive.writestr("index.html", "<!doctype html><title>fixture</title>\n")
                archive.writestr(
                    "downloads/day-01-canonical-safe-package.zip",
                    nested_buffer.getvalue(),
                )
                archive.writestr(
                    "downloads/day-01-edited-transcript-and-summaries.zip",
                    transcript_buffer.getvalue(),
                )
            release_index = temp / "release-index.json"
            release_index.write_text(
                json.dumps(
                    [
                        {
                            "domain": "fixture.pikov.expert",
                            "archivePath": str(archive_path),
                        }
                    ]
                ),
                encoding="utf-8",
            )
            result = subprocess.run(
                [
                    "pwsh",
                    "-NoProfile",
                    "-File",
                    str(ROOT / "_PROJECT" / "test-public-release-independence.ps1"),
                    "-Root",
                    str(ROOT),
                    "-ReleaseIndex",
                    str(release_index),
                ],
                cwd=ROOT,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )
        output = (result.stdout + result.stderr).lower()
        self.assertNotEqual(0, result.returncode, output)
        for marker in (
            "participant-materials/deep-secret.md",
            "participant-materials/transcript-secret.md",
            "lab-results/student-report.md",
            "program-and-environment/prepare.sh",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, output)

    def test_registry_folder_cannot_escape_repository_for_build_or_control_generation(self) -> None:
        with tempfile.TemporaryDirectory(prefix="registry-folder-boundary-") as temp_name:
            temp = Path(temp_name)
            root = temp / "site"
            project = root / "_PROJECT"
            outside = temp / "outside"
            project.mkdir(parents=True)
            outside.mkdir()
            (root / "index.html").write_text("<!doctype html><title>root</title>\n", encoding="utf-8")
            (outside / "index.html").write_text("<!doctype html><title>outside</title>\n", encoding="utf-8")
            install_release_builder(project)
            shutil.copy2(
                ROOT / "_PROJECT" / "update-site-control-files.ps1",
                project / "update-site-control-files.ps1",
            )
            (project / "build-astra-hardening-labs.ps1").write_text(
                "param([switch]$Check)\nWrite-Output 'ASTRA FIXTURE OK'\nreturn\n", encoding="utf-8"
            )
            registry = {
                "updated": "2026-08-15",
                "summary": {"cards": 1, "thirdLevelDomains": 1, "readyLocal": 1, "publishedSnapshot": 0},
                "lectures": [
                    {
                        "position": 1,
                        "folder": "..\\outside",
                        "domain": "outside",
                        "url": "https://outside.example.test/",
                        "title": "Traversal fixture",
                        "status": "ready-local",
                    }
                ],
            }
            (project / "lectures.json").write_text(
                json.dumps(registry, ensure_ascii=False), encoding="utf-8"
            )

            for script_name in ("build-release.ps1", "update-site-control-files.ps1"):
                with self.subTest(script=script_name):
                    result = subprocess.run(
                        [
                            "pwsh",
                            "-NoProfile",
                            "-File",
                            str(project / script_name),
                            "-Root",
                            str(root),
                        ],
                        cwd=root,
                        encoding="utf-8",
                        errors="replace",
                        capture_output=True,
                        timeout=60,
                        check=False,
                    )
                    self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
                    self.assertIn("unsafe lecture folder", (result.stdout + result.stderr).lower())
            self.assertFalse((outside / ".htaccess").exists())
            self.assertFalse((outside / "robots.txt").exists())
            self.assertFalse((outside / "sitemap.xml").exists())

    def test_registry_domain_cannot_escape_release_directory(self) -> None:
        with tempfile.TemporaryDirectory(prefix="registry-domain-boundary-") as temp_name:
            temp = Path(temp_name)
            root = temp / "site"
            project = root / "_PROJECT"
            lecture = root / "lecture"
            project.mkdir(parents=True)
            lecture.mkdir()
            install_release_builder(project)
            (project / "build-astra-hardening-labs.ps1").write_text(
                "param([switch]$Check)\nWrite-Output 'ASTRA FIXTURE OK'\nreturn\n", encoding="utf-8"
            )
            (root / "index.html").write_text("<!doctype html><title>root</title>\n", encoding="utf-8")
            (lecture / "index.html").write_text("<!doctype html><title>lecture</title>\n", encoding="utf-8")
            registry = {
                "updated": "2026-08-15",
                "lectures": [
                    {
                        "folder": "lecture",
                        "domain": "..\\..\\outside",
                        "url": "https://outside.example.test/",
                        "title": "Domain traversal fixture",
                    }
                ],
            }
            (project / "lectures.json").write_text(json.dumps(registry), encoding="utf-8")
            result = subprocess.run(
                [
                    "pwsh",
                    "-NoProfile",
                    "-File",
                    str(project / "build-release.ps1"),
                    "-Root",
                    str(root),
                    "-ReleaseDate",
                    "2026-08-15",
                ],
                cwd=root,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )
            self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
            self.assertIn("unsafe lecture domain", (result.stdout + result.stderr).lower())
            self.assertFalse(any(temp.glob("outside*.zip")))

    def test_registry_folder_cannot_select_internal_service_directory(self) -> None:
        with tempfile.TemporaryDirectory(prefix="registry-internal-folder-") as temp_name:
            root = Path(temp_name) / "site"
            project = root / "_PROJECT"
            project.mkdir(parents=True)
            install_release_builder(project)
            shutil.copy2(
                ROOT / "_PROJECT" / "update-site-control-files.ps1",
                project / "update-site-control-files.ps1",
            )
            (project / "build-astra-hardening-labs.ps1").write_text(
                "param([switch]$Check)\nWrite-Output 'ASTRA FIXTURE OK'\nreturn\n", encoding="utf-8"
            )
            (root / "index.html").write_text("<!doctype html><title>root</title>\n", encoding="utf-8")
            (project / "lectures.json").write_text(
                json.dumps(
                    {
                        "updated": "2026-08-15",
                        "lectures": [
                            {
                                "position": 1,
                                "folder": "_PROJECT",
                                "domain": "internal",
                                "url": "https://internal.example.test/",
                                "title": "Internal folder fixture",
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            for script_name in ("build-release.ps1", "update-site-control-files.ps1"):
                with self.subTest(script=script_name):
                    result = subprocess.run(
                        ["pwsh", "-NoProfile", "-File", str(project / script_name), "-Root", str(root)],
                        cwd=root,
                        encoding="utf-8",
                        errors="replace",
                        capture_output=True,
                        timeout=60,
                        check=False,
                    )
                    self.assertNotEqual(0, result.returncode, result.stdout + result.stderr)
                    self.assertIn("unsafe lecture folder", (result.stdout + result.stderr).lower())

    def test_sql_course_bundle_is_rebuilt_from_a_clean_checkout_shape(self) -> None:
        source = ROOT / "29-07-2026"
        wrapper_source = (source / "_build" / "build-materials-zip.ps1").read_text(encoding="utf-8")
        self.assertNotIn("exit $LASTEXITCODE", wrapper_source)
        with tempfile.TemporaryDirectory(prefix="sql-clean-bundle-") as temp_name:
            course = Path(temp_name) / "29-07-2026"
            shutil.copytree(
                source,
                course,
                ignore=shutil.ignore_patterns(
                    "materials.zip",
                    "release",
                    "__pycache__",
                    ".pytest_cache",
                    ".ruff_cache",
                    "components.db",
                ),
            )
            root = Path(temp_name)
            project = root / "_PROJECT"
            project.mkdir()
            shutil.copy2(ROOT / "_PROJECT" / "builder_check.py", project / "builder_check.py")
            result = subprocess.run(
                [
                    "powershell",
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(course / "_build" / "build-materials-zip.ps1"),
                    "-Python",
                    sys.executable,
                ],
                cwd=course,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=60,
                check=False,
            )
            self.assertEqual(0, result.returncode, result.stdout + result.stderr)
            bundle = course / "materials.zip"
            self.assertTrue(bundle.is_file(), "clean-checkout builder did not create materials.zip")
            with zipfile.ZipFile(bundle) as archive:
                entries = set(archive.namelist())
            self.assertIn("code/step3_student_solution.py", entries)
            self.assertFalse(any(Path(name).suffix.lower() in {".db", ".sqlite", ".sqlite3"} for name in entries))

            install_release_builder(project)
            (project / "build-astra-hardening-labs.ps1").write_text(
                "param([switch]$Check)\nWrite-Output 'ASTRA FIXTURE OK'\nreturn\n", encoding="utf-8"
            )
            (project / "lectures.json").write_text(
                json.dumps(
                    {
                        "updated": "2026-08-15",
                        "lectures": [
                            {
                                "folder": "29-07-2026",
                                "domain": "29-07-2026",
                                "url": "https://29-07-2026.example.test/",
                                "title": "SQL fixture",
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            (root / "index.html").write_text("<!doctype html><title>root</title>\n", encoding="utf-8")
            full_result = subprocess.run(
                [
                    "pwsh",
                    "-NoProfile",
                    "-File",
                    str(project / "build-release.ps1"),
                    "-Root",
                    str(root),
                    "-ReleaseDate",
                    "2026-08-15",
                ],
                cwd=root,
                encoding="utf-8",
                errors="replace",
                capture_output=True,
                timeout=120,
                check=False,
            )
            self.assertEqual(0, full_result.returncode, full_result.stdout + full_result.stderr)
            self.assertIn("RELEASE BUILD OK", full_result.stdout)
            self.assertTrue((project / "RELEASE_INDEX_2026-08-15.json").is_file())
            release_archives = tuple((course / "release").glob("*.zip"))
            self.assertEqual(1, len(release_archives))
            with zipfile.ZipFile(release_archives[0]) as release_archive:
                self.assertIn("materials.zip", release_archive.namelist())

    def test_release_policy_has_no_retired_pdf_exception(self) -> None:
        policy = (ROOT / ".gitignore").read_text(encoding="utf-8")
        self.assertNotIn("PublishPdfFolders", policy)
        self.assertNotIn("Currently approved: 27-07-2026", policy)

    def test_appsec_canonical_packages_are_built_before_security_regressions_in_ci(self) -> None:
        workflow = (ROOT / ".github" / "workflows" / "site-checks.yml").read_text(encoding="utf-8")
        builder = "appsec-lections\\_build\\build-materials-zip.ps1"
        regression = "appsec-lections\\_build\\security_regression_tests.py"
        self.assertIn(builder, workflow)
        self.assertLess(workflow.index(builder), workflow.index(regression))

    def test_root_inventory_date_matches_the_lecture_registry(self) -> None:
        registry = json.loads((ROOT / "_PROJECT" / "lectures.json").read_text(encoding="utf-8"))
        updated = date.fromisoformat(registry["updated"])
        months = (
            "",
            "января",
            "февраля",
            "марта",
            "апреля",
            "мая",
            "июня",
            "июля",
            "августа",
            "сентября",
            "октября",
            "ноября",
            "декабря",
        )
        expected = f"{updated.day} {months[updated.month]} {updated.year} года"
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn(expected, readme)

        lectures = registry["lectures"]
        actual_ready = sum(item["status"] == "ready-local" for item in lectures)
        actual_snapshot = sum(item["status"] == "published-snapshot" for item in lectures)
        summary = registry["summary"]
        self.assertEqual(actual_ready, summary["readyLocal"])
        self.assertEqual(actual_snapshot, summary["publishedSnapshot"])
        self.assertIn(f"| `ready-local` | {actual_ready} |", readme)
        self.assertIn(f"| `published-snapshot` | {actual_snapshot} |", readme)

        sitemap = ET.parse(ROOT / "sitemap.xml").getroot()
        sitemap_count = len(sitemap.findall("{http://www.sitemaps.org/schemas/sitemap/0.9}url"))
        self.assertIn(
            f"| Уникальных URL в `sitemap.xml` вместе с корнем | {sitemap_count} |",
            readme,
        )

    def test_sql_course_visible_titles_are_not_tied_to_calendar_date(self) -> None:
        paths = (
            ROOT / "29-07-2026" / "index.html",
            ROOT / "29-07-2026" / "materials" / "ЧИТАТЬ-ПЕРВЫМ.md",
            ROOT / "29-07-2026" / "materials" / "ЧИТАТЬ-ПЕРВЫМ-Mac.md",
            ROOT / "29-07-2026" / "materials" / "konspekt.md",
            ROOT / "29-07-2026" / "materials" / "praktikum.md",
        )
        for path in paths:
            with self.subTest(path=path.name):
                self.assertNotIn("29 июля 2026", path.read_text(encoding="utf-8"))

    def test_sql_course_test_count_and_solution_module_are_consistent(self) -> None:
        course = ROOT / "29-07-2026"
        test_source = (course / "code" / "test_student.py").read_text(encoding="utf-8")
        canonical_count = len(re.findall(r"^    def test_", test_source, flags=re.MULTILINE))
        self.assertEqual(15, canonical_count)
        self.assertIn("REGISTRY_MODULE=step3_student_solution", test_source)
        self.assertNotIn("REGISTRY_MODULE=step3_fixed", test_source)

        checked_paths = (
            course / "index.html",
            course / "materials" / "praktikum.md",
            course / "materials" / "ЧИТАТЬ-ПЕРВЫМ.md",
            course / "materials" / "ЧИТАТЬ-ПЕРВЫМ-Mac.md",
            course / "code" / "spravka.md",
            course / "code" / "step3_student_solution.py",
            *(course / "_teacher").glob("*.md"),
        )
        # Earlier test counts (13, then 14 before the autocommit test) must not survive in the texts.
        stale_count = re.compile(
            r"(?:(?:13|14)/(?:13|14)|Ran 1[34] tests|1[34] тестов|errors=1[34](?!\d)|открытым 1[34]|1[34] (?:проверок|ошибок))"
        )
        for path in checked_paths:
            with self.subTest(path=path.name):
                self.assertIsNone(stale_count.search(path.read_text(encoding="utf-8")))

    def test_sql_course_solution_is_explicitly_release_after_attempt(self) -> None:
        course = ROOT / "29-07-2026"
        builder = (course / "_build" / "build-materials-zip.py").read_text(encoding="utf-8")
        self.assertIn('("code/step3_student_solution.py", "code/step3_student_solution.py")', builder)
        paths = (
            course / "materials" / "ЧИТАТЬ-ПЕРВЫМ.md",
            course / "materials" / "ЧИТАТЬ-ПЕРВЫМ-Mac.md",
            course / "materials" / "praktikum.md",
            course / "code" / "spravka.md",
            course / "code" / "test_student.py",
        )
        for path in paths:
            text = path.read_text(encoding="utf-8")
            with self.subTest(path=path.name):
                self.assertIn("после выполнения заданий", text)
                self.assertIn("step3_student_solution", text)

    def test_appsec_public_course_intros_are_not_tied_to_event_date(self) -> None:
        paths = tuple(
            ROOT / "appsec-lections" / name
            for name in (
                "index.html",
                "day-01.html",
                "day-02.html",
                "practice.html",
                "slides-day-01.html",
                "for-teachers.html",
                "glossary.html",
            )
        )
        event_dates = ("11–12 августа 2026", "11.08.2026", "12 августа 2026")
        for path in paths:
            text = path.read_text(encoding="utf-8")
            for event_date in event_dates:
                with self.subTest(path=path.name, event_date=event_date):
                    self.assertNotIn(event_date, text)

        provenance = (ROOT / "appsec-lections" / "rights.html").read_text(encoding="utf-8")
        self.assertIn("11–12 августа 2026", provenance)

    def test_appsec_day_two_public_manifest_is_date_neutral(self) -> None:
        manifest_path = APPSEC / "downloads" / "day-02-manifest.json"
        manifest_text = manifest_path.read_text(encoding="utf-8")
        for event_date in ("2026-08-12", "12.08.2026", "12 августа 2026"):
            with self.subTest(event_date=event_date):
                self.assertNotIn(event_date, manifest_text)

    def test_day_one_checksum_entries_are_physical_lines(self) -> None:
        checksum_path = APPSEC / "downloads" / "day-01-SHA256SUMS.md"
        lines = checksum_path.read_text(encoding="utf-8").splitlines()
        entry_pattern = re.compile(r"^[0-9A-F]{64}  \S+\.zip  \d+ bytes$")
        entries = [line for line in lines if entry_pattern.fullmatch(line)]
        self.assertEqual(2, len(entries), "each archive checksum must occupy its own physical line")
        self.assertIn("```text", lines)
        self.assertIn("```", lines)

    def test_tz_readme_does_not_require_removed_mascom_logos(self) -> None:
        readme = (ROOT / "tz" / "README.md").read_text(encoding="utf-8")
        self.assertNotRegex(readme, r"logo-mascom\.(?:png|svg)")

    def test_komrad_lecture_pages_have_no_event_date(self) -> None:
        paths = (
            ROOT / "komrad" / "index.html",
            ROOT / "komrad" / "docs" / "01-komrad-handout.md",
            ROOT / "komrad" / "docs" / "02-virtualbox-komrad-stand.md",
            ROOT / "komrad" / "docs" / "03-practice-variants.md",
            ROOT / "komrad" / "docs" / "04-practice-report-template.md",
            ROOT / "komrad" / "docs" / "05-student-faq.md",
        )
        event_date = re.compile(r"(?:\b\d{1,2}[./-]\d{1,2}[./-]2026\b|\b\d{1,2}\s+[а-яё]+\s+2026\s+года\b)", re.I)
        for path in paths:
            with self.subTest(path=path.name):
                self.assertTrue(path.is_file(), f"tracked KOMRAD public source is missing: {path}")
                self.assertIsNone(event_date.search(path.read_text(encoding="utf-8")))

        sources = (ROOT / "komrad" / "docs" / "06-sources.md").read_text(encoding="utf-8")
        self.assertNotIn("Дата занятия по расписанию", sources)


if __name__ == "__main__":
    unittest.main(verbosity=2)
