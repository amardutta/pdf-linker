#!/usr/bin/env python3
"""
FeelFirst PDF Linker - Native GoTo Finaliser
Converts Acrobat TEST link annotations created by FeelFirst PDF Linker into
native PDF /GoTo actions, removes their visible red borders, and writes a
separate *_FINAL.pdf file.

Requires: Python 3.9+ and pypdf (pip install pypdf)
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

try:
    from pypdf import PdfReader, PdfWriter
    from pypdf.generic import (
        ArrayObject, DictionaryObject, NameObject, NumberObject, FloatObject
    )
except ImportError:
    print("Missing dependency: pypdf")
    print("Install it with: py -m pip install --upgrade pypdf")
    sys.exit(2)

JS_TARGET_RE = re.compile(
    r"""^\s*this\s*\.\s*pageNum\s*=\s*(\d+)\s*;?\s*$""",
    re.IGNORECASE
)


def deref(obj):
    try:
        return obj.get_object()
    except Exception:
        return obj


def get_js(action):
    action = deref(action)
    if not isinstance(action, dict):
        return None
    js = action.get("/JS")
    if js is None:
        return None
    js = deref(js)
    if isinstance(js, bytes):
        try:
            return js.decode("utf-8")
        except UnicodeDecodeError:
            return js.decode("latin-1", errors="replace")
    return str(js)


def unique_output_path(source: Path) -> Path:
    candidate = source.with_name(source.stem + "_FINAL" + source.suffix)
    if not candidate.exists():
        return candidate
    n = 2
    while True:
        candidate = source.with_name(f"{source.stem}_FINAL_{n}{source.suffix}")
        if not candidate.exists():
            return candidate
        n += 1


def finalise(source: Path, output: Path | None = None, password: str | None = None):
    if not source.exists() or not source.is_file():
        raise FileNotFoundError(f"Input PDF not found: {source}")
    if source.suffix.lower() != ".pdf":
        raise ValueError("The input file must be a PDF.")

    reader = PdfReader(str(source), strict=False)
    if reader.is_encrypted:
        if not password:
            raise ValueError("The PDF is encrypted. Supply its password using --password.")
        if reader.decrypt(password) == 0:
            raise ValueError("The supplied PDF password was not accepted.")

    page_count = len(reader.pages)
    writer = PdfWriter()
    writer.clone_document_from_reader(reader)

    converted = 0
    js_link_actions = 0
    unrecognised = []
    invalid_targets = []
    native_goto_before = 0

    # Work on the cloned writer pages so all edits are reflected in output.
    for page_index, page in enumerate(writer.pages):
        annots = page.get("/Annots")
        if annots is None:
            continue
        annots = deref(annots)

        for annot_ref in annots:
            annot = deref(annot_ref)
            if not isinstance(annot, dict) or str(annot.get("/Subtype", "")) != "/Link":
                continue

            action = deref(annot.get("/A")) if annot.get("/A") is not None else None
            if not isinstance(action, dict):
                if annot.get("/Dest") is not None:
                    native_goto_before += 1
                continue

            action_type = str(action.get("/S", ""))
            if action_type == "/GoTo":
                native_goto_before += 1
                continue
            if action_type != "/JavaScript":
                continue

            js_link_actions += 1
            code = get_js(action) or ""
            match = JS_TARGET_RE.match(code)
            if not match:
                unrecognised.append((page_index + 1, code[:180].replace("\n", " ")))
                continue

            target_page = int(match.group(1))  # Acrobat pageNum is zero-based.
            if target_page < 0 or target_page >= page_count:
                invalid_targets.append((page_index + 1, target_page, page_count))
                continue

            target_ref = writer.pages[target_page].indirect_reference
            if target_ref is None:
                invalid_targets.append((page_index + 1, target_page, page_count))
                continue

            destination = ArrayObject([
                target_ref,
                NameObject("/Fit")
            ])
            goto_action = DictionaryObject()
            goto_action[NameObject("/S")] = NameObject("/GoTo")
            goto_action[NameObject("/D")] = destination
            annot[NameObject("/A")] = goto_action

            # Keep the reviewed rectangle exactly as saved, but suppress its
            # red outline in the final production PDF.
            annot[NameObject("/Border")] = ArrayObject([
                NumberObject(0), NumberObject(0), NumberObject(0)
            ])
            annot[NameObject("/BS")] = DictionaryObject({
                NameObject("/Type"): NameObject("/Border"),
                NameObject("/W"): NumberObject(0),
                NameObject("/S"): NameObject("/S"),
            })
            if NameObject("/C") in annot:
                del annot[NameObject("/C")]

            converted += 1

    if unrecognised or invalid_targets:
        details = []
        if unrecognised:
            details.append(f"{len(unrecognised)} JavaScript Link action(s) were not in the expected FeelFirst pageNum format.")
        if invalid_targets:
            details.append(f"{len(invalid_targets)} link(s) pointed outside the PDF page range.")
        raise RuntimeError(
            "No output was written because not all JavaScript Link annotations "
            "could be converted safely.\n"
            + "\n".join(details)
            + "\nUnrecognised actions (source PDF page, action): "
            + repr(unrecognised[:10])
            + "\nInvalid targets (source PDF page, zero-based target, page count): "
            + repr(invalid_targets[:10])
        )

    if js_link_actions == 0:
        raise RuntimeError("No JavaScript Link annotations were found. This does not look like a FeelFirst TEST review PDF.")

    if converted != js_link_actions:
        raise RuntimeError(
            f"Safety check failed: found {js_link_actions} JavaScript Link actions "
            f"but converted {converted}. No output was written."
        )

    if output is None:
        output = unique_output_path(source)
    else:
        output = output.resolve()
        if output.exists():
            raise FileExistsError(f"Refusing to overwrite an existing output file: {output}")

    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("wb") as stream:
        writer.write(stream)

    # Reopen and independently verify the saved PDF.
    check = PdfReader(str(output), strict=False)
    verify_goto = 0
    verify_js_links = 0
    verify_red_borders = 0

    for page in check.pages:
        annots = page.get("/Annots")
        if annots is None:
            continue
        for annot_ref in deref(annots):
            annot = deref(annot_ref)
            if not isinstance(annot, dict) or str(annot.get("/Subtype", "")) != "/Link":
                continue
            action = deref(annot.get("/A")) if annot.get("/A") is not None else None
            if isinstance(action, dict):
                atype = str(action.get("/S", ""))
                if atype == "/GoTo":
                    verify_goto += 1
                elif atype == "/JavaScript":
                    verify_js_links += 1
            border = annot.get("/Border")
            if border is not None:
                b = list(deref(border))
                if len(b) >= 3 and float(b[2]) > 0:
                    verify_red_borders += 1

    if verify_goto < converted or verify_js_links:
        try:
            output.unlink()
        except Exception:
            pass
        raise RuntimeError(
            "Post-save verification failed. The output was removed if possible. "
            f"Converted={converted}, native GoTo verified={verify_goto}, "
            f"JavaScript Link actions remaining={verify_js_links}."
        )

    return {
        "output": output,
        "converted": converted,
        "native_goto_before": native_goto_before,
        "javascript_link_actions_before": js_link_actions,
        "native_goto_after": verify_goto,
        "javascript_link_actions_after": verify_js_links,
        "visible_borders_after": verify_red_borders,
        "pages": page_count,
    }


def main():
    parser = argparse.ArgumentParser(
        description="Convert FeelFirst TEST JavaScript links to native PDF GoTo links."
    )
    parser.add_argument("input", nargs="?", help="Reviewed *_REVIEW.pdf file")
    parser.add_argument("-o", "--output", help="Optional output path. Must not already exist.")
    parser.add_argument("--password", help="Password for an encrypted input PDF.")
    args = parser.parse_args()

    if args.input:
        source = Path(args.input).expanduser().resolve()
    else:
        try:
            import tkinter as tk
            from tkinter import filedialog
            root = tk.Tk()
            root.withdraw()
            chosen = filedialog.askopenfilename(
                title="Select the reviewed FeelFirst PDF",
                filetypes=[("PDF files", "*.pdf")]
            )
            root.destroy()
            if not chosen:
                print("Cancelled. No files changed.")
                return 1
            source = Path(chosen).resolve()
        except Exception as exc:
            print(f"Could not open file picker: {exc}")
            print("Run with the input PDF path as an argument.")
            return 2

    output = Path(args.output).expanduser().resolve() if args.output else None
    result = finalise(source, output, args.password)

    print("\nFEELFIRST PDF LINKER - FINALISATION REPORT")
    print("------------------------------------------")
    print(f"Input:                              {source}")
    print(f"Output:                             {result['output']}")
    print(f"PDF pages:                          {result['pages']}")
    print(f"JavaScript Link actions converted:  {result['converted']}")
    print(f"Native GoTo actions before:         {result['native_goto_before']}")
    print(f"Native GoTo actions after:          {result['native_goto_after']}")
    print(f"JavaScript Link actions remaining:  {result['javascript_link_actions_after']}")
    print(f"Visible Link borders remaining:     {result['visible_borders_after']}")
    print("\nSUCCESS: converted links are native PDF /GoTo actions.")
    print("The input review PDF was not modified.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"\nFINALISATION FAILED: {exc}")
        print("The input review PDF has not been modified.")
        raise SystemExit(1)
