#!/usr/bin/env bash
# Release gate: everything that must pass before a change reaches the live site. Same script locally and in CI.
set -u
cd "$(dirname "$0")/../.."
# GitHub runs the list in GATE_PARTS machines side by side (each takes every n-th check); without the setting one run does them all.
PARTS="${GATE_PARTS:-1}"; PART="${GATE_PART:-1}"; N=0
mine() { N=$((N + 1)); [ $((N % PARTS)) = $((PART - 1)) ]; }
fail=0; step() { echo; echo "=== $1"; if ! mine; then echo "--- IN ANOTHER PART"; return; fi; shift; if "$@"; then echo "--- PASS"; else echo "--- FAIL: $*"; fail=1; fi; }
python3 dev/tests/serve.py & SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT; sleep 1
# Gate lane (dev/tests/lane.py): a change that only touches Pulse stories and their generated pages runs the light lane;
# anything else runs every check. GATE_FULL=1 forces the full lane. If the change list cannot be read, the full lane runs.
LANE=full
if [ "${GATE_FULL:-0}" != 1 ] && git rev-parse -q --verify origin/main >/dev/null 2>&1; then
  changed=$(git diff --name-only origin/main HEAD 2>/dev/null) && LANE=$(printf '%s\n' "$changed" | python3 dev/tests/lane.py 2>/dev/null || echo full)
fi
[ "$LANE" = news ] || LANE=full
echo "Gate lane: $LANE ($( [ "$LANE" = news ] && echo 'Pulse stories only: light checks' || echo 'every check' ))"
fstep() { if [ "$LANE" = full ]; then step "$@"; else echo; echo "=== $1"; echo "--- SKIPPED (news-only lane)"; fi; }
step "Gate lane rules: the light lane never swallows a non-news change" python3 dev/tests/test-lane.py
step "Library pages link to every tool in plain HTML" python3 dev/tests/test-statichubs.py
step "Static security gate" python3 dev/security-check.py
fstep "Bundled libraries are the newest release (or accepted with a reason)" python3 dev/version-check.py
step "Whole-site audit (links, anchors, ids, page basics, CSP meta)" python3 dev/audit.py
fp() { { git status --porcelain --untracked-files=all; git diff; } | sha1sum; }
before=$(fp)
step "Generated pages match their sources" bash -c 'python3 dev/make-pages.py >/dev/null && python3 dev/make-blog.py >/dev/null && python3 dev/make-news.py >/dev/null'
if [ "$(fp)" != "$before" ]; then echo "--- FAIL: rebuilding pages changed files (run make-pages.py, make-blog.py and make-news.py, then commit):"; git status --short | head -20; fail=1; fi
step "Pulse story rules (quotes, sources, allegation wording, disclosure)" python3 dev/check-posts.py
step "Pulse rule checks catch bad stories" python3 dev/tests/test-checks.py
# the scanner has the longest test (about 8 minutes): it runs beside the others and is judged at its own step further down
SCAN=; if [ "$LANE" = full ] && [ "$PART" = 1 ]; then python3 dev/tests/test-scan.py > /tmp/gate-scan.txt 2>&1 & SCAN=$!; fi
scan_result() { [ "$PART" = 1 ] || { echo "in part 1"; return 0; }; wait "$SCAN"; local r=$?; cat /tmp/gate-scan.txt; return $r; }
fstep "Calculator maths" node dev/tests/test-calcmath.js
step "All pages: security policy, errors, no outside requests" python3 dev/tests/test-sweep.py
fstep "Calculator pages" python3 dev/tests/test-calc.py
fstep "Invoice maths" node dev/tests/test-invoicemath.js
fstep "Invoice generator page" python3 dev/tests/test-invoice.py
fstep "Resume builder page" python3 dev/tests/test-resume.py
fstep "What's new and Roadmap pages" python3 dev/tests/test-info-pages.py
fstep "Dilia PDF landing pages and their claims" python3 dev/tests/test-seo-pages.py
fstep "Hostile PDF guard" python3 dev/tests/test-guard.py
fstep "No upload: file contents never leave the device (134 file tools, real operations, service worker)" python3 dev/tests/test-no-upload.py
fstep "Hostile files: names, metadata, SVG and text never become page markup; ZIP names and limits" python3 dev/tests/test-hostile-content.py
fstep "Compress PDF: target size and presets" python3 dev/tests/test-compress-target.py
fstep "Pictures from Home, Wi-Fi card, messages that stay" python3 dev/tests/test-small-fixes.py
fstep "Fill forms: My details" python3 dev/tests/test-autofill.py
fstep "Reader: Comments panel" python3 dev/tests/test-comments.py
fstep "Reader: zoom, print dialog, copy, highlight, OCR prompt, Edit button (APP-01..08)" python3 dev/tests/test-reader-app.py
fstep "Reader: remove a page with X, Ctrl+Z undo" python3 dev/tests/test-reader-removepage.py
fstep "Reader batch 1: Menu, empty New tab, close cross on panels, Save as button, PDF to Word in the app" python3 dev/tests/test-reader-batch1.py
fstep "Reader batch 2: drag tabs, attach a file to a PDF, search highlight exact" python3 dev/tests/test-reader-batch2.py
fstep "Reader: ready screen after Apply, edits stay editable (Back to editing, Your changes)" python3 dev/tests/test-reader-ready.py
fstep "One PDF workspace: every PDF tool address opens it with the tool ready" python3 dev/tests/test-workspace.py
fstep "Stage B: tools inside the workspace (no frame), apply, reopen, keys, theme, phone, frame fallback" python3 dev/tests/test-native.py
fstep "Drop: a PDF dragged in from the file manager opens as a tab (real drag events)" python3 dev/tests/test-drop.py
fstep "Stage B: frame fallback still edits, applies and reopens (ready screen suite on frames)" python3 dev/tests/test-reader-ready.py frame
fstep "Reader: command deck (ribbon tabs, pins, Ctrl K search) and phone thumb dock" python3 dev/tests/test-reader-deck.py
fstep "Reader: A4 paper default, page size in the bottom bar, print dialog layout" python3 dev/tests/test-reader-paper.py
fstep "PDF to Excel: invoice table, every value in its own cell" python3 dev/tests/test-pdf-to-excel.py
fstep "PDF to Excel: fills, lines, text colour and pictures kept" python3 dev/tests/test-pdf-to-excel-format.py
fstep "Theme follows the device setting, saved choice wins" python3 dev/tests/test-theme-device.py
step "Home page and Life/Play hubs" python3 dev/tests/test-home.py
fstep "Tools workspace (Image, QR, Calc, Text): rail, tabs keep work, Send to, drop anywhere, Back, refresh, phone, dark" python3 dev/tests/test-tws.py
fstep "Closing PDFs: the tool closes with its PDF, the empty screen keeps the workspace look" python3 dev/tests/test-start.py
fstep "Paste a screenshot (Ctrl+V) in the editor: it lands on the page, selected, undo removes it" python3 dev/tests/test-paste-image.py
step "Your data page and Pulse stale notice" python3 dev/tests/test-yourdata.py
fstep "Installed Dilia PDF app offline: all 44 tools open and run without internet" python3 dev/tests/test-offline.py
fstep "Home search: tapping a result opens it (Safari behaviour)" python3 dev/tests/test-search-tap.py
fstep "Country-year holiday pages" python3 dev/tests/test-holiday-pages.py
fstep "Visit counting only on allowed pages" python3 dev/tests/test-analytics.py
fstep "PDF tools survive a lost connection" python3 dev/tests/test-offline.py
fstep "Convert: PDF to Word, PowerPoint, PNG, AI to PDF and the Convert page" python3 dev/tests/test-convert.py
fstep "Editor: Annotate and Shapes menus, page bar (delete, zoom, rotate, insert page)" python3 dev/tests/test-editor-pages.py
fstep "Editor: drag a page to a new place, keys, auto-scroll, Undo, saved order" python3 dev/tests/test-editor-reorder.py
fstep "Redact: form fields on redacted pages are removed, other pages keep theirs" python3 dev/tests/test-editor-redact-fields.py
fstep "Editor stage 2: end handles, insert pages from a PDF, move pages, links, create form fields, phone toolbar" python3 dev/tests/test-editor-stage2.py
fstep "Editor colours: eyedropper from the page, white, white-out colour, selection frame" python3 dev/tests/test-editor-colour.py
fstep "Edit text keeps the PDF font and weight (regression: pdf.js 6 font names)" python3 dev/tests/test-edit.py
fstep "Edit text on many Chrome font families: unchanged part looks identical" python3 dev/tests/test-edit-matrix.py
fstep "Director Review 02 defects D1-D18 stay fixed" python3 dev/tests/test-defects.py
fstep "File-name rule: downloads keep the uploaded name" python3 dev/tests/test-filenames.py
fstep "Light/dark switch on every page family" python3 dev/tests/test-theme.py
fstep "Daily puzzles: one answer, 400 days" node dev/tests/test-playgen.js
fstep "Merge rules" node dev/tests/test-merge.js
fstep "Play: hub and daily games played through" python3 dev/tests/test-play.py
fstep "Ghost Race: both games raced, bad links refused" python3 dev/tests/test-ghost.py
fstep "Dilia Scan engine: finds, flattens and cleans 84 difficult photos" node dev/tests/test-scancore.js
if [ "$LANE" = full ]; then echo; echo "=== Dilia Scan: camera, pages, sides, looks, PDF, share, text, Word, Excel, library, password, backup, books"; if scan_result; then echo "--- PASS"; else echo "--- FAIL: test-scan.py"; fail=1; fi; fi
fstep "Dilia Check: eight device tests, report, microphone on one page only, phone menu" python3 dev/tests/test-check.py
fstep "Holidays today, sitemap dates, news tags" python3 dev/tests/test-today.py
fstep "Where is it now?: clues for every city, won and lost" python3 dev/tests/test-where.py
fstep "Arcade rules: snake, typing score, word lists" node dev/tests/test-arcade.js
fstep "Arcade: snake, reaction time, typing test" python3 dev/tests/test-arcade.py
fstep "Party tools: fair random picks" node dev/tests/test-party-rng.js
fstep "Party tools: wheel, picker, teams, dice, coin, numbers" python3 dev/tests/test-party.py
fstep "Party tools 2: bingo, quiz, scoreboard, Secret Santa" python3 dev/tests/test-party2.py
fstep "Card games: rules and solvers" node dev/tests/test-cards.js
fstep "Card games: FreeCell, Pyramid, TriPeaks" python3 dev/tests/test-cards.py
fstep "Chess: rules, perft, engine" node dev/tests/test-chess-core.js
fstep "Chess: page" python3 dev/tests/test-chess.py
fstep "Checkers and reversi: rules and computer" node dev/tests/test-boards.js
fstep "Checkers and reversi: pages" python3 dev/tests/test-boards.py
fstep "Ludo: rules and computer" node dev/tests/test-ludo.js
fstep "Ludo: page" python3 dev/tests/test-ludo.py
fstep "Backgammon: rules and computer" node dev/tests/test-backgammon.js
fstep "Crossword engine" node dev/tests/test-crossword.js
fstep "Chess puzzles verified" node dev/tests/test-chess-puzzles.js
fstep "Holiday planner: engine" node dev/tests/test-holplan.js
fstep "Holiday planner: page" python3 dev/tests/test-holplan.py
fstep "Festival dates" node dev/tests/test-festivals.js
fstep "Life pages" python3 dev/tests/test-life.py
fstep "Visitor defaults, one holiday count, honest Pulse wording, no layout jumps" python3 dev/tests/test-visitor.py
fstep "Puzzle rules" node dev/tests/test-puzzles.js
fstep "Arcade and puzzle pages" python3 dev/tests/test-mini.py
fstep "Win celebration" python3 dev/tests/test-celebrate.py
fstep "Life time pages" python3 dev/tests/test-time.py
fstep "Team leave engine" node dev/tests/test-team.js
fstep "Team leave page" python3 dev/tests/test-team.py
fstep "Year planner page" python3 dev/tests/test-yearplan.py
fstep "Pack engine" node dev/tests/test-pack.js
fstep "Booklet, packing, documents" python3 dev/tests/test-packdocs.py
step "News fetch script" python3 dev/tests/test-news-fetch.py
step "News page" python3 dev/tests/test-news.py
# Accessibility and Lighthouse (DR-02 §11.1, §15): test tools pinned, installed outside the site, never shipped
export AXE_DIR="${AXE_DIR:-/tmp/dilia-qa}"
if [ ! -x "$AXE_DIR/node_modules/.bin/lighthouse" ]; then mkdir -p "$AXE_DIR" && (cd "$AXE_DIR" && npm init -y >/dev/null && npm i --no-audit --no-fund --silent axe-core@4.14.1 lighthouse@12.8.2 >/dev/null 2>&1); fi
step "Accessibility: axe on the key templates, light and dark, 1440 and 390 (zero serious/critical)" python3 dev/tests/test-axe.py
fstep "Lighthouse: SEO 100 and accessibility 95+ on every template (performance reported)" python3 dev/tests/test-lighthouse.py
echo; [ $fail = 0 ] && echo "GATE PASSED" || echo "GATE FAILED"
exit $fail
