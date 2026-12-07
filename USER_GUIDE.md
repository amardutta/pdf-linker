# FeelFirst PDF Linker v1.3.2 --- User Guide

## 1. Overview

FeelFirst PDF Linker automates the creation of internal hyperlinks in
book PDFs, particularly:

-   Tables of contents and other front matter lists.
-   Lists of figures and tables.
-   Back-of-book indexes.

The workflow has two stages:

1.  **Detection and review:** Acrobat JavaScript identifies candidate
    references and creates visible review rectangles with temporary test
    links. A separate `_REVIEW.pdf` copy is saved.
2.  **Finalisation:** A Python utility converts the supported JavaScript
    link actions in the reviewed PDF into native PDF `/GoTo` actions and
    removes the visible red borders. It writes a separate `_FINAL.pdf`
    file.

Human review is an essential part of the process. The detector is
designed to favour recall: it may flag some numbers that are not genuine
references so that reviewers can remove false positives, rather than
risk missing genuine references.

## 2. Before you begin

1.  Assemble the complete book PDF, including prelims, chapters and end
    matter.
2.  Keep an untouched backup of the assembled PDF.
3.  Open the working copy in Adobe Acrobat Pro.
4.  Confirm that the relevant text is selectable. OCR scanned pages
    before running the script.
5.  Identify the physical PDF pages containing the contents pages, lists
    and/or index.

**Physical PDF page number** means the page's position in the PDF file,
counted from 1. It is not necessarily the printed page number shown on
the page.

## 3. Run the Acrobat detector

1.  Open the assembled working PDF in Acrobat Pro.
2.  Press `Ctrl+J` to open the JavaScript Console.
3.  Open `FeelFirst_PDF_Linker_v1.3.2.js` in a text editor.
4.  Copy the complete contents of the file.
5.  Paste the code into the Acrobat JavaScript Console and execute it.

The script starts and displays a sequence of prompts.

### 3.1 Choose what to link

Enter one of:

-   `INDEX` --- scan index pages.
-   `TOC` --- scan contents and front matter lists.
-   `BOTH` --- scan both.

### 3.2 Specify the pagination arrangement

Choose the option that matches the book:

**1 --- Roman-numbered prelims followed by Arabic numbering**

Enter the physical PDF page on which printed Arabic page 1 begins. For
example, if printed page 1 is physical PDF page 15, enter `15`. The
script calculates an offset of 14.

**2 --- Arabic numbering from the beginning**

Use this when printed Arabic page 1 corresponds to physical PDF page 1.
The offset is zero.

**3 --- Custom offset**

Enter:

`physical PDF page number minus printed page number`

For example, if physical PDF page 159 is printed page 144, enter `15`.
Use a minus sign if the printed page number is ahead of the physical PDF
sequence.

Take care with this setting. An incorrect offset can send links to the
wrong pages.

### 3.3 Specify the source pages to scan

For TOC/front matter mode, enter the physical PDF page range or ranges.
Examples:

-   `3-6`
-   `3-4,7-9,12`

For index mode, enter the physical PDF page range, for example:

-   `180-195`

Leave the field blank only if you deliberately want the script to scan
all pages.

### 3.4 Specify the index running-head position

If index pages are being scanned, choose the option that matches the
running head:

1.  Top of every page.
2.  Bottom of every page.
3.  Bottom on the first selected page, top on subsequent pages.
4.  Do not exclude a running-head line.

This setting excludes the selected running-head line from
index-reference detection.

### 3.5 Select the run mode

Enter `TEST`.

The `FINAL` option is disabled in this version. The production workflow
uses the separate Python finaliser to create native PDF destinations.

### 3.6 Confirm the scan

Check the preview carefully. Confirm the selected mode, pagination
offset, source-page ranges and running-head setting before proceeding.

The script scans the selected pages and displays a summary:

-   Links created.
-   Existing or duplicate references skipped.
-   Unmatched or out-of-range references.
-   Ambiguous Roman-label references.
-   Errors.

The detailed log remains available in the Acrobat JavaScript Console by
entering:

``` javascript
FeelFirstPDFLinker.getLog()
```

The script retains the log in memory rather than printing every
candidate to the console.

## 4. Locate the review PDF

When at least one link has been created, the script attempts to save a
separate review copy beside the source PDF. It appends `_REVIEW` to the
filename.

For example:

-   Source: `Book_Title.pdf`
-   Review copy: `Book_Title_REVIEW.pdf`

The original source PDF on disk is not overwritten by this save
operation.

If Acrobat cannot save the review copy automatically, use **File \> Save
As** and save a separate copy with the `_REVIEW` suffix.

## 5. Review and correct the links

Open the `_REVIEW.pdf` file in Acrobat Pro.

Inspect every selected contents page, list and index page. The red
rectangles show the detected link areas.

During review:

-   Check that each rectangle covers the intended page reference.
-   Adjust rectangles that are too wide, too narrow or misplaced.
-   Delete rectangles around false positives.
-   Check that the link points to the correct destination page.
-   Pay particular attention to abbreviated ranges, Roman-numbered
    references, note references and page transitions.
-   Save the reviewed PDF after making corrections.

Examples of parsing behaviour include:

-   `134–52` links the two visible endpoints: 134 and 152.
-   `143n6` links 143, not the note identifier `n6`.
-   In TOC mode, a final Arabic or Roman page label is detected when
    preceded by a dotted leader or a substantial horizontal gap.
-   Index detection is recall-first and can deliberately flag some
    non-reference numbers for manual review.

Do not skip the review stage. The detector is an aid to production, not
a substitute for checking the links.

## 6. Finalise the reviewed PDF

After completing the review and saving the `_REVIEW.pdf` file:

1.  Open Command Prompt.
2.  Change to the folder containing the Python finaliser, if necessary.
3.  Run:

``` cmd
py FeelFirst_PDF_Linker_Finalise.py
```

4.  In the file-selection dialog, choose the reviewed `_REVIEW.pdf`
    file.
5.  Wait for the finalisation report.

The finaliser creates a separate output file. For example:

-   Input: `Book_Title_REVIEW.pdf`
-   Output: `Book_Title_REVIEW_FINAL.pdf`

If that output filename already exists, the utility chooses a new
numbered filename rather than overwriting it.

### 6.1 What the finaliser does

For each Link annotation containing a JavaScript action in the expected
FeelFirst format (`this.pageNum = N;`), the finaliser:

-   Checks that the target page is within the PDF.
-   Replaces the JavaScript action with a native PDF `/GoTo` action.
-   Preserves the reviewed rectangle coordinates.
-   Removes the visible red border styling.
-   Writes a separate output PDF.
-   Reopens the output and verifies the converted links.

If it encounters an unrecognised JavaScript Link action or an invalid
target page, it stops without writing an output file.

## 7. Check the final PDF

Read the finalisation report. The important checks are:

-   JavaScript Link actions converted.
-   Native GoTo actions after conversion.
-   JavaScript Link actions remaining --- expected to be zero for the
    converted links.
-   Visible Link borders remaining --- expected to be zero for the
    converted links.

Open the `_FINAL.pdf` file in Acrobat Pro or Reader and test
representative links throughout the document.

Also test the PDF in other viewers, such as Chrome and Edge. Native
`/GoTo` actions are intended to improve compatibility with non-Adobe
viewers, but viewer behaviour can vary. Do not release the PDF until it
has been checked in the viewers and environments relevant to your users.

## 8. File management

Retain the files in a clear sequence:

1.  Original assembled PDF.
2.  `_REVIEW.pdf` --- the file with visible review boxes, after human
    correction.
3.  `_REVIEW_FINAL.pdf` --- the finalised PDF with native links.

Keep the review copy and finalisation report until the final PDF has
passed quality control.

## 9. Troubleshooting

### Acrobat cannot find selectable text

The PDF may contain scanned page images. Run OCR in Acrobat and confirm
that the text can be selected before running PDF Linker.

### The links point to the wrong pages

Check the pagination choice and offset. Confirm the physical PDF page on
which printed Arabic page 1 begins, or recalculate the custom offset.

### The review copy was not saved automatically

Use Acrobat's **File \> Save As** command and append `_REVIEW` to the
filename. Do not overwrite the original source PDF.

### The finaliser reports that pypdf is missing

Run:

``` cmd
py -m pip install --upgrade pypdf
```

### The finaliser reports unrecognised JavaScript Link actions

The finaliser only converts the expected FeelFirst `this.pageNum = N;`
Link action format. Do not attempt to bypass this safety check. Retain
the input PDF and investigate the reported actions.

### The finaliser reports invalid target pages

Return to the review PDF and check the affected links and pagination
mapping. Correct the review PDF and run the finaliser again.

## 10. Important scope limitation

The finaliser converts the supported JavaScript actions attached to Link
annotations created by this workflow. It does not claim to remove every
possible JavaScript action elsewhere in a PDF, including document-level
scripts, page actions, form scripts or scripts attached to other
annotation types.

Always inspect and test the final PDF before distribution.
