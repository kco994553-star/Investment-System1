"""Run directly or with pytest; the reference and JS use identical synthetic vectors."""
import json
from pathlib import Path
import pattern_geometry


def test_shared_vectors():
    vectors = json.loads(Path(__file__).with_name('pattern-geometry-vectors.json').read_text())
    for op, args, expected in vectors:
        assert getattr(pattern_geometry, op)(*args) == expected


if __name__ == '__main__':
    test_shared_vectors()


def test_other_version_refused():
    rows, day, _, digest = json.loads(Path(__file__).with_name('pattern-geometry-vectors.json').read_text())[-1][1]
    try:
        pattern_geometry.live_objects(rows, day, 'pattern-rules/1', digest)
    except ValueError as error:
        assert str(error) == 'RULE_MISMATCH'
    else:
        raise AssertionError('v2 transition entered v1 summary')
