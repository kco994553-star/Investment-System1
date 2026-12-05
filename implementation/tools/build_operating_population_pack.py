"""Build the reviewed private operating pack from a local snapshot and emit its size/hash receipt."""
import argparse
import json
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))

from investment_system.product.public_engine_screens import parse_json
from investment_system.research.kis_request_builder import scratch
from investment_system.research.operating_population_pack import build_pack, encode_pack


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', required=True, type=Path)
    parser.add_argument('--input-sha256', required=True, help='approved canonical JSON digest')
    parser.add_argument('--public-classification-version')
    parser.add_argument('--out', required=True, type=Path, help='private .json.gz destination')
    args = parser.parse_args()
    if args.out.resolve() == args.input.resolve():
        parser.error('input and output must use separate files')
    bundle = parse_json(args.input.read_text(encoding='utf-8'))
    packed = build_pack(bundle, input_sha256=args.input_sha256,
                        public_classification_version=args.public_classification_version)
    if packed['data_kind'] == 'OWNER_PRIVATE':
        scratch(args.out)
    asset, receipt = encode_pack(packed)
    with NamedTemporaryFile(dir=args.out.parent, delete=False) as temporary:
        path = Path(temporary.name)
        try:
            temporary.write(asset)
            temporary.close()
            path.replace(args.out)
        finally:
            path.unlink(missing_ok=True)
    print(json.dumps(receipt, sort_keys=True))


if __name__ == '__main__':
    main()
