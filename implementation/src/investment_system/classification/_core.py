"""Canonical digest and date parsing for versioned classification records."""
import hashlib
import json
from datetime import date, datetime


def canonical_bytes(value):
    return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()


def digest(value):
    return hashlib.sha256(canonical_bytes(value)).hexdigest()


def json_bytes(value):
    """Canonical bytes plus one trailing newline (same bytes as research._private_artifacts.json_bytes)."""
    return canonical_bytes(value) + b'\n'


def timestamp(value):
    t=datetime.fromisoformat(value.replace('Z','+00:00'))
    if t.tzinfo is None: raise ValueError('TIMEZONE_REQUIRED')
    return t


def day(value):
    if not isinstance(value,str) or len(value)!=10: raise ValueError('INVALID_DATE')
    return date.fromisoformat(value)
