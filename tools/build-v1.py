"""Build or verify the offline Maple Collector 1.1.0 extension package."""

import argparse
from fnmatch import fnmatchcase
from hashlib import sha256
from html.parser import HTMLParser
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit
from zipfile import ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "maple-collector"
DIST = ROOT / "dist"
VERSION = "1.1.0"
STEM = f"maple-collector-v{VERSION}"
HOST = ["https://auction.maplestory.nexon.com/*"]
# Never derive the shipping list from a directory walk.
FILES = """
adapter.js background.js base-price.js collection-screen.js collector.html
armor-cost-data.js armor-cost.js armor-review.css armor-valuation-ui.js
armor-valuation.js armor-worker.js spec-tiers.js
compare-ui.js compare.js content.js core.js cost-profile.json crafting.js
details-ui.js details.css details.js enhancement.js manifest.json
market-adjustments.js market-research-ui.js market-research.js
potential-transfer.js purchase-cost.js purchase-price-ui.js purchase-price.css
result-storage.js results-ui.js scroll-ui.js scroll.js starforce-data.json
starforce-levels.json starforce.js styles.css ui.js valuation-ui.js valuation.js
window-layout.js
""".split()
SECRET = re.compile(
    r"""-----BEGIN [A-Z ]*PRIVATE KEY-----|\bx-nxopen-api-key\b|"""
    r"""\b(?:api[_-]?key|access[_-]?token|client[_-]?secret)\b["']?\s*[:=]\s*["'][^"']+""",
    re.I,
)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_sources():
    require(SOURCE.resolve() == SOURCE, "Linked source directory")
    data = {}
    for name in FILES:
        path = SOURCE / name
        require(path.is_file() and path.resolve() == path, f"Missing or linked file: {name}")
        data[name] = path.read_bytes()
        require(data[name], f"Empty file: {name}")
    return data


def reference(url):
    parts = urlsplit(url)
    name = parts.path.removeprefix("./")
    require(not parts.scheme and not parts.netloc and name in FILES,
            f"Unknown package reference: {parts.path}")
    versions = parse_qs(parts.query, keep_blank_values=True).get("v", [VERSION])
    require(versions == [VERSION], f"Stale version in {name} URL")
    return name


class CollectorPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.assets = set()
        self.scripts = []
        self.versions = []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "link"):
            attr, suffix = ("src", ".js") if tag == "script" else ("href", ".css")
            name = reference(dict(attrs).get(attr) or "")
            require(name.endswith(suffix), f"Unexpected {tag} target: {name}")
            self.assets.add(name)
            if tag == "script":
                self.scripts.append(name)

    def handle_data(self, data):
        self.versions.extend(re.findall(r"MAPLE AUCTION COLLECTOR\s*·\s*(\S+)", data))


def validate(data, node):
    texts = {name: raw.decode("utf-8") for name, raw in data.items()}
    for name, text in texts.items():
        require(not SECRET.search(text), f"Possible credentials in {name}")
        if name.endswith(".json"):
            json.loads(text)
    manifest = json.loads(texts["manifest.json"])
    require(manifest["manifest_version"] == 3 and manifest["version"] == VERSION,
            f"Expected manifest v3, extension {VERSION}")
    require(manifest["permissions"] == ["storage"] and manifest["host_permissions"] == HOST,
            "Unexpected extension permissions")
    worker = manifest["background"]["service_worker"]
    require(worker == "background.js", "Unexpected service worker")
    referenced = {worker, "manifest.json"}
    for group in manifest["content_scripts"]:
        require(group["matches"] == HOST, "Unexpected content script origin")
        for name in group["js"] + group.get("css", []):
            require(name in FILES, f"Missing content script asset: {name}")
            referenced.add(name)
    for group in manifest["web_accessible_resources"]:
        require(group["matches"] == HOST, "Unexpected web-accessible resource origin")
        for pattern in group["resources"]:
            require(any(fnmatchcase(name, pattern) for name in FILES),
                    f"Unmatched resource: {pattern}")

    page = CollectorPage()
    page.feed(texts["collector.html"])
    page.close()
    require(page.versions == [VERSION], "Unexpected collector.html header version")
    armor_scripts = ["armor-cost-data.js", "armor-cost.js", "spec-tiers.js", "armor-valuation-ui.js", "ui.js"]
    require([name for name in page.scripts if name in armor_scripts] == armor_scripts,
            "Missing, duplicated or misordered armor scripts")
    require("armor-review.css" in page.assets, "Missing armor review styles")
    referenced.update(page.assets)
    for name, count in (("adapter.js", 2), ("ui.js", 1)):
        versions = re.findall(r"""\bcollectorVersion\s*(?:!==|:|=)\s*['"]([^'"]+)['"]""", texts[name])
        require(versions == [VERSION] * count, f"Expected collectorVersion {VERSION} in {name}")

    armor_imports = []
    for name, text in texts.items():
        if name.endswith(".js"):
            # Check the exact bytes being packaged, including locally loaded JS and JSON.
            for url in re.findall(r"""\b(?:require|chrome\.runtime\.getURL|new URL|fetch)\(\s*['"`]([^'"`]+)""", text):
                referenced.add(reference(url))
            for arguments in re.findall(r"\bimportScripts\s*\(([^)]*)\)", text):
                for argument in arguments.split(","):
                    literal = re.fullmatch(r"""(['"])([^'"\s]+)\1""", argument.strip())
                    require(literal, f"Expected a static local worker import in {name}")
                    resource = reference(literal.group(2))
                    require(resource.endswith(".js"), f"Invalid worker script: {resource}")
                    referenced.add(resource)
                    if name == "armor-worker.js":
                        armor_imports.append(resource)
            result = subprocess.run([node, "--check", "-"], input=data[name], capture_output=True)
            require(result.returncode == 0, f"node --check failed: {name}\n{result.stderr.decode(errors='replace')}")
    required = ["purchase-cost.js", "details.js", "potential-transfer.js", "compare.js", "scroll.js",
                "enhancement.js", "market-adjustments.js", "valuation.js", "armor-cost-data.js",
                "armor-cost.js", "spec-tiers.js", "armor-valuation.js"]
    require([name for name in armor_imports if name in required] == required,
            "Missing, duplicated or misordered armor worker imports")
    # These two offline calculation resources are not entry points in the current UI.
    missing = set(FILES) - referenced - {"starforce.js", "starforce-data.json"}
    require(not missing, f"Unreferenced assets: {sorted(missing)}")


def package(data):
    buffer = BytesIO()
    with ZipFile(buffer, "w") as archive:
        for name in sorted(data):
            # Fixed timestamp, permissions and stored bytes avoid host and zlib differences.
            entry = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data[name])
    with ZipFile(buffer) as archive:
        require(archive.namelist() == sorted(FILES), "ZIP file list mismatch")
        for name in FILES:
            require(archive.read(name) == data[name], f"ZIP content mismatch: {name}")
    return buffer.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--node", default="node", help="Node.js executable for --check")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="validate source files without packaging")
    mode.add_argument("--check", action="store_true", help="compare existing ZIP and SHA-256 with source")
    args = parser.parse_args()
    try:
        data = read_sources()
        validate(data, args.node)
        if args.dry_run:
            print(f"Validated {len(data)} source files for {VERSION}. No outputs written.")
            return
        blob = package(data)
        digest = sha256(blob).hexdigest()
        checksum = f"{digest}  {STEM}.zip\n".encode("ascii")
        outputs = {DIST / f"{STEM}.zip": blob, DIST / f"{STEM}.sha256": checksum}
        require(DIST.resolve() == DIST, "Linked output directory")
        if not args.check:
            DIST.mkdir(exist_ok=True)
            with TemporaryDirectory(dir=DIST) as tmp:
                for path, content in outputs.items():
                    (Path(tmp) / path.name).write_bytes(content)
                for path in outputs:
                    (Path(tmp) / path.name).replace(path)
        for path, expected in outputs.items():
            require(path.resolve() == path and path.read_bytes() == expected,
                    f"Release verification failed: {path.name}")
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.error(str(error))
    action = "Verified" if args.check else "Built and verified"
    print(f"{action}: dist/{STEM}.zip ({len(data)} files, {len(blob)} bytes)")
    print(checksum.decode("ascii"), end="")


if __name__ == "__main__":
    main()
