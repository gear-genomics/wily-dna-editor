# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The Wily DNA Editor is a browser-only DNA sequence editor in plain JavaScript, without framework or backend. All calculation happens on the user's machine; a sequence leaves the browser only through the "Send to Primer3Plus" button.

## Working mode

- Work step by step: make one small change, explain it, then wait for the go before the next one. The maintainer wants to follow every change.

## Commands

There is no build step. The app runs straight from `client/src`, and the public sites serve these files as they are:

```
cd client/src && python3 -m http.server    # http://localhost:8000/
```

There is no linter.

## Tests

The suite runs only inside a browser: Settings tab, "Run Tests For All Functions", or `wdeLoadTestSeq('TA')` in the console. The result appears in the Test Output frame.

- Headless: serve `client/src` as above, drive Firefox through `geckodriver`, execute `wdeLoadTestSeq('TA')` and poll `window.frames['WDE_TEST_OUT'].document.body.innerText` for `Finished Tests`.
- Use a separate browser profile. A run resets the saved settings and replaces the feature library in `localStorage` until it has finished.
- Single tests cannot be selected: `wdeTestAll()` is one sequence, and tests reuse the state left by earlier ones.
- Prefer Firefox, Chrome skips the `wdeFindRE()` test on the large GenBank file.
- Expected results are literal HTML, SVG, JSON and GenBank strings in `wdeTestDataString_NNN()`, so any change to generated markup fails a test. The checkbox next to the button downloads expected (`_A_LIB`) and current (`_B_CUR`) output; the `if (0)` blocks in `wdeTestOutComp()` write a new expected string.
- File download and upload are not covered; `developers/notes/test_results.txt` lists the manual check.

## Architecture

`client/src/index.html` contains all tabs, `static/js/wilyDNAEditor.js` all logic. `static/js/wilyDNAEditorTestSuite.js` is loaded at run time. Styles are in `wilyDNAEditor.css`; `gear.css` is not used by any page.

- **Global names are the interface.** `wilyDNAEditor.js` is a classic script, not a module. Inline handlers in the HTML, handlers inside iframes (`parent.wde...`) and the test suite look up functions and top-level `var`s by name. Follow the `window.name = name;` pattern for new functions and keep existing names, including misspelled ones such as `wdePopulateEnzmes`.
- **The sequence lives in the DOM**, in the editable iframe `WDE_RTF`. Read it with `wdeCleanSeq(window.frames['WDE_RTF'].document.body.innerHTML)`, write it back through `wdeFormatSeq()`. The letter `X` marks selection borders during edits and is stripped from every sequence.
- **Every sequence edit** must call `wdeSequenceModified()` (drops found restriction sites), move the features (`wdeFeatSplitAtLoc`, `wdeFeatModifyBetween`, `wdeFeatShiftAfterLoc`), then sort them with `wdeFeatListSort` and repaint. `wdePasteEvent()` shows the complete order.
- **State is global arrays with positional columns**, documented at the top of the file. Feature locations stay GenBank strings like `complement(join(1..20,40..60))` and are always 1-based, whatever index the user displays (`wdeZeroOne`).
- **Parallel code:** Features and Feature Library tab (`...FFeat...` / `...FLib...`, `wdeReadFile` / `wdeReadLibFile`, `wdeSaveGenBank` / `wdeSaveLibFile`), and the site search in `wdeFindUserSeq` / `wdeFindREOnSeq`. A fix in one usually belongs in the other.
- **A new setting** touches `wdeLoadLocalStorage`, `wdeSettingsToString`, `wdeStringToSettings` and `wdeResetInterface`.
- **`wdeSendP3P()`** posts `SEQUENCE_ID` and `SEQUENCE_TEMPLATE` to `/api/v1/upload` of the Primer3Plus server (github.com/primer3-org/primer3plus, `server/server.py`).
- **Version:** `wdeVVersion` in `wilyDNAEditor.js` is the one shown to users; the version in `package.json` is unused.

## Generated tables

The `wdePopulate...` functions at the end of `wilyDNAEditor.js` come from Perl scripts. Do not edit them by hand: change the input, run the script inside `developers/scripts` (it reads and writes the current directory) and paste the output.

| Script | Input | Output | Function |
| --- | --- | --- | --- |
| `Create_Array_from_Rebase.pl` | `allenz.txt` | `array_temp.txt` | `wdePopulateEnzmes` |
| `Create_Array_to_Translate.pl` | `gc.prt` | `array_trans.txt` | `wdePopulateTranslation` |
| `Create_Array_from_Features.pl` | `array_features_curated.txt` | `array_features.txt` | `wdePopulateFeatureColors`, `wdePopulateFeatRegColors` |

- `Features.pl` writes `array_features.txt` too and replaces the generated colors with an empty template.
- Line order in `array_features_curated.txt` is the sort order of features in the list and in saved GenBank files.
- New enzymes sensitive to Dam/Dcm methylation must also be added to `wdeSetDamDcmMeth()`.

## Optional Parcel build

`client/package.json` also defines a Parcel build, which the public sites do not use. From `client/` (Node 20 or >= 22): `npm ci`, then `npm run build` (writes `client/dist/`) or `npm run dev` (dev server, opens a browser).

- Parcel emits only what is reachable from `index.html`. `postbuild` copies the test suite; `robots.txt`, `sitemap.xml` and `gpl-3.0.txt` do not reach `dist/`.
- The HTML minifier drops default attributes such as `type="text"`. Code that should work in the build has to read DOM properties (`element.type`) instead of `getAttribute()`.
- The test suite does not load under `npm run dev`: the dev server answers the request for the test script with `index.html`.
