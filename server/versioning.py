"""Versioning helpers — structural diff between two plan snapshots.

Produces a flat list of changes (added / removed / changed) with dotted paths,
so the UI can render "budget 150 -> 370", "rows[2].cableLengthM 50 -> 90",
or a degradation alert like "link 1 Gbps -> 100 Mbps".
"""
from __future__ import annotations


def deep_diff(old, new, path="") -> list[dict]:
    changes: list[dict] = []

    if isinstance(old, dict) and isinstance(new, dict):
        for key in sorted(set(old) | set(new)):
            sub = f"{path}.{key}" if path else str(key)
            if key not in old:
                changes.append({"path": sub, "type": "added", "from": None, "to": new[key]})
            elif key not in new:
                changes.append({"path": sub, "type": "removed", "from": old[key], "to": None})
            else:
                changes.extend(deep_diff(old[key], new[key], sub))
        return changes

    if isinstance(old, list) and isinstance(new, list):
        for i in range(max(len(old), len(new))):
            sub = f"{path}[{i}]"
            if i >= len(old):
                changes.append({"path": sub, "type": "added", "from": None, "to": new[i]})
            elif i >= len(new):
                changes.append({"path": sub, "type": "removed", "from": old[i], "to": None})
            else:
                changes.extend(deep_diff(old[i], new[i], sub))
        return changes

    if old != new:
        changes.append({"path": path, "type": "changed", "from": old, "to": new})
    return changes
