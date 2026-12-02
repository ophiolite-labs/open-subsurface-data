"""Open Subsurface Data tools: validate records, verify origins, build the catalogue.

From Python (E49): `import osd; norne = osd.get("opm/norne")` fetches a dataset's files, checked
(`osd.api.get`; the `osd.get` module is callable). Importing `osd` reads nothing from the network.

E60: `osd.ask(question, tables=...)` answers the questions of ask/1 from the published tables (`osd.ask`
module; helpers `osd.ask.wells_in_area_reached_unit(...)` and the others). It is imported on first use, so
`import osd` stays free of it.
"""

__version__ = "0.1.0"

from . import get
from .api import ChecksumMismatch, Dataset, DatasetError, File

__all__ = ["ChecksumMismatch", "Dataset", "DatasetError", "File", "__version__", "ask", "get"]


def __getattr__(name: str):
    if name == "ask":   # E60: lazy, so that `import osd` imports neither the engine nor jsonschema
        import importlib
        return importlib.import_module(".ask", __name__)
    raise AttributeError(f"module 'osd' has no attribute '{name}'")
