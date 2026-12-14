#!/usr/bin/env bash
# Release gate: everything that must pass before a change reaches the live site. Same script locally and in CI.
set -u
cd "$(dirname "$0")/../.."
fail=0; step() { echo; echo "=== $1"; shift; if "$@"; then echo "--- PASS"; else echo "--- FAIL: $*"; fail=1; fi; }
python3 dev/tests/serve.py & SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT; sleep 1
step "Static security gate" python3 dev/security-check.py
step "Bundled libraries are the newest release (or accepted with a reason)" python3 dev/version-check.py
step "Whole-site audit (links, anchors, ids, page basics, CSP meta)" python3 dev/audit.py
fp() { { git status --porcelain --untracked-files=all; git diff; } | sha1sum; }
before=$(fp)
step "Generated pages match their sources" bash -c 'python3 dev/make-pages.py >/dev/null && python3 dev/make-blog.py >/dev/null && python3 dev/make-news.py >/dev/null'
if [ "$(fp)" != "$before" ]; then echo "--- FAIL: rebuilding pages changed files (run make-pages.py, make-blog.py and make-news.py, then commit):"; git status --short | head -20; fail=1; fi
step "Pulse story rules (quotes, sources, allegation wording, disclosure)" python3 dev/check-posts.py
step "Pulse rule checks catch bad stories" python3 dev/tests/test-checks.py
step "Calculator maths" node dev/tests/test-calcmath.js
step "All pages: security policy, errors, no outside requests" python3 dev/tests/test-sweep.py
step "Calculator pages" python3 dev/tests/test-calc.py
step "Invoice maths" node dev/tests/test-invoicemath.js
step "Invoice generator page" python3 dev/tests/test-invoice.py
step "Resume builder page" python3 dev/tests/test-resume.py
step "What's new and Roadmap pages" python3 dev/tests/test-info-pages.py
step "Dilia PDF landing pages and their claims" python3 dev/tests/test-seo-pages.py
step "Hostile PDF guard" python3 dev/tests/test-guard.py
step "No upload: file contents never leave the device (134 file tools, real operations, service worker)" python3 dev/tests/test-no-upload.py
step "Hostile files: names, metadata, SVG and text never become page markup; ZIP names and limits" python3 dev/tests/test-hostile-content.py
step "Compress PDF: target size and presets" python3 dev/tests/test-compress-target.py
step "Fill forms: My details" python3 dev/tests/test-autofill.py
step "Reader: Comments panel" python3 dev/tests/test-comments.py
step "Reader: zoom, print dialog, copy, highlight, OCR prompt, Edit button (APP-01..08)" python3 dev/tests/test-reader-app.py
step "Reader: remove a page with X, Ctrl+Z undo" python3 dev/tests/test-reader-removepage.py
step "Reader batch 1: Menu, empty New tab, close cross on panels, Save as button, PDF to Word in the app" python3 dev/tests/test-reader-batch1.py
step "Reader batch 2: drag tabs, attach a file to a PDF, search highlight exact" python3 dev/tests/test-reader-batch2.py
step "Reader: ready screen after Apply, edits stay editable (Back to editing, Your changes)" python3 dev/tests/test-reader-ready.py
step "One PDF workspace: every PDF tool address opens it with the tool ready" python3 dev/tests/test-workspace.py
step "Stage B: tools inside the workspace (no frame), apply, reopen, keys, theme, phone, frame fallback" python3 dev/tests/test-native.py
step "Drop: a PDF dragged in from the file manager opens as a tab (real drag events)" python3 dev/tests/test-drop.py
step "Stage B: frame fallback still edits, applies and reopens (ready screen suite on frames)" python3 dev/tests/test-reader-ready.py frame
step "Reader: command deck (ribbon tabs, pins, Ctrl K search) and phone thumb dock" python3 dev/tests/test-reader-deck.py
step "Reader: A4 paper default, page size in the bottom bar, print dialog layout" python3 dev/tests/test-reader-paper.py
step "PDF to Excel: invoice table, every value in its own cell" python3 dev/tests/test-pdf-to-excel.py
step "PDF to Excel: fills, lines, text colour and pictures kept" python3 dev/tests/test-pdf-to-excel-format.py
step "Theme follows the device setting, saved choice wins" python3 dev/tests/test-theme-device.py
step "Home page and Life/Play hubs" python3 dev/tests/test-home.py
step "Tools workspace (Image, QR, Calc, Text): rail, tabs keep work, Send to, drop anywhere, Back, refresh, phone, dark" python3 dev/tests/test-tws.py
step "Closing PDFs: the tool closes with its PDF, the empty screen keeps the workspace look" python3 dev/tests/test-start.py
step "Paste a screenshot (Ctrl+V) in the editor: it lands on the page, selected, undo removes it" python3 dev/tests/test-paste-image.py
step "Your data page and Pulse stale notice" python3 dev/tests/test-yourdata.py
step "Installed Dilia PDF app offline: all 44 tools open and run without internet" python3 dev/tests/test-offline.py
step "Home search: tapping a result opens it (Safari behaviour)" python3 dev/tests/test-search-tap.py
step "Country-year holiday pages" python3 dev/tests/test-holiday-pages.py
step "Visit counting only on allowed pages" python3 dev/tests/test-analytics.py
step "PDF tools survive a lost connection" python3 dev/tests/test-offline.py
step "Convert: PDF to Word, PowerPoint, PNG, AI to PDF and the Convert page" python3 dev/tests/test-convert.py
step "Editor: Annotate and Shapes menus, page bar (delete, zoom, rotate, insert page)" python3 dev/tests/test-editor-pages.py
step "Editor: drag a page to a new place, keys, auto-scroll, Undo, saved order" python3 dev/tests/test-editor-reorder.py
step "Redact: form fields on redacted pages are removed, other pages keep theirs" python3 dev/tests/test-editor-redact-fields.py
step "Editor stage 2: end handles, insert pages from a PDF, move pages, links, create form fields, phone toolbar" python3 dev/tests/test-editor-stage2.py
step "Editor colours: eyedropper from the page, white, white-out colour, selection frame" python3 dev/tests/test-editor-colour.py
step "Edit text keeps the PDF font and weight (regression: pdf.js 6 font names)" python3 dev/tests/test-edit.py
step "Edit text on many Chrome font families: unchanged part looks identical" python3 dev/tests/test-edit-matrix.py
step "Director Review 02 defects D1-D18 stay fixed" python3 dev/tests/test-defects.py
step "File-name rule: downloads keep the uploaded name" python3 dev/tests/test-filenames.py
step "Light/dark switch on every page family" python3 dev/tests/test-theme.py
step "Daily puzzles: one answer, 400 days" node dev/tests/test-playgen.js
step "Merge rules" node dev/tests/test-merge.js
step "Play: hub and daily games played through" python3 dev/tests/test-play.py
step "Arcade rules: snake, typing score, word lists" node dev/tests/test-arcade.js
step "Arcade: snake, reaction time, typing test" python3 dev/tests/test-arcade.py
step "Party tools: fair random picks" node dev/tests/test-party-rng.js
step "Party tools: wheel, picker, teams, dice, coin, numbers" python3 dev/tests/test-party.py
step "Party tools 2: bingo, quiz, scoreboard, Secret Santa" python3 dev/tests/test-party2.py
step "Card games: rules and solvers" node dev/tests/test-cards.js
step "Card games: FreeCell, Pyramid, TriPeaks" python3 dev/tests/test-cards.py
step "Chess: rules, perft, engine" node dev/tests/test-chess-core.js
step "Chess: page" python3 dev/tests/test-chess.py
step "Checkers and reversi: rules and computer" node dev/tests/test-boards.js
step "Checkers and reversi: pages" python3 dev/tests/test-boards.py
step "Ludo: rules and computer" node dev/tests/test-ludo.js
step "Ludo: page" python3 dev/tests/test-ludo.py
step "Backgammon: rules and computer" node dev/tests/test-backgammon.js
step "Word and crossword engines" bash -c "node dev/tests/test-word.js && node dev/tests/test-crossword.js"
step "Chess puzzles verified" node dev/tests/test-chess-puzzles.js
step "Holiday planner: engine" node dev/tests/test-holplan.js
step "Holiday planner: page" python3 dev/tests/test-holplan.py
step "Festival dates" node dev/tests/test-festivals.js
step "Life pages" python3 dev/tests/test-life.py
step "Puzzle rules" node dev/tests/test-puzzles.js
step "Arcade and puzzle pages" python3 dev/tests/test-mini.py
step "Win celebration" python3 dev/tests/test-celebrate.py
step "Life time pages" python3 dev/tests/test-time.py
step "Team leave engine" node dev/tests/test-team.js
step "Team leave page" python3 dev/tests/test-team.py
step "Year planner page" python3 dev/tests/test-yearplan.py
step "Pack engine" node dev/tests/test-pack.js
step "Booklet, packing, documents" python3 dev/tests/test-packdocs.py
step "News fetch script" python3 dev/tests/test-news-fetch.py
step "News page" python3 dev/tests/test-news.py
# Accessibility and Lighthouse (DR-02 §11.1, §15): test tools pinned, installed outside the site, never shipped
export AXE_DIR="${AXE_DIR:-/tmp/dilia-qa}"
if [ ! -x "$AXE_DIR/node_modules/.bin/lighthouse" ]; then mkdir -p "$AXE_DIR" && (cd "$AXE_DIR" && npm init -y >/dev/null && npm i --no-audit --no-fund --silent axe-core@4.14.1 lighthouse@12.8.2 >/dev/null 2>&1); fi
step "Accessibility: axe on the key templates, light and dark, 1440 and 390 (zero serious/critical)" python3 dev/tests/test-axe.py
step "Lighthouse: SEO 100 and accessibility 95+ on every template (performance reported)" python3 dev/tests/test-lighthouse.py
echo; [ $fail = 0 ] && echo "GATE PASSED" || echo "GATE FAILED"
exit $fail
