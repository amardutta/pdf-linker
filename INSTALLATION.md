# FeelFirst PDF Linker v1.3.2 --- Installation

This guide covers the two components of FeelFirst PDF Linker:

1.  The Acrobat JavaScript detection and review script.
2.  The Python finaliser, which converts the reviewed test links into
    native PDF GoTo links.

## 1. System requirements

### Detection and review

-   Windows with Adobe Acrobat Pro.
-   A PDF containing selectable text. Run OCR first if the PDF consists
    of scanned page images.
-   Work on a copy of the PDF. The script creates a separate
    `_REVIEW.pdf` copy, but the original working document should still
    be backed up.

Adobe Acrobat Reader is not sufficient for creating and editing the link
annotations used by this workflow.

### Finalisation

-   Windows with Python 3.10 or later.
-   The `pypdf` Python package.
-   The standard Python Tkinter component for the file-selection dialog.
    It is normally included with the standard Windows Python installer.

## 2. Download the project files

Download the Acrobat script and Python finaliser from the repository:

-   `FeelFirst_PDF_Linker_v1.3.2.js`
-   `FeelFirst_PDF_Linker_Finalise.py`

Save both files in a convenient folder. For example:

`C:\FeelFirst\PDF-Linker\`

Do not rename the files unless you also update any instructions that
refer to their names.

## 3. Install Python

If Python 3.10 or later is not already installed:

1.  Download Python for Windows from
    [python.org](https://www.python.org/downloads/).
2.  Run the installer.
3.  Enable the option to add Python to PATH, if offered.
4.  Complete the installation.

Open Command Prompt and check the installation:

``` cmd
py --version
```

The reported version should be Python 3.10 or later.

## 4. Install pypdf

In Command Prompt, run:

``` cmd
py -m pip install --upgrade pypdf
```

Wait for the installation to complete.

You can check that pypdf is available with:

``` cmd
py -m pip show pypdf
```

## 5. Prepare Adobe Acrobat Pro

1.  Open Adobe Acrobat Pro.
2.  Open the assembled book PDF.
3.  Confirm that the text in the contents pages and index can be
    selected. If the pages are scanned images, perform OCR before
    continuing.
4.  Save a working copy of the PDF in a suitable folder.

The script uses physical PDF page numbers for the pages to scan. These
are the page positions in the PDF file, counted from 1, and may differ
from the printed page numbers.

## 6. Verify the installation

The Acrobat script is run from Acrobat's JavaScript Console. On Windows,
press `Ctrl+J` to open the console.

The complete script can be pasted into the console and executed.
Alternatively, it can be installed as a document-level script and
`FeelFirstPDFLinker.run()` called from the console.

The Python finaliser can be run by double-clicking its associated
command or, more reliably, from Command Prompt:

``` cmd
py "C:\FeelFirst\PDF-Linker\FeelFirst_PDF_Linker_Finalise.py"
```

If the file is in the current Command Prompt folder, this shorter
command is sufficient:

``` cmd
py FeelFirst_PDF_Linker_Finalise.py
```

The finaliser opens a file-selection dialog if no input PDF path is
supplied.

## 7. Important limitations

-   The Acrobat component requires Acrobat Pro; Reader cannot create the
    required link annotations.
-   The source PDF must contain selectable text. OCR scanned pages
    before running the detector.
-   The finaliser is designed for the JavaScript Link actions created by
    FeelFirst PDF Linker. It does not remove unrelated document-level
    JavaScript, page actions, form scripts or JavaScript in other
    annotation types.
-   The finaliser refuses to write an output if it finds unrecognised
    JavaScript Link actions or invalid target pages.
-   Keep the original PDF and the reviewed PDF until the final output
    has been checked.

For operating instructions, see [USER_GUIDE.md](USER_GUIDE.md).
