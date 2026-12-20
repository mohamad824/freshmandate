#!/usr/bin/env python3
"""Independent FreshMandate receipt-chain verifier (Python stdlib only).

Second implementation of the same spec as connector/verify-receipts.mjs,
sharing no code with the app or the Node verifier: canonical JSON
(sorted keys, no whitespace) + SHA-256 over
"<previousReceiptHash|GENESIS>\\n<canonical payload>".
Recomputes every hash/link, re-derives each verdict from the recorded
rule outcomes, and recomputes contextHash from exported replay bundles.

Usage: python3 connector/verify_receipts.py [export.json] [--window]
Exit code 0 only when every check passes; empty chains never pass.
"""
import hashlib
import json
import os
import re
import sys
from datetime import datetime

VERDICTS = {"ALLOW", "HOLD", "REAPPROVE", "UNVERIFIED"}
HEX64 = re.compile(r"^[0-9a-f]{64}$")


def canonical(value):
    if value is None or isinstance(value, bool):
        return json.dumps(value)
    if isinstance(value, (int, float)):
        if isinstance(value, float) and value.is_integer() and abs(value) < 1e16:
            return str(int(value))
        return json.dumps(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(canonical(v) for v in value) + "]"
    if isinstance(value, dict):
        return "{" + ",".join(
            json.dumps(k, ensure_ascii=False) + ":" + canonical(value[k])
            for k in sorted(value.keys())
        ) + "}"
    raise TypeError(f"unsupported value {type(value)}")


def sha256(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def drift_floor(receipt):
    drift = receipt.get("driftReport")
    if not isinstance(drift, dict) or not isinstance(drift.get("fields"), list):
        return None
    material = [f for f in drift["fields"] if isinstance(f, dict)
                and f.get("status") == "DRIFTED" and f.get("materiality") == "material"]
    if any(f.get("severity") == "REAPPROVE" for f in material):
        return "REAPPROVE"
    if material:
        return "HOLD"
    if any(isinstance(f, dict) and f.get("status") == "UNVERIFIED" for f in drift["fields"]):
        return "UNVERIFIED"
    return "ALLOW"


def derive_verdict(receipt):
    failed = [r for r in receipt.get("rules") or [] if isinstance(r, dict) and r.get("pass") is False]
    if any(r.get("key") == "check_time_supplied" for r in failed):
        return "UNVERIFIED"
    floor = drift_floor(receipt)
    if any(r.get("severity") == "REAPPROVE" for r in failed) or floor == "REAPPROVE":
        return "REAPPROVE"
    if failed or floor == "HOLD":
        return "HOLD"
    if receipt.get("unavailableSources") or floor == "UNVERIFIED":
        return "UNVERIFIED"
    return "ALLOW"


def drift_consistent(receipt):
    drift = receipt.get("driftReport")
    if drift is None:
        return True  # pre-drift receipt
    if not isinstance(drift, dict) or drift.get("schema") != "freshmandate.drift/v1" \
            or not isinstance(drift.get("fields"), list):
        return False
    fields = drift["fields"]
    names = lambda pred: [f.get("field") for f in fields if isinstance(f, dict) and pred(f)]
    return (
        drift.get("verdictFloor") == drift_floor(receipt)
        and drift.get("materialFields") == names(
            lambda f: f.get("status") == "DRIFTED" and f.get("materiality") == "material")
        and drift.get("nonMaterialFields") == names(
            lambda f: f.get("status") == "DRIFTED" and f.get("materiality") == "non-material")
        and drift.get("unverifiedFields") == names(lambda f: f.get("status") == "UNVERIFIED")
        and all(isinstance(f, dict) and f.get("status") in ("UNCHANGED", "DRIFTED", "UNVERIFIED")
                for f in fields)
    )


def parse_time(text):
    try:
        return datetime.fromisoformat(str(text).replace("Z", "+00:00")).timestamp()
    except (ValueError, TypeError):
        return None


def verify_export(data, window=False):
    if isinstance(data, list):
        receipts, bundles = data, {}
    elif isinstance(data, dict):
        receipts = data.get("receipts") or data.get("chain")
        bundles = data.get("replayBundles") or {}
    else:
        receipts, bundles = None, {}
    problems, checks = [], []
    if not isinstance(receipts, list) or not receipts:
        return {"ok": False, "status": "empty", "length": 0, "headHash": None,
                "checks": checks,
                "problems": ["receipt chain is empty or missing; an empty chain is never verified"]}
    seen, previous_hash, previous_time, mandate_id = set(), None, float("-inf"), None
    for index, receipt in enumerate(receipts):
        label = (receipt or {}).get("requestId") or f"receipt[{index}]"
        def fail(msg, label=label):
            problems.append(f"{label}: {msg}")
        if not isinstance(receipt, dict):
            fail("not an object")
            continue
        if receipt.get("schema") != "freshmandate.receipt/v1":
            fail(f"unknown schema {receipt.get('schema')}")
        if not HEX64.match(receipt.get("hash") or ""):
            fail("hash is not a SHA-256 hex digest")
        if receipt.get("hash") in seen:
            fail("duplicate receipt hash")
        seen.add(receipt.get("hash"))
        if mandate_id is None:
            mandate_id = receipt.get("mandateId")
        elif receipt.get("mandateId") != mandate_id:
            fail(f"mandateId {receipt.get('mandateId')} != chain mandate {mandate_id}")
        if receipt.get("verdict") not in VERDICTS:
            fail(f"unknown verdict {receipt.get('verdict')}")
        checked_at = parse_time(receipt.get("checkedAt"))
        if checked_at is None:
            fail("checkedAt is not a valid timestamp")
        elif checked_at < previous_time:
            fail("checkedAt goes backwards along the chain")
        else:
            previous_time = checked_at

        payload = {k: v for k, v in receipt.items() if k != "hash"}
        anchor = payload.get("previousReceiptHash") or "GENESIS"
        hash_ok = sha256(f"{anchor}\n{canonical(payload)}") == receipt.get("hash")
        if not hash_ok:
            fail("hash mismatch (tampered or corrupted)")

        if index == 0 and window:
            prev = receipt.get("previousReceiptHash")
            link_ok = prev is None or bool(HEX64.match(prev or ""))
            if not link_ok:
                fail("window anchor previousReceiptHash is not a hash")
        else:
            link_ok = receipt.get("previousReceiptHash") == previous_hash
            if not link_ok:
                fail("first receipt does not anchor at genesis (previousReceiptHash must be null; use --window for a truncated export)"
                     if index == 0 else "previousReceiptHash does not match predecessor")
        previous_hash = receipt.get("hash")

        rules = receipt.get("rules")
        rules_ok = (
            isinstance(rules, list) and len(rules) == 14
            and len({(r or {}).get("key") for r in rules}) == 14
            and all(isinstance((r or {}).get("pass"), bool)
                    and (r or {}).get("severity") in ("HOLD", "REAPPROVE") for r in rules)
        )
        if not rules_ok:
            fail("rules must be 14 unique outcomes with pass + severity")
        else:
            derived = derive_verdict(receipt)
            if derived != receipt.get("verdict"):
                rules_ok = False
                fail(f"verdict {receipt.get('verdict')} contradicts rule outcomes (derived {derived})")
            if not drift_consistent(receipt):
                rules_ok = False
                fail("drift report summary contradicts its per-field rows")

        context_ok = None
        bundle = bundles.get(receipt.get("hash"))
        if bundle:
            context_ok = (
                sha256(canonical({
                    "mandate": bundle.get("mandate"),
                    "request": bundle.get("request"),
                    "currentSop": (bundle.get("context") or {}).get("currentSop"),
                })) == receipt.get("contextHash")
                and (bundle.get("mandate") or {}).get("id") == receipt.get("mandateId")
                and (bundle.get("request") or {}).get("id") == receipt.get("requestId")
            )
            if not context_ok:
                fail("replay bundle does not recompute contextHash / mandate / request")
        checks.append({
            "requestId": receipt.get("requestId"), "verdict": receipt.get("verdict"),
            "hash": receipt.get("hash"), "hashOk": hash_ok, "linkOk": link_ok,
            "rulesOk": rules_ok, "contextOk": context_ok,
            "ok": bool(hash_ok and link_ok and rules_ok and context_ok is not False),
        })
    ok = not problems and all(c["ok"] for c in checks)
    return {
        "ok": ok,
        "status": ("verified-window" if window and receipts[0].get("previousReceiptHash") else "verified") if ok else "broken",
        "length": len(receipts),
        "mandateId": mandate_id,
        "headHash": receipts[-1].get("hash"),
        "anchorHash": receipts[0].get("previousReceiptHash") if window else None,
        "checks": checks,
        "problems": problems,
    }


def main(argv):
    window = "--window" in argv
    files = [a for a in argv if not a.startswith("--")]
    path = files[0] if files else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "docs", "receipt-chain-sample.json")
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError) as exc:
        print(json.dumps({"ok": False, "status": "unreadable",
                          "problems": [f"cannot read {path}: {exc}"]}, indent=2))
        return 1
    result = verify_export(data, window=window)
    print(json.dumps({"file": path, **result}, indent=2))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
