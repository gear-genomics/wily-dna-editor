"use strict";

// Copyright (c) 2017
// Andreas Untergasser. All rights reserved.
// 
//     This file is part of the the Wily DNA Editor suite and libraries.
// 
//     The the Wily DNA Editor suite and libraries are free software;
//     you can redistribute them and/or modify them under the terms
//     of the GNU General Public License as published by the Free
//     Software Foundation; either version 2 of the License, or (at
//     your option) any later version.
// 
//     This software is distributed in the hope that it will be useful,
//     but WITHOUT ANY WARRANTY; without even the implied warranty of
//     MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
//     GNU General Public License for more details.
// 
//     You should have received a copy of the GNU General Public License
//     along with this software (file gpl-2.0.txt in the source
//     distribution); if not, write to the Free Software
//     Foundation, Inc., 51 Franklin St, Fifth Floor, Boston, MA 02110-1301 USA
// 
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
// "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
// LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
// A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
// OWNERS OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
// SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
// LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
// DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
// THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
// (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
// OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

// The whole program of the Wily DNA Editor, index.html only has its fields and buttons.
// The file code_introduction.md explains how it works.
//
// Lines like "// ----- Undo -----" divide the program into sections. The comment at the start of a function tells
// what it does. The line window.name = name in front of it says that it is global: the test suite calls the
// functions by these names, so they have to stay.
//
// Words in the names and comments:
//   main field     the sequence on the main tab, the iframe WDE_RTF
//   feature        a described part of the sequence like a gene. Its tag is the name that is shown
//   location, loc  the place of a feature as text like complement(join(1..20,40..60)), always counted from 1
//   site, RE, RS   where a restriction enzyme (RE) binds, the restriction site (RS)
//   cut            where it cuts, as the number of bases in front of this place
//   ring           a circular sequence. Behind its last base comes the first one again: "over the start"
//   ORF            open reading frame, a part that can be a protein, from a start codon to the next stop codon
//   AS             amino acid
//   TG             in names: toggle, switches a button to its next value
//   Foc            in names: focus, the feature that is chosen on its tab

// Set here the version, and also in about.html and behind ?v= in index.html
const wdeVVersion = "1.5.0";

// Link to Primer3Plus
const uploadTargetP3P = "https://www.primer3plus.com/primer3plus/api/v1/upload";

// ----- State: everything Wily has to remember -----
// What belongs together stands in one object. Functions that calculate get these values as parameters, only those
// behind buttons and events read them here

// The open file, the names are the same as in wdeParseGenBank() and wdeGenBankText()
//   name:     from the LOCUS line, with the spaces behind it
//   date:     from the LOCUS line, with the division in front of it
//   molType:  from the LOCUS line, like DNA, mRNA or ss-RNA
//   header:   the lines between DEFINITION and FEATURES
//   seq:      the sequence, only bases, see wdeGetSeq() and wdeSetSeq()
//   circular: 1 for a ring, 0 for a linear sequence
let wdeFile = wdeEmptyFile();

// How the main tab shows the sequence
const wdeView = {
    zeroOne: 1, // The number of the first base, 0 or 1. It counts for all tabs
    numbers: 1, // 1 = with numbers and spaces between the bases
    showFeatures: 0, // 1 = the features are colored
    transparent: 0, // 1 = the colors of features at the same place are mixed
    featChanges: [], // For every base if the color of the features changes there, see wdeFeatChanges()
    showSites: 0, // 1 = the restriction sites are marked
    siteNotes: [], // For every base the names of the marked restriction sites, see wdeSiteNotes()
    info: [], // What a click on a color shows
    // [][0] = text
    // [][1] = number of the feature, -2 for a restriction site
    selected: null // The selection as in wdeGetSelBases(), see wdeKeepSelection()
};

// Restriction sites and digest
const wdeDig = {
    damDcm: 1, // 1 = Dam/Dcm methylation protects sites
    bandsBlack: 0, // 1 = black bands in the gel, 0 = like their amount of DNA
    showFeatures: 1, // 1 = the map shows the features
    choice: "X" // What the tab shows
    //  L - Digest as List
    //  G - Digest as Gel Pic
    //  M - Map
    //  U - Map + Unique
    //  X - Nothing Selected
};

// The tab Translate
const wdeTrans = {
    code: 0, // Number of the genetic code in wdeTranslate
    letter: 1, // 0 = 1 Letter As, 1 = 3 Letter As
    frameNr: 6, // Valid: 1, 3, 6
    revComp: 1, // 1 = with the bases of the other strand
    orfView: 0, // 1 = list of the ORFs, 0 = the frames
    orfSortSize: 1, // 1 = ORFs sorted by size, 0 = by position
    orfStart: 2, // Count positions from 0, from 1 or 2 = like in the sequence
    seq: "", // The part that was translated
    circular: 0, // 1 = the whole ring
    start: 0 // Number of bases in front of the translated part
};

// For Ctrl+Z, one state for every change, see wdeKeepState()
const wdeStates = {
    undo: [],
    // [][0] = sequence
    // [][1] = copy of wdeFeatures[]
    // [][2] = cursor or selection as in wdeGetSelBases()
    redo: [] // The same with the changes taken back
};

// The tabs Features and Feature Library have the same fields and buttons. The functions behind them get
// one of these two as tab
const wdeFeatTab = { fields: "WDE_FEAT_", repaint: wdeFeatFocRepaint, feature: wdeEmptyFeature(""), number: -1 };
const wdeLibTab = { fields: "WDE_LIB_", repaint: wdeLibFocRepaint, feature: wdeEmptyFeature(""), number: -1 };
// fields = start of the ids of the fields, like WDE_FEAT_TAG and WDE_LIB_TAG
// repaint = draws the list and the fields
// feature = the one in the fields, columns as in wdeFeatures[]. A copy, "Save Changes" puts it into the list
// number = its number in the list, -1 for a new one

let wdeFeatures = [];
let wdeFeatureLib = [];
// http://www.insdc.org/documents/feature-table
// [][0] = key
// [][1] = location string as in genebank file
// [][2] = tag for display
// [][3] = tag source
//           U = user supplied
//           E = extracted from feature
//           D = the user pressed "Set Default", the same as E
// [][4] = forward color (D for default)
// [][5] = reverse color (D for default)
// [][6] = draw shape: arrow, box or D for default, then it is the shape of the type in wdeFeatColor
// [][7] = Note with wde tags stripped, like /note="text". If the file has several notes, it is the first one
// [][8] = all other qualifiers, the lines of the file with \n behind each. In a typed text the last \n can be missing
// [][9] = 1 show feature / 0 hide feature
// [][10] = sequence if used in library function
const wdeEnzy = [];
// [][0] = name
// [][1] = sequence
// [][2] = Selected
// [][3] = Number of occurences in sequence, "-" before the search
// [][4] = Positions, always counted from 1. The text ;11,6;40,6 means two sites of 6 bases at 11 and 40
// [][5] = Dam/Dcm:
//       N = no Dam/Dcm
//       A = Dam
//       C = Dcm
//       D = Dam and Dcm
// [][6] = Cut positions in forward. The text ;11;40 means two cuts behind 11 and 40 bases
let wdeUser = [];
// same as wdeEnzy[] with the user seq

// Tables that never change, the functions wdePopulate...() at the end of this file fill them
const wdeTranslate = [];
// [][0] = name
// [][1] = translation, one letter for each of the 64 codons, see wdeTranslateTripToAs()
// [][2] = start, the same with M for every start codon
const wdeFeatColor = [];
// [][0] = key
// [][1] = forward color
// [][2] = reverse color
// [][3] = shape on the map, arrow or box
const wdeFeatRegColor = [];
// same as wdeFeatColor[] for the classes of regulatory features

// The test suite
let testInstr = 0; // 1 = its script is loaded
let wdeInTestRun = 0; // 1 = it is running, then saving gives the text back instead of a file

// ----- Start and tabs -----

// The program starts when the browser has read the page
document.addEventListener("DOMContentLoaded", function() {
  wdeActivateStartup();
  wdeCountUp();
  browseTabFunctionality('WDE_main_tab');
});

// The sequence is only in the memory of this page, so the browser asks before it closes or reloads it
window.addEventListener("beforeunload", function(e) {
  const seq = wdeGetSeq();
  if (seq != "") {
    e.preventDefault();
    e.returnValue = "";
  }
});

window.browseTabFunctionality = browseTabFunctionality;
function browseTabFunctionality(tab) {
  // Opens a tab and hides all others, tab is the id of its div
  wdeKeepSelection();
  browseTabSelect(tab,'WDE_sel_main_tab','WDE_main_tab');
  browseTabSelect(tab,'WDE_sel_restriction_sites','WDE_restriction_sites');
  browseTabSelect(tab,'WDE_sel_digest','WDE_digest');
  browseTabSelect(tab,'WDE_sel_translate','WDE_translate');
  browseTabSelect(tab,'WDE_sel_features','WDE_features');
  browseTabSelect(tab,'WDE_sel_feature_lib','WDE_feature_lib');
  browseTabSelect(tab,'WDE_sel_Settings','WDE_settings');
  // Firefox forgets the selection of the hidden main field, so the kept one is set again
  if ((tab == 'WDE_main_tab') && wdeView.selected) {
    wdeSetSelBases(wdeView.selected[0], wdeView.selected[1], true);
  }
}

function browseTabSelect(sel,btn,tab) {
  // Shows one tab if it is the chosen one (sel), else hides it. btn is the id of its button in the menu. The button
  // of the open tab lies over the line below, so both look like one piece
  const button = document.getElementById(btn);
  const tabField = document.getElementById(tab);
  if (sel == tab) {
    button.style.background="rgb(255, 255, 230)";
    button.style.position="relative";
    button.style.top="2px";
    button.style.zIndex="1";
    tabField.style.display="inline";
  } else {
    button.style.background="white";
    button.style.position="static";
    button.style.top="0px";
    button.style.zIndex="0";
    tabField.style.display="none";
  }
}

window.wdeKeepSelection = wdeKeepSelection;
function wdeKeepSelection() {
    // Browsers forget the selection when the main tab is hidden, then the kept one stays
    const mainTab = document.getElementById('WDE_main_tab');
    if (mainTab && (mainTab.style.display != "none")) {
        wdeView.selected = wdeGetSelBases();
    }
}

// ----- Load the test suite -----

window.wdeLoadTestSeq = wdeLoadTestSeq;
function wdeLoadTestSeq(size) {
    // The buttons for developers on the tab Settings. size is SF or LF for the small or large FASTA test sequence, SG
    // or LG for the GenBank ones, TG compares the sequence with the large GenBank one, TA runs all tests. All this is
    // in the script of the test suite. It is loaded now and needs some time, so its functions are called again and
    // again until they are there
    window.frames['WDE_TEST_OUT'].document.body.innerHTML = "<pre>\nLoading Test Scripts...\n</pre>";
    wdeLoadTestScripts();
    if (size == "SF") {
        wdeKeepTryingFunction("wdeTestLoadSmallSeq", "");
    } 
    if (size == "LF")  {
        wdeKeepTryingFunction("wdeTestLoadLargeSeq", "");
    }
    if (size == "SG")  {
        wdeKeepTryingFunction("wdeTestLoadSmallGeneBank", "");
    }
    if (size == "LG")  {
        wdeKeepTryingFunction("wdeTestLoadLargeGeneBank", "");
    }
    if (size == "TG")  {
        wdeKeepTryingFunction("wdeTestForLargeGB", "");
    }
    if (size == "TA")  {
        wdeResetInterface();
        wdeKeepTryingAllTests();
    }
}

window.wdeKeepTryingFunction = wdeKeepTryingFunction;
function wdeKeepTryingFunction(funct, cont) {
    // Calls the function with the name funct, cont are its parameters as text. While the script is loading this
    // fails, then it tries again
    try {
        eval(funct + "(" + cont + ");");
    } 
    catch (e) {
        setTimeout(function() { wdeKeepTryingFunction(funct, cont); }, 50);
    }
}

window.wdeKeepTryingAllTests = wdeKeepTryingAllTests;
function wdeKeepTryingAllTests() {
    // The same for wdeTestAll(), but only the error that it does not exist yet leads to the next try. Safari has
    // other words for it than the other browsers. Every other error is shown
    try {
        wdeTestAll();
    } 
    catch (e) {
        if ((e.name == "ReferenceError") && 
            (/wdeTestAll/.test(e.message)) && 
            ((/(un|not )defined/.test(e.message)) ||
             (/find variable/.test(e.message)))) {
            setTimeout(function() { wdeKeepTryingAllTests(); }, 50);
        } else {
            alert(e.name + ":\n" + e.message);
        }
    }
}

window.wdeLoadTestScripts = wdeLoadTestScripts;
function wdeLoadTestScripts() {
    // Adds the script of the test suite to the page, but only once
    if (testInstr == 0) {
        const scriptBlock = document.createElement('script');
        scriptBlock.setAttribute("type","text/javascript");
        scriptBlock.setAttribute("src", "static/js/wilyDNAEditorTestSuite.js");
        document.getElementsByTagName("head")[0].appendChild(scriptBlock);
        testInstr = 1;
    }
}

// ----- Connect the page with the program -----

window.wdeDetectBorwser = wdeDetectBorwser;
function wdeDetectBorwser() {
    // Returns edge, firefox, chrome or safari. The order counts: Edge also calls itself Chrome and Safari, and Chrome
    // also Safari. The Edge of today writes Edg without e, so it is found as chrome. That is right, it saves files in
    // the same way
    const browser = window.navigator.userAgent.toLowerCase();
    if (browser.indexOf("edge") != -1) {
        return "edge";
    }
    if (browser.indexOf("firefox") != -1) {
        return "firefox";
    }
    if (browser.indexOf("chrome") != -1) {
        return "chrome";
    }
    if (browser.indexOf("safari") != -1) {
        return "safari";
    }
    alert("Unknown Browser: Functionality may be impaired!\n\n" +browser);
    return browser;
}

// Usage counter, one call per page load, sends only the version
// (see cgi_bin/wdeStatisticsCountOne.cgi)
window.wdeCountUp = wdeCountUp;
function wdeCountUp(){
    const url = "https://wily-dna-editor.com/cgi-bin/wdeStatisticsCountOne.cgi?version=" + encodeURIComponent(wdeVVersion);
    const client = new XMLHttpRequest();
    client.open("GET", url);
    client.send();
}

window.wdeActivateStartup = wdeActivateStartup;
function wdeActivateStartup(){
    // Connects the fields and lists with their functions, fills the tables and draws everything once. The order
    // counts: the lists need the tables, and the stored settings take the place of the start values
    window.frames['WDE_RTF'].document.designMode = 'On'; // The user can write into this iframe
    window.frames['WDE_RTF'].document.body.setAttribute("spellcheck", "false");
    wdeUser = ["User_Seq", "AGC^MGCT", 0 , "-", "", "N", ""];
    wdeUpdateButtonsToDef();
    const fileLoad = document.getElementById("WDE_Load_File");
    fileLoad.addEventListener("change", wdeLoadFile, false);
    const fileLoad2 = document.getElementById("WDE_Load_Settings");
    fileLoad2.addEventListener("change", wdeLoadSetFile, false);
    const fileLoad3 = document.getElementById("WDE_Load_Lib_File");
    fileLoad3.addEventListener("change", wdeLoadLibFile, false);
    window.frames['WDE_RTF'].document.addEventListener('cut', wdeCutEvent);
    window.frames['WDE_RTF'].document.addEventListener('copy', wdeCopyEvent);
    window.frames['WDE_RTF'].document.addEventListener('paste', wdePasteEvent);
    window.frames['WDE_RTF'].document.addEventListener('beforeinput', wdeBeforeInputEvent);
    window.frames['WDE_RTF'].document.addEventListener('input', wdeInputEvent);
    window.frames['WDE_RTF'].document.addEventListener('compositionend', wdeInputEvent);
    window.frames['WDE_RTF'].document.addEventListener('keydown', wdeKeyDownEvent);
    window.frames['WDE_FEAT_L'].document.addEventListener('keydown', wdeKeyDownEvent);
    document.addEventListener('keydown', wdeKeyDownEvent);
    window.frames['WDE_RTF'].document.addEventListener('click', wdeSeqClickEvent);
    window.frames['WDE_FEAT_L'].document.addEventListener('click', wdeFeatListClickEvent);
    window.frames['WDE_LIB_L'].document.addEventListener('click', wdeLibListClickEvent);
    document.getElementById('WDE_enzymes_spacer').addEventListener('click', wdeEnzyClickEvent);
    wdeConnectPage();
    wdePopulateEnzmes();
    wdePopulateTranslation();
    wdePopulateFeatureColors();
    wdeFeatFocUpdate(-1);
    wdeDrawGeneticCode();
    wdeDrawEnzymes();
    wdeLoadLocalStorage();
    wdeLibFocUpdate(-1);
    wdeCleanInputFields();
}

window.wdeConnect = wdeConnect;
function wdeConnect(id, event, action, ...args) {
    // Calls action with args when the event, click or change, happens at the element.
    // Given to addEventListener() directly, action would get the event as first argument
    document.getElementById(id).addEventListener(event, function() {
        action(...args);
    });
}

window.wdeConnectPage = wdeConnectPage;
function wdeConnectPage() {
    // What the tabs, buttons and fields of index.html do, in the order of the page

    // The text fields of the settings are stored when they change
    for (const setting of wdeSettings) {
        if (setting.field) {
            wdeConnect(setting.field, 'change', wdeStoreSetting, setting);
        }
    }

    // Tabs
    wdeConnect('WDE_link_main_tab', 'click', browseTabFunctionality, 'WDE_main_tab');
    wdeConnect('WDE_link_restriction_sites', 'click', browseTabFunctionality, 'WDE_restriction_sites');
    wdeConnect('WDE_link_digest', 'click', browseTabFunctionality, 'WDE_digest');
    wdeConnect('WDE_link_translate', 'click', browseTabFunctionality, 'WDE_translate');
    wdeConnect('WDE_link_features', 'click', browseTabFunctionality, 'WDE_features');
    wdeConnect('WDE_link_feature_lib', 'click', browseTabFunctionality, 'WDE_feature_lib');
    wdeConnect('WDE_link_settings', 'click', browseTabFunctionality, 'WDE_settings');

    // Main
    wdeConnect('wdeSaveFastaButton', 'click', wdeSaveFasta);
    wdeConnect('wdeSaveGenBankButton', 'click', wdeSaveGenBank);
    wdeConnect('wdeSendP3PButton', 'click', wdeSendP3P);
    wdeConnect('wdeLoadSampleFileButton', 'click', wdeLoadSampleFile);
    wdeConnect('wdeNewWindowButton', 'click', wdeNewWindow);
    wdeConnect('wdeCircularButton', 'click', wdeTGCircularLinear, -1);
    wdeConnect('wdeUpToLowButton', 'click', wdeUpToLow);
    wdeConnect('wdeUpexLowButton', 'click', wdeUpexLow);
    wdeConnect('wdeLowToUpButton', 'click', wdeLowToUp);
    wdeConnect('wdeCopyPasteButton', 'click', wdeCopyPaste);
    wdeConnect('wdeRCompSelButton', 'click', wdeRCompSel);
    wdeConnect('wdeRCompButton', 'click', wdeRComp);
    wdeConnect('wdeHighlightMainButton', 'click', wdeHighlight);
    wdeConnect('wdeTransInSelMainButton', 'click', wdeTransInSel);
    wdeConnect('wdeTransInAllMainButton', 'click', wdeTransInAll);
    wdeConnect('cmdZeroOneButton', 'click', wdeTGViewZeroOne, -1, 1);
    wdeConnect('wdeTGViewNumbersButton', 'click', wdeTGViewNumbers, -1, 1);
    wdeConnect('wdeSelREOutsidesSelButton', 'click', wdeSelREOutsidesSel);
    wdeConnect('wdeFeatButton', 'click', wdeShowFeatures);
    wdeConnect('wdeFeatTransparent', 'click', wdeTGFeaturesTransp, -1, 1);
    wdeConnect('wdeNewFeaturesFromSelButton', 'click', wdeNewFeaturesFromSel);

    // Restriction Sites
    wdeConnect('WDE_USER_SEL', 'click', wdeTGUserSel, -1);
    wdeConnect('wdeFindUserSeqButton', 'click', wdeFindUserSeq);
    wdeConnect('wdeFindREButton', 'click', wdeFindRE);
    wdeConnect('WDE_DAM_DCM', 'click', wdeTGDamDcm, -1);
    wdeConnect('wdeTGDamDcmButton', 'click', wdeTGDamDcm, -1);
    wdeConnect('wdeSelREselAbsentButton', 'click', wdeSelREsel, 'E', 0);
    wdeConnect('wdeSelREselUniqueButton', 'click', wdeSelREsel, 'E', 1);
    wdeConnect('wdeSelREselAllButton', 'click', wdeSelREsel, 'M', -1);
    wdeConnect('wdeSelREdeselectButton', 'click', wdeSelREdeselect);
    wdeConnect('wdeSelREselMLEMoreButton', 'click', wdeSelREselMLE, 'M');
    wdeConnect('wdeSelREselMLEExactButton', 'click', wdeSelREselMLE, 'E');
    wdeConnect('wdeSelREselMLELessButton', 'click', wdeSelREselMLE, 'L');
    wdeConnect('wdeSelREListDSSelectButton', 'click', wdeSelREListDS, 'S');
    wdeConnect('wdeSelREListDSDeselectButton', 'click', wdeSelREListDS, 'D');
    wdeConnect('wdeHighlightSitesButton', 'click', wdeHighlight);
    wdeConnect('wdeDigMapDisSitesButton', 'click', wdeDigMapDis, 'S');
    wdeConnect('wdeDigMapDisUniqueSitesButton', 'click', wdeDigMapDis, 'U');
    wdeConnect('wdeDigListSitesButton', 'click', wdeDigList);
    wdeConnect('wdeDigAsGelPicSitesButton', 'click', wdeDigAsGelPic);
    wdeConnect('wdePrintEnzyButton', 'click', wdePrintEnzy);

    // Digest
    wdeConnect('WDE_DIG_BAND_BLACK', 'click', wdeTGDigGelBandBlack, -1, 1);
    wdeConnect('WDE_DIG_SHOW_FEATURES', 'click', wdeTGDigShowFeatures, -1, 1);
    wdeConnect('wdeSaveGelButton', 'click', wdeSaveGel);
    wdeConnect('wdePrintGelButton', 'click', wdePrintGel);
    wdeConnect('wdeDigMapDisDigestButton', 'click', wdeDigMapDis, 'S');
    wdeConnect('wdeDigMapDisUniqueDigestButton', 'click', wdeDigMapDis, 'U');
    wdeConnect('wdeDigListDigestButton', 'click', wdeDigList);
    wdeConnect('wdeDigAsGelPicDigestButton', 'click', wdeDigAsGelPic);

    // Translate
    wdeConnect('WDE_TRANS_CODE', 'change', wdeSelTransCode);
    wdeConnect('wdeSaveTransButton', 'click', wdeSaveTrans);
    wdeConnect('wdePrintTransButton', 'click', wdePrintTrans);
    wdeConnect('wdeTransTreeOneButton', 'click', wdeTGTransTreeOne, -1, 1);
    wdeConnect('wdeTransFrameNrButton', 'click', wdeTGTransFrameNr, -1, 1);
    wdeConnect('wdeTransRevCompButton', 'click', wdeTGTransRevComp, -1, 1);
    wdeConnect('wdeTransOrfStartButton', 'click', wdeTGTransOrfStart, -1, 1);
    wdeConnect('wdeTransInSelTranslateButton', 'click', wdeTransInSel);
    wdeConnect('wdeTransInAllTranslateButton', 'click', wdeTransInAll);
    wdeConnect('wdeTransOrfViewButton', 'click', wdeTGOrfView, -1, 1);
    wdeConnect('wdeTransOrfSortButton', 'click', wdeTGOrfSort, -1, 1);
    wdeConnect('ORF_AS_NR', 'change', wdeTransDrawFrame);

    // Features
    wdeConnect('wdeSelFeatSelModAllButton', 'click', wdeSelFeatSelMod, 1);
    wdeConnect('wdeSelFeatSelModInvertButton', 'click', wdeSelFeatSelMod, -1);
    wdeConnect('wdeSelFeatSelModNoneButton', 'click', wdeSelFeatSelMod, 0);
    wdeConnect('wdeSetFFeatNewButton', 'click', wdeSetFFeatNew, '');
    wdeConnect('wdeSetFFeatDelButton', 'click', wdeSetFFeatDel);
    wdeConnect('wdeSetFFeatSaveButton', 'click', wdeSetFFeatSave);
    wdeConnect('wdeSelAddLibButton', 'click', wdeSelAddLib);
    wdeConnect('wdeAllAddLibButton', 'click', wdeAllAddLib);
    wdeConnect('WDE_FEAT_TAG', 'change', wdeSelFFeatMTag, wdeFeatTab);
    wdeConnect('wdeSetFFeatTagDefButton', 'click', wdeSetFFeatTagDef, wdeFeatTab);
    wdeConnect('WDE_FEAT_TYPE', 'change', wdeSelFFeatType, wdeFeatTab);
    wdeConnect('WDE_FEAT_REG_TYPE', 'change', wdeSelFFeatRegType, wdeFeatTab);
    wdeConnect('WDE_FEAT_LOC', 'change', wdeSelFFeatLoc, wdeFeatTab);
    wdeConnect('WDE_FEAT_REVCOMP', 'click', wdeSetFFeatSetRev);
    wdeConnect('WDE_FEAT_FCOL', 'change', wdeSetFFeatForVar, wdeFeatTab);
    wdeConnect('wdeSetFFeatForDefButton', 'click', wdeSetFFeatForDef, wdeFeatTab);
    wdeConnect('WDE_FEAT_RCOL', 'change', wdeSetFFeatRevVar, wdeFeatTab);
    wdeConnect('wdeSetFFeatRevDefButton', 'click', wdeSetFFeatRevDef, wdeFeatTab);
    wdeConnect('WDE_FEAT_SHAPE', 'change', wdeSelFFeatRegShape, wdeFeatTab);
    wdeConnect('WDE_FEAT_NOTE', 'change', wdeSelFFeatNote, wdeFeatTab);
    wdeConnect('WDE_FEAT_QUALIF', 'change', wdeSelFFeatQualif, wdeFeatTab);

    // Feature Library
    wdeConnect('wdeLoadFeatureLibDataButton', 'click', wdeLoadFeatureLibData);
    wdeConnect('wdeSaveLibFileButton', 'click', wdeSaveLibFile);
    wdeConnect('wdeDeleteLibButton', 'click', wdeDeleteLib);
    wdeConnect('wdeAnnotateSequenceButton', 'click', wdeAnnotateSequence);
    wdeConnect('wdeSetFLibNewButton', 'click', wdeLibFocUpdate, -1);
    wdeConnect('wdeSetFLibDelButton', 'click', wdeSetFLibDel);
    wdeConnect('wdeSetFLibSaveButton', 'click', wdeSetFLibSave);
    wdeConnect('WDE_LIB_TAG', 'change', wdeSelFFeatMTag, wdeLibTab);
    wdeConnect('wdeSetFLibTagDefButton', 'click', wdeSetFFeatTagDef, wdeLibTab);
    wdeConnect('WDE_LIB_TYPE', 'change', wdeSelFFeatType, wdeLibTab);
    wdeConnect('WDE_LIB_REG_TYPE', 'change', wdeSelFFeatRegType, wdeLibTab);
    wdeConnect('WDE_LIB_FCOL', 'change', wdeSetFFeatForVar, wdeLibTab);
    wdeConnect('wdeSetFLibForDefButton', 'click', wdeSetFFeatForDef, wdeLibTab);
    wdeConnect('WDE_LIB_RCOL', 'change', wdeSetFFeatRevVar, wdeLibTab);
    wdeConnect('wdeSetFLibRevDefButton', 'click', wdeSetFFeatRevDef, wdeLibTab);
    wdeConnect('WDE_LIB_SHAPE', 'change', wdeSelFFeatRegShape, wdeLibTab);
    wdeConnect('WDE_LIB_LOC', 'change', wdeSelFFeatLoc, wdeLibTab);
    wdeConnect('WDE_LIB_SEQ', 'change', wdeSelFLibSeq);
    wdeConnect('WDE_LIB_NOTE', 'change', wdeSelFFeatNote, wdeLibTab);
    wdeConnect('WDE_LIB_QUALIF', 'change', wdeSelFFeatQualif, wdeLibTab);

    // Settings
    wdeConnect('wdeSaveSetFileButton', 'click', wdeSaveSetFile);
    wdeConnect('wdeResetInterfaceButton', 'click', wdeResetInterface);
    wdeConnect('wdeDeleteLocalStorageButton', 'click', wdeDeleteLocalStorage);
    wdeConnect('wdeLoadTestSeqSFButton', 'click', wdeLoadTestSeq, 'SF');
    wdeConnect('wdeLoadTestSeqLFButton', 'click', wdeLoadTestSeq, 'LF');
    wdeConnect('wdeLoadTestSeqSGButton', 'click', wdeLoadTestSeq, 'SG');
    wdeConnect('wdeLoadTestSeqLGButton', 'click', wdeLoadTestSeq, 'LG');
    wdeConnect('wdeLoadTestSeqTGButton', 'click', wdeLoadTestSeq, 'TG');
    wdeConnect('wdeLoadTestSeqTAButton', 'click', wdeLoadTestSeq, 'TA');

    // The switches of the settings are stored after a click. This has to stand behind their functions above
    for (const setting of wdeSettings) {
        if (setting.buttons) {
            for (const id of setting.buttons) {
                wdeConnect(id, 'click', wdeStoreSetting, setting);
            }
        }
    }
}

// Clicks in the generated lists. Their lines are written new all the time, so the click function belongs to
// the whole list. The clicked line carries its number in a data attribute, closest() finds it

window.wdeSeqClickEvent = wdeSeqClickEvent;
function wdeSeqClickEvent(e) {
    // The colored bases of features and restriction sites in the main field
    const mark = e.target.closest('[data-info]');
    if (mark) {
        wdeFeatInfoUpdate(Number(mark.dataset.info));
    }
}

window.wdeFeatListClickEvent = wdeFeatListClickEvent;
function wdeFeatListClickEvent(e) {
    // The check box shows or hides the feature, the rest of the line selects it
    const checkBox = e.target.closest('[data-show]');
    const cell = e.target.closest('[data-feature]');
    if (checkBox) {
        wdeSelFeatures(checkBox, Number(checkBox.dataset.show));
    } else if (cell) {
        wdeFeatFocUpdate(Number(cell.dataset.feature));
    }
}

window.wdeLibListClickEvent = wdeLibListClickEvent;
function wdeLibListClickEvent(e) {
    // Selects an entry of the library
    const cell = e.target.closest('[data-library]');
    if (cell) {
        wdeLibFocUpdate(Number(cell.dataset.library));
    }
}

window.wdeEnzyClickEvent = wdeEnzyClickEvent;
function wdeEnzyClickEvent(e) {
    // The check boxes in the table of the enzymes
    const checkBox = e.target.closest('[data-enzyme]');
    if (checkBox) {
        wdeSelEnzymes(checkBox, Number(checkBox.dataset.enzyme));
    }
}

// ----- Settings -----

window.wdeSaveSetFile = wdeSaveSetFile;
function wdeSaveSetFile() {
    // Saves the settings as text file, wdeLoadSetFile() reads it again
    const content = wdeSettingsToString();
    const fileName = "Wily_DNA_Editor_Settings.txt";
    wdeSaveFile(fileName, content, "text");
}

// The settings, kept in the browser (localStorage) and in the settings file. A new one only needs an entry here.
//   name:  in the settings file
//   key:   in localStorage
//   start: value after Reset Interface
// A text field has:
//   field: its id
// A button that switches between 0 and 1 has:
//   get:     returns its variable
//   set:     the function behind the button
//   buttons: the ids, a click on them stores the value
const wdeSettings = [
    { name: "Index", key: "wde_cmdZeroOneButton", start: "1",
      get: function() { return wdeView.zeroOne; }, set: wdeTGViewZeroOne, buttons: ["cmdZeroOneButton"] },
    { name: "DamDcm", key: "wde_wdeDamDcmSel", start: "1",
      get: function() { return wdeDig.damDcm; }, set: wdeTGDamDcm, buttons: ["WDE_DAM_DCM", "wdeTGDamDcmButton"] },
    { name: "RESel", key: "wde_RESTRICTION_NR", start: "2", field: "RESTRICTION_NR" },
    { name: "REList", key: "wde_RESTRICTION_LIST", start: "KpnI, BstBI, HindIII, BamHI", field: "RESTRICTION_LIST" },
    { name: "USName", key: "wde_USER_NAME", start: "User_Seq", field: "WDE_USER_NAME" },
    { name: "USSeq", key: "wde_USER_SEQ", start: "AGC^MGCT", field: "WDE_USER_SEQ" },
    { name: "Marker", key: "wde_DIGEST_MARKER", field: "WDE_DIGEST_MARKER",
      start: "10000,50;8000,50;6000,50;5000,50;4000,50;3000,150;2000,50;1500,50;1200,50;1000,150;900,50;800,50;700,50;600,50;500,150;400,50;300,50;200,50;100,50" },
    { name: "Load", key: "wde_DIGEST_AMOUNT", start: "500", field: "WDE_DIGEST_AMOUNT" },
    { name: "BandBlack", key: "wde_BandBlack", start: "0",
      get: function() { return wdeDig.bandsBlack; }, set: wdeTGDigGelBandBlack, buttons: ["WDE_DIG_BAND_BLACK"] },
    { name: "FeaturesDigest", key: "wde_FeaturesDigest", start: "1",
      get: function() { return wdeDig.showFeatures; }, set: wdeTGDigShowFeatures, buttons: ["WDE_DIG_SHOW_FEATURES"] },
    { name: "minORF", key: "wde_ORF_AS_NR", start: "10", field: "ORF_AS_NR" }
];

window.wdeGetSetting = wdeGetSetting;
function wdeGetSetting(setting) {
    // The current value as text
    if (setting.field) {
        return document.getElementById(setting.field).value;
    }
    return String(setting.get());
}

window.wdeSetSetting = wdeSetSetting;
function wdeSetSetting(setting, value) {
    // The value is text, from localStorage or from the settings file
    if (setting.field) {
        document.getElementById(setting.field).value = value;
    } else {
        if (value == "0") {
            setting.set(0);
        } else {
            setting.set(1);
        }
    }
}

window.wdeStoreSetting = wdeStoreSetting;
function wdeStoreSetting(setting) {
    // Keeps the current value for the next start
    localStorage.setItem(setting.key, wdeGetSetting(setting));
}

window.wdeLoadLocalStorage = wdeLoadLocalStorage;
function wdeLoadLocalStorage(){
    // Takes over what the browser has kept from the last time. What was never stored keeps its start value
    for (const setting of wdeSettings) {
        const value = localStorage.getItem(setting.key);
        if (value !== null) {
            wdeSetSetting(setting, value);
        }
    }
    wdeLoadFeatureLibData();
}

window.wdeLoadFeatureLibData = wdeLoadFeatureLibData;
function wdeLoadFeatureLibData(){
    // Reads the library from the browser. "Reload Library" does it again, because another window can have changed it
    const ret = localStorage.getItem("wde_FeatureLibData");
    if (ret !== null) {
        wdeFeatureLib = JSON.parse(ret);
    }
    wdeLibFocUpdate(-1);
}

window.wdeStoreFeatureLibData = wdeStoreFeatureLibData;
function wdeStoreFeatureLibData() {
    // Keeps the library for the next start
    localStorage.setItem("wde_FeatureLibData", JSON.stringify(wdeFeatureLib));
}

function getHtmlTagValue(tag) {
  // The value of any field of the page as text, a check box gives 1 or 0. null if there is no such field
  const pageElement = document.getElementById(tag);
  if (pageElement !== null) {
    const tagName = pageElement.tagName.toLowerCase();
    if (tagName === 'textarea') {
      return pageElement.value;
    }
    if (tagName === 'select') {
      return pageElement.options[pageElement.selectedIndex].value;
    }
    if (tagName === 'input') {
      const type = pageElement.getAttribute('type').toLowerCase();
      if (type == 'checkbox') {
        if (pageElement.checked == true) {
          return "1";
        } else {
          return "0";
        }
      }
      if ((type == 'text') || (type == 'hidden')) {
        return pageElement.value;
      }
    }
  }
  return null;
}

window.wdeLoadSetFile = wdeLoadSetFile;
function wdeLoadSetFile(f){
    // Reads the settings file that the user has chosen, f is the event of the file field. The browser reads a file in
    // the background and calls onload when it is ready
    const file = f.target.files[0];
    if (file) { // && file.type.match("text/*")) {
        const reader = new FileReader();
        reader.onload = function(event) {
            let txt = event.target.result;
            const regEx1 = /\r\n/g;
            txt = txt.replace(regEx1, "\n");
            wdeStringToSettings(txt);
        }
        reader.readAsText(file);
    } else {
        alert("Error opening file");
    }
}

window.wdeSettingsToString = wdeSettingsToString;
function wdeSettingsToString(){
    // The text of a settings file, one line like RESel=2 for every setting
    let txt = "";
    for (const setting of wdeSettings) {
        txt += setting.name + "=" + wdeGetSetting(setting) + "\n";
    }
    return txt;
}

window.wdeStringToSettings = wdeStringToSettings;
function wdeStringToSettings(txt){
    // Takes over the lines of a settings file. Unknown names are skipped, missing ones stay as they are
    const lines = txt.replace(/\r\n/g, "\n").split("\n");
    for (const line of lines) {
        // Only the first = separates, the value can contain more
        const place = line.indexOf("=");
        if (place > -1) {
            const name = line.substring(0, place);
            const value = line.substring(place + 1);
            for (const setting of wdeSettings) {
                if (setting.name == name) {
                    wdeSetSetting(setting, value);
                    wdeStoreSetting(setting);
                }
            }
        }
    }
}

window.wdeResetInterface = wdeResetInterface;
function wdeResetInterface(){
    // Gives all settings their start value, also for the next start
    for (const setting of wdeSettings) {
        wdeSetSetting(setting, setting.start);
        wdeStoreSetting(setting);
    }
}

window.wdeDeleteLocalStorage = wdeDeleteLocalStorage;
function wdeDeleteLocalStorage(){
    // Deletes all that the browser keeps for this web address: the settings and the library, also of older versions
    localStorage.clear(); 
}

// ----- Sequence and selection in the main field -----
// The sequence stands in wdeFile.seq, the main field only shows it. The browser knows a selection as places in the
// HTML, with numbers, spaces and colors in between. Here it is [start, end], see wdeGetSelBases()

window.wdeGetSeq = wdeGetSeq;
function wdeGetSeq(){
    // The only way to read the sequence, the text of the main field also has numbers and spaces
    return wdeFile.seq;
}

window.wdeSetSeq = wdeSetSeq;
function wdeSetSeq(seq){
    // Keeps the sequence, only bases from wdeCleanSeq(), and shows it in the main field
    wdeFile.seq = seq;
    window.frames['WDE_RTF'].document.body.innerHTML = wdeFormatSeq(seq, wdeView.zeroOne, wdeView.numbers);
}

window.wdeGetSelBases = wdeGetSelBases;
function wdeGetSelBases(){
    // The selection in the main field as [start, end], the number of bases in front of both ends:
    // [20, 25] selects the bases 21 to 25, [20, 20] is the cursor behind base 20
    const sel = window.frames['WDE_RTF'].getSelection();
    if (!sel || (sel.rangeCount == 0)) {
        return null;
    }
    return wdeRangeBases(sel.getRangeAt(0));
}

window.wdeRangeBases = wdeRangeBases;
function wdeRangeBases(range){
    // The same numbers for any range of the main field: takes the text from its start up to both ends of the range and
    // counts the bases in it
    const doc = window.frames['WDE_RTF'].document;
    const before = doc.createRange();
    before.selectNodeContents(doc.body);
    before.setEnd(range.startContainer, range.startOffset);
    const start = wdeCleanSeq(before.toString()).length;
    if (range.collapsed) {
        return [start, start];
    }
    before.setEnd(range.endContainer, range.endOffset);
    return [start, wdeCleanSeq(before.toString()).length];
}

window.wdeSetSelBases = wdeSetSelBases;
function wdeSetSelBases(start, end, keepView){
    // Selects in the main field, start and end are the same as in wdeGetSelBases().
    // The field scrolls to this place, but not with keepView
    const sel = window.frames['WDE_RTF'].getSelection();
    if (!sel) {
        return;
    }
    const doc = window.frames['WDE_RTF'].document;
    const range = doc.createRange();
    range.selectNodeContents(doc.getElementById("wdeStartNode") || doc.body);
    range.collapse(true);
    const first = wdeFindBase(start + 1);
    const last = wdeFindBase(end);
    if (last) {
        range.setEnd(last[0], last[1] + 1);
    } else if (first) {
        // end is 0, so this is the cursor in front of the first base
        range.setEnd(first[0], first[1]);
    }
    if (first && (start < end)) {
        range.setStart(first[0], first[1]);
    } else {
        // Only the cursor
        range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);
    if (!keepView) {
        wdeScrollToBase(last || first);
    }
}

window.wdeScrollToBase = wdeScrollToBase;
function wdeScrollToBase(place){
    // Scrolls the main field, if this place from wdeFindBase() is outside of the visible part
    if (!place) {
        return;
    }
    const win = window.frames['WDE_RTF'];
    const range = win.document.createRange();
    range.setStart(place[0], place[1]);
    range.setEnd(place[0], place[1] + 1);
    const box = range.getBoundingClientRect();
    if (box.top < 0) {
        win.scrollBy(0, box.top - 30);
    } else if (box.bottom > win.innerHeight) {
        win.scrollBy(0, box.bottom - win.innerHeight + 30);
    }
}

window.wdeFindBase = wdeFindBase;
function wdeFindBase(number){
    // The place of a base, counted from 1, as [text node, index], null in front of the first one
    if (number < 1) {
        return null;
    }
    const doc = window.frames['WDE_RTF'].document;
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    let place = null;
    let count = 0;
    while (walker.nextNode()) {
        // Reading the text is slow, so only once for every node
        const node = walker.currentNode;
        const text = node.data;
        for (let i = 0; i < text.length; i++) {
            if (/[a-z]/i.test(text.charAt(i))) {
                count++;
                place = [node, i];
                if (count == number) {
                    return place;
                }
            }
        }
    }
    // Not enough bases, so the last one
    return place;
}

// ----- Change the sequence -----

window.wdeReplaceBases = wdeReplaceBases;
function wdeReplaceBases(start, end, bases){
    // Replaces the bases behind start up to end, start and end are the same as in wdeGetSelBases().
    // Moves the features and sets the cursor behind the new bases
    if ((start == end) && (bases == "")) {
        return;
    }
    wdeKeepState();
    const seq = wdeGetSeq();
    // Cut the features at both ends, leave out the parts between them and move everything behind
    let features = wdeFeatSplitAtLoc(wdeFeatures, start);
    features = wdeFeatSplitAtLoc(features, end);
    features = wdeFeatDeleteBetween(features, start + 1, end);
    wdeFeatures = wdeFeatShiftAfterLoc(features, end, start - end + bases.length);
    const cursor = start + bases.length;
    wdeFinishEdit(seq.substring(0, start) + bases + seq.substring(end), [cursor, cursor], false);
}

window.wdeFinishEdit = wdeFinishEdit;
function wdeFinishEdit(seq, sel, keepView){
    // The end of every edit, shows the new sequence with the moved features. The found sites and the
    // feature selected on the features tab do not fit any more, the colors of the features stay.
    // sel is the new selection as in wdeGetSelBases() or null
    const colored = wdeView.showFeatures;
    wdeSequenceModified();
    wdeFeatFocUpdate(-1);
    if (colored) {
        wdeMarkFeatures(seq.length);
    }
    wdeSetSeq(seq);
    if (sel) {
        wdeSetSelBases(sel[0], sel[1], keepView);
    }
}

// ----- Undo -----
// A state is a copy of the sequence, the features and the selection. Nobody has to know how to take a change back,
// the state from before it is shown again

window.wdeKeepState = wdeKeepState;
function wdeKeepState(){
    // Has to be called before every change of the sequence or the features, it is one step for undo.
    // The last 200 are kept, and after a new change there is nothing to do again
    wdeStates.undo.push(wdeCopyState());
    if (wdeStates.undo.length > 200) {
        wdeStates.undo.shift();
    }
    wdeStates.redo = [];
}

window.wdeCopyState = wdeCopyState;
function wdeCopyState(){
    // The columns are described at wdeStates. The features are copied, because some changes write into the list itself
    const features = [];
    for (let k = 0; k < wdeFeatures.length; k++) {
        features[k] = wdeFeatures[k].slice(0);
    }
    return [wdeGetSeq(), features, wdeGetSelBases()];
}

window.wdeForgetStates = wdeForgetStates;
function wdeForgetStates(){
    // Empties both lists, a new file can not be taken back
    wdeStates.undo = [];
    wdeStates.redo = [];
}

window.wdeUndo = wdeUndo;
function wdeUndo(){
    // Takes the last change back
    wdeMoveState(wdeStates.undo, wdeStates.redo);
}

window.wdeRedo = wdeRedo;
function wdeRedo(){
    // Does the change again that was taken back last
    wdeMoveState(wdeStates.redo, wdeStates.undo);
}

window.wdeMoveState = wdeMoveState;
function wdeMoveState(from, to){
    // Goes back to the last state in the list from and keeps the current one in the list to
    if (from.length == 0) {
        return;
    }
    to.push(wdeCopyState());
    const state = from.pop();
    wdeFeatures = state[1];
    // Open the tab that shows the change
    if (state[0] == wdeGetSeq()) {
        wdeFeatFocUpdate(-1);
        wdeUpdateColors();
        browseTabFunctionality('WDE_features');
        return;
    }
    browseTabFunctionality('WDE_main_tab');
    wdeFinishEdit(state[0], state[2], false);
    window.frames['WDE_RTF'].focus();
}

window.wdeKeyDownEvent = wdeKeyDownEvent;
function wdeKeyDownEvent(e) {
    // Undo is Ctrl+Z, redo is Ctrl+Y or Ctrl+Shift+Z, on a Mac with Cmd.
    // The browser can not do it, because it did not do the changes
    if (!(e.ctrlKey || e.metaKey) || e.altKey) {
        return;
    }
    const key = e.key.toLowerCase();
    const undo = (key == "z") && !e.shiftKey;
    const redo = ((key == "z") && e.shiftKey) || ((key == "y") && !e.shiftKey);
    if (!undo && !redo) {
        return;
    }
    // Text fields have their own undo
    const field = e.target;
    if ((field.tagName == "TEXTAREA") || ((field.tagName == "INPUT") && (field.type == "text"))) {
        return;
    }
    // Only where the sequence or the features are visible
    if ((document.getElementById('WDE_main_tab').style.display == "none") &&
        (document.getElementById('WDE_features').style.display == "none")) {
        return;
    }
    e.stopPropagation();
    e.preventDefault();
    if (undo) {
        wdeUndo();
    } else {
        wdeRedo();
    }
}

// ----- Main field: draw it again, clipboard and keyboard -----
// The browser must not change the text of the main field itself, the sequence and the features would not follow. So
// these functions stop the browser and do the change with wdeReplaceBases()

window.wdeRepaint = wdeRepaint;
function wdeRepaint(){
    // Draws the main field again, after a change of its colors or numbers
    wdeSetSeq(wdeGetSeq());
}

window.wdeCopyEvent  = wdeCopyEvent ;
function wdeCopyEvent (e) {
    // Only the bases go into the clipboard, without the numbers and spaces between them
    e.stopPropagation();
    e.preventDefault();
    const selection = wdeCleanSeq(window.frames['WDE_RTF'].getSelection().toString());
    e.clipboardData.setData('text/plain', selection);
}

window.wdeCutEvent  = wdeCutEvent ;
function wdeCutEvent (e) {
    // The selected bases go into the clipboard and are deleted
    e.stopPropagation();
    e.preventDefault();
    const sel = wdeGetSelBases();
    if (!sel || (sel[0] == sel[1])) {
        return;
    }
    e.clipboardData.setData('text/plain', wdeGetSeq().substring(sel[0], sel[1]));
    wdeReplaceBases(sel[0], sel[1], "");
}

window.wdePasteEvent  = wdePasteEvent ;
function wdePasteEvent (e) {
    // Puts the bases from the clipboard in the place of the selection. The text can be a FASTA file, then it is the
    // sequence of the first entry
    e.stopPropagation();
    e.preventDefault();
    let clipText = wdeFirstEntry(e.clipboardData.getData('text/plain'), ">", "FASTA");
    clipText = wdeRemoveFastaHeader(clipText);
    const toPaste = wdeCleanSeqWarn(clipText);
    const sel = wdeGetSelBases();
    if (sel) {
        wdeReplaceBases(sel[0], sel[1], toPaste);
    }
}

window.wdeBeforeInputEvent = wdeBeforeInputEvent;
function wdeBeforeInputEvent(e) {
    // The browser reports every change of the main field before it happens, but it must not do it:
    // letters and deletions go to wdeReplaceBases(), all others like Enter or bold are ignored
    if (!e.cancelable) {
        // Can not be stopped, wdeInputEvent() takes it from the field
        return;
    }
    e.stopPropagation();
    e.preventDefault();
    const sel = wdeGetSelBases();
    if (!sel) {
        return;
    }
    if (e.inputType == "insertText") {
        const bases = wdeCleanSeq(e.data || "");
        if (bases != "") {
            wdeReplaceBases(sel[0], sel[1], bases);
        }
    } else if (/^delete/.test(e.inputType) && (e.inputType != "deleteByDrag")) {
        const part = wdeBasesToDelete(e, sel);
        wdeReplaceBases(part[0], part[1], "");
    }
}

window.wdeInputEvent = wdeInputEvent;
function wdeInputEvent(e) {
    // Only changes that could not be stopped get here: from an input aid, for example for Chinese,
    // or from Firefox, which fills the field when it opens a closed tab again.
    // Finds the difference to the sequence and does the same with wdeReplaceBases()
    if (e.isComposing) {
        // The input aid is not finished
        return;
    }
    const seq = wdeGetSeq();
    const field = wdeCleanSeq(window.frames['WDE_RTF'].document.body.innerHTML);
    const sel = wdeGetSelBases() || [0, 0];
    const shorter = Math.min(seq.length, field.length);
    // Number of equal bases at the end, up to the cursor, then at the start. The cursor stands behind the new bases:
    // if the user writes an A into AAA, only the cursor tells which one is new
    let atEnd = 0;
    while ((atEnd < shorter) && (atEnd < field.length - sel[1]) &&
           (seq.charAt(seq.length - 1 - atEnd) == field.charAt(field.length - 1 - atEnd))) {
        atEnd++;
    }
    let atStart = 0;
    while ((atStart < shorter - atEnd) && (seq.charAt(atStart) == field.charAt(atStart))) {
        atStart++;
    }
    // Remove what the browser wrote, do the change and put the cursor back
    wdeRepaint();
    wdeSetSelBases(atStart, seq.length - atEnd);
    wdeReplaceBases(atStart, seq.length - atEnd, field.substring(atStart, field.length - atEnd));
    wdeSetSelBases(sel[1], sel[1]);
    if ((e.type == "input") && !e.inputType) {
        // This was Firefox with a closed tab, it is like a new file
        wdeForgetStates();
    }
}

window.wdeBasesToDelete = wdeBasesToDelete;
function wdeBasesToDelete(e, sel) {
    // Returns [start, end]: the selection, or what the key deletes next to the cursor.
    // With Ctrl it is more than one base, only the browser knows how much
    const ranges = e.getTargetRanges();
    if ((sel[0] == sel[1]) && (ranges.length > 0)) {
        sel = wdeRangeBases(ranges[0]);
    }
    if (sel[0] != sel[1]) {
        return sel;
    }
    // Only a gap or a line number is next to the cursor, so take the base behind it
    if (/Backward$/.test(e.inputType)) {
        return [Math.max(sel[0] - 1, 0), sel[1]];
    }
    return [sel[0], Math.min(sel[1] + 1, wdeGetSeq().length)];
}

// ----- Primer3Plus and new window -----

window.wdeSendP3P = wdeSendP3P;
function wdeSendP3P(){
  // Sends the sequence and its name to Primer3Plus. They are sent as a form, so the answer of the server opens as
  // page in a new tab. Primer3Plus warns about every field it does not know
  const form = document.createElement("form");
  form.setAttribute("method", "post");
  form.setAttribute("action", uploadTargetP3P);
  form.setAttribute("target", "_blank");
  const params = {};
  params['SEQUENCE_ID'] = getHtmlTagValue('SEQUENCE_ID');
  params['SEQUENCE_TEMPLATE'] = wdeGetSeq();
  for(const key in params) {
    if(params.hasOwnProperty(key)) {
      const hiddenField = document.createElement("input");
      hiddenField.setAttribute("type", "hidden");
      hiddenField.setAttribute("name", key);
      hiddenField.setAttribute("value", params[key]);
      form.appendChild(hiddenField);
    }
  }
  document.body.appendChild(form);
  form.submit();
  form.remove();
}

window.wdeNewWindow = wdeNewWindow;
function wdeNewWindow(){
    // Opens a second Wily without a sequence
    const win = window.open("index.html", '_blank');
    win.focus();
}

// ----- Read files -----

window.wdeLoadFile = wdeLoadFile;
function wdeLoadFile(f){
    // Opens the file that the user has chosen, f is the event of the file field, see wdeLoadSetFile()
    const file = f.target.files[0];
    if (file) { // && file.type.match("text/*")) {
        const reader = new FileReader();
        reader.onload = function(event) {
            let txt = event.target.result;
            const regEx1 = /\r\n/g;
            txt = txt.replace(regEx1, "\n");
            // Empty lines in front would hide LOCUS or >
            txt = txt.replace(/^\s+/, "");
            if (/^LOCUS/.test(txt) && !wdeGenBankHasSeq(txt)) {
                alert("The GenBank file has no sequence!\n\nNothing was loaded.");
                return;
            }
            wdeSetSeq(wdeCleanSeqWarn(wdeReadFile(txt, file.name)));
        }
        reader.readAsText(file);
    } else {
        alert("Error opening file");
    }
    
}

window.wdeEmptyFile = wdeEmptyFile;
function wdeEmptyFile() {
    // The start without a file and in front of every new one, the names are explained at wdeFile
    return {
        name: "",
        date: "",
        molType: "DNA",
        header: "ACCESSION   \nVERSION     \nSOURCE      .\n  ORGANISM  .\n",
        seq: "",
        circular: 1
    };
}

window.wdeReadFile = wdeReadFile;
function wdeReadFile(text, fileName) {
    // Takes over a GenBank file, a FASTA file or plain bases, and forgets the file from before. Returns the text with
    // the sequence, the caller cleans it and gives it to wdeSetSeq()
    wdeForgetStates();
    wdeCleanInputFields();
    wdeFeatures = [];
    wdeFeatFocUpdate(-1);
    wdeView.selected = null;
    // Forget everything of the file loaded before
    wdeFile = wdeEmptyFile();
    wdeSequenceModified();
    // Only a GenBank file can tell that the sequence is a ring
    wdeTGCircularLinear(0);
    // The name of the file counts as long as there is no title. Without its ending, saving adds a new one
    document.getElementById('SEQUENCE_ID').value = fileName.replace(/\.[A-Za-z]+$/, "");
    // FASTA file format
    if (/^>/.test(text)) {
        text = wdeFirstEntry(text, ">", "FASTA");
        const titleEnd = text.indexOf("\n");
        const title = text.substring(1, titleEnd);
        if (title.trim() != "") {
            document.getElementById('SEQUENCE_ID').value = title;
        }
        return text.substring(titleEnd + 1);
    }
    // Genebank file format
    if (/^LOCUS/.test(text)) {
        const entry = wdeReadGenBank(text);
        wdeTGCircularLinear(entry.circular);
        wdeFile.name = entry.name;
        wdeFile.date = entry.date;
        wdeFile.molType = entry.molType;
        wdeFile.header = entry.header;
        // The title can also be only a dot
        if (entry.title.length > 1) {
            document.getElementById('SEQUENCE_ID').value = entry.title;
        }
        wdeFeatures = entry.features;
        wdeFeatFocUpdate(-1);
        return entry.origin;
    }
    // If nothing works
    return text;
}

window.wdeReadGenBank = wdeReadGenBank;
function wdeReadGenBank(text) {
    // Reads the first entry of a GenBank file, tells if there are more or if its end is missing
    const entry = wdeParseGenBank(wdeFirstEntry(text, "LOCUS", "GenBank"));
    if (!entry.hasEnd) {
        alert("The GenBank file has no // at the end!\n\nThe sequence may be incomplete.");
    }
    return entry;
}

window.wdeParseGenBank = wdeParseGenBank;
function wdeParseGenBank(text) {
    // Takes one entry of a GenBank file apart, the names are the same as in wdeGenBankText().
    // origin is the text with the sequence, still with numbers and spaces
    const lines = text.split("\n");
    const locus = wdeParseLocus(lines[0]);
    let title = "";
    let header = ""; // All lines up to FEATURES, without LOCUS and the title
    const features = [];
    let origin = "";
    let hasEnd = false;
    // Where the loop is in the file: header, features, contig or origin
    let part = "header";
    let inLocation = true;
    for (let k = 1; k < lines.length; k++) {
        const line = lines[k];
        if (/^\/\//.test(line)) {
            hasEnd = true;
            break;
        } else if (/^FEATURES/.test(line)) {
            part = "features";
        } else if (/^ORIGIN/.test(line)) {
            part = "origin";
        } else if (/^(CONTIG|BASE COUNT)/.test(line)) {
            // Both stand in front of ORIGIN and are wrong after the first edit, so they are left out
            part = "contig";
        } else if (part == "header") {
            if (/^DEFINITION/.test(line)) {
                title = line.replace(/^DEFINITION\s*/, "");
            } else {
                header += line + "\n";
            }
        } else if (part == "features") {
            // The columns of the format: a key begins in column 6, its location and the qualifiers in column 22
            const key = line.substring(5, 21);
            const value = line.substring(21);
            if (/[A-Za-z]/.test(key)) {
                // The columns are described at wdeFeatures
                features.push([key.replace(/\s+/g, ""), value, "", "E", "D", "D", "D", "", "", 1]);
                inLocation = true;
            } else if (features.length > 0) {
                // A long location goes over several lines, the first / ends it
                if (/^\//.test(value)) {
                    inLocation = false;
                }
                const feature = features[features.length - 1];
                if (inLocation) {
                    feature[1] += value;
                } else {
                    feature[8] += value + "\n";
                }
            }
        } else if (part == "origin") {
            origin += line;
        }
    }
    wdeProcessGenebank(features);
    return {
        name: locus.name,
        molType: locus.molType,
        circular: locus.circular,
        date: locus.date,
        title: title,
        header: header,
        features: features,
        origin: origin,
        hasEnd: hasEnd
    };
}

window.wdeParseLocus = wdeParseLocus;
function wdeParseLocus(line) {
    // The values in the LOCUS line of a GenBank file. The name can contain any word, also linear or circular,
    // so everything else is searched only from the length on
    let name = "";
    let rest = line;
    const lengthFound = /^LOCUS\s+(.*?)(\d+ bp.*)/.exec(line);
    if (lengthFound) {
        name = lengthFound[1];
        rest = lengthFound[2];
    }
    // The molecule type follows the length
    let molType = "DNA";
    const typeFound = /\d+ bp\s+(\S*NA)(\s|$)/.exec(rest);
    if (typeFound) {
        molType = typeFound[1];
    }
    let circular = 0;
    let date = "";
    // The last one counts, versions up to 1.4.1 could write this part of the line twice
    const shapeFound = /.*\s(circular|linear)(\s.*|$)/.exec(rest);
    if (shapeFound) {
        if (shapeFound[1] == "circular") {
            circular = 1;
        }
        date = shapeFound[2].trimStart();
    } else {
        // Old files: the date follows after the molecule type
        const dateFound = /\d+ bp\s+\S+\s+(.+$)/.exec(rest);
        if (dateFound) {
            date = dateFound[1];
        }
    }
    return { name: name, molType: molType, circular: circular, date: date };
}

window.wdeProcessGenebank = wdeProcessGenebank;
function wdeProcessGenebank(feat) {
    // Completes the features from wdeParseGenBank(). GenBank has no place for colors, shapes and names set by the
    // user, so Wily writes them into the note, see wdeGenBankNote(). They are taken out of it here. All other
    // features get their name from a qualifier
    for (let k = 0; k < feat.length; k++) {
        // Some files write join(complement(),complement())
        if (/^(join|order)\(complement\(/.test(feat[k][1])) {
            feat[k][1] = wdeLocTidy(feat[k][1]);
        }

        // Extract the note qualifier
        // Regular Expression . does not match newline use [\s\S] instead
        if (/\/note="[\s\S]+/g.test(feat[k][8])) {
            const noteArr = wdeGenebankExtractNote(feat[k][8]);
            let qNote = noteArr[0];
            feat[k][8] = noteArr[1];
            const forColFound = /forCol\(([^\)]+)\)\s*/.exec(qNote);
            if (forColFound) {
                feat[k][4] = forColFound[1];
                qNote = qNote.replace(/forCol\(([^\)]+)\)\s*/g, "");
            }
            const revColFound = /revCol\(([^\)]+)\)\s*/.exec(qNote);
            if (revColFound) {
                feat[k][5] = revColFound[1];
                qNote = qNote.replace(/revCol\(([^\)]+)\)\s*/g, "");
            }
            const shapeFound = /drawShape\(([^\)]+)\)\s*/.exec(qNote);
            if (shapeFound) {
                feat[k][6] = shapeFound[1];
                qNote = qNote.replace(/drawShape\(([^\)]+)\)\s*/g, "");
            }
            // In tag() a \ protects ) and \, see wdeTagText()
            const tagFound = /tag\(((?:\\[\\)]|[^)])+)\)\s*/.exec(qNote);
            if (tagFound) {
                feat[k][2] = tagFound[1].replace(/\\([\\)])/g, "$1");
                feat[k][3] = "U";
                qNote = qNote.replace(/tag\((?:\\[\\)]|[^)])+\)\s*/g, "");
            }
            feat[k][7] = qNote;
            if (feat[k][3] != "U") {
                const noteFound = /\/note="([\s\S]+?)"/.exec(qNote);
                if (noteFound) {
                    feat[k][2] = noteFound[1];
                }
            }
        }
        if (feat[k][3] != "U") {
            // The last one found gives the name
            let found = /\/ApEinfo_label="*([^"]+?)"*\n/.exec(feat[k][8]);
            if (found) {
                feat[k][2] = found[1];
            }
            found = /\/allele="([^"]+?)"\s*/.exec(feat[k][8]);
            if (found) {
                feat[k][2] = found[1];
            }
            found = /\/standard_name="([^"]+?)"\s*/.exec(feat[k][8]);
            if (found) {
                feat[k][2] = found[1];
            }
            found = /\/label="*([^"]+?)"*\n/.exec(feat[k][8]);
            if (found) {
                feat[k][2] = found[1];
            }
            found = /\/product="([^"]+?)"\s*/.exec(feat[k][8]);
            if (found) {
                feat[k][2] = found[1];
            }
            found = /\/gene="([^"]+?)"\s*/.exec(feat[k][8]);
            if (found) {
                feat[k][2] = found[1];
            }
        }
        // A name over two lines of the file is one name with a space
        feat[k][2] = feat[k][2].replace(/\s*\n\s*/g, " ");
    }
}

window.wdeGenebankExtractNote = wdeGenebankExtractNote;
function wdeGenebankExtractNote(featStr) {
    // Takes the first note out of the qualifiers of a feature and returns [note, qualifiers]. In the qualifiers a
    // spacer keeps its place, wdeGenBankFeature() puts the note back there. Other notes stay in the qualifiers as they
    // are, SnapGene for example writes the color into a second one. "" inside of a note is a single "
    let retVal = "";
    let noteVal = "";
    let inNote = 0;
    let firstNote = 1;
    // Only /note=" without text and end
    if (featStr.length < 9) {
        return [noteVal,featStr];
    }
    for (let i = 0; i < featStr.length ; i++) {
        // in nodes are double "" allowed...
        if (inNote && (featStr.charAt(i) == "\"")) {
            if (i == featStr.length - 1) {
                noteVal += "\"";
            } else {
                if (featStr.charAt(i + 1) == "\"") {
                    noteVal += "\"";
                    i++;
                } else {
                    inNote = 0;
                }
            }
        } else {    
            if (firstNote && (i < featStr.length - 7) && (featStr.substring(i,(i+7)) == "/note=\"")){
                i += 6;
                inNote = 1;
                retVal += "/note=\"Spacer for note information\"";
                firstNote = 0;
            } else {
                if (inNote == 0) {
                    retVal += featStr.charAt(i);
                } else {
                    noteVal += featStr.charAt(i);
                }
            }
        }
    }
    noteVal = noteVal.replace(/^\s+/, "");
    noteVal = noteVal.replace(/\s+$/, ""); 
    noteVal = "/note=\"" + noteVal + "\"";
    return [noteVal,retVal];
}

window.wdeLoadLibFile = wdeLoadLibFile;
function wdeLoadLibFile(f){
    // The same as wdeLoadFile() for the library, which only reads GenBank files
    const file = f.target.files[0];
    if (file) { // && file.type.match("text/*")) {
        const reader = new FileReader();
        reader.onload = function(event) {
            let txt = event.target.result;
            const regEx1 = /\r\n/g;
            txt = txt.replace(regEx1, "\n");
            // Empty lines in front would hide LOCUS or >
            txt = txt.replace(/^\s+/, "");
            if (!(/^LOCUS/.test(txt))) {
                alert("The library only reads GenBank files!\n\nNothing was loaded.");
                return;
            }
            if (!wdeGenBankHasSeq(txt)) {
                alert("The GenBank file has no sequence!\n\nNothing was loaded.");
                return;
            }
            wdeReadLibFile(txt);
        }
        reader.readAsText(file);
    } else {
        alert("Error opening library file");
    }
}

window.wdeReadLibFile = wdeReadLibFile;
function wdeReadLibFile(text) {
    // Adds the features of a GenBank file to the library
    const entry = wdeReadGenBank(text);
    const seq = wdeCleanSeq(entry.origin);
    for (let k = 0; k < entry.features.length; k++) {
        wdeLibExtractFeature(entry.features[k], seq, entry.circular);
    }
    wdeTabSort(wdeLibTab, wdeFeatureLib, wdeLibListSort);
    wdeStoreFeatureLibData();
    wdeLibFocRepaint();
}

// ----- Write files -----
// The functions with Text or GenBank in their name write the text and only use their parameters. Those with Save
// collect the values and give the text to the browser

window.wdeTagText = wdeTagText;
function wdeTagText(name) {
    // The name inside of tag() in the note: a \ protects ) and \, " is written twice like
    // everywhere in GenBank. wdeProcessGenebank() reads it back
    return name.replace(/\\/g, "\\\\").replace(/\)/g, "\\)").replace(/"/g, '""');
}

window.wdeGenBankNote = wdeGenBankNote;
function wdeGenBankNote(feature) {
    // The note of a feature for a GenBank file: colors, shape and name set by the user in front,
    // wdeProcessGenebank() reads them back
    let note = '/note="';
    let hasSettings = false;
    // A wrong color is left out, it could break the note
    if ((feature[4] != "D") && wdeIsHexColor(feature[4])) {
        note += "forCol(" + feature[4] + ") ";
        hasSettings = true;
    }
    if ((feature[5] != "D") && wdeIsHexColor(feature[5])) {
        note += "revCol(" + feature[5] + ") ";
        hasSettings = true;
    }
    if (feature[6] != "D") {
        note += "drawShape(" + feature[6] + ") ";
        hasSettings = true;
    }
    if (feature[3] == "U") {
        note = note.replace(/ $/g, "");
        note += "\ntag(" + wdeTagText(feature[2]) + ")";
        hasSettings = true;
    }
    if ((feature[7] != "") && (feature[7] != '/note=""')) {
        if (hasSettings) {
            note += "\n";
        }
        let userNote = feature[7].replace(/\/note=\"\s*/g, "");
        userNote = userNote.replace(/"$/, "");
        userNote = userNote.replace(/"/g, "\"\"");
        note += userNote;
    }
    note = note.replace(/ +$/, "");
    return note + '"';
}

window.wdeGenBankFeature = wdeGenBankFeature;
function wdeGenBankFeature(feature, location) {
    // One feature as text for a GenBank file. The location is given separately,
    // because the library writes its features one behind the other
    let content = "     " + feature[0];
    while (content.length < 21) {
        content += " ";
    }
    // A line of the file has up to 79 characters, 21 of them stand in front of the location. It is cut at its commas
    const parts = location.split(",");
    let line = "";
    for (let i = 0; i < parts.length; i++) {
        if (line.length + parts[i].length + 1 > 58) {
            content += line + "\n                     ";
            line = "";
        }
        if (i < parts.length - 1) {
            line += parts[i] + ",";
        } else {
            content += line + parts[i] + "\n";
        }
    }
    const note = wdeGenBankNote(feature);
    let qualifiers = feature[8];
    if (/\/note="Spacer for note information"/.test(qualifiers)) {
        // Only the spacer is replaced, a feature can have other notes too
        if (note != '/note=""') {
            // The note through a function: in a text, replace() would read $& or $' as patterns
            qualifiers = qualifiers.replace(/\/note="Spacer for note information"/g, function() {
                return note;
            });
        } else {
            qualifiers = qualifiers.replace(/\/note="Spacer for note information"\s*/g, "");
        }
    } else {
        if (note != '/note=""') {
            qualifiers = note + "\n" + qualifiers;
        }
    }
    // The user can have typed the last line without Enter behind it
    if ((qualifiers != "") && !qualifiers.endsWith("\n")) {
        qualifiers += "\n";
    }
    // Every line ends with \n, so behind the last one is only an empty text
    const lines = qualifiers.split("\n");
    for (let i = 0; i < lines.length - 1; i++) {
        content += "                     " + lines[i] + "\n";
    }
    return content;
}

window.wdeGenBankDate = wdeGenBankDate;
function wdeGenBankDate(day) {
    // A date like in the LOCUS line of a GenBank file: 02-JUL-2017
    const months = [ "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
                     "JUL", "AUG", "SEP", "OCT", "NOV", "DEC" ];
    const dayOfMonth = String(day.getDate()).padStart(2, "0");
    return dayOfMonth + "-" + months[day.getMonth()] + "-" + day.getFullYear();
}

window.wdeGenBankOrigin = wdeGenBankOrigin;
function wdeGenBankOrigin(seq) {
    // The sequence as text for a GenBank file: numbered lines of 60 bases, then the end mark
    let content = "ORIGIN      \n";
    for (let i = 0; i < seq.length; i++) {
        if (i % 60 == 0) {
            if (i != 0) {
                content += "\n";
            }
            const number = (i + 1).toString();
            for (let j = number.length; j < 9; j++) {
                content += " ";
            }
            content += number + " ";
        } else {
            if (i % 10 == 0) {
                content += " ";
            }
        }
        content += seq.charAt(i);
    }
    return content + "\n//\n\n";
}

window.wdeGenBankText = wdeGenBankText;
function wdeGenBankText({ name, molType, circular, date, title, header, features, seq }) {
    // The text of a GenBank file, header are all lines between DEFINITION and FEATURES
    let content = "LOCUS       " + name;
    // At least one space behind the molecule type
    let typeColumn = molType + " ";
    while (typeColumn.length < 8) {
        typeColumn += " ";
    }
    content += seq.length + " bp    " + typeColumn;
    if (circular) {
        content += "circular ";
    } else {
        content += "linear ";
    }
    content += date + "\n";
    content += "DEFINITION  " + title + "\n";
    content += header;
    content += "FEATURES             Location/Qualifiers\n";
    for (let k = 0; k < features.length; k++) {
        content += wdeGenBankFeature(features[k], features[k][1]);
    }
    return content + wdeGenBankOrigin(seq);
}

window.wdeSaveGenBank = wdeSaveGenBank;
function wdeSaveGenBank() {
    // Saves the sequence with its features, the title is the name of the file
    const title = document.getElementById('SEQUENCE_ID').value;
    // The date of the loaded file or the one of today
    let date = wdeFile.date;
    if (date == "") {
        date = "      " + wdeGenBankDate(new Date());
    }
    const content = wdeGenBankText({
        name: wdeFile.name,
        molType: wdeFile.molType,
        circular: wdeFile.circular,
        date: date,
        title: title,
        header: wdeFile.header,
        features: wdeFeatures,
        seq: wdeGetSeq()
    });
    return wdeSaveFile(title + ".gb", content, "text");
}

window.wdeLibText = wdeLibText;
function wdeLibText(library, date) {
    // The text of a library file: a GenBank file with the sequences of all features
    // one behind the other, NN between them
    let seq = "NN";
    let features = "";
    for (let k = 0; k < library.length; k++) {
        const location = wdeLibShiftByFirst(wdeLibLocation(library[k]), seq.length)[0];
        features += wdeGenBankFeature(library[k], location);
        seq += wdeCleanSeq(library[k][10]) + "NN";
    }
    let content = "LOCUS       LIBRARY    " + seq.length + " bp    DNA                  " + date + "\n";
    content += "DEFINITION  Feature Library - Feature collection, not a real sequence\n";
    content += "VERSION     .\n";
    content += "KEYWORDS    .\n";
    content += "FEATURES             Location/Qualifiers\n";
    return content + features + wdeGenBankOrigin(seq);
}

window.wdeSaveLibFile = wdeSaveLibFile;
function wdeSaveLibFile() {
    // Saves the library, wdeLoadLibFile() reads it again
    const content = wdeLibText(wdeFeatureLib, wdeGenBankDate(new Date()));
    return wdeSaveFile("Feature_Library.gb", content, "text");
}

window.wdeFastaText = wdeFastaText;
function wdeFastaText(title, seq) {
    // The text of a FASTA file with 70 bases in a line
    let content = ">" + title + "\n";
    for (let i = 0; i < seq.length; i++) {
        if ((i % 70 == 0) && (i != 0)) {
            content += "\n";
        }
        content += seq.charAt(i);
    }
    return content + "\n";
}

window.wdeSaveFasta = wdeSaveFasta;
function wdeSaveFasta() {
    // Saves only the title and the sequence, FASTA files have no features
    const title = document.getElementById('SEQUENCE_ID').value;
    const content = wdeFastaText(title, wdeGetSeq());
    return wdeSaveFile(title + ".fa", content, "text");
}

window.wdeSaveFile = wdeSaveFile;
function wdeSaveFile(fileName,content,type) {
    // Gives the content to the browser as a download: a link to it is added to the page, clicked and removed again.
    // type is html, svg or text. In a test run nothing is saved, the test gets the parameters back
    if (wdeInTestRun == 1) {
        return [fileName,content,type];
    }
    const a = document.createElement("a");
    document.body.appendChild(a);
    a.style.display = "none";
    let blob;
    if (type == "html") {
        blob = new Blob([content], {type: "text/html"});
    } else if (type == "svg") {
        blob = new Blob([content], {type: "image/svg+xml"});
    } else {
        blob = new Blob([content], {type: "text/plain"});
    }
    const browser = wdeDetectBorwser();
    if (browser != "edge") {
        const url = window.URL.createObjectURL(blob);
        a.href = url;
        a.download = fileName;
        a.click();
        window.URL.revokeObjectURL(url);
    } else {
        // Edge up to version 18 has its own function for this
        window.navigator.msSaveBlob(blob, fileName);
    }
    a.remove();
    return "";
};

// ----- Buttons that change the sequence -----

window.wdeModifySelection = wdeModifySelection;
function wdeModifySelection(modifyFunction){
    // Replaces the selected bases by the result of modifyFunction. It has to return the same number of bases, because
    // the features are not moved
    const sel = wdeGetSelBases();
    if (!sel || (sel[0] == sel[1])) {
        return;
    }
    wdeKeepState();
    const seq = wdeGetSeq();
    const modified = modifyFunction(seq.substring(sel[0], sel[1]));
    wdeSetSeq(seq.substring(0, sel[0]) + modified + seq.substring(sel[1]));
    wdeSetSelBases(sel[0], sel[1], true);
}

// The buttons for upper and lower case, the functions with Modify at the end change the text

window.wdeUpToLow = wdeUpToLow;
function wdeUpToLow() {
    wdeModifySelection(wdeUpToLowModify);
}

window.wdeUpToLowModify = wdeUpToLowModify;
function wdeUpToLowModify(text) {
    return text.toLowerCase();
}

window.wdeLowToUp = wdeLowToUp;
function wdeLowToUp() {
    wdeModifySelection(wdeLowToUpModify);
}

window.wdeLowToUpModify = wdeLowToUpModify;
function wdeLowToUpModify(text) {
    return text.toUpperCase();
}

window.wdeUpexLow = wdeUpexLow;
function wdeUpexLow() {
    wdeModifySelection(wdeUpexLowModify);
}

window.wdeUpexLowModify = wdeUpexLowModify;
function wdeUpexLowModify(text) {
    // Exchanges upper and lower case
    let retText = "";
    for (let i = 0; i < text.length ; i++) {
        const letter = text.charAt(i);
        if (letter == letter.toUpperCase()) {
            retText += letter.toLowerCase();
        } else {
            retText += letter.toUpperCase();
        }
    }
    return retText;
}

window.wdeCopyPaste = wdeCopyPaste;
function wdeCopyPaste() {
    // The button only explains the keys, a button can not read the clipboard without a question of the browser

    // WDE_RTF.document.execCommand('bold',false,null);
    // WDE_RTF.document.execCommand('copy');
    alert("Due to security policy the Wily DNA Editor has limited clipboard access.\n\n" +
          "Only keyboard shortcuts are supported:\n\n" +
          "Cut: Ctrl+X or Cmd+X\n" +
          "Copy: Ctrl+C or Cmd+C\n" +
          "Paste: Ctrl+V or Cmd+V\n" +
          "Select All: Ctrl+A or Cmd+A\n" +
          "Undo: Ctrl+Z or Cmd+Z\n" +
          "Redo: Ctrl+Y or Cmd+Shift+Z\n\n" +
          "On some keyboards Ctrl is labeled Strg\n\n" );
}

window.wdeRCompSel = wdeRCompSel;
function wdeRCompSel() {
    // Puts the other strand in the place of the selected bases, the features there turn with it
    const sel = wdeGetSelBases();
    if (!sel || (sel[0] == sel[1])) {
        return;
    }
    wdeKeepState();
    const seq = wdeGetSeq();
    const reversed = wdeReverseComplement(seq.substring(sel[0], sel[1]));
    // Cut the features at both ends and turn the parts between them
    let features = wdeFeatSplitAtLoc(wdeFeatures, sel[0]);
    features = wdeFeatSplitAtLoc(features, sel[1]);
    wdeFeatures = wdeFeatReverseBetween(features, sel[0] + 1, sel[1]);
    wdeFinishEdit(seq.substring(0, sel[0]) + reversed + seq.substring(sel[1]), sel, true);
}

window.wdeRComp = wdeRComp;
function wdeRComp(){
    // The same with the whole sequence and all features
    wdeKeepState();
    const seq = wdeGetSeq();
    // Flip the Features
    const lastPos = seq.length + 1;
    for (let k = 0; k < wdeFeatures.length; k++) {
        wdeFeatures[k][1] = wdeFeatRevCompLoc(wdeFeatures[k][1], lastPos, 0);
    }
    wdeFeatures.sort(wdeFeatListSort);
    // The same bases stay selected, now counted from the other end
    let sel = wdeGetSelBases();
    if (sel) {
        sel = [seq.length - sel[1], seq.length - sel[0]];
    }
    wdeFinishEdit(wdeReverseComplement(seq), sel, true);
}

// ----- The features follow the sequence -----
// The next functions move the features when the sequence changes. They get the features and return a new list,
// the given one stays as it is. The functions with Loc in front do the same for one location, a text like
// complement(join(1..20,40..60))

window.wdeFeatSplitAtLoc = wdeFeatSplitAtLoc;
function wdeFeatSplitAtLoc(features, split){
    // Cuts all features behind the base split, both parts get "partial" into the note
    const result = [];
    const rightParts = [];
    for (const feature of features) {
        const left = feature.slice(0);
        const cut = wdeLocSplit(feature[1], split);
        if (cut) {
            left[1] = cut[0];
            left[7] = wdeNotePartial(feature[7]);
            const right = left.slice(0);
            right[1] = cut[1];
            rightParts.push(right);
        }
        result.push(left);
    }
    return result.concat(rightParts).sort(wdeFeatListSort);
}

window.wdeFeatDeleteBetween = wdeFeatDeleteBetween;
function wdeFeatDeleteBetween(features, a, b){
    // Leaves out the features that are completely between the bases a and b
    const result = [];
    for (const feature of features) {
        if (!wdeLocIsBetween(feature[1], a, b)) {
            result.push(feature);
        }
    }
    return result;
}

window.wdeFeatReverseBetween = wdeFeatReverseBetween;
function wdeFeatReverseBetween(features, a, b){
    // Turns the features that are completely between the bases a and b
    const result = [];
    for (const feature of features) {
        const turned = feature.slice(0);
        if (wdeLocIsBetween(feature[1], a, b)) {
            turned[1] = wdeFeatRevCompLoc(feature[1], (b + 1), (a - 1));
        }
        result.push(turned);
    }
    return result.sort(wdeFeatListSort);
}

window.wdeFeatShiftAfterLoc = wdeFeatShiftAfterLoc;
function wdeFeatShiftAfterLoc(features, split, shiftDiff){
    // Moves everything behind the base split by shiftDiff
    const result = [];
    for (const feature of features) {
        const moved = feature.slice(0);
        moved[1] = wdeLocShift(feature[1], split, shiftDiff);
        result.push(moved);
    }
    return result.sort(wdeFeatListSort);
}

window.wdeNotePartial = wdeNotePartial;
function wdeNotePartial(note){
    // The note of a feature that was cut, "partial" stands only once at its end
    let text = "";
    const noteFound = /\/note="([\s\S]+)"\s*$/.exec(note);
    if (noteFound) {
        text = noteFound[1];
    }
    text = text.replace(/partial\s*$/, "");
    text = text.replace(/\s*\-\s*$/, "");
    if (text != "") {
        text += " - ";
    }
    return "/note=\"" + text + "partial\"";
}

// ----- Locations -----
// A location taken apart by wdeLocParse(), wdeLocWrite() makes the text again:
//   operator = join or order, for a location with several parts
//   parts = in the order in which the feature is read. Every part has
//     isRev = true on the other strand
//     other = the text of a part in another entry like J00194.1:100..202, else ""
//     first, last = its bases, the same for a single base
//     before, after = the < or > in front of first and last, mostly ""
//     dots = what stands between first and last, "" for a single base

window.wdeLocParse = wdeLocParse;
function wdeLocParse(loc) {
    // Takes a location apart, null if it can not be understood
    loc = loc.replace(/\s+/g, "");
    const compFound = /^complement\((.+)\)$/.exec(loc);
    if (compFound) {
        const inside = wdeLocParse(compFound[1]);
        if (inside) {
            // The other strand is read from the other end
            inside.parts.reverse();
            for (const part of inside.parts) {
                part.isRev = !part.isRev;
            }
        }
        return inside;
    }
    const listFound = /^(join|order)\((.+)\)$/.exec(loc);
    if (listFound) {
        const parts = [];
        for (const text of wdeLocList(listFound[2])) {
            const inside = wdeLocParse(text);
            if (!inside) {
                return null;
            }
            parts.push(...inside.parts);
        }
        return { operator: listFound[1], parts: parts };
    }
    if (/^[^(),]+:[^(),]+$/.test(loc)) {
        return { operator: "join", parts: [{ isRev: false, other: loc }] };
    }
    const found = /^([<>]?)(\d+)(?:([.^]+)([<>]?)(\d+))?$/.exec(loc);
    if (!found) {
        return null;
    }
    const first = Number(found[2]);
    const part = { isRev: false, other: "", before: found[1], first: first, dots: "", after: found[1], last: first };
    if (found[3]) {
        part.dots = found[3];
        part.after = found[4];
        part.last = Number(found[5]);
    }
    return { operator: "join", parts: [part] };
}

window.wdeLocList = wdeLocList;
function wdeLocList(text) {
    // Cuts at every comma outside of brackets
    const list = [""];
    let depth = 0;
    for (const letter of text) {
        if ((letter == ",") && (depth == 0)) {
            list.push("");
        } else {
            if (letter == "(") {
                depth++;
            }
            if (letter == ")") {
                depth--;
            }
            list[list.length - 1] += letter;
        }
    }
    return list;
}

window.wdeLocWrite = wdeLocWrite;
function wdeLocWrite(location) {
    // The text of a location: one complement() around everything if all parts are on the other strand, else one
    // around each of them
    const isRev = location.parts.every(function(part) {
        return part.isRev;
    });
    const texts = [];
    for (const part of location.parts) {
        let text = part.other;
        if (text == "") {
            text = part.before + part.first;
            if (part.dots != "") {
                text += part.dots + part.after + part.last;
            }
        }
        if (part.isRev && !isRev) {
            text = "complement(" + text + ")";
        }
        texts.push(text);
    }
    if (isRev) {
        texts.reverse();
    }
    let loc = texts.join(",");
    if (texts.length > 1) {
        loc = location.operator + "(" + loc + ")";
    }
    if (isRev) {
        loc = "complement(" + loc + ")";
    }
    return loc;
}

window.wdeLocTidy = wdeLocTidy;
function wdeLocTidy(loc) {
    // The usual way to write a location: complement(join(1..5,8..9)) for join(complement(8..9),complement(1..5))
    const location = wdeLocParse(loc);
    if (location) {
        return wdeLocWrite(location);
    }
    return loc;
}

window.wdeLocSplit = wdeLocSplit;
function wdeLocSplit(loc, split){
    // Cuts a location behind the base split and returns [left part, right part], or null if there is nothing to cut
    const location = wdeLocParse(loc);
    if (!location) {
        return null;
    }
    const left = [];
    const right = [];
    const sideOf = function(base) {
        if (base > split) {
            return right;
        }
        return left;
    };
    const isOwn = function(part) {
        return part.other == "";
    };
    // A part in another entry stays with the part read before it, in front of all others with the first one
    let side = left;
    const firstOwn = location.parts.find(isOwn);
    if (firstOwn) {
        side = sideOf(firstOwn.first);
        if (firstOwn.isRev) {
            side = sideOf(firstOwn.last);
        }
    }
    for (const part of location.parts) {
        if (!isOwn(part)) {
            side.push(part);
            continue;
        }
        let end = part.last;
        if ((end == 1) && (part.dots != "")) {
            // Between the last and the first base of a ring
            end = part.first + 1;
        }
        const low = Math.min(part.first, end);
        const high = Math.max(part.first, end);
        if (sideOf(low) == sideOf(high)) {
            sideOf(low).push(part);
        } else {
            left.push({ ...part, first: low, after: "", last: split });
            right.push({ ...part, before: "", first: split + 1, last: high });
        }
        side = sideOf(high);
        if (part.isRev) {
            side = sideOf(low);
        }
    }
    if (!left.some(isOwn) || !right.some(isOwn)) {
        return null;
    }
    return [wdeLocWrite({ operator: location.operator, parts: left }), wdeLocWrite({ operator: location.operator, parts: right })];
}

window.wdeLocIsBetween = wdeLocIsBetween;
function wdeLocIsBetween(loc, a, b){
    // Is the location completely between the bases a and b?
    const [first, last] = wdeLocRange(loc);
    return (first >= a) && (first <= b) && (last >= a) && (last <= b);
}

window.wdeLocRange = wdeLocRange;
function wdeLocRange(loc){
    // The first and the last base of a location, both 0 if it has none. A single base is both
    const numbers = wdeFECleanPos(loc).match(/\d+/g);
    if (numbers) {
        return [parseInt(numbers[0]), parseInt(numbers[numbers.length - 1])];
    }
    return [0, 0];
}

window.wdeLocNumbers = wdeLocNumbers;
function wdeLocNumbers(loc, change){
    // Puts the result of change in the place of every number in the location. A part like J00194.1:100..202
    // lies in another entry and stays as it is
    return loc.replace(/[^,()]+:[^,()]+|\d+/g, function(found) {
        if (/:/.test(found)) {
            return found;
        }
        return change(found);
    });
}

window.wdeLocShift = wdeLocShift;
function wdeLocShift(loc, split, shiftDiff){
    // Moves every number behind the base split by shiftDiff
    return wdeLocNumbers(loc, function(digits) {
        const position = parseInt(digits);
        if (position > split) {
            return String(position + shiftDiff);
        }
        return digits;
    });
}

window.wdeFeatRevCompLoc = wdeFeatRevCompLoc;
function wdeFeatRevCompLoc(loc,lastPos,offset){
    // The location after its piece of the sequence was turned, base p is lastPos - p + offset then
    const location = wdeLocParse(loc);
    if (!location) {
        return loc;
    }
    // The sign <5 means that the feature begins somewhere in front of base 5, after a turn it ends somewhere behind it
    const turnedSign = { "": "", "<": ">", ">": "<" };
    for (const part of location.parts) {
        // The other entry was not turned
        if (part.other == "") {
            [part.first, part.last] = [lastPos - part.last + offset, lastPos - part.first + offset];
            [part.before, part.after] = [turnedSign[part.after], turnedSign[part.before]];
            part.isRev = !part.isRev;
        }
    }
    return wdeLocWrite(location);
}

// ----- Main field: the sequence with its colors -----

window.wdeSequenceModified = wdeSequenceModified;
function wdeSequenceModified(){
    // Forgets the found sites and switches all colors off. Has to be called when bases are added, deleted or turned,
    // because then the places do not fit any more
    for (let k = 0; k < wdeEnzy.length; k++) {
        wdeEnzy[k][3] = "-";
        wdeEnzy[k][4] = "";
        wdeEnzy[k][6] = "";
    }
    wdeUser[3] = "-";
    document.getElementById("WDE_USER_COUNT").innerHTML = "Hits: -";
    wdeUser[4] = "";
    wdeUser[6] = "";
    wdeView.siteNotes = [];
    wdeView.showSites = 0;
    wdeView.featChanges = [];
    wdeView.showFeatures = 0;
    const lButton = document.getElementById("wdeFeatButton");
    lButton.value = "Show Features";
    wdeDrawEnzymes();
}

window.wdeHighlight = wdeHighlight;
function wdeHighlight(){
    // Shows the selected restriction sites in the sequence or hides them again
    wdeView.siteNotes = [];
    if (wdeView.showSites) {
        wdeView.showSites = 0;
    } else {
        const chosen = wdeSelFoundCheck();
        // The own sequence of the user has the same columns as the enzymes
        const sites = [];
        for (const site of [wdeUser].concat(wdeEnzy)) {
            if (site[2] && (site[3] > 0)) {
                sites.push(site);
            }
        }
        if (sites.length > 0) {
            wdeView.siteNotes = wdeSiteNotes(sites, wdeGetSeq().length);
            wdeView.showSites = 1;
            browseTabFunctionality('WDE_main_tab');
        } else {
            browseTabFunctionality('WDE_restriction_sites');
            if (chosen > 0) {
                alert("No sites found!\n\nThe selected restriction enzymes have no site in the sequence.");
            } else {
                alert("No restriction enzymes selected!\n\nSelect at least one restriction enzyme.");
            }
        }
    }
    wdeRepaint();
}

window.wdeSiteNotes = wdeSiteNotes;
function wdeSiteNotes(sites, seqLength) {
    // For every base the names of all sites that lie on it, "" without a site. The sites have the columns of wdeEnzy
    const notes = new Array(seqLength).fill("");
    for (const site of sites) {
        const name = site[0] + " - " + site[1];
        // The text begins with a ; so the first part is empty
        for (const position of site[4].split(";").slice(1)) {
            const [first, length] = position.split(",").map(Number);
            for (let i = 0; i < length; i++) {
                // Over the start of a ring it goes on with base 1
                const base = (first - 1 + i) % seqLength;
                if (notes[base] == "") {
                    notes[base] = name;
                } else if (notes[base] != name) {
                    notes[base] += "; " + name;
                }
            }
        }
    }
    return notes;
}

window.wdeFormatSeq = wdeFormatSeq;
function wdeFormatSeq(seq, zeroOne, numbers){
    // The sequence as HTML with the features and restriction sites that are switched on, see wdeSeqHTML()
    document.getElementById('SEQUENCE_LENGTH').value = seq.length;
    // The marks only fit to the sequence they were made for
    let siteNotes = [];
    if ((wdeView.showSites != 0) && (wdeView.siteNotes.length == seq.length)) {
        siteNotes = wdeView.siteNotes;
    }
    let colors = [];
    if ((wdeView.showFeatures != 0) && (wdeView.featChanges.length == seq.length)) {
        colors = new Array(seq.length).fill(null);
        for (let i = 0; i < seq.length; i++) {
            if (wdeView.featChanges[i]) {
                colors[i] = wdeFeatureColor(wdeFeatures, i, seq.length, wdeView.transparent);
            }
        }
    }
    const [html, info] = wdeSeqHTML(seq, zeroOne, numbers, siteNotes, colors);
    wdeView.info = info;
    return html;
}

window.wdeSeqHTML = wdeSeqHTML;
function wdeSeqHTML(seq, zeroOne, numbers, siteNotes, colors) {
    // Returns [HTML, info]: the sequence in lines of 80 bases and what a click on its colors shows, see wdeView.info.
    // siteNotes has the names of the restriction sites for every base, colors the result of wdeFeatureColor() for every
    // base where it changes and null for the others, or they are empty. Restriction sites are red and cover the features
    const info = [];
    let feature = ""; // The tags for the current base
    let site = "";
    let open = ""; // The one that is open in the HTML
    let note = "";
    let html = "\n";
    function newTag(color, text, number) {
        info.push([text, number]);
        return '<a data-info="' + (info.length - 1) + '" style="background-color:' + color + '">';
    }
    function closeTag() {
        if (open != "") {
            html += "</a>";
        }
    }
    function changeTag() {
        let wanted = feature;
        if (site != "") {
            wanted = site;
        }
        if (wanted != open) {
            closeTag();
            html += wanted;
            open = wanted;
        }
    }
    // Space for the number of the last base
    let digits = 1;
    for (let i = seq.length; i > 1; i = i / 10) {
        digits++;
    }
    for (let i = 0; i < seq.length; i++) {
        if (i % 80 == 0) {
            // The color goes on behind the number of the next line
            if (i != 0) {
                closeTag();
                html += "\n";
            }
            if (numbers != 0) {
                html += String(i + zeroOne).padStart(digits) + "  ";
            }
            html += open;
        } else if ((i % 10 == 0) && (numbers != 0)) {
            html += " ";
        }
        if ((colors.length > 0) && colors[i]) {
            const [color, text, number] = colors[i];
            feature = "";
            if (color != "D") {
                feature = newTag(color, text, number);
            }
            changeTag();
        }
        if ((siteNotes.length > 0) && (siteNotes[i] != note)) {
            note = siteNotes[i];
            site = "";
            if (note != "") {
                site = newTag("#FF0000", note, -2);
            }
            changeTag();
        }
        html += seq.charAt(i);
    }
    html += " ";
    closeTag();
    return ['<pre id="wdeStartNode"> ' + html + "</pre>", info];
}

// ----- Clean the text of files and fields -----

window.wdeFirstEntry = wdeFirstEntry;
function wdeFirstEntry(text, startMark, format){
    // Returns the first entry of a file and tells the user if there are more. Every entry starts with a new line and
    // startMark, ">" or "LOCUS"
    const entries = text.trim().split("\n" + startMark);
    if (entries.length > 1) {
        alert("Found " + entries.length + " " + format + " entries!\n\nOnly the first one is used.");
    }
    return entries[0] + "\n";
}

window.wdeGenBankHasSeq = wdeGenBankHasSeq;
function wdeGenBankHasSeq(text){
    // Only the first entry is loaded, so only this one counts
    const first = text.split("\nLOCUS")[0];
    // The line ORIGIN, then numbers and spaces, then at least one letter
    return /^ORIGIN.*\n[\s\d]*[a-zA-Z]/m.test(first);
}

window.wdeRemoveFastaHeader = wdeRemoveFastaHeader;
function wdeRemoveFastaHeader(text){
    // Header lines start with ">", their letters would be read as bases
    return text.replace(/^>.*$/gm, "");
}

window.wdeEscapeHTML = wdeEscapeHTML;
function wdeEscapeHTML(text){
    // Show names as they are, & has to be the first
    let retVal = text.replace(/&/g, "&amp;");
    retVal = retVal.replace(/</g, "&lt;");
    retVal = retVal.replace(/>/g, "&gt;");
    return retVal;
}

window.wdeCleanSeq = wdeCleanSeq;
function wdeCleanSeq(seq){
    // Leaves only the bases of a text from a file, the clipboard or the main field, see wdeRetAmbiqutyOnly().
    // The HTML tags have to go first, their letters would count as bases
    seq = seq.replace(/<span style="background-color: *[^" ]+">/ig, " ");
    seq = seq.replace(/<\/span>/g, " ");
    seq = seq.replace(/<pre[^>]*>/g, " ");
    seq = seq.replace(/<\/pre>/g, " ");
    seq = seq.replace(/<a [^>]+>/ig, " ");
    seq = seq.replace(/<\/a>/g, " ");
    seq = seq.replace(/<br[ \/]*>/g, " ");

    return wdeRetAmbiqutyOnly(seq);
}

window.wdeCleanSeqWarn = wdeCleanSeqWarn;
function wdeCleanSeqWarn(text){
    // Same result as wdeCleanSeq, but tells if letters were lost
    const seq = wdeCleanSeq(text);
    const letters = text.replace(/[^a-z]/gi, "");
    const lost = letters.length - seq.length;
    if (lost > 0) {
        alert("Removed " + lost + " letter(s) that are not DNA!\n\nPlease check the sequence.");
    }
    return seq;
}

// ----- Main field: the colors of the features -----

window.wdeSelFeatSelMod  = wdeSelFeatSelMod ;
function wdeSelFeatSelMod (sel) {
    // The buttons above the list of the features: 1 = show all, 0 = show none, -1 = invert
    wdeKeepState();
    for (let k = 0; k < wdeFeatures.length; k++) {
        if (sel == -1) {
            if (wdeFeatures[k][9] == 1) {
                wdeFeatures[k][9] = 0;
            } else {
                wdeFeatures[k][9] = 1;
            }
        } else {
            if (sel == 0) {
                wdeFeatures[k][9] = 0;
            }
            if (sel == 1) {
                wdeFeatures[k][9] = 1;
            }
        }
    }
    wdeFeatFocRepaint();
    wdeUpdateColors();
}

window.wdeShowFeatures = wdeShowFeatures;
function wdeShowFeatures(){
    // Switches the colors of the features in the main field on or off
    if (wdeView.showFeatures) {
        wdeView.showFeatures = 0;
        wdeView.featChanges = [];
        wdeView.info = [];
        document.getElementById("wdeFeatButton").value = "Show Features";
    } else if (wdeMarkFeatures(wdeGetSeq().length)) {
        browseTabFunctionality('WDE_main_tab');
    } else {
        alert("No features to display!\n\nCreate at least one feature.");
    }
    wdeRepaint();
}

window.wdeMarkFeatures = wdeMarkFeatures;
function wdeMarkFeatures(length){
    // Marks where the features start and end, the next repaint colors them.
    // Returns false without features to show
    wdeView.featChanges = wdeFeatChanges(wdeFeatures, length);
    if (wdeView.featChanges.length == 0) {
        return false;
    }
    wdeView.showFeatures = 1;
    document.getElementById("wdeFeatButton").value = "Hide Features";
    return true;
}

window.wdeFeatChanges = wdeFeatChanges;
function wdeFeatChanges(features, seqLength) {
    // For every base true, if a part of a shown feature begins there or has ended in front of it.
    // The list is empty if there is no feature to show.
    // The color can only change at these bases, so only they need the slow wdeFeatureColor()
    const changes = new Array(seqLength).fill(false);
    let found = false;
    for (const feature of features) {
        const location = wdeFECleanPos(feature[1]);
        if ((feature[9] == 0) || (location == "")) {
            continue;
        }
        for (const part of location.split(",")) {
            const places = part.split(".");
            const first = Math.min(parseInt(places[0]), seqLength);
            const marks = [];
            if (first > 0) {
                marks.push(first - 1);
                found = true;
            }
            if (places.length == 1) {
                marks.push(first);
            } else if (places.length == 2) {
                const last = Math.min(parseInt(places[1]), seqLength);
                if (last > 1) {
                    marks.push(last);
                } else if (last == 1) {
                    // Between the last and the first base of a ring
                    marks.push(first + 1);
                }
            }
            for (const mark of marks) {
                if (mark < seqLength) {
                    changes[mark] = true;
                }
            }
        }
    }
    if (!found) {
        return [];
    }
    return changes;
}

window.wdeUpdateColors = wdeUpdateColors;
function wdeUpdateColors(){
    // Has to be called after every change of the features, the main field may show their colors
    if (!wdeView.showFeatures) {
        return;
    }
    wdeKeepSelection();
    if (wdeMarkFeatures(wdeGetSeq().length)) {
        wdeRepaint();
    } else {
        // No feature is left to show
        wdeHideFeatures();
    }
    if (wdeView.selected) {
        wdeSetSelBases(wdeView.selected[0], wdeView.selected[1], true);
    }
}

window.wdeHideFeatures = wdeHideFeatures;
function wdeHideFeatures(){
    // Switches the colors of the features off
    const lButton = document.getElementById("wdeFeatButton");
    wdeView.showFeatures = 0;
    wdeView.info = [];
    lButton.value = "Show Features";
    wdeRepaint();
}

window.wdeFECleanPos = wdeFECleanPos;
function wdeFECleanPos(loc) {
    // Only the bases of a location, simple to cut with split(): 1.20,40.60 for complement(join(1..20,40..60)). Parts
    // in other entries like J00194.1:100..202 are left out
    let posList = loc.replace(/[^,:]+:[^,]+/g, "");
    posList = posList.replace(/\^/g, ".");
    posList = posList.replace(/\.+/g, ".");
    posList = posList.replace(/[^0-9,.]/g, "");
    posList = posList.replace(/,+/g, ",");
    posList = posList.replace(/^,/g, "");
    posList = posList.replace(/,$/g, "");
    return posList;
}

window.wdeFeatureColor = wdeFeatureColor;
function wdeFeatureColor(features, pos, seqLength, transparent){
    // The color of a base, counted from 0, as [color, text, number of the feature], or "D" as color without a feature.
    // It is the color of the shortest feature there, with transparent the colors of the four shortest are mixed
    const found = [];
    // [][0] = number of the feature
    // [][1] = length of its part
    // [][2] = key
    let start = 0;
    let end = 0;
    for (let k = 0; k < features.length; k++) {
        const location = wdeFECleanPos(features[k][1]);
        if ((features[k][9] == 0) || (location == "")) {
            continue;
        }
        for (const part of location.split(",")) {
            const places = part.split(".");
            const first = parseInt(places[0]);
            if (first > 0) {
                start = first - 1;
            }
            if (places.length == 1) {
                end = first - 1;
            } else if (places.length == 2) {
                const last = parseInt(places[1]);
                if (last == 1) {
                    // Between the last and the first base of a ring
                    end = first;
                } else if (last > 0) {
                    end = last - 1;
                }
            }
            // Do not color full length features
            if ((start <= pos) && (pos <= end) && !((start == 0) && (end == seqLength - 1))) {
                found.push([k, end - start, features[k][0]]);
            }
        }
    }
    if (found.length == 0) {
        return ["D", "", -1];
    }
    found.sort(wdeFeatSortSize);
    const retVal = wdeFinFeatureColor(features, found[0][0]);
    if (transparent) {
        let rgbSum = [255,255,255];
        for (let i = 0; i < Math.min(found.length, 4); i++) {
            const color = wdeFinFeatureColor(features, found[i][0])[0];
            rgbSum = wdeColorAddColor(rgbSum, wdeColorHexToRgb(color), i);
        }
        retVal[0] = wdeColorRgbToHex(rgbSum[0], rgbSum[1], rgbSum[2]);
    }
    return retVal;
}

window.wdeColorAddColor = wdeColorAddColor;
function wdeColorAddColor(base, add, step) {
    // Mixes the color add into the color base, both are [red, green, blue]. In step 0 add is one third of the result,
    // then one sixth, one ninth and one twelfth, so the shortest feature has the strongest color
    const div = step + 1;
    const r = Math.floor(base[0] * (3 * div - 1) / (3 * div) + add[0] * 1 / (3 * div));
    const g = Math.floor(base[1] * (3 * div - 1) / (3 * div) + add[1] * 1 / (3 * div));
    const b = Math.floor(base[2] * (3 * div - 1) / (3 * div) + add[2] * 1 / (3 * div));
    return [r,g,b];
}

window.wdeColorHexToRgb = wdeColorHexToRgb;
function wdeColorHexToRgb(hex) {
    // Returns [red, green, blue], black for a wrong color. #f00 is short for #ff0000
    const short = /^#?([a-f\d])([a-f\d])([a-f\d])$/i.exec(hex);
    if (short) {
        hex = short[1] + short[1] + short[2] + short[2] + short[3] + short[3];
    }
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    const ret = [];
    if (result) {
        ret[0] = parseInt(result[1], 16);
        ret[1] = parseInt(result[2], 16);
        ret[2] = parseInt(result[3], 16);
        return ret;
    } else {
        return [0,0,0];
    }
}

window.wdeColorRgbToHex = wdeColorRgbToHex;
function wdeColorRgbToHex(r, g, b) {
    // The color as text: #ff0000 for 255, 0, 0
    return "#" + wdeColorSingRgbToHex(r) + wdeColorSingRgbToHex(g) + wdeColorSingRgbToHex(b);
}

window.wdeColorSingRgbToHex = wdeColorSingRgbToHex;
function wdeColorSingRgbToHex(c) {
    // One of the three numbers, always with two digits
    const hex = c.toString(16);
    return hex.length == 1 ? "0" + hex : hex;
}

window.wdeFeatSortSize = wdeFeatSortSize;
function wdeFeatSortSize(a, b) {
    // For sort() in wdeFeatureColor(): the shortest part first, at the same length by the type
    if (a[1] != b[1]) {
        return a[1] - b[1];
    } else {
        const aa = wdeFeatTypeToInt(a[2]);
        const bb = wdeFeatTypeToInt(b[2]);
        return aa - bb;
    }
}

window.wdeFeatTypeToInt = wdeFeatTypeToInt;
function wdeFeatTypeToInt(featType) {
    // The number of a type in wdeFeatColor, its line there decides about the order in lists and files. Unknown types
    // get the highest number
    for (let k = 0; k < wdeFeatColor.length; k++) {
        if (wdeFeatColor[k][0] == featType) {
            return k;
        }
    }
    return wdeFeatColor.length;
}

window.wdeIsHexColor = wdeIsHexColor;
function wdeIsHexColor(col){
    // Color code without #: 3 or 6 digits out of 0-9 and a-f
    return /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(col);
}

window.wdeFinFeatureColor = wdeFinFeatureColor;
function wdeFinFeatureColor(arr, feat){
    // The color of the feature number feat in the list arr as [color, text for the info field, feat]. The user can
    // set a color for each strand, without one or with a wrong one it is the color of the type
    const featName = ": " + arr[feat][2];
    if (/complement/.test(arr[feat][1])) {
        // Reverse Section
        if ((arr[feat][5] == "D") || !(wdeIsHexColor(arr[feat][5]))) {
            const retVal = wdeFinFeatColSeg(arr[feat]);
            return [retVal[2], retVal[0] + featName + " (Reverse)", feat];
        } else {
            return ["#" + arr[feat][5], arr[feat][0] + featName + " (Reverse)", feat];
        }
    } else {
        // Forward Section
        if ((arr[feat][4] == "D") || !(wdeIsHexColor(arr[feat][4]))) {
            const retVal = wdeFinFeatColSeg(arr[feat]);
            return [retVal[1], retVal[0] + featName + " (Forward)", feat];
        } else {
            return ["#" + arr[feat][4], arr[feat][0] + featName + " (Forward)", feat];
        }
    }
}

window.wdeFinFeatColSeg = wdeFinFeatColSeg;
function wdeFinFeatColSeg(feat){
    // The defaults for the type of a feature as [type, forward color, reverse color, shape on the map]. A regulatory
    // feature has those of its class like promoter. Unknown types are red arrows
    if (feat[0] == "regulatory") {
        const classFound = /\/regulatory_class="([^"]+)"/.exec(feat[8]);
        if (classFound) {
            const regClass = classFound[1];
            for (let k = 0; k < wdeFeatRegColor.length; k++) {
                if (wdeFeatRegColor[k][0] == regClass) {
                    return [wdeFeatRegColor[k][0], wdeFeatRegColor[k][1], wdeFeatRegColor[k][2], wdeFeatRegColor[k][3]];
                }
            }
        }
    }
    for (let k = 0; k < wdeFeatColor.length; k++) {
        if (wdeFeatColor[k][0] == feat[0]) {
            return [wdeFeatColor[k][0], wdeFeatColor[k][1], wdeFeatColor[k][2], wdeFeatColor[k][3]];
        }
    }
    return ["No matching feature type found!", "#FF0000", "#FF0000", "arrow"];
}

window.wdeFeatInfoUpdate = wdeFeatInfoUpdate;
function wdeFeatInfoUpdate(infoCount) {
    // Shows in the info field what was clicked, infoCount is the number in wdeView.info. A feature is also chosen on
    // the tab Features
    if (infoCount < 0) {
        document.getElementById('wdeInfoField').value = "";
    } else {
        document.getElementById('wdeInfoField').value = wdeView.info[infoCount][0];
        if (wdeView.info[infoCount][1] != -2) { // -2 is restriction site
            wdeFeatFocUpdate(wdeView.info[infoCount][1]);
        }
    }
}

// ----- Tabs Features and Feature Library: lists and fields -----
// Both tabs have a list above and the fields of the chosen feature below. The fields show a copy of it (tab.feature)

window.wdeFeatFocUpdate = wdeFeatFocUpdate;
function wdeFeatFocUpdate(feat) {
    // Chooses a feature by its number, -1 for none. Also draws the list again
    wdeTabChoose(wdeFeatTab, wdeFeatures, feat);
}

window.wdeLibFocUpdate = wdeLibFocUpdate;
function wdeLibFocUpdate(feat) {
    // The same for the library
    wdeTabChoose(wdeLibTab, wdeFeatureLib, feat);
}

window.wdeTabChoose = wdeTabChoose;
function wdeTabChoose(tab, list, feat) {
    // Shows the feature with the number feat in the fields, an empty one if the list does not have it
    if ((feat > -1) && (feat < list.length)) {
        tab.feature = list[feat].slice(0);
        tab.number = feat;
    } else {
        tab.feature = wdeEmptyFeature("");
        tab.number = -1;
    }
    tab.repaint();
}

window.wdeEmptyFeature = wdeEmptyFeature;
function wdeEmptyFeature(loc) {
    // The start for a new feature, columns as in wdeFeatures[]
    return ["gene", loc, "Enter Feature Name", "U", "D", "D", "arrow", "", "", 1, ""];
}

window.wdeFeatFocRepaint = wdeFeatFocRepaint;
function wdeFeatFocRepaint() {
    // Draws the list and the fields of the tab Features
    window.frames['WDE_FEAT_L'].document.body.innerHTML = wdeFeatListHTML(wdeFeatures, wdeFeatTab.number, wdeView.zeroOne);
    wdeTabFillFields(wdeFeatTab);
    wdeUpdateSetRev();
}

window.wdeLibFocRepaint = wdeLibFocRepaint;
function wdeLibFocRepaint() {
    // Draws the list and the fields of the tab Feature Library
    window.frames['WDE_LIB_L'].document.body.innerHTML = wdeLibListHTML(wdeFeatureLib, wdeLibTab.number);
    wdeTabFillFields(wdeLibTab);
    wdeTabField(wdeLibTab, "SEQ").value = wdeLibTab.feature[10];
}

window.wdeFeatListHTML = wdeFeatListHTML;
function wdeFeatListHTML(features, chosen, zeroOne) {
    // The list of the Features tab, chosen is the number of the bold line. The clicks go to wdeFeatListClickEvent()
    let html = '<table border="0"><tr>';
    html += '<th style="text-align: left">Show' + '&nbsp;'.repeat(2) + '</th>';
    html += '<th style="text-align: left">Type' + '&nbsp;'.repeat(21) + '</th>';
    html += '<th style="text-align: left">Tag' + '&nbsp;'.repeat(42) + '</th>';
    html += '<th style="text-align: left">Orientation' + '&nbsp;'.repeat(7) + '</th>';
    html += '<th style="text-align: left">Location</th></tr>\n';
    for (let k = 0; k < features.length; k++) {
        const feature = features[k];
        const color = wdeFinFeatureColor(features, k)[0];
        const typeColors = wdeFinFeatColSeg(feature);
        let typeColor = typeColors[1];
        let orientation = "Forward";
        if (/complement/.test(feature[1])) {
            typeColor = typeColors[2];
            orientation = "Reverse";
        }
        let checked = "";
        if (feature[9] != 0) {
            checked = ' checked=""';
        }
        let bold = "";
        if (k == chosen) {
            bold = "font-weight:bold;";
        }
        const data = ' data-feature="' + k + '"';
        html += '<tr>\n';
        html += '<td style="' + bold + 'text-align: center; background-color:' + typeColor + '">';
        html += '<input type="checkbox" id="WDE_FEA_' + k + '" data-show="' + k + '"' + checked + '></td>';
        html += '<td style="' + bold + 'background-color:' + typeColor + '"' + data + '>' + wdeEscapeHTML(feature[0]) + '</td>';
        html += '<td style="' + bold + 'background-color:' + color + '"' + data + '>' + wdeEscapeHTML(feature[2]) + '</td>';
        html += '<td style="' + bold + 'background-color:' + color + '"' + data + '>' + orientation + '</td>';
        html += '<td style="' + bold + 'background-color:' + color + '"' + data + '>';
        html += wdeEscapeHTML(wdeParseFeatPos(feature[1], zeroOne)) + '</td>';
        html += '</tr>\n';
    }
    return html + '</table>';
}

window.wdeLibListHTML = wdeLibListHTML;
function wdeLibListHTML(library, chosen) {
    // The list of the Feature Library tab, chosen is the number of the bold line. The clicks go to wdeLibListClickEvent()
    let html = '<table border="0"><tr>';
    html += '<th style="text-align: left">Tag' + '&nbsp;'.repeat(21) + '</th>';
    html += '<th style="text-align: left">Size' + '&nbsp;'.repeat(14) + '</th>';
    html += '<th style="text-align: left">Type' + '&nbsp;'.repeat(14) + '</th></tr>\n';
    for (let k = 0; k < library.length; k++) {
        const feature = library[k];
        const color = wdeFinFeatureColor(library, k)[0];
        const typeColor = wdeFinFeatColSeg(feature)[1];
        let bold = "";
        if (k == chosen) {
            bold = "font-weight:bold;";
        }
        const data = ' data-library="' + k + '"';
        html += '<tr>\n';
        html += '<td style="' + bold + 'background-color:' + color + '"' + data + '>' + wdeEscapeHTML(feature[2]) + '</td>';
        html += '<td style="' + bold + 'background-color:' + color + '"' + data + '>' + wdeCleanSeq(feature[10]).length + ' bp</td>';
        html += '<td style="' + bold + 'background-color:' + typeColor + '"' + data + '>' + wdeEscapeHTML(feature[0]) + '</td>';
        html += '</tr>\n';
    }
    return html + '</table>';
}

window.wdeParseFeatPos = wdeParseFeatPos;
function wdeParseFeatPos(loc, zeroOne) {
    // The location as the user counts, with index 0 every number is one less than in wdeFeatures[]
    if (zeroOne == 1) {
        return loc;
    }
    return wdeLocNumbers(loc, function(number) {
        return Number(number) - 1;
    });
}

window.wdeTabFillFields = wdeTabFillFields;
function wdeTabFillFields(tab) {
    // Shows the chosen feature in the fields that both tabs have
    const feature = tab.feature;
    const getName = function(row) { return row[0]; };
    const types = wdeFeatColor.map(getName);
    wdeFillSelect(wdeTabField(tab, "TYPE"), types, types.indexOf(feature[0]));
    if (feature[0] == "regulatory") {
        const regTypes = wdeFeatRegColor.map(getName);
        const classFound = /\/regulatory_class="([^"]+)"/.exec(feature[8]);
        let regType = "promoter";
        if (classFound) {
            regType = classFound[1];
        }
        wdeFillSelect(wdeTabField(tab, "REG_TYPE"), regTypes, regTypes.indexOf(regType));
    } else {
        wdeFillSelect(wdeTabField(tab, "REG_TYPE"), ["Only available with regulatory features"], -1);
    }
    wdeTabField(tab, "TAG").value = feature[2];
    wdeTabField(tab, "LOC").value = feature[1];
    const typeColors = wdeFinFeatColSeg(feature);
    wdeTabField(tab, "FCOL").value = wdeFieldColor(feature[4], typeColors[1]);
    wdeTabField(tab, "RCOL").value = wdeFieldColor(feature[5], typeColors[2]);
    wdeFillSelect(wdeTabField(tab, "SHAPE"), ["Default", "Box", "Arrow"], wdeFeatShapes.indexOf(feature[6]));
    wdeTabField(tab, "NOTE").value = wdeNoteText(feature[7]);
    wdeTabField(tab, "QUALIF").value = feature[8];
}

// The shape of a feature for the lines Default, Box and Arrow of the field
const wdeFeatShapes = ["D", "box", "arrow"];

window.wdeTabField = wdeTabField;
function wdeTabField(tab, name) {
    // The field of one tab, for the name TAG it is WDE_FEAT_TAG or WDE_LIB_TAG
    return document.getElementById(tab.fields + name);
}

window.wdeFillSelect = wdeFillSelect;
function wdeFillSelect(select, texts, chosen) {
    // New lines for a select field, their values are their numbers. chosen is the selected one, -1 leaves it open
    select.length = 0;
    for (let k = 0; k < texts.length; k++) {
        const option = document.createElement('option');
        option.value = k;
        option.text = texts[k];
        if (k == chosen) {
            option.setAttribute('selected', true);
        }
        select.add(option);
    }
}

window.wdeFieldColor = wdeFieldColor;
function wdeFieldColor(color, typeColor) {
    // Like in the list: the color of the type if the feature has no own one or a wrong one
    if (!wdeIsHexColor(color)) {
        return typeColor;
    }
    if (color.length == 3) {
        // The field only takes six digits, 0c0 is 00cc00
        color = color.replace(/./g, "$&$&");
    }
    return "#" + color;
}

window.wdeNoteText = wdeNoteText;
function wdeNoteText(note) {
    // Only the text out of /note="text"
    const found = /\/note="([\s\S]*)"\s*$/.exec(note);
    if (found) {
        return found[1];
    }
    return note;
}

// ----- Feature library -----

window.wdeAnnotateSequence = wdeAnnotateSequence;
function wdeAnnotateSequence() {
    // Looks for the features of the library on both strands of the sequence and adds one for every place it finds
    wdeKeepState();
    const seq = wdeGetSeq();
    const add = function(feature, location) {
        if (wdeFile.circular) {
            location = wdeLocIntoRing(location, seq.length);
        }
        wdeAnnoAddFeature(feature, location);
    };
    for (const feature of wdeFeatureLib) {
        const bases = wdeCleanSeq(feature[10]);
        const location = wdeLibLocation(feature);
        // Forward
        for (const start of wdeFindTestInSeq(seq, bases, wdeFile.circular)) {
            add(feature, wdeLibShiftByFirst(location, start)[0]);
        }
        // Reverse
        for (const start of wdeFindTestInSeq(seq, wdeReverseComplement(bases), wdeFile.circular)) {
            add(feature, wdeFeatRevCompLoc(location, bases.length + 1, start));
        }
    }
    wdeFeatures.sort(wdeFeatListSort);
    wdeFeatFocUpdate(-1);
    wdeUpdateColors();
    browseTabFunctionality('WDE_features');
}

window.wdeAnnoAddFeature = wdeAnnoAddFeature;
function wdeAnnoAddFeature(feat, locString) {
    // Adds a copy of a library feature with this location, but only if it is not there yet
    const myFeat = feat.slice(0);
    myFeat[1] = locString;
    myFeat[10] = "";
    const newPos = wdeFeatures.length;
    // Keep it unique
    for (let k = 0; k < newPos; k++) {
        if ((wdeFeatures[k][2] == myFeat[2]) && 
            (wdeFeatures[k][0] == myFeat[0]) && 
            (wdeFeatures[k][1] == myFeat[1]) && 
            (wdeFeatures[k][7] == myFeat[7]) && 
            (wdeFeatures[k][8] == myFeat[8])) {
            return;
        }
    }
    wdeFeatures[newPos] = myFeat;
}

window.wdeFindTestInSeq = wdeFindTestInSeq;
function wdeFindTestInSeq(seq, test, circular){
    // Returns for every place of test in seq the number of bases in front of it
    const found = [];
    if ((test.length == 0) || (test.length > seq.length)) {
        return found;
    }
    let bigSeq = seq.toLowerCase();
    const smallSeq = test.toLowerCase();
    if (circular) {
        // Behind the last base of a ring comes the first one again
        bigSeq += bigSeq.substring(0, smallSeq.length - 1);
    }
    let index = bigSeq.indexOf(smallSeq);
    while (index > -1) {
        found.push(index);
        index = bigSeq.indexOf(smallSeq, index + 1);
    }
    return found;
}

window.wdeDeleteLib = wdeDeleteLib;
function wdeDeleteLib() {
    // Also deletes the library kept in the browser, only a saved file can bring it back
    wdeFeatureLib = [];
    wdeStoreFeatureLibData();
    wdeLibFocUpdate(-1);
}

window.wdeSelAddLib = wdeSelAddLib;
function wdeSelAddLib() {
    // Copies the chosen feature with its bases into the library and chooses it there
    const pos = wdeLibExtractFeature(wdeFeatTab.feature, wdeGetSeq(), wdeFile.circular);
    if (pos == -1) {
        return;
    }
    // Choose the new one, saving it sorts the library
    wdeLibTab.feature = wdeFeatureLib[pos];
    wdeLibTab.number = pos;
    wdeSetFLibSave();
    browseTabFunctionality('WDE_feature_lib');
}

window.wdeAllAddLib = wdeAllAddLib;
function wdeAllAddLib() {
    // Copies all features with their bases into the library
    const seq = wdeGetSeq();
    for (let k = 0; k < wdeFeatures.length; k++) {
        wdeLibExtractFeature(wdeFeatures[k], seq, wdeFile.circular);
    }
    wdeTabSort(wdeLibTab, wdeFeatureLib, wdeLibListSort);
    wdeStoreFeatureLibData();
    wdeLibFocRepaint();
    browseTabFunctionality('WDE_feature_lib');
}

window.wdeLibLocation = wdeLibLocation;
function wdeLibLocation(feature) {
    // Without a location a feature of the library is its whole sequence
    const length = wdeCleanSeq(feature[10]).length;
    if ((feature[1].trim() == "") && (length > 0)) {
        return "1.." + length;
    }
    return feature[1];
}

window.wdeLocOverStart = wdeLocOverStart;
function wdeLocOverStart(loc, seqLength) {
    // For a feature over the start of a ring the bases are counted on behind the end: 51..70 for join(51..60,1..10)
    // in a ring of 60 bases. All other locations stay as they are
    const location = wdeLocParse(loc);
    if (!location) {
        return loc;
    }
    const isRev = location.parts[0].isRev;
    if (isRev) {
        // The bases of the other strand are in their order from behind
        location.parts.reverse();
    }
    const bases = [];
    const parts = [];
    let isOver = false;
    for (const part of location.parts) {
        if ((part.other != "") || (part.isRev != isRev)) {
            return loc;
        }
        bases.push(part.first, part.last);
        const previous = parts[parts.length - 1];
        const isFirstBehind = !isOver && previous && (part.first < previous.last);
        if (isFirstBehind) {
            isOver = true;
        }
        if (isOver) {
            part.first += seqLength;
            part.last += seqLength;
        }
        if (isFirstBehind && (part.first == previous.last + 1)) {
            // Only the start of the ring had cut this part in two
            previous.dots = "..";
            previous.after = part.after;
            previous.last = part.last;
        } else {
            parts.push(part);
        }
    }
    // The way over the start has to be the shorter one
    const length = parts[parts.length - 1].last - parts[0].first;
    if (!isOver || (length >= Math.max(...bases) - Math.min(...bases))) {
        return loc;
    }
    if (isRev) {
        parts.reverse();
    }
    return wdeLocWrite({ operator: location.operator, parts: parts });
}

window.wdeLocIntoRing = wdeLocIntoRing;
function wdeLocIntoRing(loc, seqLength) {
    // The opposite of wdeLocOverStart(): 51..70 is join(51..60,1..10) in a ring of 60 bases
    const location = wdeLocParse(loc);
    if (!location) {
        return loc;
    }
    const parts = [];
    for (const part of location.parts) {
        if ((part.other != "") || (part.last <= seqLength)) {
            parts.push(part);
        } else if (part.first > seqLength) {
            parts.push({ ...part, first: part.first - seqLength, last: part.last - seqLength });
        } else {
            // The start of the ring cuts this part in two
            const front = { ...part, after: "", last: seqLength };
            if (front.first == seqLength) {
                front.dots = "";
            }
            const behind = { ...part, before: "", first: 1, last: part.last - seqLength };
            if (behind.last == 1) {
                behind.before = part.after;
                behind.dots = "";
            }
            if (part.isRev) {
                parts.push(behind, front);
            } else {
                parts.push(front, behind);
            }
        }
    }
    return wdeLocWrite({ operator: location.operator, parts: parts });
}

window.wdeLibExtractFeature = wdeLibExtractFeature;
function wdeLibExtractFeature(feat, seq, circular) {
    // Copies a feature with its bases into the library. There its bases count from 1, and a reverse feature is turned
    // to forward. Returns its number, or -1 if it was not added: a source, less than 6 bases or already in the
    // library
    let place = feat[1];
    let source = seq;
    if (circular) {
        place = wdeLocOverStart(feat[1], seq.length);
        if (place != feat[1]) {
            // The feature goes over the start, so its last bases are in a second round
            source = seq + seq;
        }
    }
    const loc = wdeLibShiftByFirst(place, "First");
    let seqExtr = source.substring(loc[1], loc[2]);
    const pos = wdeFeatureLib.length;
    if(/^complement\(/.test(loc[0])) {
        loc[0] = wdeFeatRevCompLoc(loc[0], (seqExtr.length + 1), 0);
        seqExtr = wdeReverseComplement(seqExtr);
    } 
    if((feat[0] == "source") || (seqExtr.length < 6)) {
        return -1;
    }
    // Keep it unique
    seqExtr = wdeSplitString60(seqExtr);    
    for (let k = 0; k < wdeFeatureLib.length; k++) {
        if ((wdeFeatureLib[k][2] == feat[2]) && 
            (wdeFeatureLib[k][0] == feat[0]) && 
            (wdeFeatureLib[k][1] == loc[0]) && 
            (wdeFeatureLib[k][10] == seqExtr) && 
            (wdeFeatureLib[k][7] == feat[7]) && 
            (wdeFeatureLib[k][8] == feat[8])) {
            return -1;
        }
    }
    wdeFeatureLib[pos] = [feat[0], loc[0], feat[2], feat[3], 
                          feat[4], feat[5], feat[6], feat[7], 
                          feat[8], 1, seqExtr];
    return pos;
}

window.wdeLibShiftByFirst = wdeLibShiftByFirst;
function wdeLibShiftByFirst(loc, offset){
    // Moves a location by offset bases, with "First" as offset its lowest base is 1 afterwards.
    // Returns [new location, number of bases it moved back, highest base of the old location]
    let bases = [0];
    const numbers = wdeFECleanPos(loc).match(/\d+/g);
    if (numbers) {
        bases = numbers.map(Number);
    }
    let back = 0;
    if (offset == "First") {
        back = Math.min(...bases) - 1;
    } else {
        back = -offset;
    }
    const moved = wdeLocNumbers(loc, function(number) {
        return Number(number) - back;
    });
    return [moved, back, Math.max(...bases)];
}

// ----- Tabs Features and Feature Library: check boxes, fields and buttons -----

window.wdeSelFeatures = wdeSelFeatures;
function wdeSelFeatures(checkBox, enzId) {
    // The check box in the list, shows or hides the feature with the number enzId
    wdeKeepState();
    if (checkBox.checked) {
        wdeFeatures[enzId][9] = 1;
        
    } else {
        wdeFeatures[enzId][9] = 0;
    }
    wdeFeatFocRepaint();
    wdeUpdateColors();
}

// The fields and buttons, tab is wdeFeatTab or wdeLibTab. A change is only in tab.feature, the copy in the fields,
// "Save Changes" puts it into the list. D means the default

window.wdeSelFFeatMTag = wdeSelFFeatMTag;
function wdeSelFFeatMTag(tab) {
    // A name from the user (U) is saved in the note of the file
    tab.feature[2] = wdeTabField(tab, "TAG").value;
    tab.feature[3] = "U";
}

window.wdeSetFFeatTagDef = wdeSetFFeatTagDef;
function wdeSetFFeatTagDef(tab) {
    // The name is not saved any more. It stays until the file is opened again, then it comes from a qualifier
    tab.feature[3] = "D";
}

window.wdeSelFFeatType = wdeSelFFeatType;
function wdeSelFFeatType(tab) {
    // The default colors and the field for the regulatory type depend on the type
    tab.feature[0] = wdeFeatColor[wdeTabField(tab, "TYPE").value][0];
    tab.repaint();
}

window.wdeSelFFeatRegType = wdeSelFFeatRegType;
function wdeSelFFeatRegType(tab) {
    // The regulatory type is a qualifier in the file, so it is changed there
    const regType = wdeFeatRegColor[wdeTabField(tab, "REG_TYPE").value][0];
    const qualifier = '/regulatory_class="' + regType + '"';
    if (/\/regulatory_class="[^"]+"/.test(tab.feature[8])) {
        tab.feature[8] = tab.feature[8].replace(/\/regulatory_class="[^"]+"/g, qualifier);
    } else {
        tab.feature[8] = qualifier + "\n" + tab.feature[8];
    }
    tab.repaint();
}

window.wdeSelFFeatLoc = wdeSelFFeatLoc;
function wdeSelFFeatLoc(tab) {
    // The field counts from 1 like the file, only the list follows the index of the main tab
    tab.feature[1] = wdeTabField(tab, "LOC").value;
    wdeUpdateSetRev();
}

window.wdeSetFFeatSetRev = wdeSetFFeatSetRev;
function wdeSetFFeatSetRev() {
    // Puts the feature on the other strand
    const loc = wdeFeatTab.feature[1];
    if (loc.length < 1) {
        return;
    }
    // Only the complement() around the whole location, single parts can have an own one
    const compFound = /^\s*complement\((.*)\)\s*$/.exec(loc);
    if (compFound) {
        wdeFeatTab.feature[1] = wdeLocTidy(compFound[1]);
    } else {
        wdeFeatTab.feature[1] = wdeLocTidy("complement(" + loc + ")");
    }
    wdeTabField(wdeFeatTab, "LOC").value = wdeFeatTab.feature[1];
    wdeUpdateSetRev();
}

window.wdeUpdateSetRev = wdeUpdateSetRev;
function wdeUpdateSetRev() {
    // The text of this button tells what it would do with the location
    const button = document.getElementById("WDE_FEAT_REVCOMP");
    if (/^\s*complement\(/.test(wdeFeatTab.feature[1])) {
        button.value = "Set Forward";
    } else {
        button.value = "Set Reverse";
    }
}

window.wdeSetFFeatForVar = wdeSetFFeatForVar;
function wdeSetFFeatForVar(tab) {
    // The forward color chosen by the user, it is kept without the #
    tab.feature[4] = wdeTabField(tab, "FCOL").value.replace(/#+/g, "");
    tab.repaint();
}

window.wdeSetFFeatForDef = wdeSetFFeatForDef;
function wdeSetFFeatForDef(tab) {
    // The forward color of the type again
    tab.feature[4] = "D";
    tab.repaint();
}

window.wdeSetFFeatRevVar = wdeSetFFeatRevVar;
function wdeSetFFeatRevVar(tab) {
    // The same for the reverse color
    tab.feature[5] = wdeTabField(tab, "RCOL").value.replace(/#+/g, "");
    tab.repaint();
}

window.wdeSetFFeatRevDef = wdeSetFFeatRevDef;
function wdeSetFFeatRevDef(tab) {
    // The reverse color of the type again
    tab.feature[5] = "D";
    tab.repaint();
}

window.wdeSelFFeatRegShape = wdeSelFFeatRegShape;
function wdeSelFFeatRegShape(tab) {
    // The shape on the map
    tab.feature[6] = wdeFeatShapes[wdeTabField(tab, "SHAPE").value];
}

window.wdeSelFFeatNote = wdeSelFFeatNote;
function wdeSelFFeatNote(tab) {
    // The note is kept as it stands in the file, wdeNoteText() takes the text out again
    tab.feature[7] = '/note="' + wdeTabField(tab, "NOTE").value + '"';
}

window.wdeSelFFeatQualif = wdeSelFFeatQualif;
function wdeSelFFeatQualif(tab) {
    // All other qualifiers, written as in the file
    tab.feature[8] = wdeTabField(tab, "QUALIF").value;
}

window.wdeSelFLibSeq = wdeSelFLibSeq;
function wdeSelFLibSeq() {
    // Only the library has a sequence
    wdeLibTab.feature[10] = wdeSplitString60(wdeCleanSeq(wdeTabField(wdeLibTab, "SEQ").value));
}

window.wdeSplitString60 = wdeSplitString60;
function wdeSplitString60(str) {
    // Cuts a text into lines of 60 characters
    let retStr = "";
    for (let i = 0 ; i < str.length ; i++) {
        if ((i % 60 == 0) && (i != 0)) {
            retStr += "\n";
        }
        retStr += str.charAt(i);
    }
    return retStr;
}

window.wdeSetFFeatNew = wdeSetFFeatNew;
function wdeSetFFeatNew(loc) {
    // Empties the fields for a new feature with this location
    wdeFeatTab.feature = wdeEmptyFeature(loc);
    wdeFeatTab.number = -1;
    wdeFeatFocRepaint();
}

window.wdeNewFeaturesFromSel = wdeNewFeaturesFromSel;
function wdeNewFeaturesFromSel() {
    // Fills the location of a new feature with the selected bases. Firefox can select several parts with the Ctrl key,
    // they are joined
    const parts = [];
    const sel = window.frames['WDE_RTF'].getSelection();
    for (let i = 0; i < sel.rangeCount; i++) {
        const part = wdeRangeBases(sel.getRangeAt(i));
        if (part[0] != part[1]) {
            parts.push((part[0] + 1) + ".." + part[1]);
        }
    }
    let loc = parts.join(",");
    if (parts.length > 1) {
        loc = "join(" + loc + ")";
    }
    wdeSetFFeatNew(loc);
    browseTabFunctionality('WDE_features');
}

window.wdeSetFFeatSave = wdeSetFFeatSave;
function wdeSetFFeatSave() {
    // The button Save Changes of the tab Features
    if (wdeFeatTab.feature[1].trim() == "") {
        alert("The feature has no location!\n\nNothing was saved.");
        return;
    }
    wdeKeepState();
    wdeTabSave(wdeFeatTab, wdeFeatures, wdeFeatListSort);
    wdeFeatFocRepaint();
    wdeUpdateColors();
}

window.wdeSetFLibSave = wdeSetFLibSave;
function wdeSetFLibSave() {
    // The button Save Changes of the tab Feature Library
    if (wdeCleanSeq(wdeLibTab.feature[10]) == "") {
        alert("The feature has no sequence!\n\nNothing was saved.");
        return;
    }
    wdeTabSave(wdeLibTab, wdeFeatureLib, wdeLibListSort);
    wdeStoreFeatureLibData();
    wdeLibFocRepaint();
}

window.wdeTabSave = wdeTabSave;
function wdeTabSave(tab, list, sort) {
    // Puts a copy of the feature in the fields into the list, a new one gets the next number
    if (tab.number == -1) {
        tab.number = list.length;
    }
    list[tab.number] = tab.feature.slice(0);
    wdeTabSort(tab, list, sort);
}

window.wdeTabSort = wdeTabSort;
function wdeTabSort(tab, list, sort) {
    // Sorts the list. The chosen feature stays chosen, it gets its new number
    const chosen = list[tab.number];
    list.sort(sort);
    if (tab.number != -1) {
        tab.number = list.indexOf(chosen);
    }
}

window.wdeFeatListSort = wdeFeatListSort;
function wdeFeatListSort(a, b) {
    // For sort(): the order of the features in the list and in saved files, by their first base
    const [firstA, lastA] = wdeLocRange(a[1]);
    const [firstB, lastB] = wdeLocRange(b[1]);
    if (firstA != firstB) {
        return firstA - firstB;
    }
    // The longer one comes first
    if (lastA != lastB) {
        return lastB - lastA;
    }
    // Now the features have exactly the same size. The higher number comes first, so a gene stands in front of its CDS
    const typeA = wdeFeatTypeToInt(a[0]);
    const typeB = wdeFeatTypeToInt(b[0]);
    return typeB - typeA;
}

window.wdeLibListSort = wdeLibListSort;
function wdeLibListSort(a, b) {
    // For sort(): the library by name, then the short sequences first, then by type
    if(a[2].toLowerCase() == b[2].toLowerCase()) {
        if(a[10].length == b[10].length) {
            return a[0].localeCompare(b[0]);
        }
        return a[10].length - b[10].length;
    }
    if(a[2].toLowerCase() < b[2].toLowerCase()) {
        return -1;
    }
    if(a[2].toLowerCase() > b[2].toLowerCase()) {
        return 1;
    }
    return 0;
}

window.wdeSetFFeatDel = wdeSetFFeatDel;
function wdeSetFFeatDel() {
    // Deletes the chosen feature
    if ((wdeFeatTab.number > -1) && (wdeFeatTab.number < wdeFeatures.length)) {
        wdeKeepState();
        wdeFeatures.splice(wdeFeatTab.number, 1);
    }
    wdeFeatFocUpdate(-1);
    wdeUpdateColors();
}

window.wdeSetFLibDel = wdeSetFLibDel;
function wdeSetFLibDel() {
    // Deletes the chosen feature of the library, Ctrl+Z does not bring it back
    if ((wdeLibTab.number > -1) && (wdeLibTab.number < wdeFeatureLib.length)) {
        wdeFeatureLib.splice(wdeLibTab.number, 1);
    }
    wdeLibFocUpdate(-1);
    wdeStoreFeatureLibData();
}

// ----- Search restriction sites -----

window.wdeFindUserSeq = wdeFindUserSeq;
function wdeFindUserSeq() {
    // Searches the own sequence of the user. wdeUser has the same columns as an enzyme, so digest, map and marks
    // treat it like one more enzyme
    wdeUser[1] = document.getElementById('WDE_USER_SEQ').value;
    wdeUser[0] = document.getElementById('WDE_USER_NAME').value;
    if (wdeCleanSeq(wdeUser[1]).length < 3) {
        alert("At least 3 bp are required!");
        return;
    }
    const found = wdeFindSites(wdeGetSeq().toLowerCase(), wdeUser[1], wdeFile.circular);
    wdeUser[3] = found.count;
    wdeUser[4] = found.positions;
    wdeUser[6] = found.cuts;
    document.getElementById("WDE_USER_COUNT").innerHTML = "Hits: " + wdeUser[3];
    wdeView.showSites = 0;
    wdeRepaint();
}

window.wdeFindRE = wdeFindRE;
function wdeFindRE() {
    // Searches the sites of all enzymes and shows their number in the table.
    // All sequence has to be lowercase to save the conversion later
    const seqPure = wdeGetSeq().toLowerCase();
    wdeFindREOnSeq(seqPure);
    wdeDrawEnzymes();
    wdeView.showSites = 0;
    wdeRepaint();
}

window.wdeFindREOnSeq = wdeFindREOnSeq;
function wdeFindREOnSeq(seqPure) {
    // seqPure has to be lowercase. Every enzyme gets the sequence without the sites it can not cut because of
    // methylation, the letters are those of wdeEnzy[][5]
    const seqs = { N: seqPure, A: seqPure, C: seqPure, D: seqPure };
    if (wdeDig.damDcm) {
        // Dam methylates the a of gatc, Dcm the second c of ccagg and cctgg. This happens on both strands, and an x
        // stands for both: the t of gatc has the other a as partner
        seqs.A = wdeMaskMethyl(seqPure, /gatc/g, "gxxc", wdeFile.circular);
        seqs.C = wdeMaskMethyl(seqPure, /ccagg/g, "cxaxg", wdeFile.circular);
        seqs.C = wdeMaskMethyl(seqs.C, /cctgg/g, "cxtxg", wdeFile.circular);
        seqs.D = wdeMaskMethyl(seqs.C, /gatc/g, "gxxc", wdeFile.circular);
    }
    for (const enzyme of wdeEnzy) {
        const found = wdeFindSites(seqs[enzyme[5]], enzyme[1], wdeFile.circular);
        enzyme[3] = found.count;
        enzyme[4] = found.positions;
        enzyme[6] = found.cuts;
    }
}

window.wdeFindSites = wdeFindSites;
function wdeFindSites(seq, site, circular) {
    // Finds a site like G^AATTC or GAGGAG(10/8) on both strands of seq, which has to be lowercase.
    // Returns the number of sites, their positions and cuts as in the columns 3, 4 and 6 of wdeEnzy
    const letters = wdeCleanSeq(site).toLowerCase();
    const reversed = wdeReverseComplement(letters);
    const strands = [[letters, wdeDigCutPosFor(site)]];
    if (reversed != letters) {
        // Not a palindrome, so it is another site on the reverse strand
        strands.push([reversed, wdeDigCutPosRev(site)]);
    }
    let text = seq;
    if (circular && (seq.length > letters.length)) {
        // A ring has sites over its start too
        text += seq.substring(0, letters.length - 1);
    }
    const hits = [];
    for (const [strand, cutDiff] of strands) {
        for (const found of text.matchAll(wdeSitePattern(strand))) {
            hits.push([found.index, cutDiff]);
        }
    }
    // Both strands together in the order of the sequence
    hits.sort(function(a, b) {
        return a[0] - b[0];
    });
    let positions = "";
    let cuts = "";
    for (const [place, cutDiff] of hits) {
        positions += ";" + (place + 1) + "," + letters.length;
        cuts += wdeGetCutPos(place, cutDiff);
    }
    return { count: hits.length, positions: positions, cuts: cuts };
}

// The letters of a sequence that fit a letter of a site: all bases they stand for have to be allowed there.
// Methylated bases are masked with x and never fit
const wdeSiteLetters = {
    a: "a", c: "c", g: "g", t: "t",
    r: "agr", y: "cty", m: "acm", k: "gtk", s: "cgs", w: "atw",
    b: "cgtyksb", d: "agtrkwd", h: "actymwh", v: "acgrmsv",
    n: "acgtrymkswbdhvn"
};

window.wdeSitePattern = wdeSitePattern;
function wdeSitePattern(letters) {
    // A regular expression for a site, gr gives (?=[g][agr]). With ?= it also finds sites that overlap
    let pattern = "";
    for (const letter of letters) {
        pattern += "[" + wdeSiteLetters[letter] + "]";
    }
    return new RegExp("(?=" + pattern + ")", "g");
}

window.wdeMaskMethyl = wdeMaskMethyl;
function wdeMaskMethyl(seq, regEx, mask, circular) {
    // Masks methylated bases, so that no enzyme fits there
    seq = seq.replace(regEx, mask);
    if (circular) {
        // Also over the start: turn the ring by half, so that the start is in the middle, and back
        const half = Math.floor(seq.length / 2);
        const back = seq.length - half;
        let turned = seq.substring(half) + seq.substring(0, half);
        turned = turned.replace(regEx, mask);
        seq = turned.substring(back) + turned.substring(0, back);
    }
    return seq;
}

window.wdeSelREOutsidesSel = wdeSelREOutsidesSel;
function wdeSelREOutsidesSel() {
    // Selects the enzymes with sites in the sequence, but without a complete site in the selection
    const sel = wdeGetSelBases();
    if (!sel) {
        return;
    }
    wdeFindREOnSeq(wdeGetSeq().toLowerCase());
    let found = 0;
    for (let k = 0; k < wdeEnzy.length; k++) {
        if ((wdeEnzy[k][3] > 0) && !wdeHasSiteInSel(wdeEnzy[k][4], sel)) {
            wdeEnzy[k][2] = 1;
            found++;
        } else {
            wdeEnzy[k][2] = 0;
        }
    }
    wdeDrawEnzymes();
    wdeView.showSites = 0;
    if (found == 0) {
        wdeRepaint();
        browseTabFunctionality('WDE_restriction_sites');
        alert("No restriction enzymes found!\n\nNo enzyme has sites only outside of the selection.");
        return;
    }
    wdeHighlight();
}

window.wdeHasSiteInSel = wdeHasSiteInSel;
function wdeHasSiteInSel(positions, sel) {
    // Is one of the sites completely selected? positions is wdeEnzy[][4], sel as in wdeGetSelBases()
    const seqLength = wdeGetSeq().length;
    const listArr = positions.split(";");
    for (let i = 1; i < listArr.length; i++) {
        const posAr = listArr[i].split(",");
        let outside = 0;
        for (let p = 0; p < parseInt(posAr[1]); p++) {
            // Over the start of a ring it goes on with base 1
            const curr = (parseInt(posAr[0]) - 1 + p) % seqLength;
            if ((curr < sel[0]) || (curr >= sel[1])) {
                outside++;
            }
        }
        if (outside == 0) {
            return true;
        }
    }
    return false;
}


window.wdeDigCutPosFor = wdeDigCutPosFor;
function wdeDigCutPosFor(enz) {
    // Where an enzyme cuts if its site is found as it is written: the number of bases from the start of the site to
    // the cut, with a ; in front of each. G^AATTC gives ;1, GAGGAG(10/8) gives ;16 and (9/12)ACNNNNNCTCC(10/7) gives
    // ;-9;21. The brackets have the cuts of both strands, the first number is the one of the upper strand, which
    // counts here
    const pureEnz = wdeCleanSeq(enz);
    const reg = enz.split("/");
    let retVal = "";
    const regEx = /[a-zA-Z]/;
    let pos;
    // Get the bracket positions
    for (let k = 0; k < reg.length; k++) {
        const line = reg[k].split("(");
        if (line.length == 2) {
            pos = parseInt(line[1]);
            if (line[0].match(regEx)) {
                pos = pureEnz.length + pos;
            } else {
                pos = pos * -1;
            }
            retVal += ";" + pos;
        }
    }
    // Get the ^ positions
    pos = 0;
    for (let k = 0; k < enz.length; k++) {
        if (enz.charAt(k) == "^") {
            retVal += ";" + pos;
            k = enz.length;
        }
        if  (enz.charAt(k).match(regEx)) {
            pos++;
        }
    }
    return retVal;
}

window.wdeDigCutPosRev = wdeDigCutPosRev;
function wdeDigCutPosRev(enz) {
    // The same if the site is found on the other strand. Then it is read from its end, and the second number belongs
    // to the strand that is the upper one now: GAGGAG(10/8) gives ;-8 and (9/12)ACNNNNNCTCC(10/7) gives ;23;-7
    const pureEnz = wdeCleanSeq(enz);
    const reg = enz.split("/");
    let retVal = "";
    const regEx = /[a-zA-Z]/;
    let pos;
    // Get the bracket positions
    for (let k = 0; k < reg.length; k++) {
        const line = reg[k].split(")");
        if (line.length == 2) {
            pos = parseInt(line[0]);
            if (line[1].match(regEx)) {
                pos = pureEnz.length + pos;
            } else {
                pos = pos * -1;
            }
            retVal += ";" + pos;
        }
    }
    // Get the ^ positions
    pos = 0;
    for (let k = enz.length - 1; k >= 0 ; k--) {
        if (enz.charAt(k) == "^") {
            retVal += ";" + pos;
            k = 0;
        }
        if  (enz.charAt(k).match(regEx)) {
            pos++;
        }
    }
    return retVal;
}

window.wdeGetCutPos = wdeGetCutPos;
function wdeGetCutPos(pos,cutDiff) {
    // The cuts of a site with pos bases in front of it: behind 10 bases ;1 becomes ;11
    const list = cutDiff.split(";");
    let retVal = "";
    for (let k = 1; k < list.length; k++) {
        const i = pos + parseInt(list[k]);
        retVal += ";" + i;
    }
    return retVal;
}

// ----- Choose enzymes -----

window.wdeEnzyFoundCheck = wdeEnzyFoundCheck;
function wdeEnzyFoundCheck() {
    // Searches the enzymes if that has not been done since the last edit
    if (wdeEnzy[0][3] == "-") {
        wdeFindRE();
    }
}

window.wdeSelFoundCheck = wdeSelFoundCheck;
function wdeSelFoundCheck() {
    // Every edit forgets the found sites, so search again if something is selected.
    // Returns how much is selected, the own sequence of the user counts like an enzyme
    let sel = 0;
    for (let k = 0; k < wdeEnzy.length; k++) {
        if (wdeEnzy[k][2]) {
            sel++;
        }
    }
    if (sel > 0) {
        wdeEnzyFoundCheck();
    }
    if (wdeUser[2]) {
        sel++;
        if (wdeUser[3] == "-") {
            wdeFindUserSeq();
        }
    }
    return sel;
}

window.wdeSelEnzymes = wdeSelEnzymes;
function wdeSelEnzymes(checkBox, enzId) {
    // The check box in the table, chooses the enzyme with the number enzId or not
    if (checkBox.checked) {
        wdeEnzy[enzId][2] = 1;
        
    } else {
        wdeEnzy[enzId][2] = 0;
    }
    wdeDrawEnzymes();
}

window.wdeSelREdeselect = wdeSelREdeselect;
function wdeSelREdeselect() {
    // Deselects all enzymes, only the own sequence of the user keeps its check box
    for (let k = 0; k < wdeEnzy.length; k++) {
        wdeEnzy[k][2] = 0;
    }
    wdeDrawEnzymes();
}

window.wdeSelREselMLE = wdeSelREselMLE;
function wdeSelREselMLE(sel) {
    // The buttons More (M), Exact (E) and Less (L), they use the number in the field beside them
    const rsNr = document.getElementById('RESTRICTION_NR').value;
    wdeSelREsel(sel, rsNr);
}

window.wdeSelREsel = wdeSelREsel;
function wdeSelREsel(sel, rsNr) {
    // Also selects the enzymes with more (M), exactly (E) or less (L) than rsNr sites, the others stay as they are
    wdeEnzyFoundCheck();
    for (let k = 0; k < wdeEnzy.length; k++) {
        if (((sel == "L") && (wdeEnzy[k][3] < rsNr)) ||
            ((sel == "E") && (wdeEnzy[k][3] == rsNr)) ||
            ((sel == "M") && (wdeEnzy[k][3] > rsNr))){
            wdeEnzy[k][2] = 1;          
        }
    }
    wdeDrawEnzymes();
}

window.wdeSelREListDS = wdeSelREListDS;
function wdeSelREListDS(sel) {
    // Selects (S) or deselects (D) the enzymes in the text field, like KpnI, BamHI. No name has less than 4 letters
    const rawList = document.getElementById('RESTRICTION_LIST').value;
    const regEx = / /g;
    const list = rawList.replace(regEx, "");
    const listArr = list.split(",");
    for (let k = 0; k < wdeEnzy.length; k++) {
        for (let i = 0; i < listArr.length; i++) {
            if ((listArr[i].length > 3) && (wdeEnzy[k][0] == listArr[i])){
                if (sel == "S"){
                    wdeEnzy[k][2] = 1;          
                } else {
                    wdeEnzy[k][2] = 0;  
                }
            }
        }
    }
    wdeDrawEnzymes();
}

window.wdeDrawEnzymes = wdeDrawEnzymes;
function wdeDrawEnzymes() {
    // Draws the table of all enzymes, the selected ones are red. It has three columns that are read from top to
    // bottom, so the enzymes i, i + row and i + 2 * row stand side by side
    const enzyDoc = document.getElementById("WDE_enzymes_spacer");
    let content = '<table border="0">';
    const row = Math.ceil(wdeEnzy.length / 3);
    content += "<tr>";
    content += "<th>Sel</th>";
    content += "<th>&nbsp;&nbsp;Hits</th>";
    content += "<th>Name</th>";
    content += "<th>Sequence</th>";
    content += "<th>&nbsp;&nbsp;&nbsp;</th>";
    content += "<th>Sel</th>";
    content += "<th>&nbsp;&nbsp;Hits</th>";
    content += "<th>Name</th>";
    content += "<th>Sequence</th>";
    content += "<th>&nbsp;&nbsp;&nbsp;</th>";
    content += "<th>Sel</th>";
    content += "<th>&nbsp;&nbsp;Hits</th>";
    content += "<th>Name</th>";
    content += "<th>Sequence</th>";
    content += "</tr>\n";
    
//  alert(wdeEnzy[1][0] + " - " + wdeEnzy[1][4]);
    
    for (let i = 0; i < row; i++) {
        content += "<tr>";
        let bgRed1 = "";
        let bgRed2 = "";
        let bgRed3 = "";
        let chBx1 = "";
        let chBx2 = "";
        let chBx3 = "";
        if (wdeEnzy[i][2] != 0) {
            bgRed1 = ' bgcolor="red"';
            chBx1 = ' checked=""';
        } 
        if (wdeEnzy[i + row][2] != 0) {
            bgRed2 = ' bgcolor="red"';
            chBx2 = ' checked=""';
        } 
        content += "<td" + bgRed1 + ">" + '<input type="checkbox" id="WDE_' + i;
        content += '" data-enzyme="' + i + '"' + chBx1 + '></td>';
        content += '<td style="text-align:right"' + bgRed1 + ">" + wdeEnzy[i][3] + " &nbsp;</td>";
        content += "<td" + bgRed1 + ">" + wdeEnzy[i][0] + "</td>";
        content += "<td" + bgRed1 + ">&nbsp;" + wdeEnzy[i][1] + "</td>";
        content += "<td>&nbsp;&nbsp;&nbsp;</td>";
        
        content += "<td" + bgRed2 + ">" + '<input type="checkbox" id="WDE_' + (i + row);
        content += '" data-enzyme="' + (i + row) + '"' + chBx2 + '></td>';
        content += '<td style="text-align:right"' + bgRed2 + ">" + wdeEnzy[i + row][3] + " &nbsp;</td>";
        content += "<td" + bgRed2 + ">" + wdeEnzy[i + row][0] + "</td>";
        content += "<td" + bgRed2 + ">&nbsp;" + wdeEnzy[i + row][1] + "</td>";
        content += "<td>&nbsp;&nbsp;&nbsp;</td>";

        if ((i + 2 * row) < wdeEnzy.length) {
            if (wdeEnzy[i + 2 * row][2] != 0) {
                bgRed3 = ' bgcolor="red"';
                chBx3 = ' checked=""';
            } 
            content += "<td" + bgRed3 + ">" + '<input type="checkbox" id="WDE_' + (i + 2 * row);
            content += '" data-enzyme="' + (i + 2 * row) + '"' + chBx3 + '></td>';
            content += '<td style="text-align:right"' + bgRed3 + ">" + wdeEnzy[i + 2 * row][3] + " &nbsp;</td>";
            content += "<td" + bgRed3 + ">" + wdeEnzy[i + 2 * row][0] + "</td>";
            content += "<td" + bgRed3 + ">&nbsp;" + wdeEnzy[i + 2 * row][1] + "</td>";
            content += "</tr>\n";
        } else {
            content += "<td></td><td></td><td></td><td></td>";
            content += "</tr>\n";
        }
    }
    content += "</table>";
    enzyDoc.innerHTML = content;
}

window.wdePrintEnzy = wdePrintEnzy;
function wdePrintEnzy() {
    // The browser always prints a whole page, so the table gets a window of its own for this moment
    const enzyDoc = document.getElementById("WDE_enzymes_spacer");
    const printWindow = window.open('', '', 'left=0,top=0,width=800,height=600,toolbar=0,scrollbars=0,status=0');
    printWindow.document.write(enzyDoc.innerHTML);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
}

// ----- Digest: fragments, list and gel -----

window.wdeDigHasFragments = wdeDigHasFragments;
function wdeDigHasFragments() {
    // List and gel need fragments, otherwise the user gets a message
    wdeSelFoundCheck();
    const digArr = wdeDigCleanDigList(wdeFile.circular);
    if (!digArr) {
        // Nothing was selected, this message was already shown
        return false;
    }
    if (digArr.length == 0) {
        alert("No cuts found!\n\nThe selected restriction enzymes do not cut the circular sequence.");
        return false;
    }
    return true;
}

window.wdeDigList = wdeDigList;
function wdeDigList() {
    // The button Digest as List
    if (!wdeDigHasFragments()) {
        return;
    }
    document.getElementById("WDE_DIGEST").style.height = "500px";
    wdeDig.choice = "L";
    window.frames['WDE_DIGEST'].document.body.innerHTML = wdeDigTable(wdeDigCleanDigList(wdeFile.circular), wdeView.zeroOne);
    browseTabFunctionality('WDE_digest');
}

window.wdeDigTable = wdeDigTable;
function wdeDigTable(fragments, zeroOne) {
    // The fragments of wdeDigFragments() as HTML, zeroOne is the number of the first base
    let retVal = '<table border="0">';
    retVal += "<tr>";
    retVal += "<th>Fragment Length&nbsp;&nbsp;</th>";
    retVal += "<th>Enzyme 1&nbsp;&nbsp;</th>";
    retVal += "<th>Cut Site 1&nbsp;&nbsp;</th>";
    retVal += "<th>Enzyme 2&nbsp;&nbsp;</th>";
    retVal += "<th>Cut Site 2&nbsp;&nbsp;</th>";
    retVal += "<th>Band Weight&nbsp;&nbsp;</th>";
    retVal += "</tr>\n";
    for (const [length, endEnzyme, endPos, startEnzyme, startPos, weight] of fragments) {
        retVal += "<tr><td style='text-align:right'>" + length;
        retVal += "&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</td><td>&nbsp;&nbsp;&nbsp;";
        retVal += wdeEscapeHTML(startEnzyme) + "</td><td style='text-align:right'>" + (startPos - 1 + zeroOne) + "&nbsp;&nbsp;&nbsp;</td><td>&nbsp;&nbsp;&nbsp;";
        retVal += wdeEscapeHTML(endEnzyme) + "</td><td style='text-align:right'>" + (endPos - 1 + zeroOne);
        retVal += "&nbsp;&nbsp;&nbsp;</td><td style='text-align:right'>" + weight + " ng&nbsp;&nbsp;&nbsp;</td></tr>\n";
    }
    return retVal + "</table>";
}

window.wdeDigCleanDigList = wdeDigCleanDigList;
function wdeDigCleanDigList(circ) {
    // The fragments of all selected enzymes, see wdeDigFragments(), or null with a message if none is selected.
    // The own sequence of the user counts like an enzyme
    const selected = [];
    for (const site of [wdeUser].concat(wdeEnzy)) {
        if (site[2]) {
            selected.push(site);
        }
    }
    if (selected.length == 0) {
        alert("Find & Select Restriction Enzymes first!");
        return null;
    }
    const amount = document.getElementById('WDE_DIGEST_AMOUNT').value;
    return wdeDigFragments(wdeDigCuts(selected), wdeGetSeq().length, circ, amount);
}

window.wdeDigCuts = wdeDigCuts;
function wdeDigCuts(sites) {
    // All cuts of sites with the columns of wdeEnzy as [name with the number of hits, bases in front of the cut]
    const cuts = [];
    for (const site of sites) {
        // The text begins with a ; so the first part is empty
        const places = site[6].split(";");
        for (let i = 1; i < places.length; i++) {
            cuts.push([site[0] + "(" + site[3] + ")", parseInt(places[i])]);
        }
    }
    return cuts;
}

window.wdeDigFragments = wdeDigFragments;
function wdeDigFragments(cuts, seqLength, circular, amount) {
    // The fragments of a digest with amount ng DNA, the longest first. A ring without a cut has none
    // [][0] = length
    // [][1] = enzyme at the end
    // [][2] = cut at the end, the number of bases in front of it
    // [][3] = enzyme at the start
    // [][4] = cut at the start
    // [][5] = weight in ng
    const fragments = [];
    for (const [name, cut] of cuts) {
        let place = cut;
        if (circular) {
            // Cuts beside the start of a ring can be on the other side of it
            while (place < 1) {
                place += seqLength;
            }
            while (place > seqLength) {
                place -= seqLength;
            }
        } else if ((place < 1) || (place >= seqLength)) {
            // The enzyme would cut beside the ends of a linear sequence
            continue;
        }
        fragments.push([0, name, place]);
    }
    fragments.sort(wdeDigSortPos);
    // Every fragment goes from the cut in front of it to its own one
    let lastEnzyme = "Start";
    let lastPos = 0;
    if (!circular) {
        fragments.push([0, "End", seqLength]);
    } else if (fragments.length > 0) {
        // The first one begins at the last cut, that is in front of the start of the ring
        lastEnzyme = fragments[fragments.length - 1][1];
        lastPos = fragments[fragments.length - 1][2] - seqLength;
    }
    const baseWeight = amount / seqLength;
    for (const fragment of fragments) {
        fragment[0] = fragment[2] - lastPos;
        fragment[3] = lastEnzyme;
        fragment[4] = lastPos;
        fragment[5] = (fragment[0] * baseWeight).toFixed(2);
        lastEnzyme = fragment[1];
        lastPos = fragment[2];
    }
    if (!circular) {
        // The list shows base 1 as start
        fragments[0][4] = 1;
    } else if (fragments.length > 0) {
        // Counted from the start of the ring again
        fragments[0][4] += seqLength;
    }
    return fragments.sort(wdeDigSortFrag);
}

window.wdeDigSortPos = wdeDigSortPos;
function wdeDigSortPos(a, b) {
    // For sort(): the cuts in the order of the sequence
    if (a[2] != b[2]) {
        return a[2] - b[2];
    } else {
        return a[1].localeCompare(b[1]);
    }
}

window.wdeDigSortFrag = wdeDigSortFrag;
function wdeDigSortFrag(a, b) {
    // For sort(): the longest fragment first
    if (a[0] != b[0]) {
        return b[0] - a[0];
    } else {
        return a[1].localeCompare(b[1]);
    }
}

window.wdeDigAsGelPic = wdeDigAsGelPic;
function wdeDigAsGelPic() {
    // The button Digest as Gel Picture
    if (!wdeDigHasFragments()) {
        return;
    }
    document.getElementById("WDE_DIGEST").style.height = "500px";
    wdeDig.choice = "G";
    const retVal = wdeDigCreateSVG();
    wdeDigShowSVG(retVal, 750, 450);
}

window.wdeDigCreateSVG = wdeDigCreateSVG;
function wdeDigCreateSVG() {
    // The gel with the selected enzymes and the marker from the page
    const marker = wdeDigMarker(document.getElementById('WDE_DIGEST_MARKER').value);
    return wdeDigGelSVG(wdeDigCleanDigList(wdeFile.circular), marker, wdeDig.bandsBlack);
}

window.wdeDigMarker = wdeDigMarker;
function wdeDigMarker(text) {
    // The marker of the text field, bp and ng like 1000,100;500,50, with the columns of wdeDigFragments()
    const bands = [];
    for (const band of text.split(";")) {
        const [length, weight] = band.split(",");
        bands.push([length, "", "", "", "", weight]);
    }
    return bands.sort(wdeDigSortFrag);
}

window.wdeDigGelSVG = wdeDigGelSVG;
function wdeDigGelSVG(fragments, marker, bandsBlack) {
    // The picture of the gel as SVG. The more DNA a band has the darker it is, or all are black
    const markerBands = wdeDigCleanBands(marker);
    const digestBands = wdeDigCleanBands(fragments);
    let maxBandWeight = 0;
    for (const band of markerBands.concat(digestBands)) {
        if (band[1] > maxBandWeight) {
            maxBandWeight = band[1];
        }
    }
    let retVal = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='-800 -100 2080 1200'>";
    retVal += "<text x='12' y='-50' font-family='Arial' font-size='40' fill='black'>Digest</text>";
    retVal += "<text x='212' y='-50' font-family='Arial' font-size='40' fill='black'>Marker</text>";
    retVal += "<rect x='0' y='-15' width='150' height='30' style='fill:white;stroke:black;stroke-width:5' />";
    retVal += "<rect x='200' y='-15' width='150' height='30' style='fill:white;stroke:black;stroke-width:5' />";
    // Every lane is its x position and its bands
    for (const [xPos, bands] of [[210, markerBands], [10, digestBands]]) {
        for (const [yPos, weight] of bands) {
            let color = 0;
            if (!bandsBlack) {
                color = Math.floor(255 - 255 * weight / maxBandWeight);
            }
            retVal += wdeDigSVGBand(xPos, yPos, color);
        }
    }
    return retVal + "</svg>";
}

window.wdeDigCleanBands = wdeDigCleanBands;
function wdeDigCleanBands(arr) {
    // The bands of one lane as [y, weight] for fragments with the longest first. Fragments of the same length are one
    // band. Those below 100 bases are left out, they have run out of the gel
    const retArr = [];
    let lastBandPos = -1;
    let weight = 0;
    let count = 0;
    for (let i = 0; i < arr.length; i++) {
        const frag = parseInt(arr[i][0]);
        if (frag > 99) {
            if (frag == lastBandPos) {
                weight += parseInt(arr[i][5]);
                count--;
            } else {
                weight = parseInt(arr[i][5]);
            }
            // The shorter a fragment is the farther it runs, and what counts is the factor: with a tenth of the length
            // it runs 450 farther. 10000 bases are at 100, 1000 at 550 and 100 at 1000
            let pos = Math.floor( -450 * ( Math.log(frag) / Math.LN10) + 1900);
            if (pos < 50) {
                pos = 50;
            }
            retArr[count] = [pos,weight];
            lastBandPos = frag;
            count++;
        }
    }
    return retArr;
}

window.wdeDigSVGBand = wdeDigSVGBand;
function wdeDigSVGBand(xPos,yPos,color) {
    // One band, color is its gray from 0 (black) to 255 (white)
    let retVal = "<line x1='" + xPos + "' y1='" + yPos;
    retVal += "' x2='" + (xPos + 130) + "' y2='" + yPos;
    retVal += "' style='stroke:rgb(" + color + "," + color + "," + color + ");stroke-width:8' />";
    return retVal; 
}

window.wdeDigShowSVG = wdeDigShowSVG;
function wdeDigShowSVG(svg, x, y) {
    // Shows a picture with the width x and the height y on the tab Digest
    let retVal = svg;
    // The SVG becomes an address inside of src="...", % has to be the first
    retVal = retVal.replace(/%/g, "%25");
    retVal = retVal.replace(/&/g, "%26");
    retVal = retVal.replace(/"/g, "%22");
    const regEx1 = /</g;
    retVal = retVal.replace(regEx1, "%3C");
    const regEx2 = />/g;
    retVal = retVal.replace(regEx2, "%3E");
    const regEx3 = /#/g;
    retVal = retVal.replace(regEx3, "%23");
    retVal = '<img src="data:image/svg+xml,' + retVal;
    retVal += '" alt="Digest-SVG" width="' + x + '" height="' + y +'">';
    window.frames['WDE_DIGEST'].document.body.innerHTML = retVal;
    browseTabFunctionality('WDE_digest');
}

window.wdeSaveGel = wdeSaveGel;
function wdeSaveGel() {
    // Saves what the tab Digest shows: the list as HTML, the gel or the map as SVG
    if (wdeDig.choice == "L") {
        let content = window.frames['WDE_DIGEST'].document.body.innerHTML;
        content = "<html>\n<body>\n" + content + "\n</body>\n</html>\n";
        const fileName = document.getElementById('SEQUENCE_ID').value + "_digest.html";
        wdeSaveFile(fileName, content, "html");
    }
    if ((wdeDig.choice == "G") && wdeDigHasFragments()) {
        const content = wdeDigCreateSVG();
        const fileName = document.getElementById('SEQUENCE_ID').value + "_gel.svg";
        wdeSaveFile(fileName, content, "svg");
    }
    if ((wdeDig.choice == "U") || (wdeDig.choice == "M")) {
        const content = wdeMapSVG(wdeDig.choice);
        const fileName = document.getElementById('SEQUENCE_ID').value + "_map.svg";
        wdeSaveFile(fileName, content[0], "svg");
    } 
}

window.wdePrintGel = wdePrintGel;
function wdePrintGel() {
    // Prints what the tab Digest shows, see wdePrintEnzy()
    const printWindow = window.open('', '', 'left=0,top=0,width=800,height=600,toolbar=0,scrollbars=0,status=0');
    printWindow.document.write(window.frames['WDE_DIGEST'].document.body.innerHTML);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
}

// ----- Map -----

window.wdeDigMapDis = wdeDigMapDis;
function wdeDigMapDis(unique) {
    // The buttons Map and Map + Unique ("U")
    if (unique == "U") {
        wdeDig.choice = "U";
    } else {
        wdeDig.choice = "M";
    }
    const retVal = wdeMapSVG(unique);
    wdeDigShowSVG(retVal[0], 750, retVal[1]);
    if (retVal[1] > 500) {
         document.getElementById("WDE_DIGEST").style.height = (retVal[1] + 100) + "px";
    }
}

window.wdeMapSVG = wdeMapSVG;
function wdeMapSVG(unique) {
    // The map as [SVG, height on the page]. With "U" all enzymes with one site are selected first
    if (unique == "U") {
        wdeSelREsel('E', 1);
    }
    const seqId = document.getElementById('SEQUENCE_ID').value;
    const seqLength = wdeGetSeq().length;
    let fragments = [];
    if (wdeSelFoundCheck() > 0) {
        fragments = wdeDigCleanDigList(wdeFile.circular);
    }
    let features = [];
    if (wdeDig.showFeatures) {
        features = wdeMapFeatures(wdeFeatures, seqLength, wdeFile.circular);
    }
    if (wdeFile.circular) {
        return wdeMapRing(seqId, seqLength, fragments, features, wdeView.zeroOne);
    } else {
        return wdeMapLine(seqId, seqLength, fragments, features, wdeView.zeroOne);
    }
}

// The next functions draw the map. They get everything as parameters. In the SVG a letter is about 25 wide,
// text at y needs the space from y - 40 to y + 20

window.wdeMapFeatures = wdeMapFeatures;
function wdeMapFeatures(features, seqLength, circular) {
    // The features that are shown on the map. size is the number of bases of all parts together
    const shown = [];
    for (let k = 0; k < features.length; k++) {
        let counted = features[k][1];
        if (circular) {
            // join(390..400,1..10) over the start of a ring of 400 bases is 390..410 here
            counted = wdeLocOverStart(features[k][1], seqLength);
        }
        const location = wdeFECleanPos(counted);
        if ((features[k][9] == 0) || (location == "")) {
            continue;
        }
        const parts = location.split(",");
        const bases = [];
        let size = 0;
        for (const part of parts) {
            const places = part.split(".");
            const start = parseInt(places[0]);
            bases.push(start);
            // An end of 1 is the place between the last and the first base of a ring
            if ((places.length == 2) && (parseInt(places[1]) > 1)) {
                const end = parseInt(places[1]);
                bases.push(end);
                size += end - start - 1;
            }
        }
        let first = 999999999;
        let last = 0;
        for (const base of bases) {
            if (base < first) {
                first = base;
            }
            if (base > last) {
                last = base;
            }
        }
        if ((first <= 1) && (last >= seqLength)) {
            // It would only cover the whole map
            continue;
        }
        // The last base for the name, 10 and not 410
        let lastInRing = last;
        if (counted != features[k][1]) {
            lastInRing -= seqLength;
        }
        let shape = features[k][6];
        if (shape == "D") {
            // Without an own shape the feature has the one of its type
            shape = wdeFinFeatColSeg(features[k])[3];
        }
        shown.push({
            name: features[k][2],
            parts: parts,
            size: size,
            first: first,
            last: last,
            lastInRing: lastInRing,
            color: wdeFinFeatureColor(features, k)[0],
            isBox: (shape == "box"),
            isReverse: /complement\(.+\)/.test(features[k][1])
        });
    }
    return shown;
}

window.wdeMapName = wdeMapName;
function wdeMapName(feature, zeroOne) {
    // The name on the map with the first and the last base, like tet(86..1276)
    return feature.name + "(" + (feature.first - 1 + zeroOne) + ".." + (feature.lastInRing - 1 + zeroOne) + ")";
}

window.wdeMapPart = wdeMapPart;
function wdeMapPart(part) {
    // Where a part of a cleaned location like 20.40 or 20 is drawn, as [start, end, middle] in bases
    const places = part.split(".");
    const first = parseInt(places[0]);
    let start = 0;
    if (first > 0) {
        start = first - 1;
    }
    let end = 0;
    let middle = start;
    if (places.length == 1) {
        end = first;
    } else if (places.length == 2) {
        const last = parseInt(places[1]);
        if (last > 1) {
            end = last - 1;
            middle = (first + last) / 2;
        } else if (last == 1) {
            // Between the last and the first base of a ring
            end = first;
        }
    }
    return [start, end, middle];
}

window.wdeMapText = wdeMapText;
function wdeMapText(x, y, color, anchor, content) {
    // A text of the SVG. anchor tells which part of it is at x: begin, middle or end
    let retVal = "<text x='" + x + "' y='" + y;
    retVal += "' font-family='Courier' font-size='40' fill='" + color + "' text-anchor='" + anchor + "'>";
    return retVal + wdeEscapeHTML(content) + "</text>";
}

window.wdeMapWrap = wdeMapWrap;
function wdeMapWrap(name, letters) {
    // A name with more letters is cut into lines, at spaces and in front of its bases like (1..20)
    if (name.length <= letters) {
        return [name];
    }
    const lines = [""];
    const add = function(text, gap) {
        const last = lines.length - 1;
        if (lines[last] == "") {
            lines[last] = text;
        } else if (lines[last].length + gap.length + text.length <= letters) {
            lines[last] += gap + text;
        } else {
            lines.push(text);
        }
    };
    let bases = "";
    const basesFound = /\(\d+\.\.\d+\)$/.exec(name);
    if (basesFound) {
        bases = basesFound[0];
        name = name.substring(0, basesFound.index);
    }
    for (let word of name.split(" ")) {
        while (word.length > letters) {
            add(word.substring(0, letters), " ");
            word = word.substring(letters);
        }
        if (word != "") {
            add(word, " ");
        }
    }
    if (bases != "") {
        add(bases, "");
    }
    return lines;
}

window.wdeMapPolyline = wdeMapPolyline;
function wdeMapPolyline(points, color, fill) {
    // points are pairs of x and y
    return "<polyline points='" + points.join(" ") + "' style='stroke:" + color + ";stroke-width:5;fill:" + fill + "' />";
}

window.wdeMapFrame = wdeMapFrame;
function wdeMapFrame(content, top, bottom) {
    // The complete SVG with 100 free above and below, and its height on the page
    const start = Math.floor((top - 100) / 10) * 10;
    const height = Math.ceil((bottom - top + 200) / 10) * 10;
    const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='-1000 " + start + " 2000 " + height + "'>" + content + "</svg>";
    return [svg, Math.ceil(height * 750 / 2000)];
}

window.wdeMapRing = wdeMapRing;
function wdeMapRing(seqId, seqLength, fragments, features, zeroOne) {
    // The map of a circular sequence. The names of cuts and features stand around the ring
    let retVal = "<circle cx='0' cy='0' r='450' stroke='black' stroke-width='6' fill='white' />";
    // The name in the middle has space for 30 letters and 5 lines
    const title = wdeMapWrap(seqId, 30);
    if (title.length > 5) {
        title.length = 5;
        title[4] = title[4].substring(0, 27) + "...";
    }
    const halfTitle = 25 * (title.length - 1);
    for (let k = 0; k < title.length; k++) {
        retVal += wdeMapText(0, 50 * k - 70 - halfTitle, "black", "middle", title[k]);
    }
    retVal += wdeMapText(0, 70 + halfTitle, "black", "middle", seqLength + " bp");
    const marks = [];
    for (const fragment of fragments) {
        marks.push({ place: fragment[2], name: (fragment[2] - 1 + zeroOne) + " " + fragment[1], color: "#000000" });
    }
    // The long features first, so that the short ones are in front of them
    const sorted = features.slice(0).sort(function(a, b) {
        return b.size - a.size;
    });
    for (const feature of sorted) {
        for (const part of feature.parts) {
            const [start, end, middle] = wdeMapPart(part);
            let from = start / seqLength;
            let to = end / seqLength;
            if (to - from < 0.01) {
                // Too short to be seen
                from = middle / seqLength;
                to = from + 0.01;
            }
            retVal += wdeMapRingShape(feature, from, to);
        }
        let place = Math.floor((feature.first + feature.last) / 2);
        if (place > seqLength) {
            // Behind the start of the ring
            place -= seqLength;
        }
        const angle = 2 * Math.PI * place / seqLength;
        retVal += wdeMapPolyline([wdeMapPoint(430, angle), wdeMapPoint(455, angle)], feature.color, "none");
        marks.push({ place: place, name: wdeMapName(feature, zeroOne), color: feature.color });
    }
    const [names, top, bottom] = wdeMapRingNames(marks, seqLength);
    return wdeMapFrame(retVal + names, top, bottom);
}

window.wdeMapPoint = wdeMapPoint;
function wdeMapPoint(radius, angle) {
    // [x, y] on a circle around the middle, angle 0 is at the top
    return [Math.round(radius * Math.sin(angle)), Math.round(-radius * Math.cos(angle))];
}

window.wdeMapRingShape = wdeMapRingShape;
function wdeMapRingShape(feature, from, to) {
    // A part of a feature on the ring, from and to are between 0 and 1. The ring of the feature is 20 wide,
    // the head of an arrow 60
    const start = 2 * Math.PI * from;
    const end = 2 * Math.PI * to;
    let isLong = 0;
    if (to - from > 0.5) {
        isLong = 1;
    }
    function point(radius, angle) {
        return wdeMapPoint(radius, angle).join(" ");
    }
    // A = rx ry x-axis-rotation large-arc-flag sweep-flag x y
    const outside = " A 430 430 0 " + isLong + " 1 ";
    const inside = " A 410 410 0 " + isLong + " 0 ";
    let path = "";
    if (feature.isBox) {
        path = "M " + point(430, start) + outside + point(430, end);
        path += " L " + point(410, end) + inside + point(410, start);
    } else if (feature.isReverse) {
        const head = start + 0.06;
        path = "M " + point(420, start) + " L " + point(450, head) + " L " + point(430, head) + outside + point(430, end);
        path += " L " + point(410, end) + inside + point(410, head) + " L " + point(390, head);
    } else {
        const head = end - 0.06;
        path = "M " + point(430, start) + outside + point(430, head) + " L " + point(450, head) + " L " + point(420, end);
        path += " L " + point(390, head) + " L " + point(410, head) + inside + point(410, start);
    }
    return "<path d='" + path + " Z' style='fill:" + feature.color + ";stroke:" + feature.color + ";stroke-width:5;' />";
}

window.wdeMapRingNames = wdeMapRingNames;
function wdeMapRingNames(marks, seqLength) {
    // The names around the ring with a line to their place, as [SVG, top, bottom].
    // A mark has a place, a name and a color
    for (const mark of marks) {
        // A cut directly at the start of the ring belongs to the last quarter
        mark.quarter = Math.min(3, Math.floor(4 * mark.place / seqLength));
    }
    marks.sort(wdeMapSortMarks);
    // In every quarter the names begin at the middle and go up (-1) or down (1), every line needs 50.
    // A name without space is moved on in this direction. So the names keep the order of their places, and no line to
    // the ring crosses another one
    const lastY = [60, -10, -10, 60];
    const directions = [-1, 1, 1, -1];
    let top = -500;
    let bottom = 500;
    let retVal = "";
    for (const mark of marks) {
        const direction = directions[mark.quarter];
        const angle = 2 * Math.PI * mark.place / seqLength;
        const [x, ringY] = wdeMapPoint(500, angle);
        // The map ends at 1000, a letter is 24 wide. y is the middle of all lines of the name
        const lines = wdeMapWrap(mark.name, Math.floor((970 - Math.abs(x)) / 24));
        const half = 25 * (lines.length - 1);
        let y = ringY;
        if (y * direction < lastY[mark.quarter] * direction + 50 + half) {
            y = lastY[mark.quarter] + (50 + half) * direction;
        }
        lastY[mark.quarter] = y + half * direction;
        if ((mark.quarter == 0) || (mark.quarter == 3)) {
            top = Math.min(top, y - half);
        } else {
            bottom = Math.max(bottom, y + half);
        }
        // The first two quarters are on the right side
        let side = -1;
        let anchor = "end";
        if (mark.quarter < 2) {
            side = 1;
            anchor = "begin";
        }
        retVal += wdeMapPolyline([wdeMapPoint(450, angle), wdeMapPoint(475, angle), [x, y], [x + 20 * side, y]], mark.color, "none");
        for (let k = 0; k < lines.length; k++) {
            retVal += wdeMapText(x + 30 * side, y - half + 50 * k + 10, mark.color, anchor, lines[k]);
        }
    }
    return [retVal, top, bottom];
}

window.wdeMapSortMarks = wdeMapSortMarks;
function wdeMapSortMarks(a, b) {
    // By quarter, then from the middle of the side to the top or to the bottom
    if (a.quarter != b.quarter) {
        return a.quarter - b.quarter;
    }
    if (a.place != b.place) {
        if ((a.quarter == 0) || (a.quarter == 2)) {
            return b.place - a.place;
        } else {
            return a.place - b.place;
        }
    }
    if (a.name != b.name) {
        return a.name.localeCompare(b.name);
    }
    if (a.quarter == 0) {
        return a.color.localeCompare(b.color);
    } else {
        return b.color.localeCompare(a.color);
    }
}

window.wdeMapLine = wdeMapLine;
function wdeMapLine(seqId, seqLength, fragments, features, zeroOne) {
    // The map of a linear sequence. The names of the cuts are above the line, the features below
    function place(base) {
        // The line goes from -750 to 500
        return Math.round(1250 * base / seqLength - 750);
    }
    let retVal = "<line x1='-750' y1='200' x2='500' y2='200' style='stroke:rgb(0,0,0);stroke-width:8' />";
    const title = seqId + " (" + zeroOne + ".." + (seqLength - 1 + zeroOne) + ")";
    const halfTitle = 25 * title.length / 2;
    retVal += wdeMapText(wdeMapInside(-125 - halfTitle, title) + halfTitle, 270, "black", "middle", title);
    let top = 200;
    let bottom = 300;
    const cutRows = [-1500];
    for (const fragment of fragments.slice(0).sort(wdeDigSortPos)) {
        const x = place(fragment[2]);
        const name = (fragment[2] - 1 + zeroOne) + " " + fragment[1];
        const nameX = wdeMapInside(x - 10, name);
        // The names get a gap of 40 % of their length behind them
        const row = wdeMapFreeRow(cutRows, nameX, nameX + Math.round(1.4 * 25 * name.length));
        const y = 150 - 50 * row;
        top = Math.min(top, y);
        retVal += "<line x1='" + x + "' y1='200' x2='" + x + "' y2='165' style='stroke:rgb(0,0,0);stroke-width:5' />";
        retVal += wdeMapText(nameX, y, "black", "begin", name);
    }
    const featureRows = [-1500];
    for (const feature of features) {
        const name = wdeMapName(feature, zeroOne);
        // The name is centered below
        const halfText = 25 * name.length / 2;
        const nameX = wdeMapInside(place((feature.first + feature.last) / 2) - halfText, name) + halfText;
        // The space for the feature and its name
        const halfName = Math.round(0.7 * 25 * name.length);
        const left = Math.min(place(feature.first), nameX - halfName);
        const right = Math.max(place(feature.last), nameX + halfName);
        const y = 330 + 130 * wdeMapFreeRow(featureRows, left, right);
        bottom = Math.max(bottom, y + 70);
        for (const part of feature.parts) {
            const [start, end, middle] = wdeMapPart(part);
            let from = place(start);
            let to = place(end);
            if (to - from < 12) {
                // Too short to be seen
                from = place(middle);
                to = from + 12;
            }
            retVal += wdeMapLineShape(feature, from, to, y);
        }
        retVal += wdeMapText(nameX, y + 70, "black", "middle", name);
    }
    return wdeMapFrame(retVal, top, bottom);
}

window.wdeMapInside = wdeMapInside;
function wdeMapInside(x, name) {
    // Where a name that should begin at x has to begin, so that the edges of the map at -1000 and 1000 do not cut it.
    // Of a name that is longer than the map the start is visible
    return Math.max(Math.min(x, 990 - 25 * name.length), -990);
}

window.wdeMapFreeRow = wdeMapFreeRow;
function wdeMapFreeRow(rows, from, to) {
    // Finds the first row with space at from and fills it up to to. rows has the end of the last entry of every row
    let row = 0;
    while ((row < rows.length) && !(rows[row] < from)) {
        row++;
    }
    rows[row] = to;
    return row;
}

window.wdeMapLineShape = wdeMapLineShape;
function wdeMapLineShape(feature, from, to, y) {
    // A part of a feature below the line, 15 high, the head of an arrow is 39 high
    if (feature.isBox) {
        const retVal = "<rect x='" + from + "' y='" + y + "' width='" + (to - from) + "' height='15' style='fill:";
        return retVal + feature.color + ";stroke:" + feature.color + ";stroke-width:5;' />";
    }
    let points = [];
    if (feature.isReverse) {
        const head = from + 12;
        points = [[from - 1, y + 7.5], [head, y - 12], [head, y], [to, y], [to, y + 15], [head, y + 15], [head, y + 27], [from - 1, y + 7.5]];
    } else {
        const head = to - 12;
        points = [[from, y], [head, y], [head, y - 12], [to + 1, y + 7.5], [head, y + 27], [head, y + 15], [from, y + 15], [from, y]];
    }
    return wdeMapPolyline(points, feature.color, feature.color);
}

// ----- Translate -----

window.wdeTransInSel = wdeTransInSel;
function wdeTransInSel() {
    // Translates the selected bases. Works from the main tab and from the translate tab
    wdeKeepSelection();
    const sel = wdeView.selected;
    if (!sel || (sel[0] == sel[1])) {
        alert("No sequence selected!\n\nSelect a part of the sequence on the main tab.");
        return;
    }
    wdeTrans.seq = wdeGetSeq().substring(sel[0], sel[1]);
    wdeTrans.circular = 0;
    wdeTrans.start = sel[0];
    wdeSelTransTable();
    browseTabFunctionality('WDE_translate');
}

window.wdeTransInAll = wdeTransInAll;
function wdeTransInAll() {
    // Translates the whole sequence, a ring also over its start
    wdeTrans.seq = wdeGetSeq();
    wdeTrans.circular = wdeFile.circular;
    wdeTrans.start = 0;
    wdeSelTransTable();
    browseTabFunctionality('WDE_translate');
}

window.wdeDrawGeneticCode = wdeDrawGeneticCode;
function wdeDrawGeneticCode() {
    // Fills the list of the genetic codes and draws the table of the first one
    const select = document.getElementById('WDE_TRANS_CODE');
    for (let k = 0; k < wdeTranslate.length; k++) {
        const option = document.createElement( 'option' );
        option.value = k;
        option.text = wdeTranslate[k][0];
        if (k == 0) {
           option.setAttribute('selected', true);
        }    
        select.add(option);
    }
    // Draw the Table
    wdeSelTransTable();
}

window.wdeSelTransCode = wdeSelTransCode;
function wdeSelTransCode() {
    // The user has chosen another genetic code
    wdeTrans.code = document.getElementById("WDE_TRANS_CODE").value;
    wdeSelTransTable();
}

window.wdeSelTransTable = wdeSelTransTable;
function wdeSelTransTable() {
    // Draws the table of the genetic code and the translation, also after a click on a button of the tab
    document.getElementById("WDE_translate_spacer").innerHTML = wdeTransCodeTable(wdeTrans.code, wdeTrans.letter);
    wdeTransDrawFrame();
}

window.wdeTransCodeTable = wdeTransCodeTable;
function wdeTransCodeTable(code, letter) {
    // The table of a genetic code as HTML, code is its number in wdeTranslate. With letter 1 the amino acids
    // have three letters. Orange are the differences to the standard code
    let content = '<table border="0" style="line-height: 1.0; font-size: 80%;">';
    content += "<tr>\n<td></td><td></td><td colspan='4' style='text-align: center'>2nd Letter</td><td></td><td></td>\n</tr>\n";
    content += "<tr>\n<td></td><td></td><td>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;U</td><td>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;C</td>";
    content += "<td>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;A</td><td>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;G</td><td></td><td></td>\n</tr>\n";
    for (let k = 0 ; k < 4 ; k++) {
        for (let j = 0 ; j < 4 ; j++) {
            content += "<tr>\n";
            if ((k == 0) && (j == 0)) {
                content += "<td rowspan='16'>1st\nLetter&nbsp;&nbsp;&nbsp;</td>";
            }
            if (((k == 0) || (k % 4)) && (j == 0)) {
                content += "<td rowspan='4'>&nbsp;" + wdeNumberToBase(k) + "&nbsp;&nbsp;&nbsp;</td>";
            }
            for (let i = 0 ; i < 4 ; i++) {
                // k is the first letter, i goes over the columns with the second one, j over the lines with the third
                const one = wdeNumberToBase(k);
                const two = wdeNumberToBase(i);
                const tre = wdeNumberToBase(j);
                let as = wdeTranslateTripToAs(one, two, tre, code);
                const isOrange = (as != wdeTranslateTripToAs(one, two, tre, 0));
                const start = wdeTranslateTripToStart(one, two, tre, code);
                if (start == "M") {
                    content += '<td>&nbsp;&nbsp;<span style="background-color:green">&nbsp;' + one + two + tre + "&nbsp;</span>";
                } else if (as == "*") {
                    content += '<td>&nbsp;&nbsp;<span style="background-color:red">&nbsp;' + one + two + tre + "&nbsp;</span>";
                } else {
                    content += "<td>&nbsp;&nbsp;&nbsp;" + one + two + tre + "&nbsp;";
                }
                if (letter == 1) {
                   as =  wdeProteinOneThree(as);
                }
                if ((as == "*") || (as == "*  ")) {
                    as = "Stop";
                }
                if (isOrange) {
                    content += '&nbsp;-&nbsp;<span style="background-color:orange">&nbsp;' + as + "&nbsp;</span>&nbsp;&nbsp;</td>";
                } else {
                    content += "&nbsp;-&nbsp;&nbsp;" + as + "&nbsp;&nbsp;&nbsp;</td>";
                }
                if (i == 3) {
                    content += "<td>&nbsp;&nbsp;&nbsp;" + wdeNumberToBase(j) + "&nbsp;</td>";
                }
            }    
            if ((k == 0) && (j == 0)) {
                content += "<td rowspan='16'>&nbsp;&nbsp;&nbsp;3rd\nLetter</td>";
            }
            content += "</tr>\n";
        }
    }

    return content + "</table>";
}

window.wdeTransDrawFrame = wdeTransDrawFrame;
function wdeTransDrawFrame() {
    // Shows the proteins of all frames or the list of the ORFs
    const seq = wdeTrans.seq;
    if (seq.length < 1) {
        window.frames['WDE_TRANS'].document.body.innerHTML = "";
        return;
    }
    // Number of the first translated base
    let firstNr = wdeTrans.orfStart;
    if (wdeTrans.orfStart == 2) {
        firstNr = wdeTrans.start + wdeView.zeroOne;
    }
    const frames = wdeTransFrames(seq, wdeTrans.circular, wdeTrans.code, wdeTrans.letter);
    let retVal = "";
    if (wdeTrans.orfView) {
        // The ORFs are named after the sequence, without spaces
        let seqName = document.getElementById('SEQUENCE_ID').value.trim().replace(/\s+/g, "_");
        if (seqName == "") {
            seqName = "ORF";
        }
        const minSize = document.getElementById('ORF_AS_NR').value;
        const orfs = wdeTransSortOrfs(wdeTransFindOrfs(frames, seq.length, wdeTrans.circular), wdeTrans.orfSortSize);
        retVal = wdeTransOrfText(orfs, seqName, minSize, firstNr);
    } else {
        retVal = wdeTransFrameText(seq, frames, wdeTrans.circular, wdeTrans.frameNr, wdeTrans.revComp, firstNr);
    }
    window.frames['WDE_TRANS'].document.body.innerHTML = "<pre>" + retVal + "</pre>";
}

// The next functions translate and find the ORFs. They get everything as parameters

window.wdeTransFrames = wdeTransFrames;
function wdeTransFrames(seq, circular, code, letter) {
    // Translates the six frames, 0 to 2 are forward and 3 to 5 reverse. Every frame has
    //   codons:      all codons in the order of the sequence, see wdeTransCodon()
    //   reading:     the same codons in reading direction
    //   startsInOrf: is the first codon inside of an ORF? It comes from another frame over the start of a ring
    //   endsInOrf:   is the last codon inside of an ORF?
    const frames = [];
    for (let k = 0; k < 6; k++) {
        frames.push({ codons: [], reading: [], startsInOrf: false, endsInOrf: false });
    }
    let text = seq;
    if (circular) {
        // The last codons of a ring go over its start
        text += seq.substring(0, 2);
    }
    for (let i = 0; i < text.length - 2; i++) {
        const triplet = text.substring(i, i + 3);
        frames[i % 3].codons.push(wdeTransCodon(triplet, i, code, letter));
        // On the other strand the same three bases are read from the last one
        frames[i % 3 + 3].codons.push(wdeTransCodon(wdeReverseComplement(triplet), (i + 2) % seq.length, code, letter));
    }
    for (let k = 0; k < 6; k++) {
        frames[k].reading = frames[k].codons.slice(0);
        if (k > 2) {
            frames[k].reading.reverse();
        }
    }
    wdeTransMarkOrfs(frames, seq.length, circular);
    return frames;
}

window.wdeTransCodon = wdeTransCodon;
function wdeTransCodon(triplet, place, code, letter) {
    // A codon has
    //   place:   its first base in reading direction, counted from 0
    //   protein: the amino acid, always 3 characters
    //   mark:    M = start, * = stop, n = inside of an ORF, - = all others
    let protein = "-";
    let mark = "-";
    if (/^[acgt]+$/i.test(triplet)) {
        const [one, two, tre] = triplet;
        protein = wdeTranslateTripToAs(one, two, tre, code);
        if (wdeTranslateTripToStart(one, two, tre, code) == "M") {
            mark = "M";
        } else if (protein == "*") {
            mark = "*";
        }
    }
    if (letter != 1) {
        protein += "  ";
    } else if (protein == "-") {
        protein = "---";
    } else {
        protein = wdeProteinOneThree(protein);
    }
    return { place: place, protein: protein, mark: mark };
}

window.wdeTransNextFrame = wdeTransNextFrame;
function wdeTransNextFrame(k, seqLength) {
    // The frame that goes on after frame k over the start of a ring. Behind the end the place p of a codon becomes
    // p - seqLength. The other strand is read down to the start, in front of it p becomes p + seqLength
    if (k < 3) {
        return (k + 3 - seqLength % 3) % 3;
    } else {
        return (k + seqLength) % 3 + 3;
    }
}

window.wdeTransMarkOrfs = wdeTransMarkOrfs;
function wdeTransMarkOrfs(frames, seqLength, circular) {
    // Marks the codons between a start and the next stop
    if (circular) {
        // An ORF without a stop at the end of its frame goes on in the next one. So find out first which frames begin
        // inside of an ORF
        for (let k = 0; k < 6; k++) {
            let inOrf = false;
            for (const codon of frames[k].reading) {
                if (codon.mark == "M") {
                    inOrf = true;
                } else if (codon.mark == "*") {
                    inOrf = false;
                }
            }
            frames[wdeTransNextFrame(k, seqLength)].startsInOrf = inOrf;
        }
    }
    for (const frame of frames) {
        let inOrf = frame.startsInOrf;
        for (const codon of frame.reading) {
            if (codon.mark == "M") {
                inOrf = true;
            } else if (codon.mark == "*") {
                inOrf = false;
            } else if (inOrf) {
                codon.mark = "n";
            }
        }
        frame.endsInOrf = inOrf;
    }
}

window.wdeTransFindOrfs = wdeTransFindOrfs;
function wdeTransFindOrfs(frames, seqLength, circular) {
    // All ORFs from the first start to the stop, an ORF without a stop is not listed. The stop belongs to
    // the protein, but it does not count for the length
    const orfs = [];
    for (let k = 0; k < 6; k++) {
        let orf = null;
        // The end of an ORF over the start of a ring is listed with its start
        let inTail = frames[k].startsInOrf;
        for (const codon of frames[k].reading) {
            if (inTail) {
                if (codon.mark == "*") {
                    inTail = false;
                }
            } else if ((codon.mark == "M") || (codon.mark == "n")) {
                if (!orf) {
                    orf = { place: codon.place, isReverse: (k > 2), length: 0, protein: "" };
                }
                orf.protein += codon.protein;
                orf.length++;
            } else if ((codon.mark == "*") && orf) {
                orf.protein += codon.protein;
                orfs.push(orf);
                orf = null;
            }
        }
        if (orf && circular) {
            // Go on in the next frame up to the stop
            for (const codon of frames[wdeTransNextFrame(k, seqLength)].reading) {
                orf.protein += codon.protein;
                if (codon.mark == "*") {
                    orfs.push(orf);
                    break;
                }
                orf.length++;
            }
        }
    }
    return orfs;
}

window.wdeTransSortOrfs = wdeTransSortOrfs;
function wdeTransSortOrfs(orfs, bySize) {
    // The longest first, or by place with all forward ones in front
    return orfs.sort(function(a, b) {
        if (bySize) {
            if (a.length != b.length) {
                return b.length - a.length;
            }
            return a.place - b.place;
        } else {
            if (a.isReverse != b.isReverse) {
                return a.isReverse - b.isReverse;
            }
            if (a.place != b.place) {
                return a.place - b.place;
            }
            return b.length - a.length;
        }
    });
}

window.wdeTransOrfText = wdeTransOrfText;
function wdeTransOrfText(orfs, seqName, minSize, firstNr) {
    // The proteins of the ORFs in FASTA format as HTML, named like pBR322_86_396_F:
    // name of the sequence, first base, length and direction
    let retVal = "";
    for (const orf of orfs) {
        if (minSize <= orf.length) {
            let direction = "F";
            if (orf.isReverse) {
                direction = "R";
            }
            const name = [seqName, orf.place + firstNr, orf.length, direction].join("_");
            retVal += ">" + wdeEscapeHTML(name) + "\n" + wdeSplitString60(orf.protein.replace(/ /g, "")) + "\n\n";
        }
    }
    return retVal;
}

window.wdeTransFrameText = wdeTransFrameText;
function wdeTransFrameText(seq, frames, circular, frameNr, revComp, firstNr) {
    // The sequence in lines of 60 bases with the proteins above and below as HTML. frameNr is 1, 3 or 6
    const complement = wdeReverseComplement(seq).split("").reverse().join("");
    const rows = [];
    for (let k = 0; k < 6; k++) {
        rows.push(frames[k].codons.concat(wdeTransArrow(k, frames[k].endsInOrf, seq.length, circular)));
    }
    // Space for the number of the last base
    let digits = 1;
    for (let i = firstNr + seq.length - 1; i > 1; i = i / 10) {
        digits++;
    }
    const ticks = " |         |         |         |         |         |         |";
    let retVal = "";
    for (let start = 0; start < seq.length; start += 60) {
        const number = String(start + firstNr).padStart(digits);
        const spacer = " ".repeat(number.length);
        // 60 bases are 20 codons, the last line has the arrow too
        const first = start / 3;
        let last = first + 20;
        if (start + 60 > seq.length) {
            last += 3;
        }
        function row(k) {
            // The frames 1 and 2 begin one and two bases later
            return spacer + " ".repeat(2 + k % 3) + wdeTransHmlPart(rows[k].slice(first, last)) + "\n";
        }
        if (frameNr != 1) {
            retVal += row(2) + row(1);
        }
        retVal += row(0);
        retVal += spacer + "  " + seq.substring(start, start + 60) + "\n";
        retVal += number + ticks.substring(0, seq.length - start + 2) + "\n";
        if (revComp) {
            retVal += spacer + "  " + complement.substring(start, start + 60) + "\n";
        }
        if (frameNr == 6) {
            retVal += row(5) + row(4) + row(3);
        }
        retVal += "\n\n";
    }
    return retVal;
}

window.wdeTransArrow = wdeTransArrow;
function wdeTransArrow(k, endsInOrf, seqLength, circular) {
    // Behind the end of a ring stands which frame goes on, like 1 -> 2, written as three more codons
    if (!circular || (seqLength < 2) || (seqLength % 3 == 0)) {
        return [];
    }
    let arrow = " ->";
    let mark = "-";
    if (k > 2) {
        arrow = " <-";
    } else if (endsInOrf) {
        mark = "n";
    }
    const own = k % 3;
    return [{ protein: "  " + (own + 1), mark: mark }, { protein: arrow, mark: "-" },
            { protein: "  " + (wdeTransNextFrame(own, seqLength) + 1), mark: "-" }];
}

window.wdeTransHmlPart = wdeTransHmlPart;
function wdeTransHmlPart(codons) {
    // The protein as HTML, colored by the marks
    const colors = { "M": "green", "n": "lime", "*": "red" };
    let retVal = "";
    let lastMark = "-";
    for (const codon of codons) {
        if (codon.mark != lastMark) {
            if (lastMark != "-") {
                retVal += "</span>";
            }
            if (codon.mark != "-") {
                retVal += '<span style="background-color:' + colors[codon.mark] + '">';
            }
            lastMark = codon.mark;
        }
        retVal += codon.protein;
    }
    if (lastMark != "-") {
        retVal += "</span>";
    }
    return retVal;
}

window.wdeSaveTrans = wdeSaveTrans;
function wdeSaveTrans() {
    // Saves what the tab shows: the ORFs as FASTA file, the frames as HTML with their colors
    let content = window.frames['WDE_TRANS'].document.body.innerHTML;
    if (wdeTrans.orfView) {
        // The plain text, the names can contain characters like < and &
        content = window.frames['WDE_TRANS'].document.body.textContent;
        const fileName = document.getElementById('SEQUENCE_ID').value + "_translation.fa";
        wdeSaveFile(fileName, content, "text");
    } else {
        content = "<html>\n<body>\n" + content + "\n</body>\n</html>\n";
        const fileName = document.getElementById('SEQUENCE_ID').value + "_translation.html";
        wdeSaveFile(fileName, content, "html");
    }
};

window.wdePrintTrans = wdePrintTrans;
function wdePrintTrans() {
    // Prints what the tab Translate shows, see wdePrintEnzy()
    const printWindow = window.open('', '', 'left=0,top=0,width=800,height=600,toolbar=0,scrollbars=0,status=0');
    printWindow.document.write(window.frames['WDE_TRANS'].document.body.innerHTML);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
}

// ----- Genetic code and single bases -----

window.wdeNumberToBase = wdeNumberToBase;
function wdeNumberToBase(seq){
    // The four bases in the order of the genetic codes in wdeTranslate
    let retSeq = "";
    switch (seq) {
        case 0: retSeq = "U";
            break;
        case 1: retSeq = "C";
            break;
        case 2: retSeq = "A";
            break;
        case 3: retSeq = "G";
            break;
    }
    return retSeq;
}

window.wdeBaseToNumber = wdeBaseToNumber;
function wdeBaseToNumber(seq){
    // The opposite of wdeNumberToBase(). T is not in the list, it gets 0 like U
    let retSeq = 0;
    switch (seq) {
        case "U": retSeq = 0;
            break;
        case "C": retSeq = 1;
            break;
        case "A": retSeq = 2;
            break;
        case "G": retSeq = 3;
            break;
        case "u": retSeq = 0;
            break;
        case "c": retSeq = 1;
            break;
        case "a": retSeq = 2;
            break;
        case "g": retSeq = 3;
            break;
    }
    return retSeq;
}

window.wdeTranslateTripToAs = wdeTranslateTripToAs;
function wdeTranslateTripToAs(one, two, tre, bas){
    // The amino acid for a codon, bas is the number of the genetic code. A genetic code is a text with one letter for
    // each of the 64 codons in the order UUU, UUC, UUA, UUG, UCU to GGG: the first base counts 16, the second 4, the
    // third 1
    const a = wdeBaseToNumber(one);
    const b = wdeBaseToNumber(two);
    const c = wdeBaseToNumber(tre);
    const pos = a * 16 + b *4 + c;
    return wdeTranslate[bas][1].charAt(pos);
}

window.wdeTranslateTripToStart = wdeTranslateTripToStart;
function wdeTranslateTripToStart(one, two, tre, bas){
    // The same for the start codons: M for a start, - for all others
    const a = wdeBaseToNumber(one);
    const b = wdeBaseToNumber(two);
    const c = wdeBaseToNumber(tre);
    const pos = a * 16 + b *4 + c;
    return wdeTranslate[bas][2].charAt(pos);
}

// Translates single letter code to three letter code
window.wdeProteinOneThree = wdeProteinOneThree;
function wdeProteinOneThree(seqIn){
    const seq = seqIn.toLowerCase();
    let retSeq = "";
    for (let i = 0; i < seq.length ; i++) {
        switch (seq.charAt(i)) {
            case "g": retSeq += "Gly";
                break;
            case "a": retSeq += "Ala";
                break;
            case "l": retSeq += "Leu";
                break;
            case "m": retSeq += "Met";
                break;
            case "f": retSeq += "Phe";
                break;
            case "w": retSeq += "Trp";
                break;
            case "k": retSeq += "Lys";
                break;
            case "q": retSeq += "Gln";
                break;
            case "e": retSeq += "Glu";
                break;
            case "s": retSeq += "Ser";
                break;
            case "p": retSeq += "Pro";
                break;
            case "v": retSeq += "Val";
                break;
            case "i": retSeq += "Ile";
                break;
            case "c": retSeq += "Cys";
                break;
            case "y": retSeq += "Tyr";
                break;
            case "h": retSeq += "His";
                break;
            case "r": retSeq += "Arg";
                break;
            case "n": retSeq += "Asn";
                break;
            case "d": retSeq += "Asp";
                break;
            case "t": retSeq += "Thr";
                break;
            case "*": retSeq += "***";
                break;
        }               
    }
    return retSeq;
}

window.wdeRetAmbiqutyOnly = wdeRetAmbiqutyOnly;
function wdeRetAmbiqutyOnly(seq){
    // Leaves only the letters that stand for bases, also those for several bases like R for A or G. U becomes T
    let retSeq = "";
    for (let i = 0; i < seq.length ; i++) {
        switch (seq.charAt(i)) {
            case "a": retSeq += "a";
                break;
            case "A": retSeq += "A";
                break;
            case "c": retSeq += "c";
                break;
            case "C": retSeq += "C";
                break;
            case "g": retSeq += "g";
                break;
            case "G": retSeq += "G";
                break;
            case "t": retSeq += "t";
                break;
            case "T": retSeq += "T";
                break;
            case "n": retSeq += "n";
                break;
            case "N": retSeq += "N";
                break;
            case "u": retSeq += "t";
                break;
            case "U": retSeq += "T";
                break;
            case "r": retSeq += "r";
                break;
            case "R": retSeq += "R";
                break;
            case "y": retSeq += "y";
                break;
            case "Y": retSeq += "Y";
                break;
            case "m": retSeq += "m";
                break;
            case "M": retSeq += "M";
                break;
            case "k": retSeq += "k";
                break;
            case "K": retSeq += "K";
                break;
            case "s": retSeq += "s";
                break;
            case "S": retSeq += "S";
                break;
            case "w": retSeq += "w";
                break;
            case "W": retSeq += "W";
                break;
            case "b": retSeq += "b";
                break;
            case "B": retSeq += "B";
                break;
            case "d": retSeq += "d";
                break;
            case "D": retSeq += "D";
                break;
            case "h": retSeq += "h";
                break;
            case "H": retSeq += "H";
                break;
            case "v": retSeq += "v";
                break;
            case "V": retSeq += "V";
                break;
        }               
    }
    return retSeq;
}

window.wdeReverseComplement = wdeReverseComplement;
function wdeReverseComplement(seq){
    // The other strand in its own reading direction: from the last base to the first one, and every base is replaced
    // by its partner. R (A or G) has the partner Y (T or C)
    let revComp = "";
    for (let i = seq.length; i >= 0 ; i--) {
        switch (seq.charAt(i)) {
            case "a": revComp += "t";
                break;
            case "A": revComp += "T";
                break;
            case "c": revComp += "g";
                break;
            case "C": revComp += "G";
                break;
            case "g": revComp += "c";
                break;
            case "G": revComp += "C";
                break;
            case "t": revComp += "a";
                break;
            case "T": revComp += "A";
                break;
            case "n": revComp += "n";
                break;
            case "N": revComp += "N";
                break;
            case "u": revComp += "a";
                break;
            case "U": revComp += "A";
                break;
            case "r": revComp += "y";
                break;
            case "R": revComp += "Y";
                break;
            case "y": revComp += "r";
                break;
            case "Y": revComp += "R";
                break;
            case "s": revComp += "s";
                break;
            case "S": revComp += "S";
                break;
            case "w": revComp += "w";
                break;
            case "W": revComp += "W";
                break;
            case "k": revComp += "m";
                break;
            case "K": revComp += "M";
                break;
            case "m": revComp += "k";
                break;
            case "M": revComp += "K";
                break;
            case "b": revComp += "v";
                break;
            case "B": revComp += "V";
                break;
            case "v": revComp += "b";
                break;
            case "V": revComp += "B";
                break;
            case "d": revComp += "h";
                break;
            case "D": revComp += "H";
                break;
            case "h": revComp += "d";
                break;
            case "H": revComp += "D";
                break;
        }
    }
    return revComp;
}

window.wdeSetDamDcmMeth = wdeSetDamDcmMeth;
function wdeSetDamDcmMeth() {
    // Adds the columns 5 and 6 to wdeEnzy. Which enzymes methylation blocks is not in the table from REBASE, so a new
    // one has to be added to these lists. They are also in developers/notes/Dam.txt
    const dam = ["AlwI","BcgI","BclI","BsaBI","BspDI","BspEI",
                 "BspHI","ClaI","DpnII","EciI","HphI","Hpy188I",
                 "Hpy188III","MboI","MboII","NdeII","NruI","TaqI",
                 "XbaI"];
    const dcm = ["Acc65I","AlwNI","ApaI","Asp718I","AvaII","BsaI",
                 "EaeI","MscI","NlaIV","PflMI","PpuMI","PspGI","PspOMI",
                 "Sau96I","ScrFI","SexAI","StuI","StyD4I"];
    let isDam;
    let isDcm;
    for (let k = 0; k < wdeEnzy.length; k++) {
        isDam = false;
        isDcm = false;
        for (let i = 0; i < dam.length; i++) {
            if (dam[i] == wdeEnzy[k][0]){
                isDam = true;
            }
        }
        for (let i = 0; i < dcm.length; i++) {
            if (dcm[i] == wdeEnzy[k][0]){
                isDcm = true;
            }
        }
        if(!isDam && !isDcm) {
            wdeEnzy[k][5] = "N";    //N = no Dam/Dcm
        }
        if(isDam && !isDcm) {
            wdeEnzy[k][5] = "A";    //A = Dam
        }
        if(!isDam && isDcm) {
            wdeEnzy[k][5] = "C";    //C = Dcm
         }
        if(isDam && isDcm) {
            wdeEnzy[k][5] = "D";    //D = Dam and Dcm    
        }
        // Add for Cut Positions
        wdeEnzy[k][6] = "";
    }
}


// ----- Switches: buttons that go through a few values -----
// The following functions modify the values at the top of this file, usually triggered by interface buttons.
// Possible values of sel:
//    == -1   -> goes on to the next value
//    >=  0   -> sets the provided value
// With rPaint the change is drawn at once. Some buttons show the current value (Circular, 6 Frame), others what a
// click does (Hide Features, Draw Bands Black)

window.wdeNextValue = wdeNextValue;
function wdeNextValue(sel, current, values) {
    // The new value of a button that goes through values: sel, or with -1 (a click) the one behind current
    let place = 0;
    if (sel == -1) {
        // Behind the last one comes the first again
        place = (values.indexOf(current) + 1) % values.length;
    } else {
        place = values.indexOf(sel);
    }
    // A value that is not in the list gives the first one
    return values[Math.max(place, 0)];
}

window.wdeSwitchButton = wdeSwitchButton;
function wdeSwitchButton(id, sel, current, values, texts) {
    // The same for a button with a text for every value
    const value = wdeNextValue(sel, current, values);
    document.getElementById(id).value = texts[values.indexOf(value)];
    return value;
}

window.wdeTGCircularLinear = wdeTGCircularLinear;
function wdeTGCircularLinear(sel){
    // Main tab: the sequence is a ring or linear
    const before = wdeFile.circular;
    wdeFile.circular = wdeSwitchButton("wdeCircularButton", sel, wdeFile.circular, [1, 0], ["Circular", "Linear"]);
    // Only a ring has sites over its start, so what was found has to be searched again
    const changed = (wdeFile.circular != before);
    if (changed && (wdeEnzy[0][3] != "-")) {
        wdeFindRE();
    }
    if (changed && (wdeUser[3] != "-")) {
        wdeFindUserSeq();
    }
}

window.wdeTGDamDcm = wdeTGDamDcm;
function wdeTGDamDcm(sel) {
    // Restriction sites: Dam/Dcm methylation protects sites or not
    const before = wdeDig.damDcm;
    wdeDig.damDcm = wdeNextValue(sel, wdeDig.damDcm, [1, 0]);
    document.getElementById("WDE_DAM_DCM").checked = (wdeDig.damDcm == 1);
    // Methylation decides which sites can be cut, so what was found has to be searched again
    const changed = (wdeDig.damDcm != before);
    if (changed && (wdeEnzy[0][3] != "-")) {
        wdeFindRE();
    }
}

window.wdeTGDigGelBandBlack = wdeTGDigGelBandBlack;
function wdeTGDigGelBandBlack(sel,rPaint){
    // Gel: all bands black, or the darker the more DNA they have
    wdeDig.bandsBlack = wdeSwitchButton("WDE_DIG_BAND_BLACK", sel, wdeDig.bandsBlack, [1, 0],
                                        ["Simulate Bands Density", "Draw Bands Black"]);
    if (rPaint) {
        wdeDigAsGelPic();
    }
}

window.wdeTGDigShowFeatures = wdeTGDigShowFeatures;
function wdeTGDigShowFeatures(sel,rPaint){
    // Map: with or without the features
    wdeDig.showFeatures = wdeSwitchButton("WDE_DIG_SHOW_FEATURES", sel, wdeDig.showFeatures, [1, 0],
                                          ["Hide Features", "Show Features"]);
    if (rPaint) {
        wdeDigMapDis(wdeDig.choice);
    }
}

window.wdeTGFeaturesTransp = wdeTGFeaturesTransp;
function wdeTGFeaturesTransp(sel,rPaint){
    // Main tab: mixed colors where features overlap, or only the color of the shortest one
    wdeView.transparent = wdeSwitchButton("wdeFeatTransparent", sel, wdeView.transparent, [1, 0],
                                          ["Solid Features", "Transparent Features"]);
    if (rPaint) {
        wdeRepaint();
    }
}

window.wdeTGOrfSort = wdeTGOrfSort;
function wdeTGOrfSort(sel,rPaint){
    // List of the ORFs: by size or by position
    wdeTrans.orfSortSize = wdeSwitchButton("wdeTransOrfSortButton", sel, wdeTrans.orfSortSize, [1, 0],
                                           ["Sort ORFs by Position", "Sort ORFs by Size"]);
    if (rPaint) {
        wdeSelTransTable();
    }
}

window.wdeTGOrfView = wdeTGOrfView;
function wdeTGOrfView(sel,rPaint){
    // The list of the ORFs or the frames
    wdeTrans.orfView = wdeSwitchButton("wdeTransOrfViewButton", sel, wdeTrans.orfView, [1, 0],
                                       ["View Frame Translation", "View ORF List"]);
    if (rPaint) {
        wdeSelTransTable();
    }
}

window.wdeTGTransFrameNr = wdeTGTransFrameNr;
function wdeTGTransFrameNr(sel,rPaint){
    // Translate 6, 3 or 1 frames
    wdeTrans.frameNr = wdeSwitchButton("wdeTransFrameNrButton", sel, wdeTrans.frameNr, [6, 3, 1],
                                       ["6 Frame", "3 Frame", "1 Frame"]);
    if (rPaint) {
        wdeSelTransTable();
    }
}

window.wdeTGTransOrfStart = wdeTGTransOrfStart;
function wdeTGTransOrfStart(sel,rPaint){
    // Count the translated bases like in the whole sequence (2), from 0 or from 1
    wdeTrans.orfStart = wdeSwitchButton("wdeTransOrfStartButton", sel, wdeTrans.orfStart, [2, 0, 1],
                                        ["Seq", "0", "1"]);
    if (rPaint) {
        wdeSelTransTable();
    }
}

window.wdeTGTransRevComp = wdeTGTransRevComp;
function wdeTGTransRevComp(sel,rPaint){
    // Translate: with or without the bases of the other strand
    wdeTrans.revComp = wdeSwitchButton("wdeTransRevCompButton", sel, wdeTrans.revComp, [1, 0], ["Yes", "No"]);
    if (rPaint) {
        wdeSelTransTable();
    }
}

window.wdeTGTransTreeOne = wdeTGTransTreeOne;
function wdeTGTransTreeOne(sel,rPaint){
    // Amino acids with three letters or with one
    wdeTrans.letter = wdeSwitchButton("wdeTransTreeOneButton", sel, wdeTrans.letter, [1, 0],
                                      ["3 Letter Code", "1 Letter Code"]);
    if (rPaint) {
        wdeSelTransTable();
    }
}

window.wdeTGUserSel = wdeTGUserSel;
function wdeTGUserSel(sel) {
    // The check box of the own sequence
    wdeUser[2] = wdeNextValue(sel, wdeUser[2], [1, 0]);
    document.getElementById("WDE_USER_SEL").checked = (wdeUser[2] == 1);
}

window.wdeTGViewNumbers = wdeTGViewNumbers;
function wdeTGViewNumbers(sel,rPaint){
    // Main field: with or without numbers and spaces
    wdeView.numbers = wdeNextValue(sel, wdeView.numbers, [1, 0]);
    if (rPaint) {
        wdeRepaint();
    }
}

window.wdeTGViewZeroOne = wdeTGViewZeroOne;
function wdeTGViewZeroOne(sel,rPaint){
    // The first base has the number 1 or 0, in the main field, in lists and on maps
    wdeView.zeroOne = wdeSwitchButton("cmdZeroOneButton", sel, wdeView.zeroOne, [1, 0], ["1", "0"]);
    if (rPaint) {
        wdeRepaint();
        wdeFeatFocRepaint();
    }
}

window.wdeUpdateButtonsToDef = wdeUpdateButtonsToDef;
function wdeUpdateButtonsToDef() {
    // Lets all buttons show the start values of the variables, nothing is drawn
    wdeTGCircularLinear(wdeFile.circular);
    wdeTGDamDcm(wdeDig.damDcm);
    wdeTGDigGelBandBlack(wdeDig.bandsBlack,0);
    wdeTGDigShowFeatures(wdeDig.showFeatures,0);
    wdeTGFeaturesTransp(wdeView.transparent, 0);
    wdeTGOrfSort(wdeTrans.orfSortSize,0);
    wdeTGOrfView(wdeTrans.orfView,0);
    wdeTGTransFrameNr(wdeTrans.frameNr,0);
    wdeTGTransOrfStart(wdeTrans.orfStart,0);
    wdeTGTransRevComp(wdeTrans.revComp,0);
    wdeTGTransTreeOne(wdeTrans.letter,0);
    wdeTGUserSel(wdeUser[2]);
    wdeTGViewNumbers(wdeView.numbers,0);
    wdeTGViewZeroOne(wdeView.zeroOne,0);
}

window.wdeCleanInputFields = wdeCleanInputFields;
function wdeCleanInputFields() {
    // Empties the fields of the main tab for a new file
    document.getElementById('wdeInfoField').value = "";
    document.getElementById('SEQUENCE_ID').value = "";
    document.getElementById('SEQUENCE_LENGTH').value = "";
    wdeHideFeatures();
}

// ----- Example file -----

window.wdeLoadSampleFile = wdeLoadSampleFile;
function wdeLoadSampleFile() {
    // The button Load Example, the plasmid pBR322
    const sampleSeq = "LOCUS       SYNPBR322               4361 bp    DNA     circular SYN 30-SEP-2008\n" +
    "DEFINITION  pBR322\n" +
    "ACCESSION   J01749 K00005 L08654 M10282 M10283 M10286 M10356 M10784 M10785\n" +
    "            M10786 M33694 V01119\n" +
    "VERSION     J01749.1\n" +
    "KEYWORDS    ampicillin resistance; beta-lactamase; cloning vector; drug\n" +
    "            resistance protein; origin of replication; plasmid; tetracycline\n" +
    "            resistance.\n" +
    "SOURCE      Cloning vector pBR322\n" +
    "  ORGANISM  Cloning vector pBR322\n" +
    "            other sequences; artificial sequences; vectors.\n" +
    "FEATURES             Location/Qualifiers\n" +
    "     source          1..4361\n" +
    "                     /organism=\"Cloning vector pBR322\"\n" +
    "                     /mol_type=\"other DNA\"\n" +
    "     regulatory      10..15\n" +
    "                     /note=\"tet (P2) promoter\"\n" +
    "                     /regulatory_class=\"minus_35_signal\"\n" +
    "     regulatory      33..38\n" +
    "                     /note=\"tet (P2) promoter\"\n" +
    "                     /regulatory_class=\"minus_10_signal\"\n" +
    "     regulatory      complement(44..49)\n" +
    "                     /note=\"P1 promoter\"\n" +
    "                     /regulatory_class=\"minus_10_signal\"\n" +
    "     regulatory      complement(64..75)\n" +
    "                     /note=\"P1 promoter\"\n" +
    "                     /regulatory_class=\"minus_35_signal\"\n" +
    "     gene            86..1276\n" +
    "                     /gene=\"tet\"\n" +
    "     CDS             86..1276\n" +
    "                     /gene=\"tet\"\n" +
    "                     /note=\"tetR (confers resistance to tetracycline)\"\n" +
    "                     /codon_start=1\n" +
    "                     /product=\"tetracycline efflux protein, class C\"\n" +
    "                     /translation=\"MKSNNALIVILGTVTLDAVGIGLVMPVLPGLLRDIVHSDSIASH\n" +
    "                     YGVLLALYALMQFLCAPVLGALSDRFGRRPVLLASLLGATIDYAIMATTPVLWILYAG\n" +
    "                     RIVAGITGATGAVAGAYIADITDGEDRARHFGLMSACFGVGMVAGPVAGGLLGAISLH\n" +
    "                     APFLAAAVLNGLNLLLGCFLMQESHKGERRPMPLRAFNPVSSFRWARGMTIVAALMTV\n" +
    "                     FFIMQLVGQVPAALWVIFGEDRFRWSATMIGLSLAVFGILHALAQAFVTGPATKRFGE\n" +
    "                     KQAIIAGMAADALGYVLLAFATRGWMAFPIMILLASGGIGMPALQAMLSRQVDDDHQG\n" +
    "                     QLQGSLAALTSLTSIIGPLIVTAIYAASASTWNGLAWIVGAALYLVCLPALRRGAWSR\n" +
    "                     ATST\"\n" +
    "     RBS             1905..1909\n" +
    "                     /note=\"rop RBS\"\n" +
    "     gene            1915..2106\n" +
    "                     /gene=\"rop\"\n" +
    "     CDS             1915..2106\n" +
    "                     /gene=\"rop\"\n" +
    "                     /exception=\"alternative start codon\"\n" +
    "                     /codon_start=1\n" +
    "                     /transl_table=11\n" +
    "                     /product=\"ROP protein\"\n" +
    "                     /translation=\"MTKQEKTALNMARFIRSQTLTLLEKLNELDADEQADICESLHDH\n" +
    "                     ADELYRSCLARFGDDGENL\"\n" +
    "     rep_origin      complement(2534..3122)\n" +
    "                     /note=\"ORI\"\n" +
    "     gene            complement(3293..4153)\n" +
    "                     /gene=\"bla\"\n" +
    "     CDS             complement(3293..4153)\n" +
    "                     /gene=\"bla\"\n" +
    "                     /note=\"ampR (confers resistance to ampicillin)\"\n" +
    "                     /codon_start=1\n" +
    "                     /product=\"beta-lactamase\"\n" +
    "                     /translation=\"MSIQHFRVALIPFFAAFCLPVFAHPETLVKVKDAEDQLGARVGY\n" +
    "                     IELDLNSGKILESFRPEERFPMMSTFKVLLCGAVLSRVDAGQEQLGRRIHYSQNDLVE\n" +
    "                     YSPVTEKHLTDGMTVRELCSAAITMSDNTAANLLLTTIGGPKELTAFLHNMGDHVTRL\n" +
    "                     DRWEPELNEAIPNDERDTTMPAAMATTLRKLLTGELLTLASRQQLIDWMEADKVAGPL\n" +
    "                     LRSALPAGWFIADKSGAGERGSRGIIAALGPDGKPSRIVVIYTTGSQATMDERNRQIA\n" +
    "                     EIGASLIKHW\"\n" +
    "     sig_peptide     complement(4085..4153)\n" +
    "                     /gene=\"bla signal\"\n" +
    "                     /note=\"required for secretion to the periplasm; cleaved\n" +
    "                     off to form the mature beta-lactamase protein.\"\n" +
    "     RBS             complement(4161..4165)\n" +
    "                     /note=\"bla RBS\"\n" +
    "     regulatory      complement(4197..4202)\n" +
    "                     /note=\"bla (P3) promoter\"\n" +
    "                     /regulatory_class=\"minus_10_signal\"\n" +
    "     regulatory      complement(4218..4223)\n" +
    "                     /note=\"bla (P3) promoter\"\n" +
    "                     /regulatory_class=\"minus_35_signal\"\n" +
    "ORIGIN      \n" +
    "        1 ttctcatgtt tgacagctta tcatcgataa gctttaatgc ggtagtttat cacagttaaa\n" +
    "       61 ttgctaacgc agtcaggcac cgtgtatgaa atctaacaat gcgctcatcg tcatcctcgg\n" +
    "      121 caccgtcacc ctggatgctg taggcatagg cttggttatg ccggtactgc cgggcctctt\n" +
    "      181 gcgggatatc gtccattccg acagcatcgc cagtcactat ggcgtgctgc tagcgctata\n" +
    "      241 tgcgttgatg caatttctat gcgcacccgt tctcggagca ctgtccgacc gctttggccg\n" +
    "      301 ccgcccagtc ctgctcgctt cgctacttgg agccactatc gactacgcga tcatggcgac\n" +
    "      361 cacacccgtc ctgtggatcc tctacgccgg acgcatcgtg gccggcatca ccggcgccac\n" +
    "      421 aggtgcggtt gctggcgcct atatcgccga catcaccgat ggggaagatc gggctcgcca\n" +
    "      481 cttcgggctc atgagcgctt gtttcggcgt gggtatggtg gcaggccccg tggccggggg\n" +
    "      541 actgttgggc gccatctcct tgcatgcacc attccttgcg gcggcggtgc tcaacggcct\n" +
    "      601 caacctacta ctgggctgct tcctaatgca ggagtcgcat aagggagagc gtcgaccgat\n" +
    "      661 gcccttgaga gccttcaacc cagtcagctc cttccggtgg gcgcggggca tgactatcgt\n" +
    "      721 cgccgcactt atgactgtct tctttatcat gcaactcgta ggacaggtgc cggcagcgct\n" +
    "      781 ctgggtcatt ttcggcgagg accgctttcg ctggagcgcg acgatgatcg gcctgtcgct\n" +
    "      841 tgcggtattc ggaatcttgc acgccctcgc tcaagccttc gtcactggtc ccgccaccaa\n" +
    "      901 acgtttcggc gagaagcagg ccattatcgc cggcatggcg gccgacgcgc tgggctacgt\n" +
    "      961 cttgctggcg ttcgcgacgc gaggctggat ggccttcccc attatgattc ttctcgcttc\n" +
    "     1021 cggcggcatc gggatgcccg cgttgcaggc catgctgtcc aggcaggtag atgacgacca\n" +
    "     1081 tcagggacag cttcaaggat cgctcgcggc tcttaccagc ctaacttcga tcactggacc\n" +
    "     1141 gctgatcgtc acggcgattt atgccgcctc ggcgagcaca tggaacgggt tggcatggat\n" +
    "     1201 tgtaggcgcc gccctatacc ttgtctgcct ccccgcgttg cgtcgcggtg catggagccg\n" +
    "     1261 ggccacctcg acctgaatgg aagccggcgg cacctcgcta acggattcac cactccaaga\n" +
    "     1321 attggagcca atcaattctt gcggagaact gtgaatgcgc aaaccaaccc ttggcagaac\n" +
    "     1381 atatccatcg cgtccgccat ctccagcagc cgcacgcggc gcatctcggg cagcgttggg\n" +
    "     1441 tcctggccac gggtgcgcat gatcgtgctc ctgtcgttga ggacccggct aggctggcgg\n" +
    "     1501 ggttgcctta ctggttagca gaatgaatca ccgatacgcg agcgaacgtg aagcgactgc\n" +
    "     1561 tgctgcaaaa cgtctgcgac ctgagcaaca acatgaatgg tcttcggttt ccgtgtttcg\n" +
    "     1621 taaagtctgg aaacgcggaa gtcagcgccc tgcaccatta tgttccggat ctgcatcgca\n" +
    "     1681 ggatgctgct ggctaccctg tggaacacct acatctgtat taacgaagcg ctggcattga\n" +
    "     1741 ccctgagtga tttttctctg gtcccgccgc atccataccg ccagttgttt accctcacaa\n" +
    "     1801 cgttccagta accgggcatg ttcatcatca gtaacccgta tcgtgagcat cctctctcgt\n" +
    "     1861 ttcatcggta tcattacccc catgaacaga aatccccctt acacggaggc atcagtgacc\n" +
    "     1921 aaacaggaaa aaaccgccct taacatggcc cgctttatca gaagccagac attaacgctt\n" +
    "     1981 ctggagaaac tcaacgagct ggacgcggat gaacaggcag acatctgtga atcgcttcac\n" +
    "     2041 gaccacgctg atgagcttta ccgcagctgc ctcgcgcgtt tcggtgatga cggtgaaaac\n" +
    "     2101 ctctgacaca tgcagctccc ggagacggtc acagcttgtc tgtaagcgga tgccgggagc\n" +
    "     2161 agacaagccc gtcagggcgc gtcagcgggt gttggcgggt gtcggggcgc agccatgacc\n" +
    "     2221 cagtcacgta gcgatagcgg agtgtatact ggcttaacta tgcggcatca gagcagattg\n" +
    "     2281 tactgagagt gcaccatatg cggtgtgaaa taccgcacag atgcgtaagg agaaaatacc\n" +
    "     2341 gcatcaggcg ctcttccgct tcctcgctca ctgactcgct gcgctcggtc gttcggctgc\n" +
    "     2401 ggcgagcggt atcagctcac tcaaaggcgg taatacggtt atccacagaa tcaggggata\n" +
    "     2461 acgcaggaaa gaacatgtga gcaaaaggcc agcaaaaggc caggaaccgt aaaaaggccg\n" +
    "     2521 cgttgctggc gtttttccat aggctccgcc cccctgacga gcatcacaaa aatcgacgct\n" +
    "     2581 caagtcagag gtggcgaaac ccgacaggac tataaagata ccaggcgttt ccccctggaa\n" +
    "     2641 gctccctcgt gcgctctcct gttccgaccc tgccgcttac cggatacctg tccgcctttc\n" +
    "     2701 tcccttcggg aagcgtggcg ctttctcata gctcacgctg taggtatctc agttcggtgt\n" +
    "     2761 aggtcgttcg ctccaagctg ggctgtgtgc acgaaccccc cgttcagccc gaccgctgcg\n" +
    "     2821 ccttatccgg taactatcgt cttgagtcca acccggtaag acacgactta tcgccactgg\n" +
    "     2881 cagcagccac tggtaacagg attagcagag cgaggtatgt aggcggtgct acagagttct\n" +
    "     2941 tgaagtggtg gcctaactac ggctacacta gaaggacagt atttggtatc tgcgctctgc\n" +
    "     3001 tgaagccagt taccttcgga aaaagagttg gtagctcttg atccggcaaa caaaccaccg\n" +
    "     3061 ctggtagcgg tggttttttt gtttgcaagc agcagattac gcgcagaaaa aaaggatctc\n" +
    "     3121 aagaagatcc tttgatcttt tctacggggt ctgacgctca gtggaacgaa aactcacgtt\n" +
    "     3181 aagggatttt ggtcatgaga ttatcaaaaa ggatcttcac ctagatcctt ttaaattaaa\n" +
    "     3241 aatgaagttt taaatcaatc taaagtatat atgagtaaac ttggtctgac agttaccaat\n" +
    "     3301 gcttaatcag tgaggcacct atctcagcga tctgtctatt tcgttcatcc atagttgcct\n" +
    "     3361 gactccccgt cgtgtagata actacgatac gggagggctt accatctggc cccagtgctg\n" +
    "     3421 caatgatacc gcgagaccca cgctcaccgg ctccagattt atcagcaata aaccagccag\n" +
    "     3481 ccggaagggc cgagcgcaga agtggtcctg caactttatc cgcctccatc cagtctatta\n" +
    "     3541 attgttgccg ggaagctaga gtaagtagtt cgccagttaa tagtttgcgc aacgttgttg\n" +
    "     3601 ccattgctgc aggcatcgtg gtgtcacgct cgtcgtttgg tatggcttca ttcagctccg\n" +
    "     3661 gttcccaacg atcaaggcga gttacatgat cccccatgtt gtgcaaaaaa gcggttagct\n" +
    "     3721 ccttcggtcc tccgatcgtt gtcagaagta agttggccgc agtgttatca ctcatggtta\n" +
    "     3781 tggcagcact gcataattct cttactgtca tgccatccgt aagatgcttt tctgtgactg\n" +
    "     3841 gtgagtactc aaccaagtca ttctgagaat agtgtatgcg gcgaccgagt tgctcttgcc\n" +
    "     3901 cggcgtcaac acgggataat accgcgccac atagcagaac tttaaaagtg ctcatcattg\n" +
    "     3961 gaaaacgttc ttcggggcga aaactctcaa ggatcttacc gctgttgaga tccagttcga\n" +
    "     4021 tgtaacccac tcgtgcaccc aactgatctt cagcatcttt tactttcacc agcgtttctg\n" +
    "     4081 ggtgagcaaa aacaggaagg caaaatgccg caaaaaaggg aataagggcg acacggaaat\n" +
    "     4141 gttgaatact catactcttc ctttttcaat attattgaag catttatcag ggttattgtc\n" +
    "     4201 tcatgagcgg atacatattt gaatgtattt agaaaaataa acaaataggg gttccgcgca\n" +
    "     4261 catttccccg aaaagtgcca cctgacgtct aagaaaccat tattatcatg acattaacct\n" +
    "     4321 ataaaaatag gcgtatcacg aggccctttc gtcttcaaga a\n" +
    "//\n";

    wdeSetSeq(wdeCleanSeq(wdeReadFile(sampleSeq, "Sample File")));
}

// ----- Generated tables -----
// The following functions are created by the perl scripts in developers/scripts.
// So do not modify them here, change the input of the scripts and run them again!
//
// Attention: The order is used to sort the features for display, in the feature list and while writing GenBank files
window.wdePopulateFeatureColors = wdePopulateFeatureColors;
function wdePopulateFeatureColors() {
    wdeFeatColor[0]=["CDS","#2db300","#2db300","arrow"];
    wdeFeatColor[1]=["gene","#ff3333","#ff3333","arrow"];
    wdeFeatColor[2]=["regulatory","#ffff99","#ffff99","arrow"];
    wdeFeatColor[3]=["misc_feature","#b3b3b3","#b3b3b3","arrow"];
    wdeFeatColor[4]=["misc_recomb","#b3b3b3","#b3b3b3","arrow"];
    wdeFeatColor[5]=["misc_difference","#b3b3b3","#b3b3b3","arrow"];
    wdeFeatColor[6]=["exon","#ff9999","#ff9999","arrow"];
    wdeFeatColor[7]=["operon","#ffcccc","#ffcccc","arrow"];
    wdeFeatColor[8]=["intron","#ffe6e6","#ffe6e6","arrow"];
    wdeFeatColor[9]=["polyA_site","#ffd699","#ffd699","arrow"];
    wdeFeatColor[10]=["5'UTR","#ffffcc","#ffffcc","arrow"];
    wdeFeatColor[11]=["3'UTR","#ffebcc","#ffebcc","arrow"];
    wdeFeatColor[12]=["prim_transcript","#ffe6e6","#ffe6e6","arrow"];
    wdeFeatColor[13]=["mRNA","#ffe6e6","#ffe6e6","arrow"];
    wdeFeatColor[14]=["misc_RNA","#ffb3b3","#ffb3b3","arrow"];
    wdeFeatColor[15]=["assembly_gap","#e6e6e6","#e6e6e6","box"];
    wdeFeatColor[16]=["C_region","#ff99cc","#ff99cc","arrow"];
    wdeFeatColor[17]=["centromere","#c8c8c8","#c8c8c8","box"];
    wdeFeatColor[18]=["D-loop","#ff99cc","#ff99cc","arrow"];
    wdeFeatColor[19]=["D_segment","#ff99cc","#ff99cc","arrow"];
    wdeFeatColor[20]=["gap","#e6e6e6","#e6e6e6","box"];
    wdeFeatColor[21]=["iDNA","#cc99ff","#cc99ff","arrow"];
    wdeFeatColor[22]=["J_segment","#ff55aa","#ff55aa","arrow"];
    wdeFeatColor[23]=["mat_peptide","#39e600","#39e600","arrow"];
    wdeFeatColor[24]=["misc_binding","#b3ff99","#b3ff99","arrow"];
    wdeFeatColor[25]=["misc_structure","#ff9999","#ff9999","arrow"];
    wdeFeatColor[26]=["mobile_element","#d9d9d9","#d9d9d9","arrow"];
    wdeFeatColor[27]=["modified_base","#e6e6e6","#e6e6e6","box"];
    wdeFeatColor[28]=["ncRNA","#cc99ff","#cc99ff","arrow"];
    wdeFeatColor[29]=["N_region","#ff55aa","#ff55aa","arrow"];
    wdeFeatColor[30]=["old_sequence","#dcdcff","#dcdcff","box"];
    wdeFeatColor[31]=["oriT","#cccccc","#cccccc","arrow"];
    wdeFeatColor[32]=["precursor_RNA","#ffe6e6","#ffe6e6","arrow"];
    wdeFeatColor[33]=["primer_bind","#ccccff","#faf04b","arrow"];
    wdeFeatColor[34]=["propeptide","#39e600","#39e600","arrow"];
    wdeFeatColor[35]=["protein_bind","#b3ff99","#b3ff99","arrow"];
    wdeFeatColor[36]=["repeat_region","#a6a6a6","#a6a6a6","arrow"];
    wdeFeatColor[37]=["rep_origin","#a6a6a6","#a6a6a6","arrow"];
    wdeFeatColor[38]=["rRNA","#ffe6e6","#ffe6e6","arrow"];
    wdeFeatColor[39]=["S_region","#ff8cc6","#ff8cc6","arrow"];
    wdeFeatColor[40]=["sig_peptide","#39e600","#39e600","arrow"];
    wdeFeatColor[41]=["stem_loop","#ff9999","#ff9999","arrow"];
    wdeFeatColor[42]=["STS","#a6a6a6","#a6a6a6","box"];
    wdeFeatColor[43]=["telomere","#c8c8c8","#c8c8c8","box"];
    wdeFeatColor[44]=["tmRNA","#cc99ff","#cc99ff","arrow"];
    wdeFeatColor[45]=["transit_peptide","#39e600","#39e600","arrow"];
    wdeFeatColor[46]=["tRNA","#ffe6e6","#ffe6e6","arrow"];
    wdeFeatColor[47]=["unsure","#e6e6e6","#e6e6e6","box"];
    wdeFeatColor[48]=["V_region","#ff5bad","#ff5bad","arrow"];
    wdeFeatColor[49]=["V_segment","#ff8cc6","#ff8cc6","arrow"];
    wdeFeatColor[50]=["variation","#e6e6e6","#e6e6e6","box"];
    wdeFeatColor[51]=["source","#ffffff","#ffffff","box"];
    wdePopulateFeatRegColors();
}

window.wdePopulateFeatRegColors = wdePopulateFeatRegColors;
function wdePopulateFeatRegColors() {
    wdeFeatRegColor[0]=["minus_35_signal","#e6ac00","#e6ac00","box"];
    wdeFeatRegColor[1]=["-35_signal","#e6ac00","#e6ac00","box"];
    wdeFeatRegColor[2]=["minus_10_signal","#e6ac00","#e6ac00","box"];
    wdeFeatRegColor[3]=["-10_signal","#e6ac00","#e6ac00","box"];
    wdeFeatRegColor[4]=["TATA_box","#e6ac00","#e6ac00","box"];
    wdeFeatRegColor[5]=["GC_signal","#e6ac00","#e6ac00","box"];
    wdeFeatRegColor[6]=["CAAT_signal","#e6ac00","#e6ac00","box"];
    wdeFeatRegColor[7]=["promoter","#ffd24d","#ffd24d","arrow"];
    wdeFeatRegColor[8]=["ribosome_binding_site","#e6ac00","#e6ac00","box"];
    wdeFeatRegColor[9]=["riboswitch","#e6ac00","#e6ac00","box"];
    wdeFeatRegColor[10]=["attenuator","#e6e600","#e6e600","box"];
    wdeFeatRegColor[11]=["terminator","#ffff33","#ffff33","arrow"];
    wdeFeatRegColor[12]=["polyA_signal_sequence","#e6e600","#e6e600","box"];
    wdeFeatRegColor[13]=["DNase_I_hypersensitive_site","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[14]=["enhancer","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[15]=["enhancer_blocking_element","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[16]=["imprinting_control_region","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[17]=["insulator","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[18]=["locus_control_region","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[19]=["matrix_attachment_region","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[20]=["recoding_stimulatory_region","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[21]=["replication_regulatory_region","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[22]=["response_element","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[23]=["silencer","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[24]=["transcriptional_cis_regulatory_region","#ffb84d","#ffb84d","box"];
    wdeFeatRegColor[25]=["other","#ffb84d","#ffb84d","box"];
}

// Populate the Translation array
// This functions are created by the perl script from NCBI data
// See:
// https://www.ncbi.nlm.nih.gov/Taxonomy/taxonomyhome.html/index.cgi?chapter=tgencodes
// ftp://ftp.ncbi.nih.gov/entrez/misc/data/gc.prt
//
// Do not modify!!!!
window.wdePopulateTranslation = wdePopulateTranslation;
function wdePopulateTranslation() {
    wdeTranslate[0]=[
      "Standard  -  only Met Start",
      "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "-----------------------------------M----------------------------"];
    wdeTranslate[1]=[
      "Standard",
      "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "---M---------------M---------------M----------------------------"];
    wdeTranslate[2]=[
      "Vertebrate Mitochondrial",
      "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSS**VVVVAAAADDEEGGGG",
      "--------------------------------MMMM---------------M------------"];
    wdeTranslate[3]=[
      "Yeast Mitochondrial",
      "FFLLSSSSYY**CCWWTTTTPPPPHHQQRRRRIIMMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "----------------------------------MM----------------------------"];
    wdeTranslate[4]=[
      "Mold, Protozoan, Coelenterate Mitochondrial; Mycoplasma; Spiroplasma",
      "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "--MM---------------M------------MMMM---------------M------------"];
    wdeTranslate[5]=[
      "Invertebrate Mitochondrial",
      "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSSSSVVVVAAAADDEEGGGG",
      "---M----------------------------MMMM---------------M------------"];
    wdeTranslate[6]=[
      "Ciliate Nuclear; Dasycladacean Nuclear; Hexamita Nuclear",
      "FFLLSSSSYYQQCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "-----------------------------------M----------------------------"];
    wdeTranslate[7]=[
      "Echinoderm Mitochondrial; Flatworm Mitochondrial",
      "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNNKSSSSVVVVAAAADDEEGGGG",
      "-----------------------------------M---------------M------------"];
    wdeTranslate[8]=[
      "Euplotid Nuclear",
      "FFLLSSSSYY**CCCWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "-----------------------------------M----------------------------"];
    wdeTranslate[9]=[
      "Bacterial, Archaeal and Plant Plastid",
      "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "---M---------------M------------MMMM---------------M------------"];
    wdeTranslate[10]=[
      "Alternative Yeast Nuclear",
      "FFLLSSSSYY**CC*WLLLSPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "-------------------M---------------M----------------------------"];
    wdeTranslate[11]=[
      "Ascidian Mitochondrial",
      "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNKKSSGGVVVVAAAADDEEGGGG",
      "---M------------------------------MM---------------M------------"];
    wdeTranslate[12]=[
      "Alternative Flatworm Mitochondrial",
      "FFLLSSSSYYY*CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNNKSSSSVVVVAAAADDEEGGGG",
      "-----------------------------------M----------------------------"];
    wdeTranslate[13]=[
      "Blepharisma Macronuclear",
      "FFLLSSSSYY*QCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "-----------------------------------M----------------------------"];
    wdeTranslate[14]=[
      "Chlorophycean Mitochondrial",
      "FFLLSSSSYY*LCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "-----------------------------------M----------------------------"];
    wdeTranslate[15]=[
      "Trematode Mitochondrial",
      "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIMMTTTTNNNKSSSSVVVVAAAADDEEGGGG",
      "-----------------------------------M---------------M------------"];
    wdeTranslate[16]=[
      "Scenedesmus obliquus Mitochondrial",
      "FFLLSS*SYY*LCC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "-----------------------------------M----------------------------"];
    wdeTranslate[17]=[
      "Thraustochytrium Mitochondrial",
      "FF*LSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "--------------------------------M--M---------------M------------"];
    wdeTranslate[18]=[
      "Pterobranchia Mitochondrial",
      "FFLLSSSSYY**CCWWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSSKVVVVAAAADDEEGGGG",
      "---M---------------M---------------M---------------M------------"];
    wdeTranslate[19]=[
      "Candidate Division SR1 and Gracilibacteria",
      "FFLLSSSSYY**CCGWLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "---M-------------------------------M---------------M------------"];
    wdeTranslate[20]=[
      "Pachysolen tannophilus Nuclear",
      "FFLLSSSSYY**CC*WLLLAPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
      "-------------------M---------------M----------------------------"];
    
}

// Populate the Enzymes array
// This function is created by the perl script from rebase data
// See:
// Roberts, R.J., Vincze, T., Posfai, J., Macelis, D.
// REBASE-a database for DNA restriction and modification: enzymes, genes and genomes.
// Nucleic Acids Res. 43: D298-D299 (2015).
// doi: 10.1093/nar/gku1046
//
// Do not modify!!!!
window.wdePopulateEnzmes = wdePopulateEnzmes;
function wdePopulateEnzmes() {
    wdeEnzy[0]=["AatII","GACGT^C",0,"-",""];
    wdeEnzy[1]=["AccI","GT^MKAC",0,"-",""];
    wdeEnzy[2]=["Acc65I","G^GTACC",0,"-",""];
    wdeEnzy[3]=["AciI","CCGC(-3/-1)",0,"-",""];
    wdeEnzy[4]=["AclI","AA^CGTT",0,"-",""];
    wdeEnzy[5]=["AcuI","CTGAAG(16/14)",0,"-",""];
    wdeEnzy[6]=["AfeI","AGC^GCT",0,"-",""];
    wdeEnzy[7]=["AflII","C^TTAAG",0,"-",""];
    wdeEnzy[8]=["AflIII","A^CRYGT",0,"-",""];
    wdeEnzy[9]=["AgeI","A^CCGGT",0,"-",""];
    wdeEnzy[10]=["AhdI","GACNNN^NNGTC",0,"-",""];
    wdeEnzy[11]=["AleI","CACNN^NNGTG",0,"-",""];
    wdeEnzy[12]=["AluI","AG^CT",0,"-",""];
    wdeEnzy[13]=["AlwI","GGATC(4/5)",0,"-",""];
    wdeEnzy[14]=["AlwNI","CAGNNN^CTG",0,"-",""];
    wdeEnzy[15]=["ApaI","GGGCC^C",0,"-",""];
    wdeEnzy[16]=["ApaLI","G^TGCAC",0,"-",""];
    wdeEnzy[17]=["ApeKI","G^CWGC",0,"-",""];
    wdeEnzy[18]=["ApoI","R^AATTY",0,"-",""];
    wdeEnzy[19]=["AscI","GG^CGCGCC",0,"-",""];
    wdeEnzy[20]=["AseI","AT^TAAT",0,"-",""];
    wdeEnzy[21]=["AsiSI","GCGAT^CGC",0,"-",""];
    wdeEnzy[22]=["Asp700I","GAANN^NNTTC",0,"-",""];
    wdeEnzy[23]=["Asp718I","G^GTACC",0,"-",""];
    wdeEnzy[24]=["AvaI","C^YCGRG",0,"-",""];
    wdeEnzy[25]=["AvaII","G^GWCC",0,"-",""];
    wdeEnzy[26]=["AvrII","C^CTAGG",0,"-",""];
    wdeEnzy[27]=["BaeGI","GKGCM^C",0,"-",""];
    wdeEnzy[28]=["BamHI","G^GATCC",0,"-",""];
    wdeEnzy[29]=["BanI","G^GYRCC",0,"-",""];
    wdeEnzy[30]=["BanII","GRGCY^C",0,"-",""];
    wdeEnzy[31]=["BbrPI","CAC^GTG",0,"-",""];
    wdeEnzy[32]=["BbsI","GAAGAC(2/6)",0,"-",""];
    wdeEnzy[33]=["BbvI","GCAGC(8/12)",0,"-",""];
    wdeEnzy[34]=["BbvCI","CCTCAGC(-5/-2)",0,"-",""];
    wdeEnzy[35]=["BccI","CCATC(4/5)",0,"-",""];
    wdeEnzy[36]=["BceAI","ACGGC(12/14)",0,"-",""];
    wdeEnzy[37]=["BciVI","GTATCC(6/5)",0,"-",""];
    wdeEnzy[38]=["BclI","T^GATCA",0,"-",""];
    wdeEnzy[39]=["BcoDI","GTCTC(1/5)",0,"-",""];
    wdeEnzy[40]=["BfaI","C^TAG",0,"-",""];
    wdeEnzy[41]=["BfrI","C^TTAAG",0,"-",""];
    wdeEnzy[42]=["BfuAI","ACCTGC(4/8)",0,"-",""];
    wdeEnzy[43]=["BfuCI","^GATC",0,"-",""];
    wdeEnzy[44]=["BglI","GCCNNNN^NGGC",0,"-",""];
    wdeEnzy[45]=["BglII","A^GATCT",0,"-",""];
    wdeEnzy[46]=["BlnI","C^CTAGG",0,"-",""];
    wdeEnzy[47]=["BlpI","GC^TNAGC",0,"-",""];
    wdeEnzy[48]=["BmgBI","CACGTC(-3/-3)",0,"-",""];
    wdeEnzy[49]=["BmrI","ACTGGG(5/4)",0,"-",""];
    wdeEnzy[50]=["BmtI","GCTAG^C",0,"-",""];
    wdeEnzy[51]=["BpmI","CTGGAG(16/14)",0,"-",""];
    wdeEnzy[52]=["Bpu10I","CCTNAGC(-5/-2)",0,"-",""];
    wdeEnzy[53]=["BpuEI","CTTGAG(16/14)",0,"-",""];
    wdeEnzy[54]=["BsaI","GGTCTC(1/5)",0,"-",""];
    wdeEnzy[55]=["BsaAI","YAC^GTR",0,"-",""];
    wdeEnzy[56]=["BsaBI","GATNN^NNATC",0,"-",""];
    wdeEnzy[57]=["BsaHI","GR^CGYC",0,"-",""];
    wdeEnzy[58]=["BsaJI","C^CNNGG",0,"-",""];
    wdeEnzy[59]=["BsaWI","W^CCGGW",0,"-",""];
    wdeEnzy[60]=["BsaXI","(9/12)ACNNNNNCTCC(10/7)",0,"-",""];
    wdeEnzy[61]=["BseRI","GAGGAG(10/8)",0,"-",""];
    wdeEnzy[62]=["BseYI","CCCAGC(-5/-1)",0,"-",""];
    wdeEnzy[63]=["BsgI","GTGCAG(16/14)",0,"-",""];
    wdeEnzy[64]=["BsiEI","CGRY^CG",0,"-",""];
    wdeEnzy[65]=["BsiHKAI","GWGCW^C",0,"-",""];
    wdeEnzy[66]=["BsiWI","C^GTACG",0,"-",""];
    wdeEnzy[67]=["BslI","CCNNNNN^NNGG",0,"-",""];
    wdeEnzy[68]=["BsmI","GAATGC(1/-1)",0,"-",""];
    wdeEnzy[69]=["BsmAI","GTCTC(1/5)",0,"-",""];
    wdeEnzy[70]=["BsmBI","CGTCTC(1/5)",0,"-",""];
    wdeEnzy[71]=["BsmFI","GGGAC(10/14)",0,"-",""];
    wdeEnzy[72]=["BsoBI","C^YCGRG",0,"-",""];
    wdeEnzy[73]=["Bsp1286I","GDGCH^C",0,"-",""];
    wdeEnzy[74]=["BspCNI","CTCAG(9/7)",0,"-",""];
    wdeEnzy[75]=["BspDI","AT^CGAT",0,"-",""];
    wdeEnzy[76]=["BspEI","T^CCGGA",0,"-",""];
    wdeEnzy[77]=["BspHI","T^CATGA",0,"-",""];
    wdeEnzy[78]=["BspMI","ACCTGC(4/8)",0,"-",""];
    wdeEnzy[79]=["BspQI","GCTCTTC(1/4)",0,"-",""];
    wdeEnzy[80]=["BsrI","ACTGG(1/-1)",0,"-",""];
    wdeEnzy[81]=["BsrBI","CCGCTC(-3/-3)",0,"-",""];
    wdeEnzy[82]=["BsrDI","GCAATG(2/0)",0,"-",""];
    wdeEnzy[83]=["BsrFI","R^CCGGY",0,"-",""];
    wdeEnzy[84]=["BsrGI","T^GTACA",0,"-",""];
    wdeEnzy[85]=["BssHII","G^CGCGC",0,"-",""];
    wdeEnzy[86]=["BssSI","CACGAG(-5/-1)",0,"-",""];
    wdeEnzy[87]=["BstAPI","GCANNNN^NTGC",0,"-",""];
    wdeEnzy[88]=["BstBI","TT^CGAA",0,"-",""];
    wdeEnzy[89]=["BstEII","G^GTNACC",0,"-",""];
    wdeEnzy[90]=["BstNI","CC^WGG",0,"-",""];
    wdeEnzy[91]=["BstUI","CG^CG",0,"-",""];
    wdeEnzy[92]=["BstXI","CCANNNNN^NTGG",0,"-",""];
    wdeEnzy[93]=["BstYI","R^GATCY",0,"-",""];
    wdeEnzy[94]=["BstZ17I","GTA^TAC",0,"-",""];
    wdeEnzy[95]=["Bsu36I","CC^TNAGG",0,"-",""];
    wdeEnzy[96]=["BtgI","C^CRYGG",0,"-",""];
    wdeEnzy[97]=["BtgZI","GCGATG(10/14)",0,"-",""];
    wdeEnzy[98]=["BtsI","GCAGTG(2/0)",0,"-",""];
    wdeEnzy[99]=["BtsIMutI","CAGTG(2/0)",0,"-",""];
    wdeEnzy[100]=["BtsCI","GGATG(2/0)",0,"-",""];
    wdeEnzy[101]=["Cac8I","GCN^NGC",0,"-",""];
    wdeEnzy[102]=["CfoI","GCG^C",0,"-",""];
    wdeEnzy[103]=["ClaI","AT^CGAT",0,"-",""];
    wdeEnzy[104]=["CviAII","C^ATG",0,"-",""];
    wdeEnzy[105]=["CviQI","G^TAC",0,"-",""];
    wdeEnzy[106]=["DdeI","C^TNAG",0,"-",""];
    wdeEnzy[107]=["DpnI","GA^TC",0,"-",""];
    wdeEnzy[108]=["DpnII","^GATC",0,"-",""];
    wdeEnzy[109]=["DraI","TTT^AAA",0,"-",""];
    wdeEnzy[110]=["DraIII","CACNNN^GTG",0,"-",""];
    wdeEnzy[111]=["DrdI","GACNNNN^NNGTC",0,"-",""];
    wdeEnzy[112]=["EaeI","Y^GGCCR",0,"-",""];
    wdeEnzy[113]=["EagI","C^GGCCG",0,"-",""];
    wdeEnzy[114]=["EarI","CTCTTC(1/4)",0,"-",""];
    wdeEnzy[115]=["EciI","GGCGGA(11/9)",0,"-",""];
    wdeEnzy[116]=["Eco47III","AGC^GCT",0,"-",""];
    wdeEnzy[117]=["EcoNI","CCTNN^NNNAGG",0,"-",""];
    wdeEnzy[118]=["EcoO109I","RG^GNCCY",0,"-",""];
    wdeEnzy[119]=["EcoP15I","CAGCAG(25/27)",0,"-",""];
    wdeEnzy[120]=["EcoRI","G^AATTC",0,"-",""];
    wdeEnzy[121]=["EcoRV","GAT^ATC",0,"-",""];
    wdeEnzy[122]=["Eco53kI","GAG^CTC",0,"-",""];
    wdeEnzy[123]=["FatI","^CATG",0,"-",""];
    wdeEnzy[124]=["FauI","CCCGC(4/6)",0,"-",""];
    wdeEnzy[125]=["Fnu4HI","GC^NGC",0,"-",""];
    wdeEnzy[126]=["FokI","GGATG(9/13)",0,"-",""];
    wdeEnzy[127]=["FseI","GGCCGG^CC",0,"-",""];
    wdeEnzy[128]=["FspI","TGC^GCA",0,"-",""];
    wdeEnzy[129]=["HaeII","RGCGC^Y",0,"-",""];
    wdeEnzy[130]=["HaeIII","GG^CC",0,"-",""];
    wdeEnzy[131]=["HgaI","GACGC(5/10)",0,"-",""];
    wdeEnzy[132]=["HhaI","GCG^C",0,"-",""];
    wdeEnzy[133]=["HinP1I","G^CGC",0,"-",""];
    wdeEnzy[134]=["HincII","GTY^RAC",0,"-",""];
    wdeEnzy[135]=["HindII","GTY^RAC",0,"-",""];
    wdeEnzy[136]=["HindIII","A^AGCTT",0,"-",""];
    wdeEnzy[137]=["HinfI","G^ANTC",0,"-",""];
    wdeEnzy[138]=["HpaI","GTT^AAC",0,"-",""];
    wdeEnzy[139]=["HpaII","C^CGG",0,"-",""];
    wdeEnzy[140]=["HphI","GGTGA(8/7)",0,"-",""];
    wdeEnzy[141]=["Hpy99I","CGWCG^",0,"-",""];
    wdeEnzy[142]=["Hpy166II","GTN^NAC",0,"-",""];
    wdeEnzy[143]=["Hpy188I","TCN^GA",0,"-",""];
    wdeEnzy[144]=["Hpy188III","TC^NNGA",0,"-",""];
    wdeEnzy[145]=["HpyAV","CCTTC(6/5)",0,"-",""];
    wdeEnzy[146]=["HpyCH4III","ACN^GT",0,"-",""];
    wdeEnzy[147]=["HpyCH4IV","A^CGT",0,"-",""];
    wdeEnzy[148]=["HpyCH4V","TG^CA",0,"-",""];
    wdeEnzy[149]=["KasI","G^GCGCC",0,"-",""];
    wdeEnzy[150]=["KpnI","GGTAC^C",0,"-",""];
    wdeEnzy[151]=["KspI","CCGC^GG",0,"-",""];
    wdeEnzy[152]=["MaeI","C^TAG",0,"-",""];
    wdeEnzy[153]=["MaeII","A^CGT",0,"-",""];
    wdeEnzy[154]=["MaeIII","^GTNAC",0,"-",""];
    wdeEnzy[155]=["MboI","^GATC",0,"-",""];
    wdeEnzy[156]=["MboII","GAAGA(8/7)",0,"-",""];
    wdeEnzy[157]=["MfeI","C^AATTG",0,"-",""];
    wdeEnzy[158]=["MluI","A^CGCGT",0,"-",""];
    wdeEnzy[159]=["MluCI","^AATT",0,"-",""];
    wdeEnzy[160]=["MluNI","TGG^CCA",0,"-",""];
    wdeEnzy[161]=["MlyI","GAGTC(5/5)",0,"-",""];
    wdeEnzy[162]=["MmeI","TCCRAC(20/18)",0,"-",""];
    wdeEnzy[163]=["MnlI","CCTC(7/6)",0,"-",""];
    wdeEnzy[164]=["MroI","T^CCGGA",0,"-",""];
    wdeEnzy[165]=["MscI","TGG^CCA",0,"-",""];
    wdeEnzy[166]=["MseI","T^TAA",0,"-",""];
    wdeEnzy[167]=["MslI","CAYNN^NNRTG",0,"-",""];
    wdeEnzy[168]=["MspI","C^CGG",0,"-",""];
    wdeEnzy[169]=["MspA1I","CMG^CKG",0,"-",""];
    wdeEnzy[170]=["MunI","C^AATTG",0,"-",""];
    wdeEnzy[171]=["MvaI","CC^WGG",0,"-",""];
    wdeEnzy[172]=["MvnI","CG^CG",0,"-",""];
    wdeEnzy[173]=["MwoI","GCNNNNN^NNGC",0,"-",""];
    wdeEnzy[174]=["NaeI","GCC^GGC",0,"-",""];
    wdeEnzy[175]=["NarI","GG^CGCC",0,"-",""];
    wdeEnzy[176]=["NciI","CC^SGG",0,"-",""];
    wdeEnzy[177]=["NcoI","C^CATGG",0,"-",""];
    wdeEnzy[178]=["NdeI","CA^TATG",0,"-",""];
    wdeEnzy[179]=["NdeII","^GATC",0,"-",""];
    wdeEnzy[180]=["NgoMIV","G^CCGGC",0,"-",""];
    wdeEnzy[181]=["NheI","G^CTAGC",0,"-",""];
    wdeEnzy[182]=["NlaIII","CATG^",0,"-",""];
    wdeEnzy[183]=["NlaIV","GGN^NCC",0,"-",""];
    wdeEnzy[184]=["NmeAIII","GCCGAG(21/19)",0,"-",""];
    wdeEnzy[185]=["NotI","GC^GGCCGC",0,"-",""];
    wdeEnzy[186]=["NruI","TCG^CGA",0,"-",""];
    wdeEnzy[187]=["NsiI","ATGCA^T",0,"-",""];
    wdeEnzy[188]=["NspI","RCATG^Y",0,"-",""];
    wdeEnzy[189]=["PacI","TTAAT^TAA",0,"-",""];
    wdeEnzy[190]=["PaeR7I","C^TCGAG",0,"-",""];
    wdeEnzy[191]=["PciI","A^CATGT",0,"-",""];
    wdeEnzy[192]=["PflFI","GACN^NNGTC",0,"-",""];
    wdeEnzy[193]=["PflMI","CCANNNN^NTGG",0,"-",""];
    wdeEnzy[194]=["PleI","GAGTC(4/5)",0,"-",""];
    wdeEnzy[195]=["PluTI","GGCGC^C",0,"-",""];
    wdeEnzy[196]=["PmeI","GTTT^AAAC",0,"-",""];
    wdeEnzy[197]=["PmlI","CAC^GTG",0,"-",""];
    wdeEnzy[198]=["PpuMI","RG^GWCCY",0,"-",""];
    wdeEnzy[199]=["PshAI","GACNN^NNGTC",0,"-",""];
    wdeEnzy[200]=["PsiI","TTA^TAA",0,"-",""];
    wdeEnzy[201]=["PspGI","^CCWGG",0,"-",""];
    wdeEnzy[202]=["PspOMI","G^GGCCC",0,"-",""];
    wdeEnzy[203]=["PspXI","VC^TCGAGB",0,"-",""];
    wdeEnzy[204]=["PstI","CTGCA^G",0,"-",""];
    wdeEnzy[205]=["PvuI","CGAT^CG",0,"-",""];
    wdeEnzy[206]=["PvuII","CAG^CTG",0,"-",""];
    wdeEnzy[207]=["RsaI","GT^AC",0,"-",""];
    wdeEnzy[208]=["RsrII","CG^GWCCG",0,"-",""];
    wdeEnzy[209]=["SacI","GAGCT^C",0,"-",""];
    wdeEnzy[210]=["SacII","CCGC^GG",0,"-",""];
    wdeEnzy[211]=["SalI","G^TCGAC",0,"-",""];
    wdeEnzy[212]=["SapI","GCTCTTC(1/4)",0,"-",""];
    wdeEnzy[213]=["Sau96I","G^GNCC",0,"-",""];
    wdeEnzy[214]=["Sau3AI","^GATC",0,"-",""];
    wdeEnzy[215]=["SbfI","CCTGCA^GG",0,"-",""];
    wdeEnzy[216]=["ScaI","AGT^ACT",0,"-",""];
    wdeEnzy[217]=["ScrFI","CC^NGG",0,"-",""];
    wdeEnzy[218]=["SexAI","A^CCWGGT",0,"-",""];
    wdeEnzy[219]=["SfaNI","GCATC(5/9)",0,"-",""];
    wdeEnzy[220]=["SfcI","C^TRYAG",0,"-",""];
    wdeEnzy[221]=["SfoI","GGC^GCC",0,"-",""];
    wdeEnzy[222]=["SfuI","TT^CGAA",0,"-",""];
    wdeEnzy[223]=["SgrAI","CR^CCGGYG",0,"-",""];
    wdeEnzy[224]=["SmaI","CCC^GGG",0,"-",""];
    wdeEnzy[225]=["SmlI","C^TYRAG",0,"-",""];
    wdeEnzy[226]=["SnaBI","TAC^GTA",0,"-",""];
    wdeEnzy[227]=["SpeI","A^CTAGT",0,"-",""];
    wdeEnzy[228]=["SphI","GCATG^C",0,"-",""];
    wdeEnzy[229]=["SrfI","GCCC^GGGC",0,"-",""];
    wdeEnzy[230]=["SspI","AAT^ATT",0,"-",""];
    wdeEnzy[231]=["StuI","AGG^CCT",0,"-",""];
    wdeEnzy[232]=["StyI","C^CWWGG",0,"-",""];
    wdeEnzy[233]=["StyD4I","^CCNGG",0,"-",""];
    wdeEnzy[234]=["SwaI","ATTT^AAAT",0,"-",""];
    wdeEnzy[235]=["TaqI","T^CGA",0,"-",""];
    wdeEnzy[236]=["TfiI","G^AWTC",0,"-",""];
    wdeEnzy[237]=["Tru9I","T^TAA",0,"-",""];
    wdeEnzy[238]=["TseI","G^CWGC",0,"-",""];
    wdeEnzy[239]=["Tsp45I","^GTSAC",0,"-",""];
    wdeEnzy[240]=["TspMI","C^CCGGG",0,"-",""];
    wdeEnzy[241]=["TspRI","CASTGNN^",0,"-",""];
    wdeEnzy[242]=["Tth111I","GACN^NNGTC",0,"-",""];
    wdeEnzy[243]=["XbaI","T^CTAGA",0,"-",""];
    wdeEnzy[244]=["XhoI","C^TCGAG",0,"-",""];
    wdeEnzy[245]=["XmaI","C^CCGGG",0,"-",""];
    wdeEnzy[246]=["XmnI","GAANN^NNTTC",0,"-",""];
    wdeEnzy[247]=["ZraI","GAC^GTC",0,"-",""];
    wdeSetDamDcmMeth();
}

