#!/usr/bin/env python3
"""Osservazioni di iNaturalist da collegare, contate per regione (mappa index.html?inat=<specie>).

Per ogni specie di INAT_SPECIES e per ogni regione con dati scarica dall'API di iNaturalist le osservazioni nel
riquadro della regione senza il campo «OpenStreetMap (OSM)», con la posizione pubblica e un'accuratezza nota fino a
20 m (gli stessi filtri della mappa), e conta quante cadono dentro il suo confine (data/regions_boundaries.geojson);
il totale nel mondo è una richiesta a parte. Scrive data/inat_todo.json:

    {"updated": "AAAA-MM-GG", "species": {"<scheda>": {"taxon": 64350, "total": <nel mondo>, "updated": "AAAA-MM-GG",
                                                       "regions": {"<slug>": n}, "dates": {"<slug>": "AAAA-MM-GG"},
                                                       "points": {"<slug>": [[lon, lat], …]}}}}

"points": la posizione di ogni osservazione da collegare della regione; la mappa le raggruppa in cerchi con il numero
sotto lo zoom delle osservazioni dal vivo. "dates": il giorno in cui è stata contata ogni regione (anche quelle con 0);
"updated" della specie è il più vecchio, ed è quello che mostra la mappa; "updated" in cima è il più vecchio di tutte.

Si lancia a mano, quando serve (Action «Update iNaturalist counts», o in locale). Si possono scegliere le specie e le
regioni (slug o gruppi di scripts/regions.json, es. "italia"; default tutte): le altre restano come erano nel file.

    python.exe -I scripts\\fetch_inat_todo.py
    python.exe -I scripts\\fetch_inat_todo.py --species magnolia-grandiflora piemonte
    python.exe -I scripts\\fetch_inat_todo.py --species ginkgo-biloba,magnolia-grandiflora --regions italia austria

Le specie sono le stesse di INAT_TAXA in index.html e di INAT_PAGES in scripts/species_template.html.
"""
import datetime
import json
import re
import sys
import time
from pathlib import Path

import requests

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "data"
OUT = DATA / "inat_todo.json"
BOUNDARIES = DATA / "regions_boundaries.geojson"
INDEX = DATA / "index.json"
HEADERS = {"User-Agent": "tree-osm-qa/1.0 (https://github.com/ivanbranco/tree-osm-qa)"}
API = "https://api.inaturalist.org/v2/observations"
INAT_SPECIES = {"ginkgo-biloba": 64350, "magnolia-grandiflora": 83074}   # scheda della specie -> numero del taxon su iNaturalist
FIELD = "OpenStreetMap (OSM)"
ACC = 20            # m: accuratezza massima, come INAT_ACC in index.html
PER_PAGE = 200      # il massimo dell'API
PAUSE = 1.0         # s tra due richieste: iNaturalist chiede di restare intorno a una richiesta al secondo


def in_ring(x, y, ring):
    inside, j = False, len(ring) - 1
    for i in range(len(ring)):
        (xi, yi), (xj, yj) = ring[i], ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def in_geometry(x, y, g):
    polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
    return any(in_ring(x, y, p[0]) and not any(in_ring(x, y, h) for h in p[1:]) for p in polys)


def regions():
    """[(slug, (ovest, sud, est, nord), geometria)] delle regioni con dati."""
    idx = json.loads(INDEX.read_text(encoding="utf-8"))["regions"]
    out = []
    for f in json.loads(BOUNDARIES.read_text(encoding="utf-8"))["features"]:
        slug = f["properties"].get("key") or f["properties"].get("slug")
        if slug not in idx:
            continue
        g = f["geometry"]
        rings = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        pts = [c for poly in rings for c in poly[0]]
        xs, ys = [c[0] for c in pts], [c[1] for c in pts]
        out.append((slug, (min(xs), min(ys), max(xs), max(ys)), g))
    return out


FILTERS = {"without_field": FIELD, "geoprivacy": "open", "taxon_geoprivacy": "open", "acc_below": ACC + 1}


RETRY_WAIT = (15, 60, 180)   # s di attesa prima di ogni nuovo tentativo, se iNaturalist non risponde o chiude la connessione


def get(params):
    for wait in (*RETRY_WAIT, None):
        try:
            r = requests.get(API, headers=HEADERS, timeout=120, params={"fields": "(id:!t,location:!t)", **FILTERS, **params})
            time.sleep(PAUSE)
            r.raise_for_status()
            return r.json()
        except requests.RequestException as e:
            if wait is None:
                raise
            print(f"\n  iNaturalist non risponde ({str(e)[:80]}): nuovo tentativo tra {wait} s", flush=True)
            time.sleep(wait)


def observations(taxon, box):
    """Punti [(lon, lat)] delle osservazioni da collegare della specie nel riquadro (ovest, sud, est, nord), a pagine di
    PER_PAGE per id crescente. Una ricerca per regione: scaricare tutte quelle del mondo richiedeva più di 10 s a pagina."""
    w, s, e, n = box
    pts, above = [], 0
    while True:
        res = get({"taxon_id": taxon, "swlng": w, "swlat": s, "nelng": e, "nelat": n,
                   "order_by": "id", "order": "asc", "id_above": above, "per_page": PER_PAGE}).get("results") or []
        for o in res:
            if o.get("location"):
                lat, lon = map(float, o["location"].split(","))
                pts.append((lon, lat))
        if len(res) < PER_PAGE:
            return pts
        above = res[-1]["id"]


def pick_regions(regs, names):
    """Regioni scelte: slug, gruppi di scripts/regions.json (es. "italia"), "all" (anche nessun nome)."""
    groups = {}
    for r in json.loads((HERE / "regions.json").read_text(encoding="utf-8")):
        if r.get("group"):
            groups.setdefault(r["group"].lower().replace(" ", "-"), set()).add(r["slug"])
    have = {slug for slug, _, _ in regs}
    want = set()
    for x in names or ["all"]:
        if x == "all":
            want |= have
        elif x in groups or x in have:
            want |= (groups.get(x) or {x}) & have
        else:
            sys.exit(f"Regione sconosciuta o senza dati: {x}. Disponibili: all, {', '.join([*groups, *sorted(have)])}")
    return [r for r in regs if r[0] in want]


def args(argv):
    """Specie (schede di INAT_SPECIES, default tutte) e regioni (default all), separate da virgole o spazi, in
    qualsiasi ordine: una parola che è una scheda è una specie, le altre sono regioni. --species e --regions si
    possono scrivere per chiarezza, ma non cambiano niente."""
    words = [x.lower() for a in argv for x in re.split(r"[\s,]+", a) if x and x not in ("--species", "--regions")]
    species = [w for w in words if w in INAT_SPECIES]
    names = [w for w in words if w not in INAT_SPECIES]
    return species or list(INAT_SPECIES), names


def main(argv):
    species, names = args(argv)
    regs = pick_regions(regions(), names)
    today = datetime.date.today().isoformat()
    old = json.loads(OUT.read_text(encoding="utf-8")).get("species", {}) if OUT.exists() else {}
    old_date = json.loads(OUT.read_text(encoding="utf-8")).get("updated", "") if OUT.exists() else ""
    out = {"species": {}}
    for page, taxon in INAT_SPECIES.items():
        prev = old.get(page) or {}
        if prev.get("taxon") != taxon:
            prev = {}
        if page not in species:
            if prev:
                out["species"][page] = prev
            continue
        print(f"{page} (taxon {taxon}), {len(regs)} regioni")
        # si parte da quello che c'era: le regioni non scelte restano come sono
        counts, points = dict(prev.get("regions", {})), dict(prev.get("points", {}))
        dates = dict(prev.get("dates") or {s: prev.get("updated") or old_date for s in {*counts, *points}})
        try:
            total = get({"taxon_id": taxon, "per_page": 0}).get("total_results", 0)
            for k, (slug, box, g) in enumerate(regs, 1):
                inside = [(x, y) for x, y in observations(taxon, box) if in_geometry(x, y, g)]
                counts.pop(slug, None)
                points.pop(slug, None)
                if inside:
                    counts[slug] = len(inside)
                    # 5 decimali: circa un metro, basta per i cerchi della mappa
                    points[slug] = sorted([round(x, 5), round(y, 5)] for x, y in inside)
                dates[slug] = today
                print(f"\r  {k}/{len(regs)} regioni, {sum(counts.get(s, 0) for s, _, _ in regs[:k])} osservazioni",
                      end="", flush=True)
        except requests.RequestException as e:
            sys.exit(f"\niNaturalist non risponde ({e}): data/inat_todo.json non cambia")
        print()
        # "updated": il conteggio più vecchio tra le regioni contate (quello che mostra la mappa)
        out["species"][page] = {"taxon": taxon, "total": total, "updated": min(dates.values()) if dates else today,
                                "regions": dict(sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))),
                                "dates": dict(sorted(dates.items())),
                                "points": dict(sorted(points.items()))}
        print(f"  {sum(counts.values())} nelle regioni ({len(counts)} regioni), {total} nel mondo")
    out["updated"] = min((s.get("updated") or old_date for s in out["species"].values()), default=today)
    # una riga per specie e per regione: con un punto per riga il file sarebbe lunghissimo
    lines = ["{", f' "updated": "{out["updated"]}",', ' "species": {']
    for i, (page, s) in enumerate(out["species"].items()):
        head = {k: v for k, v in s.items() if k != "points"}
        lines.append(f' "{page}": {json.dumps(head, ensure_ascii=False)[:-1]}, "points": {{')
        pts = list(s["points"].items())
        lines += [f'  "{slug}": {json.dumps(p, separators=(",", ":"))}' + ("," if j < len(pts) - 1 else "")
                  for j, (slug, p) in enumerate(pts)]
        lines.append(" }}" + ("," if i < len(out["species"]) - 1 else ""))
    lines += [" }", "}"]
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    json.loads(OUT.read_text(encoding="utf-8"))   # il file scritto a mano dev'essere JSON valido
    print(f"scritto {OUT.relative_to(HERE.parent)}")


if __name__ == "__main__":
    main(sys.argv[1:])
