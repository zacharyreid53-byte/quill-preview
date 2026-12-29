"""Puts the pictures in store/screenshots on the App Store page of the version being prepared.

Usage: upload-screenshots.py KEY_FILE. Needs $KEY_ID and $ISSUER_ID, and the PyJWT and cryptography packages.
Replaces the pictures of each size it uploads. Doesn't submit anything to Apple.
"""
import hashlib
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

import jwt

API = "https://api.appstoreconnect.apple.com/v1"
APP_ID = "6851840123"
SIZES = {"iphone-6.9-inch": "APP_IPHONE_67", "iphone-6.3-inch": "APP_IPHONE_61"}
FOLDER = pathlib.Path(__file__).parent.parent / "store" / "screenshots"
KEY = pathlib.Path(sys.argv[1]).read_text()


def call(method, path, body=None):
    now = int(time.time())
    claims = {"iss": os.environ["ISSUER_ID"], "iat": now, "exp": now + 600, "aud": "appstoreconnect-v1"}
    token = jwt.encode(claims, KEY, algorithm="ES256", headers={"kid": os.environ["KEY_ID"]})
    request = urllib.request.Request(
        API + path,
        method=method,
        data=json.dumps({"data": body}).encode() if body else None,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request) as response:
            text = response.read()
    except urllib.error.HTTPError as error:
        sys.exit(f"::error::{method} {path} failed with {error.code}: {error.read().decode()[:600]}")
    return json.loads(text) if text else None


def upload(set_id, path):
    data = path.read_bytes()
    shot = call("POST", "/appScreenshots", {
        "type": "appScreenshots",
        "attributes": {"fileName": path.name, "fileSize": len(data)},
        "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": set_id}}},
    })["data"]
    for part in shot["attributes"]["uploadOperations"]:
        chunk = data[part["offset"] : part["offset"] + part["length"]]
        headers = {h["name"]: h["value"] for h in part["requestHeaders"]}
        urllib.request.urlopen(urllib.request.Request(part["url"], method=part["method"], data=chunk, headers=headers)).close()
    call("PATCH", f"/appScreenshots/{shot['id']}", {
        "type": "appScreenshots",
        "id": shot["id"],
        "attributes": {"uploaded": True, "sourceFileChecksum": hashlib.md5(data).hexdigest()},
    })
    return shot["id"]


def wait_until_processed(shot_id, name):
    for _ in range(60):
        state = call("GET", f"/appScreenshots/{shot_id}")["data"]["attributes"]["assetDeliveryState"]
        if state["state"] == "COMPLETE":
            return
        if state["state"] == "FAILED":
            sys.exit(f"::error::Apple refused {name}: {state.get('errors')}")
        time.sleep(5)
    sys.exit(f"::error::Apple is still processing {name}")


versions = call("GET", f"/apps/{APP_ID}/appStoreVersions?filter[appStoreState]=PREPARE_FOR_SUBMISSION&filter[platform]=IOS")["data"]
if len(versions) != 1:
    sys.exit(f"::error::Expected one version being prepared, found {len(versions)}")
texts = call("GET", f"/appStoreVersions/{versions[0]['id']}/appStoreVersionLocalizations")["data"]
page = next(t for t in texts if t["attributes"]["locale"] == "en-US")
sets = call("GET", f"/appStoreVersionLocalizations/{page['id']}/appScreenshotSets")["data"]
by_size = {s["attributes"]["screenshotDisplayType"]: s["id"] for s in sets}

for folder, size in SIZES.items():
    set_id = by_size.get(size) or call("POST", "/appScreenshotSets", {
        "type": "appScreenshotSets",
        "attributes": {"screenshotDisplayType": size},
        "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": page["id"]}}},
    })["data"]["id"]
    for old in call("GET", f"/appScreenshotSets/{set_id}/appScreenshots")["data"]:
        call("DELETE", f"/appScreenshots/{old['id']}")
    for path in sorted((FOLDER / folder).glob("*.jpg")):
        wait_until_processed(upload(set_id, path), f"{folder}/{path.name}")
        print(f"{folder}/{path.name} is on the store page")
