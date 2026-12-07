# Changelog

All notable changes to FeelFirst PDF Linker are documented here.

## \[1.3.2\] --- Initial public project release

### Added

-   Automatic saving of a separate `_REVIEW.pdf` copy after detection,
    when one or more links have been created.
-   Protection against repeating the `_REVIEW` suffix when the source
    filename already has that suffix.
-   A separate Python finalisation utility to convert supported
    FeelFirst JavaScript Link actions into native PDF `/GoTo` actions.
-   Post-save verification of converted native links and remaining
    JavaScript Link actions.
-   Automatic selection of a non-conflicting output filename; existing
    output files are not overwritten.

### Detection and parsing

-   Detection of index and TOC/front matter page references.
-   Support for abbreviated Arabic page ranges, linking the visible
    endpoints.
-   Support for note references such as `143n6`, linking the page number
    only.
-   Support for comma- and semicolon-separated index references.
-   TOC/front matter detection of final Arabic or Roman page labels
    following dotted leaders or substantial horizontal gaps.
-   Support for multiple TOC/front matter source-page ranges.
-   Three-column index processing.
-   Configurable running-head exclusion for index pages.
-   Pagination mapping using a user-supplied offset, with PDF Page
    Labels used as a fallback for Roman-numbered references.
-   Review-first workflow using visible rectangles and temporary test
    links.

### Notes

-   The Acrobat component requires Adobe Acrobat Pro and a PDF with
    selectable text.
-   The Python finaliser requires Python and `pypdf`.
-   The finaliser converts only the expected FeelFirst JavaScript Link
    action format. It does not remove unrelated JavaScript elsewhere in
    a PDF.
-   Human review of the generated rectangles and link destinations is
    required before finalisation.

------------------------------------------------------------------------

This is the initial public changelog. Future releases will document
fixes, changes and additions here.
