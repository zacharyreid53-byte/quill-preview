"""Writes the App Store Connect key in $PRIVATE_KEY to a file, repairing what copying and pasting tends to break.

Prints only what is wrong with the key, never the key.
"""
import os
import re
import subprocess
import sys

text = os.environ["PRIVATE_KEY"]
marker = r"[-\u2010-\u2015]+\s*(?:BEGIN|END) PRIVATE KEY\s*[-\u2010-\u2015]+"
body = re.sub(r"\s|\\n", "", re.sub(marker, "", text))
stray = len(re.findall(r"[^A-Za-z0-9+/=]", body))
if stray or not 150 <= len(body) <= 400:
    sys.exit(
        "::error::APPLE_PRIVATE_KEY isn't the text of Apple's .p8 file. "
        f"BEGIN line: {'yes' if 'BEGIN PRIVATE KEY' in text else 'no'}, "
        f"END line: {'yes' if 'END PRIVATE KEY' in text else 'no'}, "
        f"characters between them: {len(body)} (about 200 expected), unexpected characters: {stray}"
    )
lines = [body[i : i + 64] for i in range(0, len(body), 64)]
with open(os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
    f.write("\n".join(["-----BEGIN PRIVATE KEY-----", *lines, "-----END PRIVATE KEY-----", ""]))
if subprocess.run(["openssl", "pkey", "-in", sys.argv[1], "-noout"], capture_output=True).returncode:
    sys.exit("::error::APPLE_PRIVATE_KEY looks like a key but is damaged. Copy the whole .p8 file again.")
