# PDF Linker

### Automating internal hyperlinks in PDF contents pages and indexes

PDF Linker is a utility designed to automate the creation of internal hyperlinks in book PDFs, particularly contents pages, lists of figures and tables, and back-of-book indexes.

The project addresses a familiar publishing production challenge: manually identifying and linking hundreds or thousands of page references is time-consuming, repetitive and prone to error.

PDF Linker combines automated reference detection with a human-controlled review process, allowing publishing professionals to inspect and correct hyperlink placements before producing the final PDF.

## Key Features

- **Automated reference detection:** Identifies page references in contents pages and indexes.
- **Abbreviated page ranges:** Recognises references such as `134–52` and resolves the correct destination pages.
- **Note references:** Handles references such as `143n6`, linking the page number rather than the note identifier.
- **Multiple page ranges:** Supports contents pages, lists of figures and lists of tables.
- **Roman numeral pagination:** Supports relevant Roman numeral page references in front matter.
- **Multi-column indexes:** Supports index layouts with multiple columns.
- **Visual review:** Creates visible review boxes so users can inspect and adjust detected hyperlinks.
- **Native PDF hyperlinks:** Includes a separate finalisation utility that converts supported JavaScript link actions into native PDF GoTo destinations.

## How It Works

PDF Linker uses a two-stage workflow.

**Stage 1 – Detection and review**

An Adobe Acrobat JavaScript utility identifies page references, creates hyperlink annotations and saves a separate review copy with visible boxes.

**Stage 2 – Finalisation**

A Python utility processes the reviewed PDF, converts supported JavaScript link actions into native PDF GoTo actions and removes the visible review borders.

The original PDF and review copy remain unchanged by the finalisation process.

## Requirements

- Adobe Acrobat Pro for the detection and review stage.
- Python 3.10 or later for the finalisation utility.
- The `pypdf` Python package.

Refer to the installation documentation for detailed instructions.

## Project Status

PDF Linker is an actively developed project. The detection engine and native-link finalisation workflow have been tested on production PDFs.

Manual review remains an essential part of the workflow. Automated detection is intended to identify potential references for human verification rather than replace editorial and production quality control.

## Documentation

Detailed installation instructions, operating procedures and troubleshooting guidance will be provided in the documentation folder.

## Feedback and Contributions

Suggestions, bug reports and ideas for improving publishing workflows are welcome.

If you work in publishing, editorial production, typesetting or book manufacturing and encounter similar challenges, I would be interested in hearing from you.

## About the Project

PDF Linker is an independent project developed by Amarjyoti Dutta, a publishing professional exploring the use of AI-assisted software development to solve practical problems in publishing.

*Building practical tools for publishing, one problem at a time.*
