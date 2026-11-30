"""Mirror the private Fotoshi candidate snapshot into the public regional layer."""
import gzip
import json
import math
import os
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import requests

ROOT = Path(__file__).resolve().parents[1]
MAX_BYTES = 5 * 1024 * 1024


def validate_feature(feature):
    fid = feature["id"]
    if set(feature) != {"type", "id", "geometry", "properties"} or feature["type"] != "Feature":
        raise ValueError("Unexpected feature fields")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", fid):
        raise ValueError("Invalid Fotoshi place ID")
    geometry = feature["geometry"]
    lon, lat = geometry["coordinates"]
    if (set(geometry) != {"type", "coordinates"} or geometry["type"] != "Point"
            or any(type(value) not in (int, float) or not math.isfinite(value) for value in (lon, lat))
            or not -180 <= lon <= 180 or not -90 <= lat <= 90):
        raise ValueError("Invalid subject point")
    properties = feature["properties"]
    if set(properties) != {"review_url"}:
        raise ValueError("Unexpected candidate properties")
    url = urlsplit(properties["review_url"])
    if (url.scheme != "https" or url.netloc != "osm.fotoshi.com" or url.path != "/" or url.query
            or parse_qs(url.fragment).get("fotoshi_place") != [fid]):
        raise ValueError("Invalid Fotoshi review link")


def prepare(snapshot, slugs):
    if snapshot["version"] != 1 or snapshot["license"] != "ODbL-1.0":
        raise ValueError("Unsupported snapshot schema or licence")
    regions = snapshot["regions"]
    if set(regions) != slugs:
        raise ValueError("Snapshot must explicitly include every indexed region")
    outputs = {}
    for slug, features in regions.items():
        if not re.fullmatch(r"[a-z0-9-]+", slug) or not isinstance(features, list):
            raise ValueError("Invalid region entry")
        seen = set()
        for feature in features:
            validate_feature(feature)
            if feature["id"] in seen:
                raise ValueError("Duplicate candidate ID")
            seen.add(feature["id"])
        regional = {"type": "FeatureCollection", "features": sorted(features, key=lambda f: f["id"])}
        outputs[slug] = gzip.compress((json.dumps(regional, separators=(",", ":")) + "\n").encode(), mtime=0)
    return outputs


def main():
    endpoint = os.environ["FOTOSHI_DENDROSM_URL"]
    url = urlsplit(endpoint)
    if url.scheme != "https" or url.netloc != "api.fotoshi.com" or url.query or url.fragment:
        raise ValueError("Expected a Fotoshi HTTPS API endpoint")
    # Never follow a redirect with the integration credential.
    with requests.get(endpoint, headers={"Authorization": f"Bearer {os.environ['FOTOSHI_DENDROSM_TOKEN']}"},
                      timeout=(10, 60), stream=True, allow_redirects=False) as response:
        if response.status_code != 200:
            raise RuntimeError(f"Fotoshi snapshot request failed ({response.status_code})")
        payload = bytearray()
        for chunk in response.iter_content(65536):
            payload.extend(chunk)
            if len(payload) > MAX_BYTES:
                raise ValueError("Fotoshi snapshot exceeds size limit")
    slugs = set(json.loads((ROOT / "data/index.json").read_text())["regions"])
    outputs = prepare(json.loads(payload), slugs)
    directory = ROOT / "data/fotoshi-candidates"
    for slug, data in outputs.items():
        target = directory / f"{slug}.geojson.gz"
        if target.exists() and target.read_bytes() == data:
            continue
        temp = target.with_suffix(".tmp")
        temp.write_bytes(data)
        temp.replace(target)
    for path in directory.glob("*.geojson.gz"):
        if path.name.removesuffix(".geojson.gz") not in outputs:
            path.unlink()


if __name__ == "__main__":
    main()
