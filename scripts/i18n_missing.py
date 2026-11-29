"""Frasi da tradurre per le lingue della comunità (issue #103).

Confronta i testi inglesi dell'oggetto I18N di index.html con il file di ogni lingua in i18n/ (i18n/fr.js...).
Le frasi che mancano le aggiunge in fondo al file della lingua, in inglese, sotto una riga «// TODO translate»: il
traduttore le trova già lì e sostituisce il testo. Una frase conta come da tradurre finché è uguale all'inglese e ha
il segno TODO; uguale all'inglese senza segno = lasciata così di proposito. Le frasi uguali in italiano e in inglese
(DendrOSM, JOSM...) non si contano. Stampa le frasi del file che il sito non usa più (da cancellare a mano).
Prima di lanciarlo, scaricare le modifiche del traduttore (pull), perché lo script riscrive il suo file.
Scrive anche la percentuale di frasi tradotte nella riga «const LANG_DONE» di index.html: sotto LANG_MIN (70%) la
lingua non ha il link in alto sul sito.

Uso: python -I scripts/i18n_missing.py          (tutte le lingue di i18n/)
     python -I scripts/i18n_missing.py fr       (una sola)
"""
import datetime
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SEP = "/"   # separatore dei nomi delle frasi annidate ("josmMulti/zoom"): alcuni nomi contengono il punto ("a2.1")
IDENT = re.compile(r"[A-Za-z0-9_$]")
# dopo questi caratteri una "/" apre un'espressione regolare, non una divisione
REGEX_BEFORE = set("(,=:[!&|?{};+-*%<>~^") | {""}


class JSError(Exception):
    pass


class Parser:
    """Lettore minimo di un oggetto letterale JavaScript: dei valori tiene il testo sorgente, non li valuta."""

    def __init__(self, src, pos):
        self.s, self.i = src, pos
        self.last_end = self.last_comma = self.close = None

    def ws(self):
        s = self.s
        while self.i < len(s):
            if s[self.i].isspace():
                self.i += 1
            elif s.startswith("//", self.i):
                self.i = s.find("\n", self.i) if "\n" in s[self.i:] else len(s)
            elif s.startswith("/*", self.i):
                self.i = s.index("*/", self.i) + 2
            else:
                break

    def line(self, i=None):
        return self.s.count("\n", 0, self.i if i is None else i) + 1

    def string(self):
        """Salta una stringa '...' o "..." che inizia in self.i."""
        q, s = self.s[self.i], self.s
        self.i += 1
        while s[self.i] != q:
            if s[self.i] == "\\":
                self.i += 1
            elif s[self.i] == "\n":
                raise JSError(f"stringa non chiusa alla riga {self.line()}")
            self.i += 1
        self.i += 1

    def template(self):
        """Salta un testo `...` con le parti ${...}, che possono contenere altri testi."""
        s = self.s
        self.i += 1
        while s[self.i] != "`":
            if s[self.i] == "\\":
                self.i += 2
                continue
            if s.startswith("${", self.i):
                self.i += 2
                self.raw("}")
                self.i += 1
                continue
            self.i += 1
        self.i += 1

    def regex(self):
        s = self.s
        self.i += 1
        cls = False
        while cls or s[self.i] != "/":
            if s[self.i] == "\\":
                self.i += 1
            elif s[self.i] == "[":
                cls = True
            elif s[self.i] == "]":
                cls = False
            elif s[self.i] == "\n":
                raise JSError(f"espressione regolare non chiusa alla riga {self.line()}")
            self.i += 1
        self.i += 1
        while self.i < len(s) and IDENT.match(s[self.i]):
            self.i += 1

    def raw(self, stops):
        """Avanza fino a uno dei caratteri `stops` fuori da parentesi, stringhe e commenti; restituisce il testo."""
        s, start, depth, prev = self.s, self.i, 0, ""
        while True:
            if self.i >= len(s):
                raise JSError(f"valore non chiuso (iniziato alla riga {self.line(start)})")
            c = s[self.i]
            if depth == 0 and c in stops:
                return s[start:self.i].strip()
            if c in "'\"":
                self.string()
            elif c == "`":
                self.template()
            elif s.startswith("//", self.i) or s.startswith("/*", self.i):
                self.ws()
                continue
            elif c == "/" and (prev in REGEX_BEFORE or s[:self.i].rstrip().endswith("return")):
                self.regex()
            else:
                if c in "([{":
                    depth += 1
                elif c in ")]}":
                    depth -= 1
                    if depth < 0:
                        raise JSError(f"parentesi chiusa in più alla riga {self.line()}")
                self.i += 1
                if not c.isspace():
                    prev = c
                continue
            prev = "a"   # dopo una stringa o un'espressione regolare viene un operatore

    def key(self):
        s = self.s
        if s[self.i] in "'\"":
            start = self.i
            self.string()
            return eval(s[start:self.i], {}, {})   # solo una stringa letterale
        start = self.i
        while self.i < len(s) and IDENT.match(s[self.i]):
            self.i += 1
        if start == self.i:
            raise JSError(f"nome di una frase non valido alla riga {self.line()}: {s[self.i:self.i + 30]!r}")
        return s[start:self.i]

    def obj(self, prefix, out):
        """Legge {...} da self.i; mette in `out` nome -> (testo sorgente, riga). I sotto-oggetti si appiattiscono."""
        if self.s[self.i] != "{":
            raise JSError(f"atteso '{{' alla riga {self.line()}")
        self.i += 1
        while True:
            self.ws()
            if self.s[self.i] == "}":
                self.close = self.i   # l'ultimo a scriverlo è l'oggetto più esterno
                self.i += 1
                return out
            if self.s.startswith("...", self.i):
                raise JSError(f"'...' non gestito alla riga {self.line()}")
            line = self.line()
            k = self.key()
            self.ws()
            name = prefix + k
            if self.s[self.i] == ":":
                self.i += 1
                self.ws()
                if self.s[self.i] == "{":
                    self.obj(name + SEP, out)
                else:
                    out[name] = (self.raw(",}"), line)
            elif self.s[self.i] in ",}":   # forma breve { nome }
                out[name] = (k, line)
            else:
                raise JSError(f"atteso ':' dopo {k!r} alla riga {line}")
            # fine dell'ultimo valore e se ha la virgola: servono per aggiungere frasi in fondo (add_missing)
            self.last_end, self.last_comma = self.i, False
            self.ws()
            if self.s[self.i] == ",":
                self.i += 1
                self.last_comma = True


def read_index():
    src = (ROOT / "index.html").read_text(encoding="utf-8")
    start = src.index("const I18N = {") + len("const I18N = ")
    p = Parser(src, start + 1)
    langs = {}
    while True:
        p.ws()
        if src[p.i] == "}":
            break
        lang = p.key()
        p.ws()
        p.i += 1   # ":"
        p.ws()
        langs[lang] = p.obj("", {})
        p.ws()
        if src[p.i] == ",":
            p.i += 1
    return langs


TODO = "TODO translate"   # segno sulla riga prima di una frase aggiunta in inglese dallo script


def read_lang(path):
    """i18n/<lingua>.js: window.DENDROSM_I18N = { "nome": valore, ... }; i nomi sono già appiattiti.
    Restituisce le frasi, il testo del file e il Parser (dove finisce l'oggetto, per add_missing)."""
    with path.open(encoding="utf-8", newline="") as f:   # così gli a capo del file restano quelli che sono
        src = f.read()
    m = re.search(r"DENDROSM_I18N\s*=\s*\{", src)
    if not m:
        raise JSError("manca «window.DENDROSM_I18N = {»")
    # un blocco annidato nel file ("cmp: { ... }") vale come i nomi con "/", come in index.html (vedi withFallback)
    p = Parser(src, m.end() - 1)
    return p.obj("", {}), src, p


def add_missing(path, src, p, names, en):
    """Aggiunge in fondo al file della lingua le frasi che mancano, con il testo inglese e il segno TODO:
    il traduttore le trova lì e scrive la traduzione al posto dell'inglese. Restituisce il testo nuovo."""
    nl = "\r\n" if "\r\n" in src else "\n"
    today = datetime.date.today().isoformat()
    lines = ["", f"    // ---- Added in English on {today} by scripts/i18n_missing.py: replace the English text with "
                 "the translation ----"]
    for n in names:
        lines += [f"    // {TODO}", f"    {quote(n)}: {en[n][0]},"]
    # prima della "}" finale, dopo l'ultima frase (con la virgola, se mancava)
    head = src[:p.close]
    if p.last_end is not None and not p.last_comma:
        head = src[:p.last_end] + "," + src[p.last_end:p.close]
    new = head.rstrip() + nl + nl.join(lines) + nl + src[p.close:]
    path.write_text(new, encoding="utf-8", newline="")
    return new


def quote(n):
    return '"' + n.replace("\\", "\\\\").replace('"', '\\"') + '"'


def marked(src, line):
    """La frase che inizia alla riga `line` ha il segno TODO sulla riga prima?"""
    lines = src.split("\n")
    return line >= 2 and TODO in lines[line - 2]


def report(lang, idx):
    path = ROOT / "i18n" / f"{lang}.js"
    en, it = idx["en"], idx.get("it", {})
    tr, src, p = read_lang(path)
    same_it_en = {n for n in en if n in it and it[n][0] == en[n][0]}
    needed = [n for n in en if n not in same_it_en]
    missing = [n for n in needed if n not in tr]
    added = len(missing)
    if missing:
        src = add_missing(path, src, p, missing, en)
        tr, src, p = read_lang(path)
    # da tradurre: ancora uguali all'inglese e con il segno TODO; uguali senza segno = lasciate così di proposito
    todo = [n for n in needed if n in tr and tr[n][0] == en[n][0] and marked(src, tr[n][1])]
    stale = [n for n in tr if n not in en]
    done = len(needed) - len(todo)
    pct = 100 * done // max(len(needed), 1)
    print(f"{lang}: {done}/{len(needed)} tradotte ({pct}%), {len(todo)} da tradurre"
          f" ({added} aggiunte ora in inglese in fondo a i18n/{lang}.js)")
    if stale:   # di solito frasi rinominate in index.html: si possono cancellare dal file della lingua
        print(f"  non più usate dal sito: " + ", ".join(f"{n} (riga {tr[n][1]})" for n in stale))
    return pct


LANG_DONE = re.compile(r"^const LANG_DONE = \{(.*)\};(?=\r?$)", re.M)


def write_done(pct):
    """Riscrive in index.html la riga const LANG_DONE = { fr: 93 }: la pagina mostra la lingua da LANG_MIN in su."""
    path = ROOT / "index.html"
    with path.open(encoding="utf-8", newline="") as f:   # così gli a capo del file restano quelli che sono
        src = f.read()
    m = LANG_DONE.search(src)
    if not m:
        raise SystemExit("index.html: manca la riga «const LANG_DONE = { … };»")
    old = dict(re.findall(r"(\w+): (\d+)", m.group(1)))
    old.update({k: str(v) for k, v in pct.items()})
    line = "const LANG_DONE = { " + ", ".join(f"{k}: {v}" for k, v in sorted(old.items())) + " };"
    if line != m.group(0):
        path.write_text(src[:m.start()] + line + src[m.end():], encoding="utf-8", newline="")
        print(f"index.html: {line}")
    lim = re.search(r"const LANG_MIN = (\d+)", src)
    if lim:
        low = [k for k, v in old.items() if int(v) < int(lim.group(1))]
        if low:
            print(f"sotto il {lim.group(1)}%, senza link sul sito: {', '.join(low)}")


def main():
    idx = read_index()
    langs = sys.argv[1:] or sorted(p.stem for p in (ROOT / "i18n").glob("*.js"))
    write_done({lang: report(lang, idx) for lang in langs})


if __name__ == "__main__":
    main()
