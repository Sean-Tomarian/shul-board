#!/usr/bin/env python3
"""
Blue/green helper for the shul-board apps (board = index.html, timetable = timetable/).

  python -I blue-green.py sync      # copy PRODUCTION -> staging/   (start a fresh dev cycle)
  python -I blue-green.py promote   # copy staging/  -> PRODUCTION  (go live, one commit)

Staging is served at the same GitHub Pages site under /staging/:
  board:      https://sean-tomarian.github.io/shul-board/staging/index.html
  timetable:  https://sean-tomarian.github.io/shul-board/staging/timetable/

Each operation is ONE atomic commit on main that only re-points file paths to
blobs already in the repo (no content upload). Requires: gh CLI + GH_TOKEN env.
Rollback is always a plain `git revert` of the promote commit.
"""
import json, subprocess, sys

REPO = "Sean-Tomarian/shul-board"
BRANCH = "main"
# the app files that make up "production"; everything else in the repo is untouched
ROOT_FILES = ("index.html", "logo.jpg")   # board page + its root-level assets
ROOT_DIRS = ("timetable/",)               # the timetable app (whole folder)
STAGING = "staging/"

def gh(args, data=None):
    p = subprocess.run(["gh"] + args, input=data, capture_output=True)
    if p.returncode:
        sys.exit("gh error: " + p.stderr.decode())
    return p.stdout.decode()

def api(path, method="GET", payload=None):
    args = ["api", "-X", method, f"repos/{REPO}/{path}"]
    if payload is not None:
        args += ["--input", "-"]
        return gh(args, json.dumps(payload).encode())
    return gh(args)

def is_app_path(path):
    return path in ROOT_FILES or path.startswith(ROOT_DIRS)

def main(mode):
    if mode not in ("sync", "promote"):
        sys.exit(__doc__)
    # current tip + tree
    ref = json.loads(api(f"git/ref/heads/{BRANCH}"))
    commit_sha = ref["object"]["sha"]
    base_tree = json.loads(api(f"git/commits/{commit_sha}"))["tree"]["sha"]
    tree = json.loads(api(f"git/trees/{base_tree}?recursive=1"))["tree"]

    entries = []
    for e in tree:
        if e["type"] != "blob":
            continue
        p = e["path"]
        if mode == "sync":
            # production app files -> staging/<path>   (skip anything already in staging/)
            if is_app_path(p) and not p.startswith(STAGING):
                entries.append({"path": STAGING + p, "mode": e["mode"], "type": "blob", "sha": e["sha"]})
        else:  # promote
            # staging/<path> -> <path>   (strip the staging/ prefix)
            if p.startswith(STAGING):
                entries.append({"path": p[len(STAGING):], "mode": e["mode"], "type": "blob", "sha": e["sha"]})

    if not entries:
        sys.exit("nothing to " + mode + (" (no production app files found)" if mode == "sync" else " (staging/ is empty — run `sync` first)"))

    msg = ("sync: refresh staging/ from production (%d files)" if mode == "sync"
           else "promote: staging/ -> production (%d files)") % len(entries)
    new_tree = json.loads(api("git/trees", "POST", {"base_tree": base_tree, "tree": entries}))["sha"]
    new_commit = json.loads(api("git/commits", "POST", {"message": msg, "tree": new_tree, "parents": [commit_sha]}))["sha"]
    api(f"git/refs/heads/{BRANCH}", "PATCH", {"sha": new_commit})
    print(f"{mode}: {len(entries)} files -> commit {new_commit[:9]}")
    print("  " + msg)

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "")
