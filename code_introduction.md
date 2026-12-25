# How the code works

An introduction for everybody who wants to understand or change the Wily DNA Editor. It helps if
you have written small programs before, for example in Python. You need to know neither JavaScript
nor molecular biology: section 1 has the minimum of biology, section 11 compares JavaScript with
Python. You do not have to read everything. After sections 1 to 5 you know the plan of the
program, sections 6 to 10 explain one part each. In section 13 you can change the program yourself.

All examples use the plasmid pBR322, which the button "Load Example" on the main tab opens. The
numbers are from version 1.5.0. The rules for changes are in `CLAUDE.md`.

## 1. What the program does

Wily opens a DNA sequence, lets the user change it, finds restriction sites, draws maps, translates
into proteins and saves the result. All this happens in the browser, no server calculates anything.
The sequence only leaves the computer with the button "Send to Primer3Plus".

### The minimum of biology

**To the program, DNA is a text** of the letters A, C, G and T, the *bases*. Six more things decide
what happens in the code:

- **Two strands.** Every base has a partner on the other strand: A and T, C and G. The other strand
  is read in the opposite direction. So you get it by reading the text backwards and replacing each
  letter by its partner: `ATGC` becomes `GCAT`. This is the *reverse complement*.
- **Rings.** Plasmids are small rings of DNA. A file has to begin somewhere, but a ring has no
  beginning: behind the last base comes the first one again. Many special cases in the code have
  this reason. The comments call it "over the start of a ring".
- **Features.** A file can describe parts of the sequence, for example genes. Every feature has a
  type, a location like `86..1276` and a name.
- **Restriction enzymes** cut DNA at a short sequence, their *site*. EcoRI cuts `G^AATTC`, the `^`
  shows where. A *digest* is the mixture of all pieces. In a gel the short ones run farther than
  the long ones.
- **Codons.** Three bases together, a codon, stand for one amino acid of a protein. A part from a
  start codon (ATG) to the next stop codon (TAA, TAG or TGA) can be a protein: an *open reading
  frame*, ORF.
- **Letters for several bases.** N stands for any base, R for A or G, and so on. The complete list
  is on the tab Restriction Sites.

## 2. Where is the code?

| File | What it does |
|---|---|
| `site/index.html` | the page: tabs, buttons and fields, without any JavaScript |
| `site/static/js/wilyDNAEditor.js` | the whole program |
| `site/static/js/wilyDNAEditorTestSuite.js` | the tests, see section 12. The page loads them only when they are needed |
| `site/static/css/wilyDNAEditor.css` | the look of all pages |
| `site/help.html`, `site/about.html` | help for users, version and license |
| `site/v1_3_2/`, `site/v0_9_13/` | old versions, they stay as they are |
| `developers/scripts/` | Perl scripts that make the tables at the end of the program |
| `cgi_bin/` | counts on a server how often Wily is started |

There is no build step and no framework, the browser runs these files as they are. To start Wily,
type `python3 -m http.server` in the folder `site` and open http://localhost:8000/.

Lines like `// ----- Undo -----` divide the program into sections, here roughly in their order:

| Section | What it does |
|---|---|
| State | everything the program remembers, see section 4 |
| Start and tabs, Load the test suite, Connect the page with the program | gets everything ready, see section 3 |
| Settings | what stays in the browser for the next time, see section 10 |
| Sequence and selection in the main field, Change the sequence, Undo | the heart of the editor, see section 5 |
| Main field: draw it again, clipboard and keyboard | takes what the user types and pastes, see section 5 |
| Primer3Plus and new window, Read files, Write files | FASTA and GenBank files, see section 9 |
| Buttons that change the sequence | upper and lower case, reverse complement |
| The features follow the sequence, Locations | features after a change, see section 6 |
| Main field: the sequence with its colors, Main field: the colors of the features | make HTML of the sequence |
| Clean the text of files and fields | leaves only the bases of a text |
| Tabs Features and Feature Library, Feature library | lists, fields and buttons of both tabs, see section 10 |
| Search restriction sites, Choose enzymes, Digest, Map | see section 7 |
| Translate, Genetic code and single bases | see section 8 |
| Switches | buttons that go through a few values, like Circular and Linear |
| Example file, Generated tables | data: pBR322, enzymes, genetic codes, colors |

To find a function, search for its name, for example `function wdeFindSites`. The comment at its
start tells what it does. Nearly all names begin with `wde`, and the next letters often tell where
the function belongs: `wdeLoc...` changes locations, `wdeDig...` belongs to the digest, `wdeMap...`
to the map, `wdeTrans...` to the translation, and `wdeTG...` toggles a switch.

## 3. The plan: the program waits

A small script runs from the first line to the last one, and then it is finished. This program
works in a different way. At the start it gets everything ready, and then it waits. When the user
clicks a button or presses a key, the browser calls a function. The function does its work, and
the program waits again.

```
the browser has read the page
└── wdeActivateStartup
    ├── wdeConnectPage              which button calls which function
    ├── wdePopulateEnzmes, ...      fill the tables: enzymes, genetic codes, colors
    ├── wdeDrawEnzymes, ...         draw the lists for the first time
    └── wdeLoadLocalStorage         settings and library from the last time
```

The buttons in `index.html` only have an id. `wdeConnectPage()` has one line for each of them:

```js
wdeConnect('wdeUpToLowButton', 'click', wdeUpToLow);
wdeConnect('wdeSelREselUniqueButton', 'click', wdeSelREsel, 'E', 1);
```

The second line means: after a click on the button Unique, call `wdeSelREsel('E', 1)`. So if you
want to know what a button does, look there first.

There are two kinds of functions. Those behind buttons read the fields and the state, let others
calculate and show the result. Those that calculate get everything as parameters and return a
result, they know nothing about the page. The button "Digest as Gel Picture" shows how they work
together:

```
wdeDigAsGelPic                      behind the button
├── wdeDigHasFragments              is there something to show? Otherwise a message
├── wdeDigCreateSVG                 reads the fields of the page
│   ├── wdeDigMarker                calculates the bands of the marker from its text
│   ├── wdeDigCleanDigList          reads which enzymes are selected
│   │   ├── wdeDigCuts              calculates all cuts of these enzymes
│   │   └── wdeDigFragments         calculates the pieces between the cuts
│   └── wdeDigGelSVG                calculates the picture
└── wdeDigShowSVG                   shows it on the tab Digest
```

Functions that calculate can be tried on their own. Open the page, press F12 and type into the
console:

```
> wdeReverseComplement("ATGC")
"GCAT"
> wdeFindSites("acgaattcgt", "G^AATTC", 0)
{count: 1, positions: ";3,6", cuts: ";3"}
```

## 4. What the program remembers

Everything that has to survive from one click to the next stands at the top of the program. What
belongs together is in one object, in Python it would be a dictionary:

| Name | Content |
|---|---|
| `wdeFile` | the open file: the sequence `wdeFile.seq`, its name and date, and if it is a ring (`circular`) |
| `wdeView` | how the main tab shows it: numbers, colors, marked sites, the selection |
| `wdeDig`, `wdeTrans` | the switches of the digest and the map, and of the tab Translate |
| `wdeStates` | the states for Ctrl+Z, see section 5 |
| `wdeFeatures` | the features of the sequence |
| `wdeFeatureLib` | the features of the library, each with its own sequence |
| `wdeEnzy`, `wdeUser` | the restriction enzymes, and the own sequence of the user with the same columns |

Features and enzymes are lists of lists, like the rows of a table. The columns only have numbers,
which are explained at the top of the program. Try it with "Load Example" and "Find All Restriction
Sites":

```
> wdeFeatures[5]
["gene", "86..1276", "tet", "E", "D", "D", "D", "", "/gene=\"tet\"\n", 1]
> wdeEnzy[120]
["EcoRI", "G^AATTC", 0, 1, ";4359,6", "N", ";4359"]
```

So `wdeFeatures[5][1]` is the location of this gene, `wdeFeatures[5][2]` its name, and
`wdeEnzy[120][3]` tells that EcoRI has one site.

### Four ways to count

The most common mistake in such a program is to be wrong by one. Four ways to count appear in the
code:

| What | Example | Meaning |
|---|---|---|
| Location of a feature | `86..1276` | the first and the last base. The first base of the sequence has the number 1 |
| Selection, `wdeGetSelBases()` | `[85, 1276]` | how many bases are in front of both ends, like the slice `seq[85:1276]` in Python |
| Cut of an enzyme, `wdeEnzy[120][6]` | `;4359` | how many bases are in front of the cut |
| Place of a site, `wdeEnzy[120][4]` | `;4359,6` | number of the first base as in a location, then the length |

The first two rows are the same bases. The user can choose if the first base is shown as 1 or 0
(`wdeView.zeroOne`). This only changes what is shown, never the values in the state.

## 5. The way of a letter

This is the heart of the editor. What happens if the cursor stands behind base 100 and the user
presses the key G?

The main field is an iframe, a page inside of the page, in which the browser lets the user write.
But the text in it is not the sequence. It is only a picture of it, with numbers, spaces and colors:

```html
    1  ttctcatgt<a data-info="0" style="background-color:#e6ac00">t tgaca</a>gctta tcatcgataa
```

The sequence itself is in the variable `wdeFile.seq`. If the browser wrote the G into the field,
the variable and the features would not know about it. Luckily the browser reports every change
before it happens, with the event `beforeinput`. The program stops the browser and does the change
in its own way:

```
key G
└── wdeBeforeInputEvent                 stops the browser
    ├── wdeGetSelBases                  where is the cursor? [100, 100]
    └── wdeReplaceBases(100, 100, "g")
        ├── wdeKeepState                a copy of everything for Ctrl+Z
        ├── wdeFeatSplitAtLoc           cuts all features at both ends of the change
        ├── wdeFeatDeleteBetween        leaves out what lies between the ends
        ├── wdeFeatShiftAfterLoc        moves everything behind
        └── wdeFinishEdit
            ├── wdeSequenceModified     forgets the found sites, they are somewhere else now
            ├── wdeSetSeq               keeps the new sequence and shows it
            └── wdeSetSelBases          puts the cursor behind the G
```

The features before and after:

| Feature | Before | After |
|---|---|---|
| promoter | `10..15` | `10..15` |
| gene tet | `86..1276` | `86..100` and `102..1277`, both with "partial" in the note |
| gene rop | `1915..2106` | `1916..2107` |

Backspace, paste and cut take the same way. `wdeReplaceBases(start, end, bases)` replaces the bases
between `start` and `end`. To insert is to replace nothing by something, and to delete is to replace
something by nothing. So only one function has to be right.

**From the cursor to a number.** The browser only knows a place in the HTML: this piece of text,
that letter. `wdeRangeBases()` takes the whole text from the start of the field to this place,
throws away everything that is no base and counts the rest. `wdeFindBase()` goes the other way: it
walks through the text until it has counted enough bases.

**Undo.** The browser can take nothing back, because it has done nothing. So `wdeKeepState()` puts a
copy of the sequence, the features and the selection into a list before every change. Ctrl+Z takes
the last copy out of this list and shows it again. Nobody has to know how a change is taken back.
But every new function that changes something has to call `wdeKeepState()` first.

**Changes that can not be stopped.** They come from input aids, for example for Chinese, and from
Firefox when it opens a closed tab again. Then the browser writes into the field, and
`wdeInputEvent()` compares it with the variable afterwards. It does the difference again with
`wdeReplaceBases()`.

## 6. Locations

A location is a text, written as in GenBank files:

| Location | Meaning |
|---|---|
| `86..1276` | the bases 86 to 1276 |
| `complement(44..49)` | on the other strand |
| `join(1..20,40..60)` | two parts that belong together |
| `<1..20` | begins somewhere in front of base 1 |
| `4361^1` | between two bases, here between the last and the first one of a ring |
| `join(11..20,J00194.1:100..202)` | the second part is in another entry of GenBank |

These forms can stand inside of each other. To cut or turn a location, `wdeLocParse()` takes it
apart, and `wdeLocWrite()` makes a text of the parts again. The parts are in the order in which the
feature is read. On the other strand this is from the back to the front:

```
> wdeLocParse("complement(join(1..5,8..9))").parts
[{isRev: true, first: 8, last: 9, ...}, {isRev: true, first: 1, last: 5, ...}]
> wdeLocSplit("complement(join(1..20,40..60))", 50)
["complement(join(1..20,40..50))", "complement(51..60)"]
```

Nobody needs all this just to move a location. `wdeLocShift()` only changes the numbers in the text.

A feature **over the start of a ring** has two parts, like `join(4300..4361,1..20)`. For the map and
the library it is easier to count on behind the end: `wdeLocOverStart()` makes `4300..4381` of it,
and `wdeLocIntoRing()` goes back.

## 7. Restriction sites, digest and map

### From the site to the hits

`wdeSitePattern()` makes a regular expression of a site. Every letter becomes a pair of brackets
with the letters that fit there. In `GTMKAC`, the site of AccI, M stands for A or C and K for G or
T:

```
/(?=[g][t][acm][gtk][a][c])/g
```

A letter of the sequence only fits if the site allows all bases that it can stand for. An N in the
sequence can be anything, so it only fits an N of the site.

`wdeFindSites()` uses this pattern. Three things make it more difficult:

- **The other strand.** The program does not turn the sequence. It turns the site and searches it in
  the same text. For 195 of the 248 enzymes both are the same, like `GAATTC`, then one search is
  enough.
- **The ring.** EcoRI has one site in pBR322, and it lies over the start: the sequence ends with
  `gaa` and begins with `ttc`. Therefore the first bases are written once more behind the last one
  before the search, for a site of six bases five of them.
- **Methylation.** Bacteria mark some places of their DNA, and 36 of the enzymes can not cut a
  marked site. For these enzymes `wdeMaskMethyl()` writes an `x` in the place of the marked bases:
  `gatc` becomes `gxxc`. An x fits nothing, so these sites are not found.

### From the hits to the gel

For 52 enzymes numbers tell where they cut: `GAGGAG(10/8)` is cut 10 bases behind the site, on the
other strand 8. `wdeDigCutPosFor()` and `wdeDigCutPosRev()` turn such a text into the distance from
the start of the site to the cut: here 16 if the site is found as it is written, and −8 if it is
found on the other strand.

`wdeDigFragments()` sorts all cuts, and every fragment goes from one cut to the next one. In a ring
the first one begins at the last cut. EcoRI cuts behind base 4359 and BamHI behind base 375:

| Fragment | Length | Weight, if the ring has 500 ng |
|---|---|---|
| from BamHI to EcoRI | 4359 − 375 = 3984 | 456.78 ng |
| from EcoRI over the start to BamHI | 375 − (4359 − 4361) = 377 | 43.22 ng |

The place of a band in the gel depends on the logarithm of the length (`wdeDigCleanBands()`):

```
place = 1900 - 450 * log10(length)
```

The place counts from the top, so the short fragment (740) has run farther than the long one (279).
The heavier a band is the darker it is drawn.

### The map

All pictures are SVG: a text that describes lines, circles and letters. So the functions that draw
only put texts together. `wdeMapRing()` draws the round map, `wdeMapLine()` the linear one.

The difficult part is the names around the ring, because they need more space than their places.
`wdeMapRingNames()` divides the ring into quarters. In each one it begins at the side and goes up
or down from name to name. A name that would touch the one before is moved on in the same
direction. So the names keep their order, and no line to the ring crosses another one.

## 8. Translation

Three bases are one amino acid, but at which base does the first codon begin? There are three
possibilities on each strand, the six *frames*. `wdeTransFrames()` translates all of them.

A genetic code is a text with 64 letters, one for each codon (`wdeTranslate`). To find the right
one, the bases get numbers: T (in RNA: U) is 0, C is 1, A is 2 and G is 3. For ATG this gives
2 · 16 + 0 · 4 + 3 = 35, and letter 35, counted from 0, is M, the amino acid methionine:

```
FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG
                                   ^ 35
```

A `*` is a stop. `wdeTransMarkOrfs()` goes through each frame in reading direction: behind a start
codon everything belongs to an ORF, up to the next stop codon.

In a ring an ORF can go on over the start, but then the frame changes. pBR322 has
4361 = 3 · 1453 + 2 bases, so frame 1 goes on as frame 2 (`wdeTransNextFrame()`). In the translation
an arrow at the end shows this: `1 -> 2`.

The longest ORF in the list is `pBR322_86_396_F`: it begins at base 86, has 396 amino acids and is
read forward. With the stop codon these are 397 codons or 1191 bases, up to base 1276. This is
exactly the gene tet of the file: `86..1276`.

## 9. Files

A FASTA file has a line with `>` and the title, then comes the sequence. A GenBank file also has a
header and the features. `wdeParseGenBank()` reads it line by line and remembers in `part` where it
is. `wdeGenBankText()` writes it. An ordinary file is the same after reading and saving, the tests
check this with a small and a large one.

GenBank has no place for colors and names that the user has chosen. Wily writes them into the note,
so that other programs can still read the file. After the gene tet got another color and the name
`my tet (new)`, it is saved like this:

```
     gene            86..1276
                     /note="forCol(ffcc00)
                     tag(my tet (new\))"
                     /gene="tet"
```

`wdeGenBankNote()` writes these words and `wdeProcessGenebank()` takes them out of the note again.
The `\` protects the bracket, otherwise the name would end there. A feature without `tag()` gets its
name from the first of these qualifiers that it has: `gene`, `product`, `label`, `standard_name`,
`allele`, `ApEinfo_label`, `note`.

Whatever comes from a file, the clipboard or the main field goes through `wdeCleanSeq()`. It only
leaves the letters for bases, and U becomes T.

## 10. Features, library and settings

**Two tabs, one program.** Features and Feature Library have the same fields and buttons. The
functions behind them get `wdeFeatTab` or `wdeLibTab` as parameter. In both, `tab.feature` is a copy
of the chosen feature. The fields only change this copy, and "Save Changes" writes it into the list.

**The library.** "Add Feature to Library" keeps a feature together with its bases
(`wdeLibExtractFeature()`). "Annotate Sequence" looks for these bases on both strands of the open
sequence and adds a feature for every place (`wdeAnnotateSequence()`).

**Clicks in lists.** The lists are written as new HTML after every change, and everything that was
connected with an old line is lost. So not the lines have a function, but the whole list has one.
Each line carries its number, for example `data-feature="5"`, and the function reads it
(`wdeFeatListClickEvent()`).

**Settings.** The table `wdeSettings` has an entry for each of the 11 settings: its name in the
settings file, its key in the browser, its start value and its field or button. Loading, saving and
"Reset Interface" go through this table, so a new setting only needs a new entry. The browser keeps
the settings and the library in `localStorage`, which is still there after it was closed.

## 11. JavaScript in this program, compared with Python

| JavaScript | Python | Remark |
|---|---|---|
| `const a = 5;`, `let b = 1;` | `a = 5`, `b = 1` | `let` can get another value later, `const` can not |
| `function add(a, b) { return a + b; }` | `def add(a, b): return a + b` | brackets instead of indentation |
| `if (a) { ... } else if (b) { ... }` | `if a: ... elif b: ...` | |
| `for (const x of list) { ... }` | `for x in list:` | |
| `for (let i = 0; i < 5; i++) { ... }` | `for i in range(5):` | `i++` is `i += 1` |
| `&&`, `\|\|`, `!`, `null` | `and`, `or`, `not`, `None` | |
| `a == b` | `a == b` | `"2" == 2` is true, in Python it is false. The program needs this, numbers from fields are texts |
| `["gene", "86..1276"]` | the same | a list |
| `{ name: "x", seq: "" }` | `{"name": "x", "seq": ""}` | `wdeFile.seq` is `wdeFile["seq"]` |
| `list.push(x)`, `list.length` | `list.append(x)`, `len(list)` | |
| `list.slice(0)` | `list[:]` | a copy |
| `const [first, last] = wdeLocRange(loc);` | `first, last = ...` | |
| `{ ...part, first: 1 }` | `{**part, "first": 1}` | a copy with one other value |
| `function f(id, ...args)` | `def f(id, *args):` | |
| `seq.substring(2, 5)` | `seq[2:5]` | |
| `text.split(",")`, `list.join(",")` | `text.split(",")`, `",".join(list)` | |
| `/^LOCUS/.test(text)` | `re.search("^LOCUS", text)` | is it in the text? |
| `/(\d+) bp/.exec(line)[1]` | `re.search(r"(\d+) bp", line).group(1)` | the part in brackets |
| `text.replace(/u/g, "t")` | `re.sub("u", "t", text)` | without `g` only the first place |

And what Python alone does not have, because it belongs to the browser:

| Example | Meaning |
|---|---|
| `document.getElementById("WDE_USER_SEQ").value` | the text in a field of the page |
| `element.innerHTML = text;` | shows the text as HTML in this element |
| `window.frames['WDE_RTF'].document.body` | the content of an iframe |
| `element.addEventListener("click", f);` | from now on the browser calls `f(event)` after every click |
| `event.preventDefault();` | the browser must not do what it usually does |
| `localStorage.setItem(key, text);` | keeps a text for the next time |
| `reader.onload = function(event) { ... }` | the browser reads the file in the background and calls this function when it is ready |
| `window.wdeUndo = wdeUndo;` | the function is global. Here it already is, the line only shows it |

## 12. The tests

The button "Run Tests For All Functions" on the tab Settings runs 99 tests in one or two seconds.
Use a separate browser profile for it, because the tests set the settings back to their start
values. A test does something with the program and compares the result with an expected text:

```js
    // Save Fasta: the title and the sequence in lines of 70 bases
    testName = "wdeSaveFasta()";
    wdeTestAddToOutput(testName + " - ");
    wdeTestLoadSmallGeneBank();
    currentTestOut = wdeSaveFasta();
    wdeTestOutComp(wdeTestDataString_005(), currentTestOut[1], "No", testName, downloadDiff);
```

The comment above each test in `wdeTestAll()` tells what it tests. The expected texts are at the end
of the file. They are the HTML, the SVG or the files that the program makes, so every change of
them is noticed. If the change is wanted, the expected text has to be changed too. The check box
beside the button saves both texts of a failed test, so that you can compare them.

## 13. Try it yourself

Work with a copy of the folder `site`. Search for the text in `wilyDNAEditor.js`, change it, save
the file and load the page again. Think first: what will happen?

| Search for | Change to | What to do | What happens |
|---|---|---|---|
| `if (i % 80 == 0) {` | `if (i % 60 == 0) {` | Load Example | 73 lines instead of 55. Selecting and typing still work, because the program counts bases and not places in the text. |
| `if (wdeStates.undo.length > 200) {` | `if (wdeStates.undo.length > 3) {` | Load Example, type five letters, press Ctrl+Z five times | Only three letters disappear, two stay. |
| `text += seq.substring(0, letters.length - 1);` | the same with `//` in front of it | Load Example, Find All Restriction Sites | EcoRI has 0 hits instead of 1. Now you know why the ring needs this line. |
| `if (frag > 99) {` | `if (frag > 499) {` | Load Example, select EcoRI and BamHI, Digest as Gel Picture | One band instead of two, and the marker has 15 bands instead of 19: the short fragments have run out of the gel. |
| `["gene","#ff3333","#ff3333","arrow"]` | `["gene","#3366ff","#3366ff","arrow"]` | Load Example, Show Features, Map | Genes are blue in the list and on the map. The main field stays as it was: both have the same bases there, and then the type that comes first in this table covers the other one, that is CDS. |
| `start: "KpnI, BstBI, HindIII, BamHI"` | `start: "EcoRI, PstI"` | Settings, Reset Interface | The field "Select by List" on the tab Restriction Sites has the new names. |

The colors are in a table that a script has made. To change them for good, change the input of the
script in `developers/scripts` and run it again.

A bigger project: a button that shows how much of the selected sequence is G or C. It needs three
changes. In `index.html`, add the button in front of `<a>Info:</a>&nbsp;`:

```html
      <input type="button" id="wdeShowGCButton" value="GC Content">&nbsp;
```

In `wdeConnectPage()`, below the line with `wdeCopyPasteButton`, connect it with a function:

```js
    wdeConnect('wdeShowGCButton', 'click', wdeShowGC);
```

And write this function, for example above the line `window.wdeCopyPaste = wdeCopyPaste;`:

```js
window.wdeShowGC = wdeShowGC;
function wdeShowGC() {
    // Shows how much of the selection is G or C, without a selection it is the whole sequence
    let bases = wdeGetSeq();
    const sel = wdeGetSelBases();
    if (sel && (sel[0] != sel[1])) {
        bases = bases.substring(sel[0], sel[1]);
    }
    const count = bases.replace(/[^gc]/gi, "").length;
    const percent = 100 * count / bases.length;
    document.getElementById('wdeInfoField').value = percent.toFixed(1) + " % GC in " + bases.length + " bp";
}
```

For pBR322 the info field shows `53.7 % GC in 4361 bp`, and `61.5 % GC in 1191 bp` for the gene tet.
Without a sequence it shows `NaN % GC in 0 bp`. Why? And how would you change that?

If nothing works any more, press F12 in the browser: the console shows the line with the error.
Often a comma or a bracket is missing. At the end run the tests. With the new button all of them
pass. After each change in the table above some fail, without the line for the ring it is 16. That
is correct: the program does something else now.

## 14. Where to start reading

1. The top of `wilyDNAEditor.js`: the words in the names and everything the program remembers.
2. `wdeConnectPage()`: which button calls which function.
3. `wdeReplaceBases()` and `wdeFinishEdit()`, then the functions that they call.
4. `wdeFindSites()` and `wdeDigFragments()`: short, and they only calculate.
5. `wdeFormatSeq()` and `wdeSeqHTML()`: how the main field gets its text and its colors.
6. `wdeLocParse()` and `wdeLocSplit()`: more difficult, with all the special cases of locations.

## 15. Words in the code

| In the code | Meaning |
|---|---|
| main field | the field with the sequence on the main tab, the iframe `WDE_RTF` |
| feature, tag | a described part of the sequence, and the name that is shown for it |
| qualifier | a line of a feature in a GenBank file, like `/gene="tet"` |
| location, `loc` | the place of a feature, like `complement(44..49)` |
| forward, reverse | on the strand as it is written, on the other strand |
| ring, circular | a sequence without beginning and end |
| over the start | from the last base of a ring on to the first one |
| site, RE, RS | the place where a restriction enzyme (RE) binds, the restriction site (RS) |
| hits | how many sites were found |
| cut | how many bases are in front of the place where the enzyme cuts |
| palindrome | a site that reads the same on both strands |
| Dam, Dcm | two enzymes of bacteria that mark DNA |
| fragment, band | a piece of a digest, and what is seen of it in the gel |
| marker | mixture of fragments with known lengths, for comparison |
| frame | one of the six ways to read a sequence in steps of three |
| codon, triplet | three bases that stand for one amino acid |
| ORF | open reading frame, from a start codon to the next stop codon |
| AS | amino acid |
| `sel` | the selection as `[start, end]`, or the value for a switch |
| `Foc` | focus: the feature that is chosen on its tab |
| `TG` | toggle: a switch goes to its next value |
| `M`, `L`, `E` | more, less, exactly: how many sites an enzyme should have |

## 16. Where the data come from

- The enzymes: R. J. Roberts, T. Vincze, J. Posfai, D. Macelis (2015): REBASE, a database for DNA
  restriction and modification. Nucleic Acids Research 43, D298–D299.
  [doi:10.1093/nar/gku1046](https://doi.org/10.1093/nar/gku1046)
- The genetic codes: [NCBI](https://www.ncbi.nlm.nih.gov/Taxonomy/taxonomyhome.html/index.cgi?chapter=tgencodes)
- Types of features, locations and qualifiers: the
  [Feature Table Definition](http://www.insdc.org/documents/feature-table) of GenBank, ENA and DDBJ

`developers/scripts` has the scripts that make the tables of the program from these files.
