"""Apply the portfolio's Japanese optical alignment to the bundled Allo WOFF2s.

Run after replacing Allo from upstream: uv run --with fonttools --with brotli
python scripts/align-allo-baseline.py. Existing Japanese positioning is preserved.
"""
from copy import deepcopy
from pathlib import Path

from fontTools.otlLib.builder import buildLookup, buildSinglePos
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables
from fontTools.ttLib.tables.otBase import ValueRecord


def align(path):
    font = TTFont(path, recalcTimestamp=False)
    positioning = font["GPOS"].table
    scripts = positioning.ScriptList.ScriptRecord
    targets = [record.Script for record in scripts if record.ScriptTag in ("DFLT", "latn")]
    if any(lang.LangSysTag == "JAN " for script in targets for lang in script.LangSysRecord):
        return

    # Positive CSS y points down, positive OpenType y points up. Change placement
    # only, keeping outlines, advances, kerning, mark attachment and line metrics.
    offset = ValueRecord()
    offset.YPlacement = -round(0.055 * font["head"].unitsPerEm)
    values = {name: offset for name in font.getGlyphOrder() if name != ".notdef"}
    lookup = buildLookup(buildSinglePos(values, font.getReverseGlyphMap()))
    lookups = positioning.LookupList.Lookup
    lookup_index = len(lookups)
    lookups.append(lookup)
    positioning.LookupList.LookupCount = len(lookups)

    feature = otTables.FeatureRecord()
    feature.FeatureTag = "dist"
    feature.Feature = otTables.Feature()
    feature.Feature.FeatureParams = None
    feature.Feature.LookupListIndex = [lookup_index]
    feature.Feature.LookupCount = 1
    features = positioning.FeatureList.FeatureRecord
    index = next((i for i, old in enumerate(features) if old.FeatureTag > "dist"), len(features))
    features.insert(index, feature)
    positioning.FeatureList.FeatureCount = len(features)

    for record in scripts:
        script = record.Script
        for lang in [script.DefaultLangSys, *(item.LangSys for item in script.LangSysRecord)]:
            if lang is None:
                continue
            lang.FeatureIndex = [i + 1 if i >= index else i for i in lang.FeatureIndex]
            if index <= lang.ReqFeatureIndex < 0xFFFF:
                lang.ReqFeatureIndex += 1

    for script in targets:
        assert script.DefaultLangSys.ReqFeatureIndex == 0xFFFF
        japanese = otTables.LangSysRecord()
        japanese.LangSysTag = "JAN "
        japanese.LangSys = deepcopy(script.DefaultLangSys)
        japanese.LangSys.ReqFeatureIndex = index
        script.LangSysRecord.append(japanese)
        script.LangSysRecord.sort(key=lambda item: item.LangSysTag)
        script.LangSysCount = len(script.LangSysRecord)

    font.save(path)


if __name__ == "__main__":
    directory = Path(__file__).resolve().parents[1] / "src/client/fonts"
    for filename in ("allo-latin.woff2", "allo.woff2"):
        align(directory / filename)
