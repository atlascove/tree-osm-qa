#!/usr/bin/env python3
"""Riepilogo di quello che è da allineare nel sito, da lanciare a mano ogni tanto:

    python.exe -I scripts\\status.py

Non scrive niente nel repository: confronta i file tra loro. L'unica rete è il catalogo di SeedThree su GitHub (le
specie che ha, alla versione di seedthree/species.json), letto da seedthree/vendor/ quando c'è. Gruppi:

- iNaturalist: specie di INAT_TAXA (index.html) senza data/inat/<scheda>.json, regioni mai contate, conteggi vecchi;
- schede delle specie: nel modello vecchio (scripts/species_template.html è cambiato) o generate da molto;
- SeedThree: specie del catalogo con una scheda ma senza disegno (seedthree/species.json), disegni non cotti;
- traduzioni (i18n/): frasi mancanti, da tradurre, da ricontrollare, non più usate (come scripts/i18n_missing.py);
- regioni con i dati vecchi;
- plugin Every Door non allineato alle liste di riferimento.

Per ogni gruppo: ✓ se è a posto, altrimenti cosa manca e il comando da lanciare.
"""
import contextlib
import datetime
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
OLD_DAYS = 30          # giorni: oltre, conteggi, regioni e schede sono «vecchi»
TODAY = datetime.date.today()
problems = 0


def days(iso):
    return (TODAY - datetime.date.fromisoformat(iso[:10])).days


def group(title, lines, fix=None):
    """Stampa un gruppo: ✓ se lines è vuota, se no le righe e il comando."""
    global problems
    if not lines:
        print(f"✓ {title}")
        return
    problems += 1
    print(f"\n✗ {title}")
    for line in lines:
        print(f"  - {line}")
    if fix:
        print(f"  → {fix}")
    print()


def short(items, n=8):
    items = list(items)
    return ", ".join(items[:n]) + (f" e altre {len(items) - n}" if len(items) > n else "")


# ---------------------------------------------------------------- iNaturalist
def inat():
    import fetch_inat_todo as f
    regions = sorted(json.loads((ROOT / "data/index.json").read_text(encoding="utf-8"))["regions"])
    missing, partial, old = [], {}, {}
    for page in f.INAT_SPECIES:
        p = ROOT / "data/inat" / f"{page}.json"
        if not p.exists():
            missing.append(page)
            continue
        d = json.loads(p.read_text(encoding="utf-8"))
        dates = d.get("dates") or {}
        never = [r for r in regions if r not in dates]
        if never:
            partial[page] = never
        stale = [r for r, x in dates.items() if days(x) > OLD_DAYS]
        if stale:
            old[page] = stale
    lines = []
    if missing:
        lines.append(f"{len(missing)} specie mai contate: {' '.join(missing)}")
    for page, rs in partial.items():
        lines.append(f"{page}: {len(rs)} regioni mai contate ({short(rs, 6)})")
    for page, rs in old.items():
        lines.append(f"{page}: {len(rs)} regioni contate più di {OLD_DAYS} giorni fa")
    fix = None
    if missing or partial or old:
        todo = missing + [p for p in f.INAT_SPECIES if p in partial or p in old]
        fix = ("Action «Update iNaturalist counts», poche specie alla volta, per esempio species: "
               + " ".join(todo[:4]) + (" (regions vuoto = tutte)" if todo else ""))
    group("iNaturalist: conteggi delle specie", lines, fix)


# ---------------------------------------------------------------- schede delle specie
def pages():
    import build_species as b
    tpl = b.TEMPLATE.read_text(encoding="utf-8")
    old_tpl, old_data = [], []
    for p in sorted(b.OUT_DIR.glob("*.html")):
        d = b.page_data(p)
        if not d:
            continue
        src = p.read_text(encoding="utf-8")
        # la pagina come sarebbe nel modello di oggi, con i suoi dati e la sua intestazione
        try:
            m = re.search(r'<meta property="og:url" content="(.*?)">\n(.*?)<meta name="twitter:card" content="(.*?)">', src, re.S)
            new = (tpl.replace("{{DATA}}", re.search(r'<script type="application/json" id="data">(.*?)</script>', src, re.S).group(1))
                   .replace("{{TITLE}}", re.search(r"<title>(.*?)</title>", src, re.S).group(1))
                   .replace("{{DESC}}", re.search(r'<meta name="description" content="(.*?)">', src, re.S).group(1))
                   .replace("{{URL}}", m.group(1)).replace("{{OG_IMAGE}}", m.group(2)).replace("{{CARD}}", m.group(3)))
        except AttributeError:
            new = None
        if new != src:
            old_tpl.append(p.stem)
        if d.get("updated") and days(d["updated"]) > OLD_DAYS:
            old_data.append((p.stem, days(d["updated"])))
    # specie della lista wiki «Tree species records» (scripts/species_limits.json, nomi con maiuscole in RAW_NAMES)
    # senza una scheda; solo i nomi di specie (due parole o più), non i generi
    have = {x["name"].lower() for x in json.loads((ROOT / "species/index.json").read_text(encoding="utf-8"))["list"]}
    no_page = sorted(n for k, n in b.RAW_NAMES.items() if " " in k and k not in have)
    lines = []
    if no_page:
        lines.append(f"{len(no_page)} specie della lista wiki senza scheda: {', '.join(no_page)}")
    # solo per informazione: la lista wiki «List of Species» (scripts/species_list.json, centinaia di specie)
    ref = json.loads((ROOT / "scripts/species_list.json").read_text(encoding="utf-8"))["species"]
    ref_no = sorted(n for n in ref if n.lower() not in have)
    print(f"  (Schede: {len(ref_no)} delle {len(ref)} specie di «List of Species» senza scheda, es. {short(ref_no, 10)};"
          " la scheda si fa dopo averle aggiunte a «Tree species records»)")
    if old_tpl:
        lines.append(f"{len(old_tpl)} schede nel modello vecchio: {short(old_tpl)}")
    if old_data:
        lines.append(f"{len(old_data)} schede generate più di {OLD_DAYS} giorni fa: "
                     + short(f"{s} ({n} g)" for s, n in sorted(old_data, key=lambda x: -x[1])))
    fix = None
    if old_data or no_page:
        fix = 'python.exe -I scripts\\build_species.py "Nome specie" … (con --keep-isolated se basta il modello)'
    elif old_tpl:
        fix = "rimettere le schede nel modello senza rete (chiedere a Claude: page_data di build_species.py)"
    group("Schede delle specie", lines, fix)


# ---------------------------------------------------------------- SeedThree
def seedthree_catalog(commit):
    """{chiave del modello (camelCase): nome latino} delle specie di SeedThree alla versione commit."""
    vendor = ROOT / "seedthree/vendor" / f"SeedThree-{commit[:12]}" / "src/species"
    texts = {}
    if vendor.exists():
        texts = {p.stem: p.read_text(encoding="utf-8") for p in vendor.glob("*.js")}
    else:
        h = {"User-Agent": "tree-osm-qa (status.py)"}
        url = f"https://api.github.com/repos/SkyeShark/SeedThree/contents/src/species?ref={commit}"
        with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=30) as r:
            names = [x["name"] for x in json.load(r) if x["name"].endswith(".js")]
        for n in names:
            raw = f"https://raw.githubusercontent.com/SkyeShark/SeedThree/{commit}/src/species/{n}"
            with urllib.request.urlopen(urllib.request.Request(raw, headers=h), timeout=30) as r:
                texts[n[:-3]] = r.read().decode("utf-8")
    out = {}
    for t in texts.values():
        for key, latin in re.findall(r"export const (\w+) = \{.*?latin:\s*'([^']+)'", t, re.S):
            out[key] = latin
    return out


def seedthree():
    cfg = json.loads((ROOT / "seedthree/species.json").read_text(encoding="utf-8"))
    ours = cfg["species"]
    have = {x["name"].lower(): x["slug"] for x in json.loads((ROOT / "species/index.json").read_text(encoding="utf-8"))["list"]}
    lines = []
    try:
        cat = seedthree_catalog(cfg["commit"])
        used = set(ours.values())
        free = sorted(((k, n) for k, n in cat.items() if k not in used), key=lambda kv: kv[1])
        new = [f"{latin} ({key})" for key, latin in free if latin.lower() in have]
        if new:
            lines.append(f"{len(new)} specie del catalogo con una scheda ma senza disegno: {', '.join(new)}")
        # solo per informazione: nella lista di riferimento (scripts/species_list.json) ma senza scheda
        ref = {n.lower() for n in json.loads((ROOT / "scripts/species_list.json").read_text(encoding="utf-8"))["species"]}
        info = [f"{latin} ({key})" for key, latin in free if latin.lower() not in have and latin.lower() in ref]
        if info:
            print(f"  (SeedThree: nel catalogo e nella lista di riferimento, ma senza scheda: {', '.join(info)})")
    except OSError as e:
        lines.append(f"catalogo di SeedThree non letto (GitHub non risponde: {e})")
    man = ROOT / "seedthree/img/manifest.json"
    manifest = json.loads(man.read_text(encoding="utf-8")) if man.exists() else {}
    baked = set(manifest.get("species", {}))   # nomi latini
    raw = [f"{n} ({k})" for n, k in ours.items() if n not in baked or not (ROOT / "seedthree/img" / k).is_dir()]
    if manifest.get("seedthree") and manifest["seedthree"] != cfg["commit"]:
        lines.append("immagini cotte con un'altra versione di SeedThree da quella di seedthree/species.json")
    if raw:
        lines.append(f"in seedthree/species.json ma senza immagini: {', '.join(raw)}")
    fix = None
    if lines:
        fix = "aggiungere le specie a seedthree/species.json, poi da seedthree/: npm run bake (docs/seedthree.md)"
    group("SeedThree: disegni dettagliati", lines, fix)


# ---------------------------------------------------------------- traduzioni
def translations():
    import i18n_missing as t
    idx = t.read_index()
    en, it = idx["en"], idx.get("it", {})
    last = json.loads(t.LAST.read_text(encoding="utf-8")) if t.LAST.exists() else {}
    lines = []
    for path in sorted((ROOT / "i18n").glob("*.js")):
        tr, src, _ = t.read_lang(path)
        needed = [n for n in en if not (n in it and it[n][0] == en[n][0])]
        missing = [n for n in needed if n not in tr]
        changed = [n for n in needed if n in tr and n in last and last[n] != en[n][0]]
        todo = [n for n in needed if n in tr and (tr[n][0] == en[n][0] and t.marked(src, tr[n][1], t.TODO)
                                                  or t.check_line(src, tr[n][1], n))]
        stale = [n for n in tr if n not in en]
        pct = 100 * (len(needed) - len(todo) - len(missing)) // max(len(needed), 1)
        parts = [f"{len(x)} {w}" for x, w in ((missing, "nuove da aggiungere"), (changed, "con l'inglese cambiato"),
                                              (todo, "da tradurre o ricontrollare"), (stale, "non più usate")) if x]
        if parts:
            lines.append(f"{path.stem} ({pct}%): " + ", ".join(parts))
    fix = "python.exe -I scripts\\i18n_missing.py, poi il file va al traduttore" if lines else None
    group("Traduzioni della comunità", lines, fix)


# ---------------------------------------------------------------- regioni
def regions():
    idx = json.loads((ROOT / "data/index.json").read_text(encoding="utf-8"))["regions"]
    old = sorted(((s, days(r["updated"])) for s, r in idx.items() if r.get("updated") and days(r["updated"]) > OLD_DAYS),
                 key=lambda x: -x[1])
    lines = [f"{len(old)} regioni aggiornate più di {OLD_DAYS} giorni fa: " + short(f"{s} ({n} g)" for s, n in old)] if old else []
    group("Dati delle regioni", lines, "Action «Update tree data», campo regions: " + " ".join(s for s, _ in old[:10]) if old else None)


# ---------------------------------------------------------------- Every Door
def everydoor():
    sys.path.insert(0, str(ROOT / "everydoor"))
    import build_plugin as e
    with contextlib.redirect_stdout(io.StringIO()):   # build_data stampa i conteggi
        _, _, digest, *_ = e.plugin_files()
    ver = json.loads((e.OUT / "version.json").read_text(encoding="utf-8"))
    lines = [] if ver.get("hash") == digest else ["il plugin non corrisponde più alle liste di riferimento (o ai nomi comuni)"]
    group("Plugin Every Door", lines, "python.exe -I everydoor\\build_plugin.py" if lines else None)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    print(f"DendrOSM: cose da allineare ({TODAY.isoformat()})\n")
    for f in (inat, pages, seedthree, translations, regions, everydoor):
        try:
            f()
        except Exception as e:   # un gruppo che non si riesce a controllare non ferma gli altri
            group(f.__name__, [f"controllo non riuscito: {type(e).__name__}: {e}"])
    print(f"\n{problems} gruppi da allineare" if problems else "\nTutto allineato")


if __name__ == "__main__":
    main()
