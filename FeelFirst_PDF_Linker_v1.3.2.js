/*
    FeelFirst PDF Linker v1.3.2
    Adobe Acrobat Pro JavaScript

    Purpose
    -------
    Add internal hyperlinks to TOC page numbers and index page references
    in one assembled PDF (prelims + chapters + end matter).

    Important
    ---------
    - Requires Adobe Acrobat Pro. Reader cannot create/edit link annotations.
    - The PDF must contain selectable text. OCR scanned pages before running.
    - Source-page ranges are PHYSICAL PDF page numbers (1-based).
    - Arabic target page references are resolved using a user-supplied
      pagination offset; PDF Page Labels are not required.
    - Roman-numbered target references, if present, use PDF Page Labels as
      a fallback because their sequence cannot be derived from an Arabic offset.
    - Work on a COPY first.

    Parsing
    -------
    - Index references use recall-first detection of standalone numeric/multi-character Roman
      tokens anywhere in a reconstructed index line. False positives are
      intentionally accepted for manual review.
    - Comma/semicolon-separated references are supported.
    - Both visible endpoints of a range are linked, not every page in it.
    - Abbreviated Arabic ranges: 134-52 => 134 and 152.
    - Note references: 143n6 => link 143 only; n6 is excluded.
    - TOC/front matter mode links the final Arabic/Roman page label on a line
      when a dotted leader or substantial horizontal gap precedes it.
    - TOC mode accepts single-character Roman labels (i, v, x); Index mode
      continues to reject single-character Roman tokens.
    - TOC/front matter source pages may be entered as multiple physical ranges,
      for example 4-5,8-11,15-16.

    Run
    ---
    Open Acrobat's JavaScript Console (Ctrl+J on Windows), paste this file's
    contents into the console and execute. Alternatively load it as a
    document-level script and call FeelFirstPDFLinker.run() from the console.

    Version: 1.3.1
*/

var FeelFirstPDFLinker = (function () {
    var VERSION = "1.3.2";
    var LOG = [];
    var STATS = { created: 0, skipped: 0, unmatched: 0, ambiguous: 0, errors: 0 };
    var PAGINATION = { mode: "roman", offset: 0, description: "" };
    var ADDED_RECTS = {};
    var PREVIEW_BORDERS = true;

    function log(s) {
        // Retain the detailed log in memory. Printing every candidate can
        // overwhelm Acrobat's console on long indexes.
        LOG.push(String(s));
    }

    function alertMsg(s) {
        app.alert({ cMsg: String(s), cTitle: "FeelFirst PDF Linker", nIcon: 3, nType: 0 });
    }

    function ask(prompt, defaultValue) {
        var v = app.response({
            cQuestion: prompt,
            cTitle: "FeelFirst PDF Linker",
            cDefault: defaultValue === undefined ? "" : String(defaultValue),
            bPassword: false
        });
        if (v === null || v === undefined) return null;
        return String(v).replace(/^\s+|\s+$/g, "");
    }

    function normaliseLabel(s) {
        return String(s).replace(/^\s+|\s+$/g, "").toLowerCase();
    }

    function isRoman(s) {
        return /^[ivxlcdm]+$/i.test(String(s));
    }

    function expandRange(start, end) {
        if (/^\d+$/.test(start) && /^\d+$/.test(end) && end.length < start.length) {
            var prefix = start.substring(0, start.length - end.length);
            var expanded = prefix + end;
            if (parseInt(expanded, 10) < parseInt(start, 10)) {
                expanded = String(parseInt(expanded, 10) + Math.pow(10, end.length));
            }
            return expanded;
        }
        return end;
    }

    function parsePhysicalRange(input, pageCount) {
        if (!input) return { start: 0, end: pageCount - 1 };
        var m = input.match(/^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/);
        if (!m) throw new Error("Enter a physical PDF page range such as 1-4, or leave it blank for all pages.");
        var a = parseInt(m[1], 10) - 1;
        var b = m[2] ? parseInt(m[2], 10) - 1 : a;
        if (a < 0 || b < a || b >= pageCount) {
            throw new Error("The source-page range is outside this PDF. It contains " + pageCount + " pages.");
        }
        return { start: a, end: b };
    }

    function parsePhysicalRanges(input, pageCount) {
        if (!input) return [{ start: 0, end: pageCount - 1 }];
        var parts = String(input).split(","), ranges = [], i, m, a, b;
        for (i = 0; i < parts.length; i++) {
            m = parts[i].match(/^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/);
            if (!m) throw new Error("Enter ranges separated by commas, for example 4-5,8-11,15-16.");
            a = parseInt(m[1], 10) - 1;
            b = m[2] ? parseInt(m[2], 10) - 1 : a;
            if (a < 0 || b < a || b >= pageCount)
                throw new Error("A source-page range is outside this PDF. It contains " + pageCount + " pages.");
            ranges.push({ start: a, end: b });
        }
        return ranges;
    }

    function buildPageLabelMap(doc) {
        var map = {}, i, label, key;
        for (i = 0; i < doc.numPages; i++) {
            label = "";
            try { label = doc.getPageLabel(i); } catch (e) {}
            if (label === null || label === undefined || label === "") {
                // No reliable fallback to physical page numbers: a PDF may
                // contain front matter, Roman labels or inserted pages.
                continue;
            }
            key = normaliseLabel(label);
            if (!map[key]) map[key] = [];
            map[key].push({ page: i, label: String(label) });
        }
        return map;
    }

    function resolveLabel(map, label) {
        var found = map[normaliseLabel(label)] || [];
        if (found.length === 1) return { page: found[0].page, status: "Match", label: found[0].label };
        if (found.length > 1) return { page: -1, status: "Ambiguous", label: label };
        return { page: -1, status: "Unmatched", label: label };
    }

    function resolveDestination(doc, map, printedReference, offset) {
        var ref = String(printedReference);
        var physicalOneBased, physicalZeroBased, labelMatch;

        // Arabic references are resolved by the pagination offset selected
        // by the user. Physical page 1 = printed page + offset.
        if (/^\d+$/.test(ref)) {
            physicalOneBased = parseInt(ref, 10) + offset;
            physicalZeroBased = physicalOneBased - 1;
            if (physicalOneBased < 1 || physicalOneBased > doc.numPages) {
                return {
                    page: -1,
                    status: "OutOfRange",
                    label: ref,
                    physical: physicalOneBased
                };
            }
            return {
                page: physicalZeroBased,
                status: "Match",
                label: ref,
                physical: physicalOneBased
            };
        }

        // Roman-numbered references cannot be inferred from an Arabic offset.
        // Use PDF Page Labels only for this less common case.
        if (isRoman(ref)) {
            labelMatch = resolveLabel(map, ref);
            if (labelMatch.status === "Match") {
                labelMatch.physical = labelMatch.page + 1;
                return labelMatch;
            }
            return labelMatch;
        }
        return { page: -1, status: "Unmatched", label: ref };
    }

    function flattenQuads(q) {
        var a = [], i, j;
        if (!q) return a;
        if (typeof q.length === "number") {
            for (i = 0; i < q.length; i++) {
                if (typeof q[i] === "number") a.push(Number(q[i]));
                else if (q[i] && typeof q[i].length === "number") {
                    for (j = 0; j < q[i].length; j++) a.push(Number(q[i][j]));
                }
            }
        }
        return a;
    }

    function wordRect(doc, page, wordIndex) {
        // getPageNthWordQuads returns default user-space coordinates.
        // addLink requires rotated user-space coordinates.
        var raw = doc.getPageNthWordQuads(page, wordIndex);
        var m = (new Matrix2D).fromRotated(doc, page);
        var transformed = m.invert().transform(raw);
        var q = flattenQuads(transformed);
        if (q.length < 8) {
            var parts = String(transformed).split(/[\s,]+/);
            q = [];
            for (var z = 0; z < parts.length; z++) {
                if (parts[z] !== "" && !isNaN(Number(parts[z]))) q.push(Number(parts[z]));
            }
        }
        if (q.length < 8) return null;
        var minX = q[0], maxX = q[0], minY = q[1], maxY = q[1], i;
        for (i = 0; i + 1 < q.length; i += 2) {
            if (q[i] < minX) minX = q[i];
            if (q[i] > maxX) maxX = q[i];
            if (q[i + 1] < minY) minY = q[i + 1];
            if (q[i + 1] > maxY) maxY = q[i + 1];
        }
        return [minX, maxY, maxX, minY];
    }

    function rectForCharSpan(line, start, end) {
        var i, seg, first = null, last = null;
        for (i = 0; i < line.segments.length; i++) {
            seg = line.segments[i];
            if (seg.end > start && seg.start < end) {
                if (!first) first = { seg: seg, a: Math.max(start, seg.start), b: Math.min(end, seg.end) };
                last = { seg: seg, a: Math.max(start, seg.start), b: Math.min(end, seg.end) };
            }
        }
        if (!first || !last) return null;
        var r1 = first.seg.rect, r2 = last.seg.rect;
        if (!r1 || !r2) return null;

        var left = r1[0], right = r2[2], top = Math.max(r1[1], r2[1]), bottom = Math.min(r1[3], r2[3]);

        // If the desired page number is only part of a PDF word, narrow the
        // rectangle proportionally. This is important for 143n6: n6 must not
        // be included in the clickable area when Acrobat returns one word.
        if (first.seg === last.seg &&
            (first.a > first.seg.start || last.b < last.seg.end)) {
            var fullWidth = r1[2] - r1[0];
            var textLen = Math.max(1, first.seg.text.length);
            var x1 = r1[0] + fullWidth * ((first.a - first.seg.start) / textLen);
            var x2 = r1[0] + fullWidth * ((last.b - first.seg.start) / textLen);
            left = Math.min(x1, x2);
            right = Math.max(x1, x2);
        } else {
            if (first.a > first.seg.start) {
                var w1 = r1[2] - r1[0];
                left = r1[0] + w1 * ((first.a - first.seg.start) / Math.max(1, first.seg.text.length));
            }
            if (last.b < last.seg.end) {
                var w2 = r2[2] - r2[0];
                right = r2[0] + w2 * ((last.b - last.seg.start) / Math.max(1, last.seg.text.length));
            }
        }
        if (right <= left) return null;
        return [left, top, right, bottom];
    }

    function getLines(doc, page, columnCount) {
        var count = doc.getPageNumWords(page), words = [], i, text, rect;
        var pageBox = null, pageTop = null, pageBottom = null, pageHeight = null;
        try {
            pageBox = doc.getPageBox("Crop", page);
            if (pageBox && pageBox.length >= 4) {
                pageTop = Number(pageBox[1]);
                pageBottom = Number(pageBox[3]);
                pageHeight = Math.abs(pageTop - pageBottom);
            }
        } catch (boxError) {}

        // Do not suppress a percentage or band at either page edge.
        // Running heads/folios are excluded later as actual reconstructed lines.

        var minX = null, maxX = null;
        for (i = 0; i < count; i++) {
            text = "";
            try { text = doc.getPageNthWord(page, i, false); } catch (e1) {}
            if (!text) continue;
            rect = null;
            try { rect = wordRect(doc, page, i); } catch (e2) {}
            if (!rect) continue;

            var cy = (rect[1] + rect[3]) / 2;
            var cx = (rect[0] + rect[2]) / 2;
            if (minX === null || cx < minX) minX = cx;
            if (maxX === null || cx > maxX) maxX = cx;
            words.push({text:String(text), rect:rect, x:rect[0],
                y:cy, cx:cx});
        }
        if (!words.length) return [];

        // Adaptive one-dimensional k-means: find the actual column centres
        // instead of dividing the entire page width into equal thirds.
        var centres = [], sortedX = [], c, j, iter;
        for (i = 0; i < words.length; i++) sortedX.push(words[i].cx);
        sortedX.sort(function(a,b){ return a-b; });
        for (c = 0; c < columnCount; c++) {
            var qi = Math.floor((c + 0.5) * sortedX.length / columnCount);
            if (qi >= sortedX.length) qi = sortedX.length - 1;
            centres[c] = sortedX[qi];
        }
        var assignments = [];
        for (iter = 0; iter < 8; iter++) {
            var sums = [], counts = [];
            for (c = 0; c < columnCount; c++) { sums[c] = 0; counts[c] = 0; }
            for (i = 0; i < words.length; i++) {
                var best = 0, bestDist = Math.abs(words[i].cx - centres[0]);
                for (c = 1; c < columnCount; c++) {
                    var dist = Math.abs(words[i].cx - centres[c]);
                    if (dist < bestDist) { best = c; bestDist = dist; }
                }
                assignments[i] = best;
                sums[best] += words[i].cx;
                counts[best]++;
            }
            for (c = 0; c < columnCount; c++) {
                if (counts[c]) centres[c] = sums[c] / counts[c];
            }
        }

        // Sort cluster centres left-to-right and remap assignments.
        var order = [];
        for (c = 0; c < columnCount; c++) order.push({old:c, x:centres[c]});
        order.sort(function(a,b){ return a.x-b.x; });
        var remap = [];
        for (c = 0; c < columnCount; c++) remap[order[c].old] = c;
        var bins = [];
        for (c = 0; c < columnCount; c++) bins[c] = [];
        for (i = 0; i < words.length; i++) {
            bins[remap[assignments[i]]].push(words[i]);
        }

        var result = [], line, lines, tolerance = 3.0;
        for (c = 0; c < columnCount; c++) {
            bins[c].sort(function(x,y) {
                if (Math.abs(x.y-y.y) > tolerance) return y.y-x.y;
                return x.x-y.x;
            });
            lines = [];
            for (i = 0; i < bins[c].length; i++) {
                line = null;
                for (j = lines.length-1; j >= 0; j--) {
                    if (Math.abs(lines[j].y-bins[c][i].y) <= tolerance) {
                        line = lines[j]; break;
                    }
                    if (lines[j].y-bins[c][i].y > tolerance*2) break;
                }
                if (!line) {
                    line = {y:bins[c][i].y, words:[], column:c+1};
                    lines.push(line);
                }
                line.words.push(bins[c][i]);
            }
            lines.sort(function(x,y){return y.y-x.y;});
            for (i = 0; i < lines.length; i++) {
                lines[i].words.sort(function(x,y){return x.x-y.x;});
                lines[i].text = "";
                lines[i].segments = [];
                for (j = 0; j < lines[i].words.length; j++) {
                    var w = lines[i].words[j];
                    if (lines[i].text.length) lines[i].text += " ";
                    var st = lines[i].text.length;
                    lines[i].text += w.text;
                    lines[i].segments.push({start:st,end:lines[i].text.length,
                        text:w.text,rect:w.rect});
                }
                result.push(lines[i]);
            }
        }
        return result;
    }

    function linkAlreadyExists(doc, page, rect) {
        var links = [];
        try { links = doc.getPageNumWords ? doc.getLinks(page) : []; } catch (e) {}
        if (!links || !links.length) return false;
        var i, r, overlapW, overlapH, area, linkArea;
        for (i = 0; i < links.length; i++) {
            try {
                r = links[i].rect;
                overlapW = Math.max(0, Math.min(rect[2], r[2]) - Math.max(rect[0], r[0]));
                overlapH = Math.max(0, Math.min(rect[1], r[1]) - Math.max(rect[3], r[3]));
                area = overlapW * overlapH;
                linkArea = Math.max(1, (rect[2] - rect[0]) * (rect[1] - rect[3]));
                if (area / linkArea > 0.70) return true;
            } catch (e2) {}
        }
        return false;
    }

    function rectKey(page, rect) {
        return page + ":" + rect.map(function (n) { return Math.round(n * 10) / 10; }).join(",");
    }

    function createLink(doc, sourcePage, rect, targetPage, description) {
        var key = rectKey(sourcePage, rect);
        if (ADDED_RECTS[key]) {
            STATS.skipped++;
            log("SKIPPED duplicate source rectangle: " + description);
            return;
        }
        if (linkAlreadyExists(doc, sourcePage, rect)) {
            STATS.skipped++;
            ADDED_RECTS[key] = true;
            log("SKIPPED existing link: " + description);
            return;
        }
        try {
            var link = doc.addLink(sourcePage, rect);
            link.highlightMode = "None";
            if (PREVIEW_BORDERS) {
                link.borderWidth = 1;
                link.borderColor = color.red;
                // TEST links are deliberately clickable so the reviewer can
                // verify the destination. This is a JavaScript action and is
                // only for TEST mode; FINAL remains blocked.
                link.setAction("this.pageNum = " + targetPage + ";");
                log("TEST LINK " + description + " -> physical PDF page " +
                    (targetPage + 1) + " | rect=" + rect.join(","));
            } else {
                link.borderWidth = 0;
                link.setAction("this.pageNum = " + targetPage + ";");
            }
            ADDED_RECTS[key] = true;
            STATS.created++;
            log((PREVIEW_BORDERS ? "TEST " : "CREATED ") + description +
                " -> physical PDF page " + (PREVIEW_BORDERS ? (sourcePage + 1) : (targetPage + 1)));
        } catch (e) {
            STATS.errors++;
            log("ERROR " + description + ": " + e);
        }
    }

    function tokenRect(line, matchStart, matchEnd) {
        var token = line.text.substring(matchStart, matchEnd);
        var rect = rectForCharSpan(line, matchStart, matchEnd);
        if (!rect) return null;

        /*
         * For Arabic references made entirely of digits, use the union of
         * actual Acrobat word rectangles intersecting the candidate. Avoid
         * proportional character-width division for complete word spans:
         * proportional fonts have unequal glyph widths and this can clip digits.
         *
         * Partial-word references such as 143n6 retain span-based geometry.
         */
        if (/^\d+$/.test(token) || /^[ivxlcdm]+$/i.test(token)) {
            var left = null, right = null, top = null, bottom = null;
            var i, seg, coversWholeSegment = true;
            for (i = 0; i < line.segments.length; i++) {
                seg = line.segments[i];
                if (seg.end > matchStart && seg.start < matchEnd) {
                    if (matchStart > seg.start || matchEnd < seg.end) {
                        coversWholeSegment = false;
                    }
                    if (!seg.rect) continue;
                    if (left === null || seg.rect[0] < left) left = seg.rect[0];
                    if (right === null || seg.rect[2] > right) right = seg.rect[2];
                    if (top === null || seg.rect[1] > top) top = seg.rect[1];
                    if (bottom === null || seg.rect[3] < bottom) bottom = seg.rect[3];
                }
            }
            if (left !== null && right !== null && right > left && coversWholeSegment) {
                rect = [left, top, right, bottom];
            }

            // Roman page labels use the complete Acrobat word quad rather
            // than proportional character-span interpolation.
            if (/^[ivxlcdm]+$/i.test(token) && left !== null && right > left && coversWholeSegment) {
                var romanPad = Math.max(1, (top - bottom) * 0.12);
                rect[0] -= romanPad * 0.15;
                rect[2] += romanPad;
            }

            /*
             * The screenshots show two distinct cases:
             *
             * 1. Standalone references have a right-edge clearance problem.
             *    Extend only the right edge.
             *
             * 2. The second endpoint after a range dash is narrow and centred
             *    over its digit. It needs clearance on BOTH sides.
             *
             * The first endpoint before the dash is already correctly sized,
             * so leave it unchanged. Do not expand a page number followed by
             * a note suffix such as n6.
             */
            var preceding = line.text.substring(0, matchStart);
            var following = line.text.substring(matchEnd);
            if (!/^n\d/i.test(following)) {
                var glyphHeight = Math.max(1, rect[1] - rect[3]);
                var pad = glyphHeight * 0.55;
                if (/[-–—]\s*$/.test(preceding)) {
                    rect[0] -= pad;
                    rect[2] += pad;
                } else if (!/^\s*[-–—]/.test(following)) {
                    rect[2] += pad;
                }
            }
        }
        return rect;
    }

    function addResolvedCandidate(doc, map, offset, sourcePage, line, start, end, visible, resolved, context) {
        var match = resolveDestination(doc, map, resolved, offset);
        if (match.status === "Unmatched") {
            STATS.unmatched++;
            log("UNMATCHED " + visible + " (printed reference " + resolved +
                "; Roman references require matching PDF Page Labels) | " + context);
            return;
        }
        if (match.status === "Ambiguous") {
            STATS.ambiguous++;
            log("AMBIGUOUS " + visible + " (Roman label " + resolved +
                " occurs more than once) | " + context);
            return;
        }
        if (match.status === "OutOfRange") {
            STATS.unmatched++;
            log("OUT OF RANGE " + visible + " (printed page " + resolved +
                " + offset " + offset + " = physical page " + match.physical +
                "; PDF has " + doc.numPages + " pages) | " + context);
            return;
        }
        var rect = tokenRect(line, start, end);
        if (!rect) {
            STATS.errors++;
            log("ERROR could not obtain text rectangle for " + visible + " | " + context);
            return;
        }
        log("DESTINATION " + context + " | printed reference " + resolved +
            " | offset " + offset + " | physical PDF page " + match.physical);
        createLink(doc, sourcePage, rect, match.page, visible + " | " + context);
    }

    function parseIndexLine(doc, map, offset, sourcePage, line, context) {
        var text = line.text;
        /*
         * Recall-first parser: detect standalone Arabic and multi-character Roman tokens throughout
         * each reconstructed index line, not only in a perfect trailing suffix.
         * This intentionally allows false positives for manual review.
         *
         * A note token such as 143n6 is consumed as one candidate; only 143
         * receives a link. The note number is never treated as a separate hit.
         */
        var re = /(^|[\s,;])(\d+|[ivxlcdm]{2,})(?:n\d+)?(?:\s*([-–—])\s*(\d+|[ivxlcdm]{2,}))?(?=$|[\s,;]|[-–—]\s*$)/gi;
        var m, guard = 0, matchStart, firstStart, firstEnd, endStart, expanded;
        while ((m = re.exec(text)) !== null && guard++ < 200) {
            matchStart = m.index + m[1].length;
            firstStart = matchStart;
            firstEnd = firstStart + m[2].length;
            addResolvedCandidate(doc, map, offset, sourcePage, line,
                firstStart, firstEnd, m[2], m[2], context + " [candidate]");
            if (m[4]) {
                endStart = firstStart + m[0].lastIndexOf(m[4]);
                expanded = expandRange(m[2], m[4]);
                addResolvedCandidate(doc, map, offset, sourcePage, line,
                    endStart, endStart + m[4].length, m[4], expanded,
                    context + " [range endpoint]");
            }
        }
    }

    function parseTocLine(doc, map, offset, sourcePage, line, context) {
        var text = line.text;
        var m = /(?:^|\s)(\d+|[ivxlcdm]+)\s*$/i.exec(text);
        if (!m) return;
        var pageText = m[1];
        var start = m.index + m[0].lastIndexOf(pageText);
        if (start <= 0) return;

        // A TOC page number is accepted only if there is a dotted leader or
        // a substantial horizontal gap between the preceding text and number.
        var before = text.substring(0, start);
        var dotted = /\.{2,}|(?:\.\s*){3,}|…/.test(before);
        var prev = null, i;
        for (i = 0; i < line.segments.length; i++) {
            if (line.segments[i].end <= start) prev = line.segments[i];
        }
        var current = null;
        for (i = 0; i < line.segments.length; i++) {
            if (line.segments[i].start <= start && line.segments[i].end >= start) current = line.segments[i];
        }
        var gap = false;
        if (prev && current) {
            var prevRight = prev.rect[2];
            var currLeft = current.rect[0];
            gap = (currLeft - prevRight) > 18;
        }
        if (!dotted && !gap) return;

        addResolvedCandidate(doc, map, offset, sourcePage, line, start, start + pageText.length,
            pageText, pageText, context + " [TOC]");
    }

    function excludeRunningHeadLine(lines, placement) {
        if (!placement || placement === "none" || !lines || !lines.length) return lines;
        var extreme = null, i, y;
        for (i = 0; i < lines.length; i++) {
            y = lines[i].y;
            if (extreme === null ||
                (placement === "top" && y > extreme) ||
                (placement === "bottom" && y < extreme)) {
                extreme = y;
            }
        }
        var kept = [];
        for (i = 0; i < lines.length; i++) {
            // Exclude only the actual page-wide extreme text line.
            // Do not suppress a margin band or the last line of every column.
            if (Math.abs(lines[i].y - extreme) > 3.0) kept.push(lines[i]);
        }
        return kept;
    }

    function processRanges(doc, map, offset, ranges, mode, label, columnCount, headPlacement) {
        var r, p, lines, i, context, beforeCreated = STATS.created;
        for (r = 0; r < ranges.length; r++) {
            for (p = ranges[r].start; p <= ranges[r].end; p++) {
                log("Scanning " + label + " source page " + (p + 1) + " (PDF label " + safePageLabel(doc, p) + ")");
                lines = getLines(doc, p, columnCount);
                if (mode === "index" && headPlacement) {
                    var pagePlacement = headPlacement;
                    if (headPlacement === "bottom-first-top-rest")
                        pagePlacement = (p === ranges[r].start) ? "bottom" : "top";
                    lines = excludeRunningHeadLine(lines, pagePlacement);
                }
                for (i = 0; i < lines.length; i++) {
                    context = label + " source page " + (p + 1) + ", column " + lines[i].column + ", line " + (i + 1) + ": " + lines[i].text;
                    if (mode === "index") parseIndexLine(doc, map, offset, p, lines[i], context);
                    else parseTocLine(doc, map, offset, p, lines[i], context);
                }
            }
        }
        return STATS.created - beforeCreated;
    }
    function safePageLabel(doc, p) {
        try { return doc.getPageLabel(p); } catch (e) { return "(unavailable)"; }
    }

    function showSummary() {
        var summary = "FeelFirst PDF Linker " + VERSION + " finished.\n\n" +
            "Links created: " + STATS.created + "\n" +
            "Skipped (existing/duplicate): " + STATS.skipped + "\n" +
            "Unmatched / out-of-range references: " + STATS.unmatched + "\n" +
            "Ambiguous Roman-label references: " + STATS.ambiguous + "\n" +
            "Errors: " + STATS.errors + "\n\n" +
            "The detailed run log is available by entering:\nFeelFirstPDFLinker.getLog()\n\nThe full log is retained in memory to avoid flooding Acrobat's console.";
        alertMsg(summary);
        log("");
        log("SUMMARY: created=" + STATS.created + ", skipped=" + STATS.skipped +
            ", unmatched=" + STATS.unmatched + ", ambiguous=" + STATS.ambiguous +
            ", errors=" + STATS.errors);
        try {
            console.println("FeelFirst PDF Linker " + VERSION + " complete. " +
                "Created=" + STATS.created + ", skipped=" + STATS.skipped +
                ", unmatched=" + STATS.unmatched + ", ambiguous=" + STATS.ambiguous +
                ", errors=" + STATS.errors +
                ". Enter FeelFirstPDFLinker.getLog() for the detailed log.");
        } catch (consoleError) {}
    }

    function saveReviewCopy(doc) {
        /*
         * Save a separate review copy beside the source PDF, using the
         * original basename plus _REVIEW. This runs from the Acrobat
         * JavaScript Console, a privileged context in which Doc.saveAs()
         * is permitted for a safe local path.
         *
         * Example:
         *   Economics_Textbook.pdf
         *   Economics_Textbook_REVIEW.pdf
         */
        try {
            var sourcePath = String(doc.path || "");
            if (!sourcePath) {
                throw new Error("Acrobat did not provide a file path for the open PDF.");
            }

            var slash = Math.max(sourcePath.lastIndexOf("/"), sourcePath.lastIndexOf("\\"));
            var folder = sourcePath.substring(0, slash + 1);
            var filename = sourcePath.substring(slash + 1);
            var dot = filename.lastIndexOf(".");
            var stem = dot > 0 ? filename.substring(0, dot) : filename;
            var extension = dot > 0 ? filename.substring(dot) : ".pdf";

            // Avoid repeating the suffix if the source itself is already a review copy.
            if (/_REVIEW$/i.test(stem)) {
                stem = stem.replace(/_REVIEW$/i, "");
            }
            var reviewPath = folder + stem + "_REVIEW" + extension;

            log("Saving review copy to: " + reviewPath);
            doc.saveAs({ cPath: reviewPath });

            alertMsg(
                "The review copy has been saved as:\n\n" + stem + "_REVIEW" + extension +
                "\n\nFolder:\n" + folder +
                "\n\nThe original source PDF has not been overwritten."
            );
            log("REVIEW COPY SAVE REQUEST COMPLETED: " + reviewPath);
        } catch (e) {
            log("REVIEW COPY SAVE ERROR: " + e);
            alertMsg(
                "The red review boxes and test links have been created, but Acrobat " +
                "could not save the _REVIEW copy automatically.\n\n" +
                "Please use File > Save As and append _REVIEW to the original filename.\n\n" +
                "Error: " + e
            );
        }
    }
    function run() {
        var doc = this;
        try {
            if (!doc || typeof doc.numPages !== "number") doc = app.activeDocs[0];
        } catch (e) {}
        if (!doc) {
            alertMsg("Open the assembled PDF in Acrobat Pro before running FeelFirst PDF Linker.");
            return;
        }

        LOG = [];
        STATS = { created: 0, skipped: 0, unmatched: 0, ambiguous: 0, errors: 0 };
        ADDED_RECTS = {};
        log("FeelFirst PDF Linker " + VERSION);
        log("Document: " + doc.documentFileName);
        log("Physical pages: " + doc.numPages);

        var mode = ask("What would you like to link? Enter INDEX, TOC or BOTH.", "INDEX");
        if (mode === null) return;
        mode = mode.toLowerCase();
        if (mode !== "index" && mode !== "toc" && mode !== "both") {
            alertMsg("Please enter INDEX, TOC or BOTH.");
            return;
        }

        var map = buildPageLabelMap(doc);
        var labelCount = 0, k;
        for (k in map) if (map.hasOwnProperty(k)) labelCount++;
        log("PDF Page Label keys available for Roman-reference fallback: " + labelCount);

        var paginationChoice = ask(
            "How is this book paginated?\n1 = Roman-numbered prelims, followed by Arabic numbering\n2 = Arabic numbering from the beginning\n3 = Custom offset (physical page minus printed page)",
            "1"
        );
        if (paginationChoice === null) return;

        var offset = 0, startPhysical, customOffset;
        if (paginationChoice === "1") {
            startPhysical = ask(
                "Enter the PHYSICAL PDF page on which printed Arabic page 1 begins.\nExample: if printed page 1 is on physical PDF page 15, enter 15.\nThe offset will be 14.",
                "15"
            );
            if (startPhysical === null) return;
            if (!/^\d+$/.test(startPhysical) || parseInt(startPhysical, 10) < 1 ||
                parseInt(startPhysical, 10) > doc.numPages) {
                alertMsg("Enter a valid physical PDF page between 1 and " + doc.numPages + ".");
                return;
            }
            offset = parseInt(startPhysical, 10) - 1;
            PAGINATION = {
                mode: "roman",
                offset: offset,
                description: "Roman-numbered prelims; printed Arabic page 1 begins on physical PDF page " + startPhysical
            };
        } else if (paginationChoice === "2") {
            offset = 0;
            PAGINATION = {
                mode: "arabic",
                offset: 0,
                description: "Arabic numbering from the beginning; offset 0"
            };
        } else if (paginationChoice === "3") {
            customOffset = ask(
                "Enter the offset: PHYSICAL PDF PAGE NUMBER minus PRINTED PAGE NUMBER.\nExample: physical page 159 is printed page 144, so enter 15.\nUse a minus sign if the printed number is ahead of the physical sequence.",
                "0"
            );
            if (customOffset === null) return;
            if (!/^-?\d+$/.test(customOffset)) {
                alertMsg("Enter a whole-number offset, for example 15, 0 or -2.");
                return;
            }
            offset = parseInt(customOffset, 10);
            PAGINATION = {
                mode: "custom",
                offset: offset,
                description: "Custom offset: physical page minus printed page = " + offset
            };
        } else {
            alertMsg("Please enter 1, 2 or 3.");
            return;
        }
        log("Pagination: " + PAGINATION.description);

        var tocRanges = null, indexRanges = null, input;
        try {
            if (mode === "toc" || mode === "both") {
                input = ask("TOC and front matter list source pages: enter physical PDF page range(s), separated by commas. Examples: 3-6 or 3-4,7-9,12. Leave blank to scan all pages.", "");
                if (input === null) return;
                tocRanges = parsePhysicalRanges(input, doc.numPages);
            }
            if (mode === "index" || mode === "both") {
                input = ask("Index source pages: enter physical PDF page range (for example 180-195). Leave blank to scan all pages.", "");
                if (input === null) return;
                indexRanges = parsePhysicalRanges(input, doc.numPages);
            }
        } catch (rangeError) {
            alertMsg(rangeError.message);
            return;
        }

        var headPlacement = null;
        if (indexRanges) {
            var headChoice = ask(
                "Where is the running head located?\n1 = Top of every page\n2 = Bottom of every page\n3 = Bottom on the first selected page, top on subsequent pages\n4 = Do not exclude a running-head line",
                "1"
            );
            if (headChoice === null) return;
            if (headChoice === "1") headPlacement = "top";
            else if (headChoice === "2") headPlacement = "bottom";
            else if (headChoice === "3") headPlacement = "bottom-first-top-rest";
            else if (headChoice === "4") headPlacement = "none";
            else {
                alertMsg("Please enter 1, 2, 3 or 4.");
                return;
            }
        }

        var runMode = ask("Run TEST to draw visible red rectangles, or FINAL to create hyperlinks. Use TEST first.", "TEST");
        if (runMode === null) return;
        runMode = runMode.toLowerCase();
        if (runMode !== "test" && runMode !== "final") {
            alertMsg("Enter TEST or FINAL.");
            return;
        }
        if (runMode === "final") {
            alertMsg("FINAL mode is disabled in v1.3. The production build must use native PDF GoTo actions rather than JavaScript link actions. Run TEST mode only.");
            log("FINAL mode blocked: native, JavaScript-free PDF destinations are not yet implemented.");
            return;
        }
        PREVIEW_BORDERS = true;

        var preview = "FeelFirst PDF Linker v1.3 will scan:\n";
        if (tocRanges) {
            var tr = [], ti;
            for (ti = 0; ti < tocRanges.length; ti++) tr.push((tocRanges[ti].start + 1) + "-" + (tocRanges[ti].end + 1));
            preview += "TOC and front matter lists: physical PDF pages " + tr.join(", ") + "\\n";
        }
        if (indexRanges) {
            var ir = [], ii;
            for (ii = 0; ii < indexRanges.length; ii++) ir.push((indexRanges[ii].start + 1) + "-" + (indexRanges[ii].end + 1));
            preview += "Index: physical PDF pages " + ir.join(", ") + " (three-column grouping)\\n";
        }
        if (indexRanges) {
            var headLabel = headPlacement === "top" ? "Top on every page" :
                headPlacement === "bottom" ? "Bottom on every page" :
                headPlacement === "bottom-first-top-rest" ? "Bottom on first selected page; top thereafter" :
                "No running-head exclusion";
            preview += "Running head: " + headLabel + "\n";
        }
        preview += "Mode: " + (PREVIEW_BORDERS ? "TEST -- red review boxes; an _REVIEW copy will be saved after processing" : "FINAL") + "\n";
        preview += "\nArabic target resolution: printed page + offset\n" +
            "Roman references use PDF Page Labels as a fallback.\n" +
            "The visible PDF text will not be changed.\n\nContinue?";
        if (app.alert({ cMsg: preview, cTitle: "FeelFirst PDF Linker -- Preview", nIcon: 2, nType: 2 }) !== 4) {
            log("Cancelled at preview.");
            return;
        }

        try {
            if (tocRanges) processRanges(doc, map, offset, tocRanges, "toc", "TOC/front matter", 1);
            if (indexRanges) processRanges(doc, map, offset, indexRanges, "index", "Index", 3, headPlacement);
        } catch (fatal) {
            log("FATAL ERROR: " + fatal);
            alertMsg("The linker stopped because of an error:\n" + fatal);
        }
        showSummary();

        // Save a separate *_REVIEW.pdf copy after processing.
        // The source PDF remains untouched on disk.
        if (PREVIEW_BORDERS && STATS.created > 0) saveReviewCopy(doc);
    }

    return {
        version: VERSION,
        run: run,
        getLog: function () { return LOG.join("\r\n"); }
    };
})();

// Execute the script in Acrobat's JavaScript Console to start the tool.
FeelFirstPDFLinker.run();
