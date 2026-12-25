# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The Wily DNA Editor is a browser-only DNA sequence editor in plain JavaScript, without framework or backend. All calculation happens on the user's machine; a sequence leaves the browser only through the "Send to Primer3Plus" button, and the usage counter (`wdeCountUp()`, `cgi_bin/wdeStatisticsCountOne.cgi`) gets only the version number.

## Working mode

- Make changes directly in the working tree, one step at a time, without asking for a go first. The maintainer reviews the diff and stages it or asks for changes.
- The same change in several places (old versions, parallel code, the same text elsewhere) is one step: find all places first, then do them together or ask once.
- The maintainer does not wait for long tests: run a quick one, report and go on. A long one runs in the background on a copy, only its problems are worth a message.
- Wily runs on the user's machine with the user's own data. It has to work and be robust, but it need not be hardened against every variation of input data; if it crashes, the user reloads.

## Commands

There is no build step. The app runs straight from `site`, and the public sites serve these files as they are:

```
cd site && python3 -m http.server    # http://localhost:8000/
```

- `.github/workflows/pages.yml` publishes `site` to GitHub Pages on every push to `main`.
- Keep links inside `site` relative, it is also served from a subfolder (`/wily-dna-editor/`).

There is no linter.

## Tests

The suite runs only inside a browser: Settings tab, "Run Tests For All Functions", or `wdeLoadTestSeq('TA')` in the console. The result appears in the Test Output frame.

- Headless: serve `site` as above, drive Firefox through `geckodriver`, execute `wdeLoadTestSeq('TA')` and poll `window.frames['WDE_TEST_OUT'].document.body.innerText` for `Finished Tests`.
- Use a separate browser profile. A run resets the saved settings and replaces the feature library in `localStorage` until it has finished.
- In that profile map `wily-dna-editor.com` and `primer3plus.com`, each with and without `www.`, to localhost (Firefox pref `network.dns.localDomains`): every page load calls the usage counter, and every upload leaves a file on the Primer3Plus server.
- Single tests cannot be selected: `wdeTestAll()` is one sequence, and tests reuse the state left by earlier ones.
- Prefer Firefox: only Firefox forgets the selection of the hidden main field, so only there the test for it can fail.
- Expected results are literal HTML, SVG, JSON and GenBank strings in `wdeTestDataString_NNN()`, so any change to generated markup fails a test. The checkbox next to the button downloads expected (`_A_LIB`) and current (`_B_CUR`) output; the `if (0)` blocks in `wdeTestOutComp()` write a new expected string.
- Every test has a comment above its `testName` in `wdeTestAll()` that tells what it tests. A new test gets one too.
- File download and upload are not covered; `developers/notes/test_results.txt` lists the manual check.

## Architecture

`site/index.html` contains all tabs, `static/js/wilyDNAEditor.js` all logic. `static/js/wilyDNAEditorTestSuite.js` is loaded at run time. Styles are in `wilyDNAEditor.css`; `gear.css` is not used by any page.

- **`code_introduction.md`** explains the program to readers who know neither JavaScript nor biology. It has to match the code: when a name, a section heading (`// ----- ... -----`) or a value of its examples changes, change it there too and measure the values again.
- **Global names are the interface.** `wilyDNAEditor.js` is a classic script, not a module. The test suite looks up functions and the variables at the top of the file by name. Follow the `window.name = name;` pattern for new functions and keep existing names, including misspelled ones such as `wdePopulateEnzmes`.
- **No JavaScript in the HTML.** `wdeConnectPage()` connects the tabs, buttons and fields of `index.html` with their functions. A new button gets an id, the name of its function plus `Button`, and a line there.
- **Generated lists** carry numbers in data attributes like `data-feature="3"` instead of handlers. One click function for every list reads them, for example `wdeFeatListClickEvent()`.
- **The sequence lives in `wdeFile.seq`**, the editable iframe `WDE_RTF` only shows it. Read it only with `wdeGetSeq()` and write it only with `wdeSetSeq()`, cleaned by `wdeCleanSeq()`. `wdeBeforeInputEvent()` stops every input in the field and does letters and deletions through `wdeReplaceBases()`; `wdeInputEvent()` takes over what cannot be stopped (input aids, Firefox opening a closed tab again).
- **Every sequence edit** starts with `wdeKeepState()`, moves the features and ends with `wdeFinishEdit()`. The functions that move them (`wdeFeatSplitAtLoc`, `wdeFeatDeleteBetween`, `wdeFeatReverseBetween`, `wdeFeatShiftAfterLoc`) get the list and return a new one, sorted with `wdeFeatListSort`. `wdeReplaceBases(start, end, bases)` does all of this, use it for new edits.
- **Undo:** `wdeKeepState()` has to be called before every change of the sequence or of `wdeFeatures`, it makes one step for Ctrl+Z. A change without it is lost when the user takes back an earlier one. After a change of `wdeFeatures` alone call `wdeUpdateColors()`.
- **Found sites** are forgotten by every edit (`wdeSequenceModified()`). Whatever shows them calls `wdeSelFoundCheck()` first, it searches again what is selected.
- **All state stands at the top of the file** and is explained there: `wdeFile` (the open file), `wdeView` (main tab), `wdeDig`, `wdeTrans`, `wdeStates` (undo), and the lists `wdeFeatures`, `wdeFeatureLib` and `wdeEnzy` with positional columns. A new variable goes into the object it belongs to. Functions that calculate get it as parameter, only those behind buttons and events read it. Feature locations stay GenBank strings like `complement(join(1..20,40..60))` and are always 1-based, whatever index the user displays (`wdeView.zeroOne`).
- **Features and Feature Library tab** share the functions behind their fields and buttons, these get `wdeFeatTab` or `wdeLibTab` as `tab`. Only the lists, saving and deleting are separate. After a change of a list the number of the chosen feature has to fit again: sort with `wdeTabSort()` or choose nothing with `wdeFeatFocUpdate(-1)` / `wdeLibFocUpdate(-1)`.
- **Parallel code:** `wdeLoadFile` / `wdeLoadLibFile` and `wdeGenBankText` / `wdeLibText`. A fix in one usually belongs in the other.
- **A new setting** is a new entry in `wdeSettings`, everything else reads this table. Keep `name` and `key` of the old entries, users have them in their settings files and browsers.
- **`wdeSendP3P()`** posts `SEQUENCE_ID` and `SEQUENCE_TEMPLATE` to `/api/v1/upload` of the Primer3Plus server (github.com/primer3-org/primer3plus, `server/server.py`). Send only tags Primer3Plus knows, it warns about every other field.
- **Version:** a new number goes into three places: `about.html` (shown to users), `wdeVVersion` in `wilyDNAEditor.js` (usage counter) and the script address in `index.html` (`?v=`, otherwise browsers run a new page with the old script from their cache).
- **Old versions** in `site/v1_3_2/` and `site/v0_9_13/` stay online as they are: change them only when the maintainer asks. 1.3.2 shares the `wde_` keys in `localStorage` with the current version, so a new storage format needs new key names.
- **Text from users** goes into `replace()` only through a function (`function() { return text; }`): in a replacement string `$&`, `$'`, `` $` `` and `$$` have a meaning.
- **Variables** are `const`, or `let` if their value changes, declared in the smallest block. The program has no `var` any more, the test suite still has.
- **Indentation:** spaces, never tabs (4 in JavaScript and Perl). Only `array_features_curated.txt` and the table inside `Create_Array_from_Features.pl` need tabs, as column separators.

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
