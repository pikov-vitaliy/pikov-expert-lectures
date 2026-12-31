# EP01

`index.html` is the video lecture "Our analyzer flagged the parser. Who investigates before we ship?" with a remote for teaching. Next to it are the slides with the full text, the worksheet, and the sources. `PVS-2025-07-02-lecture.html` is a separate lecture in Russian.

| Change | Where |
|---|---|
| What is said | `_build/script.md`. A changed paragraph has to be recorded again |
| Slides and when their parts appear | `_build/slides.py`, `_build/slides.css` |
| Worksheet, sources | `_build/worksheet.md`, `_build/sources.md` |
| Player and page styles | `_build/player.js`, `_build/player.css`, `_build/site.css`, `_build/deck.css`, `_build/article.css` |
| Russian lecture | `PVS-2025-07-02-lecture.md` |

From `_build`:

```
python -X utf8 build.py                  cues are in the speech
python -X utf8 build.py frames FOLDER    pictures for the video, needs Playwright
python -X utf8 pages.py [--check]        the four pages
python -X utf8 build_ru.py [--check]     the Russian lecture
```

`_build/timing.json` holds the start of every slide and the name of the video. The video lives on the server in `media/ep01` and stays out of git. Its name contains the first 12 characters of its SHA-256.

The fonts are Manrope and JetBrains Mono, both under the SIL Open Font License, see `assets/fonts`.
