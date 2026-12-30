#!/usr/bin/env python3
"""Make the search text for e-magazine issues.

For each issue in _e_bulletins/ that has no _data/magazine_text/<issue>.json yet,
download its PDF (Google Drive link, a file on this site, or any other link),
read the text of each page with pdftotext, and save it. The site search reads
these files through /search-magazines.json.

Issues whose PDF has no real text (scanned pages) are skipped with a note; their
text has to be added by hand.

Run from the repository root:  python3 scripts/extract_magazine_text.py
Needs pdftotext (poppler-utils). Use --force to redo issues that already have text.
"""
import json, os, re, subprocess, sys, tempfile, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ISSUES = os.path.join(ROOT, "_e_bulletins")
OUT = os.path.join(ROOT, "_data", "magazine_text")


def front_matter(path):
    text = open(path, encoding="utf-8").read()
    m = re.match(r"^---\s*\n(.*?)\n---", text, re.S)
    data = {}
    for line in (m.group(1) if m else "").splitlines():
        k, sep, v = line.partition(":")
        if sep and not line.startswith(" "):
            data[k.strip()] = v.strip().strip('"').strip("'")
    return data


def clean(page):
    page = page.replace("\u00ad", "")
    page = re.sub(r"-\n(?=[a-z])", "", page)       # words split across lines
    return re.sub(r"\s+", " ", page).strip()


def pages_from_text(text):
    pages = [clean(p) for p in text.split("\f")]
    while pages and not pages[-1]:
        pages.pop()
    return pages


def download(url, dest):
    m = re.search(r"drive\.google\.com/(?:file/d/|open\?id=|uc\?.*id=)([\w-]+)", url)
    if m:
        url = "https://drive.google.com/uc?export=download&id=" + m.group(1)
    elif url.startswith("/"):
        local = os.path.join(ROOT, url.lstrip("/"))
        if not os.path.exists(local):
            raise RuntimeError("file not found in the site: " + url)
        with open(local, "rb") as src, open(dest, "wb") as out:
            out.write(src.read())
        return
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=120) as r, open(dest, "wb") as out:
        out.write(r.read())
    with open(dest, "rb") as f:
        if f.read(5) != b"%PDF-":
            raise RuntimeError("the link did not return a PDF (is it shared with anyone with the link?)")


def main():
    force = "--force" in sys.argv
    os.makedirs(OUT, exist_ok=True)
    made = 0
    for name in sorted(os.listdir(ISSUES)):
        if not name.endswith(".md"):
            continue
        slug = name[:-3]
        target = os.path.join(OUT, slug + ".json")
        if os.path.exists(target) and not force:
            continue
        pdf = front_matter(os.path.join(ISSUES, name)).get("pdf", "")
        if not pdf:
            print(f"{slug}: no PDF link, skipped")
            continue
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "issue.pdf")
            try:
                download(pdf, path)
                text = subprocess.run(["pdftotext", "-enc", "UTF-8", path, "-"],
                                      capture_output=True, check=True).stdout.decode("utf-8", "replace")
            except Exception as e:
                print(f"{slug}: could not read the PDF ({e}), skipped")
                continue
        pages = pages_from_text(text)
        if sum(len(p) for p in pages) < 300:
            print(f"{slug}: the PDF has almost no text (scanned pages?), skipped")
            continue
        with open(target, "w", encoding="utf-8") as f:
            json.dump({"pages": pages}, f, ensure_ascii=False, indent=0)
        print(f"{slug}: saved text of {len(pages)} pages")
        made += 1
    print(f"Done: {made} issue(s) updated.")


if __name__ == "__main__":
    main()
