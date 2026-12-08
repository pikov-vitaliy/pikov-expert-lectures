"""Rebuild the two reviewed seclab ZIPs after editing course pages, before staging."""
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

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


def build(filename, entries):
    archive = SITE / "files" / filename
    temp = archive.with_suffix(".zip.tmp")
    with ZipFile(temp, "w") as output:
        for member, source in entries.items():
            info = ZipInfo(member, (1980, 1, 1, 0, 0, 0))  # neutral timestamp: no lesson date in archives
            info.compress_type = ZIP_DEFLATED
            info.create_system = 0
            output.writestr(info, payload(source))
    with ZipFile(temp) as check:
        if check.testzip() or check.namelist() != list(entries):
            raise ValueError(filename)
    temp.replace(archive)
    print(filename, len(entries), archive.stat().st_size)


if __name__ == "__main__":
    build("student.zip", STUDENT)
    build("course.zip", {"seclab/" + name: name for name in COURSE})
