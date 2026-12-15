"""Re-export of the operating implementation (``investment_system.classification.intervals``).

Every public and module-level name of the former research module stays importable from here."""
from ...classification.intervals import (  # noqa: F401
    FIELDS, VERSION, _date, _index, as_of, day, public_history, resolve, timestamp, valid_scope)
