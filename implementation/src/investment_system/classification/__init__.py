"""Operating classification lookup shared by the public producer and the research package.

Holds only what the public classification producer needs: the fixed sector ids, the
common-subindustry/3 dictionary and its parent sectors, the edgar-countries/2 country dictionary,
and the operating as-of/interval lookup. No scoring, collection or research dependencies; the
research modules under ``research.common_classification`` re-export these same objects.
"""
