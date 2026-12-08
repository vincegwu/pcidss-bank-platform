#!/usr/bin/env python3
"""Converts CustomResourceDefinitions (multi-doc YAML on stdin) into JSON schemas for
kubeconform: <out>/<group>/<kind>_<version>.json (kind lower-case).

Objects that declare properties get additionalProperties=false, so typos in custom
resources (Application, ExternalSecret, policies, Elasticsearch, Gateway ...) fail.
"""
import json
import pathlib
import sys

import yaml


def strict(node):
    if isinstance(node, dict):
        if node.get("x-kubernetes-int-or-string"):
            node.pop("type", None)
            node["oneOf"] = [{"type": "string"}, {"type": "integer"}]
        if (
            node.get("type") == "object"
            and "properties" in node
            and "additionalProperties" not in node
            and not node.get("x-kubernetes-preserve-unknown-fields")
        ):
            node["additionalProperties"] = False
        for value in node.values():
            strict(value)
    elif isinstance(node, list):
        for item in node:
            strict(item)
    return node


def main():
    out = pathlib.Path(sys.argv[1])
    count = 0
    loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
    for doc in yaml.load_all(sys.stdin, Loader=loader):
        if not doc or doc.get("kind") != "CustomResourceDefinition":
            continue
        spec = doc["spec"]
        group, kind = spec["group"], spec["names"]["kind"].lower()
        for version in spec["versions"]:
            schema = (version.get("schema") or {}).get("openAPIV3Schema")
            if not schema:
                continue
            schema = strict(json.loads(json.dumps(schema)))
            # apiVersion/kind/metadata are always allowed
            schema.setdefault("properties", {}).update(
                {"apiVersion": {"type": "string"}, "kind": {"type": "string"}, "metadata": {"type": "object"}}
            )
            target = out / group / f"{kind}_{version['name']}.json"
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(schema), encoding="utf-8")
            count += 1
    print(f"{count} CRD schemas -> {out}", file=sys.stderr)


if __name__ == "__main__":
    main()
