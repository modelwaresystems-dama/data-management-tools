# Modelware Bulk Title Manager

**Version 1.1.0 · 2026-11-30**

A single-file WordPress mini-plugin to manage Rank Math **SEO titles** across every post and page
from one admin screen — so SEO titles never need a bulk API cleanup again.

## Why

The post's real title, H1, URL and content are the authoritative, searchable record (the MoWeb
Video Catalog matches recordings to write-ups by embedded YouTube ID, **not** by title — so these
are never touched). The **SEO title** — the `<title>` tag shown in Google / AI results — is a
separate, shorter label. This tool edits only that, with full control and no mechanical truncation.

## What it does

- Lists all published **posts and pages** with:
  - **Full title** (unchanged — your real title / H1 / URL words), for reference
  - **SEO title** — editable; empty means "use the site default" (full title + site name)
  - **Live character count**, colour-coded: green ≤ 60, amber 61–65, red > 65
  - **Suggest** button — fills the **full title**: topic + speaker (`with …`) + audience tier
    (`for Data …`), dropping only the `| Modelware Systems` site suffix. It **never removes a
    speaker name or an audience tier** — both are classification signals used downstream (the MoWeb
    Video Catalog, recommendations). Titles may run over 60 chars; that only truncates the SERP
    display, it is not a ranking penalty.
  - **Save** (per row) and **Save all changed**
- Filter box + "only show titles over 60" toggle
- Saves directly via Rank Math's `rankmath/v1/updateMeta` REST route (same-origin, nonce-authenticated)

It changes **only** `rank_math_title`. It never alters post titles, slugs, URLs, content or meta
descriptions.

## Install

1. Download `modelware-bulk-title-manager.php`.
2. In WordPress: **Plugins → Add New → Upload Plugin**, choose the file, **Install**, then
   **Activate**. (Or drop the file into `wp-content/plugins/` and activate.)
3. Open **Tools → Bulk Title Manager**.

Requires Rank Math SEO (for the `updateMeta` route) and a user with `manage_options`.

## Notes

- After saving, purge your page cache (AirLift) for the changed URLs to see the new titles live.
- The smart-trim here is the same logic applied to the site in Nov 2026, so Suggest stays consistent
  with the existing titles.
