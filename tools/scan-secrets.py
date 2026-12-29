"""Looks for keys and passwords in every commit and in the built website. Prints the kind and the place, never the value."""
import pathlib, re, subprocess, sys
KINDS = {
    "payment key": r"sk_(?:live|test)_[A-Za-z0-9]{12,}", "webhook secret": r"whsec_[A-Za-z0-9_]{16,}", "mail key": r"\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,}",
    "private key": r"-----BEGIN [A-Z ]*PRIVATE KEY", "GitHub token": r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,})", "AWS key": r"AKIA[0-9A-Z]{16}", "Google key": r"AIza[0-9A-Za-z_-]{35}",
    "signed token": r"eyJ[\w-]{20,}\.eyJ[\w-]{20,}\.", "database address": r"(?:postgres|mysql|mongodb)(?:\+srv)?://[^\s:@/]+:[^\s@]+@",
    "secret in a setting": r"(?i)(?:signing_private_key|session_secret|private_seed|webhook_secret|_api_key|secret_key)[\"']?\s*[:=]\s*[\"']?[A-Za-z0-9+/_=-]{32,}",
}
# Made-up values for tests. The test licence key signs nothing that a real build accepts.
ALLOWED = {"shared/license-spec/test-vectors.json": {"secret in a setting"}, "tillvora-commerce/apps/worker/src/fixture.ts": {"webhook secret"}, "tillvora-commerce/tests/shop.test.ts": {"webhook secret"}, "tillvora-commerce/vitest.config.ts": {"webhook secret", "secret in a setting"}}
found = set()
def look(text, place, name):
    for kind, r in KINDS.items():
        if re.search(r, text) and kind not in ALLOWED.get(name, ()): found.add((kind, name, place))
log = subprocess.run(["git", "log", "--all", "-p", "--no-color", "--no-ext-diff", "--format=@@COMMIT %h"], capture_output=True, check=True).stdout.decode("utf-8", "replace")
commit = name = ""; n = 0
for line in log.split("\n"):
    if line.startswith("@@COMMIT "): commit = line[9:]; n += 1
    elif line.startswith("+++ b/"): name = line[6:]
    elif line.startswith("+"): look(line, commit, name)
for f in pathlib.Path("tillvora-commerce/dist").rglob("*"):
    if f.is_file() and f.suffix in {".js", ".html", ".css", ".txt", ".json", ".map"}:
        look(f.read_text("utf-8", "replace"), "built website", str(f))
        if f.suffix == ".map": found.add(("source map", str(f), "built website"))
for x in sorted(found): print("FOUND", *x, sep=" | ")
print(f"{n} commits checked, {len(found)} problems"); sys.exit(bool(found))
