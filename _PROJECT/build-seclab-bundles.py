"""Rebuild the two reviewed seclab ZIPs after editing course pages, before staging.

    python -X utf8 _PROJECT/build-seclab-bundles.py            собрать оба архива
    python -X utf8 _PROJECT/build-seclab-bundles.py --check    ничего не менять, назвать устаревшие

Коды выхода: 0 готово, 1 архив устарел, 2 незнакомый ключ, 3 собрать не удалось.
"""
import io
import re
import sys
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

sys.dont_write_bytecode = True    # --check не оставляет в репозитории даже __pycache__
sys.path.append(str(Path(__file__).resolve().parents[1] / "_PROJECT"))
from builder_check import run  # после строки с путём: модуль лежит в _PROJECT

SITE = Path(__file__).resolve().parents[1] / "seclab"
STUDENT = {
    "Бланк практики.txt": "materials/practice.txt",
    "Дополнительные задания.pdf": "materials/extra.pdf",
    "Раздатка.pdf": "materials/handout.pdf",
    "Слайды.pdf": "materials/student-slides.pdf",
    "Функции безопасности.pdf": "materials/security-functions.pdf",
}
COURSE = (
    "assets/course.css", "assets/course.js", "assets/lab.svg", "assets/mark.svg",
    "assets/og.png", "files/student.zip", "index.html", "materials/answers.html",
    "materials/answers.pdf", "materials/extra.pdf", "materials/handout.html", "materials/handout.pdf",
    "materials/memo.pdf", "materials/notes.html", "materials/notes.pdf",
    "materials/practice.txt", "materials/prompter.html", "materials/security-functions.html",
    "materials/security-functions.pdf", "materials/slides.html",
    "materials/slides.pdf", "materials/student-slides.pdf",
    "sources/cyclonedx-tests.json", "sources/index.html",
)


def payload(name):
    path = SITE / name
    if path.is_symlink() or not path.resolve().is_relative_to(SITE.resolve()):
        raise ValueError(name)
    if path.suffix in {".zip", ".pdf", ".png"}:
        return path.read_bytes()
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".html":
        text = re.sub(r"<script>\s*if\(location.protocol.*?</script>", "", text, flags=re.S)
        if "mc.yandex.ru" in text:
            raise ValueError(f"Offline tracking in {name}")
        if name == "index.html":
            text = re.sub(r'<a class="button solid fullzip".*?</a>',
                          "<b>Вы открыли полный комплект</b>", text)
            if "files/course.zip" in text:
                raise ValueError("Offline page links back to its own archive")
    if name == "materials/practice.txt":
        text = text.replace("\n", "\r\n")
    return text.encode("utf-8")


def pack(filename, entries):
    """entries: имя в архиве и содержимое файла."""
    buffer = io.BytesIO()
    with ZipFile(buffer, "w") as output:
        for member, content in entries.items():
            info = ZipInfo(member, (1980, 1, 1, 0, 0, 0))  # neutral timestamp: no lesson date in archives
            info.compress_type = ZIP_DEFLATED
            info.create_system = 0
            output.writestr(info, content)
    with ZipFile(buffer) as check:
        if check.testzip() or check.namelist() != list(entries):
            raise ValueError(filename)
    return buffer.getvalue()


def build(settle):
    student, course = SITE / "files" / "student.zip", SITE / "files" / "course.zip"
    outputs = {student: settle(student, pack("student.zip", {member: payload(name) for member, name in STUDENT.items()}))}
    # Полный комплект содержит только что собранный student.zip, а не тот, что лежит на диске.
    entries = {"seclab/" + name: outputs[student] if name == "files/student.zip" else payload(name) for name in COURSE}
    outputs[course] = settle(course, pack("course.zip", entries))
    return outputs, [f"{path.name} {count} {len(outputs[path])}" for path, count in ((student, len(STUDENT)), (course, len(COURSE)))]


if __name__ == "__main__":
    sys.exit(run(sys.argv[1:], __file__, build))
