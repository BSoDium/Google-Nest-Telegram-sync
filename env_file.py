import os
import re
import tempfile
from pathlib import Path

from dotenv import dotenv_values


class EnvFile:
    """A .env file that keeps its comments, and any line this app doesn't know, when values change."""

    def __init__(self, path: Path, template: Path) -> None:
        self._path = path
        self._template = template

    def values(self) -> dict[str, str]:
        if not self._path.exists():
            return {}
        return {name: value for name, value in dotenv_values(self._path, interpolate=False).items() if value}

    def save(self, changes: dict[str, str]) -> None:
        source = self._path if self._path.exists() else self._template
        lines = source.read_text().splitlines() if source.exists() else []
        for name, value in changes.items():
            # Single quotes keep "$" as it is, both for Docker Compose and for dotenv.
            if re.search(r"['\r\n]", value):
                raise ValueError(f"{name} can't contain quotes or line breaks")
            line = f"{name}='{value}'"
            # The last one counts when a name is there twice, so none of the old ones may stay.
            found = [i for i, text in enumerate(lines) if re.match(rf"\s*(export\s+)?{name}\s*=", text)]
            if found:
                lines[found[0]] = line
                for i in reversed(found[1:]):
                    del lines[i]
            else:
                lines.append(line)
        self._replace("\n".join(lines) + "\n")

    def _replace(self, text: str) -> None:
        folder = self._path.parent
        # Only readable by its owner from the start.
        descriptor, partial = tempfile.mkstemp(dir=folder, prefix=".env.")
        try:
            with os.fdopen(descriptor, "w") as file:
                file.write(text)
            if os.geteuid() == 0:
                # Written from a container, but it belongs to whoever owns the folder.
                owner = folder.stat()
                os.chown(partial, owner.st_uid, owner.st_gid)
            os.replace(partial, self._path)
        except BaseException:
            os.unlink(partial)
            raise
