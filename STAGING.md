# Blue/green (staging → production)

Production is served at the site root; a full copy lives under `staging/` on the
same GitHub Pages site. Edit and test on **staging**, then **promote** to go live.

| | Production (kiosk + gabbai) | Staging (testing) |
|---|---|---|
| Board | `/index.html` | `/staging/index.html` |
| Timetable | `/timetable/` | `/staging/timetable/` |

## Workflow
1. **Start a cycle** — refresh staging to match the current live apps:
   ```
   GH_TOKEN=$(cat gh_token.txt) python -I scripts/blue-green.py sync
   ```
2. **Develop** — edit files under `staging/…` only (board `staging/index.html`,
   timetable `staging/timetable/…`). The kiosk and gabbai are unaffected.
3. **Test** — open the staging URLs above (add `?debug=true&sim=YYYY-MM-DD` on the
   board, `?event=fast|chag&sim=…` on the timetable).
4. **Promote** — copy staging over production in one atomic commit:
   ```
   GH_TOKEN=$(cat gh_token.txt) python -I scripts/blue-green.py promote
   ```
5. **Rollback** (if needed) — `git revert` the promote commit, or re-`promote`
   after fixing staging.

## Notes
- The mirror set is `index.html`, `logo.jpg`, and `timetable/` (see `ROOT_FILES` /
  `ROOT_DIRS` in the script). Add any new root-level board asset there.
- Both prod and staging read the **same Google Sheet** (Overrides/Everyday). Blue/green
  protects the *code*, not the shared data — a sheet *schema* change hits both.
- Each `sync`/`promote` is a single commit that only re-points paths to blobs already
  in the repo (no content upload). Requires the `gh` CLI and `GH_TOKEN`.
