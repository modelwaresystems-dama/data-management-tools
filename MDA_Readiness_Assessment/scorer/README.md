# MDA Readiness Scorer v1.1.0 (2026-12-08)

Three ways to run the same rules:
- `index.html`: standalone scorer page (Navigator card "MDA Readiness Scorer"). Drop workbooks, download the scored workbook.
- Assessor console `../index.html` v3.3.0: **Import & score** pre-fills each requirement's status and evidence note.
- `mda_readiness_scorer.py`: batch run over the Responses folder (below).

The browser engine is `scorer.js`, shared by both pages; it gives the same results as the Python script on the template, the completed example and the PSPF submission.


Scores completed MDA response workbooks against D1-D13, M1-M10 and C1-C5 and writes an
automated first-pass readiness result per dataset. An assessor confirms every result.

Reads two layouts: the MDA Metadata Pack template (02 Dataset Metadata sheets) and the
15-requirement Initial Data Pack (Dataset Register with `[Req N]` headers), mapped onto D/M/C.

```
python mda_readiness_scorer.py "<Responses folder>"            # scores new or changed workbooks
python mda_readiness_scorer.py "<Responses folder>" --force    # re-score everything
python mda_readiness_scorer.py "<file or folder>" --include-examples   # also score Example sheets
```

Output in `<Responses>/Scored/`: `<workbook>__SCORED.xlsx` (Summary, Matrix, Detail, Follow-ups,
Supporting docs, Method), `<workbook>__SCORED.json`, and `Scoring_Register.xlsx` across all responses.
Every output carries the scorer version and a SAST timestamp. Needs Python 3 and openpyxl.

Validated: the completed TPIN example (pack v1.1.0, reworded 2026-12-08 for Option B) scores Ready (100%); the NOT READY Vehicle Registry example
scores Not ready with blocking D4, D7, D12, M2, M4, as the template states. The TPIN example now describes keyed
tokens, no cleansing, an obfuscation manifest (MASK-01) and a profile comparison report (PROFILE-01).

## v1.1.0: sample usefulness for classification
D12 now tests whether the sample can support classification: at least 20 rows, no placeholder values (SAMPLE, DEMO, Sample Road), no invented sequential identifiers, value variety, code lists for coded columns, and the catalogue's sensitive fields present as columns. A synthetic sample that fails rows, placeholders or sequences is "Not usable for classification" and D12 is Not met (blocking). Reported on a "Sample usefulness" sheet.

## v1.2.0: Option B minimum acceptance standard (sample intake gate)
D12 now applies the Option B standard. Every applicable mandatory check must pass: no averaging, no conditional acceptance.
Provenance is read from the submission's own words:
- Obfuscated real data, or synthetic data generated from and validated against real data: preferred.
- Invented synthetic data: Structural only. It can support structural review, not classification or DQ assessment; D12 Not met.

Checks: G05 provenance stated, at least 20 rows, no placeholders, no invented sequences; G09 no field replaced by one
constant (REDACTED, stars) and a documented, keyed method (unkeyed hashing fails); G10 source-versus-submission profile
report; G06 code lists for coded columns; G03 no deletion of in-scope sensitive fields; G07 no cleansing before
submission; G08 release authority for clear emails, phone numbers or NRCs. Value variety is advisory.

Verdicts: Accept for DQ assessment (D12 unchanged), Escalate to secure mode (D12 at most Partial), Structural only or
Return for remediation (D12 Not met). Defects in the data itself are DQ findings, not intake failures. For the MDA
Metadata Pack layout the sample is a separate file, so only the declared checks run from the D12 response.
Reported on a "Sample intake gate" sheet.

## v1.3.0: messy responses (registers, data-only files, SPSS and Stata)

Real MDA submissions rarely arrive in the pack. v1.3.0 reads four layouts:

- `mda_pack`: the MDA Metadata Pack workbook (unchanged).
- `data_pack`: the older workbook with `[Req N]` columns.
- `register`: an MDA's own register with a dictionary sheet and `Sample <ID>` sheets (for example CIDRZ CoreHR). Masking, evidence and clearance sheets count as supporting text.
- `sample_only`: a data file with no metadata (xlsx, .sav, .dta). Embedded SPSS or Stata variable and value labels earn credit for D7, M2 and M8 (value labels are code lists; fixed in v1.3.3, earlier versions credited M7 retention by mistake). Readme or notes sheets and .txt/.md files in the same folder count as provenance text.

Batch mode now walks entity subfolders (skipping `scored`, `archive`, `_to_delete`), names outputs by relative path with `__`, and writes `Unreadable_files.json` listing files it could not open and why. When a folder holds a pack and a data file, D12 is re-scored on the actual rows (`linked`).

Gate refinements: "not derived from real data" is classed as invented; reserved example domains (example.org, example.invalid) are not clear emails; the invented-sequence check only runs on identifier-like columns (not dates or survey codes). Reading .sav/.dta needs `pip install pyreadstat`.

## v1.3.1: institution from folder

When a file does not name its institution, the name is taken from its Responses subfolder (batch mode) or from the `CODE__` prefix of a scored file (Scorer page), using `ENTITY_NAMES` (CDR/CIDRZ, DPC, ZCA/ZCAS, ZRA, ZST, PSPF). The result carries `mda_name_source: "folder"` and the page shows "(from folder)". The "Institution named" check still reports what the MDA itself supplied.

## v1.4.0: data profile at ingestion

Every data file ingested (sample-only files, register and Data Pack sample sheets, SPSS and Stata files) is profiled column by column, over all rows rather than a sample. The statistics are exact: they come from a value-frequency table per column, so large files are profiled without holding every row in memory. SPSS and Stata files are read in chunks.

- All columns: rows, non-null, NULLs and NULL %, placeholder text such as `NULL`, `N/A` or `-`, DISTINCT (different non-null values), UNIQUE (values that occur exactly once), distinct %, and mode with its count and %. Flags mark ID or code columns, coded columns (value labels), constant columns, all-unique columns and personal data.
- Numeric columns: mean, median, min, max, range, standard deviation, variance, CV %, Q1, Q3, IQR, skew, excess kurtosis, outliers (1.5 × IQR), zeros, negatives and a 10-bin histogram.
- Date columns: min, max and median. Text columns: minimum, mean and maximum length.
- Privacy: values in personal-data columns (names, NRC, TPIN, phone, email, address, date of birth and similar) are never shown. Neither is a text mode that occurs fewer than 3 times.
- Damaged files: if an SPSS or Stata file declares more rows than can be read, the profile covers the readable rows and records `truncated`.

Outputs: `<file>__PROFILE.json` beside `__SCORED.json`, a "Data profile" sheet in the scored workbook, and `profile_summary` plus `profile_file` on each dataset in the scored JSON. On the Scorer page (1.9.0), each profiled dataset has a **📊 Data profile** button. It loads the profile from GitHub and lets you search and filter it and download it as CSV.

## Scorer page 1.11.0 and console 3.8.0: send datasets to the Assessor Console

Tick datasets on the Scorer page (one at a time, a whole file, a whole organisation, or "Select all shown") and press **➡ Send to Assessor Console**. The page hands the selection to the console through shared browser storage on the same site, and the console adds it straight away. The console opens in its own tab if it isn't already open, then shows what arrived and where. Each dataset goes to the matching MDA, matched by name or by the abbreviation in brackets; a new MDA is created if there is no match. The console then:
- pre-fills each requirement (Present / Partial / Absent / N/A) with evidence, what is missing and what to ask, keeping statuses the assessor set by hand;
- pre-fills the critical gates;
- shows the data profile summary with a link that opens the full profile on the Scorer page (`#profile=<file>|<dataset>`).

For ZST it also brings each requirement's Z-NADA suggestion into that requirement's evidence note, the projected score, and a note on the reference and master data sets. Nothing is written to GitHub until the assessor presses Publish.

## Scorer page 1.12.0: fix-list report

**📄 Fix-list report** produces a report, per MDA and per dataset, of what each one has to fix. It follows the organisation picker, so you can give an MDA only its own report. If any datasets are ticked, only those are included. Each MDA gets a summary table, then a section per dataset in this order:
- the determination and score;
- any problems with the representative sample (the failed Option B checks);
- a note if the data file was cut short;
- **blocking items first**, then the other gaps. Each item says what is missing, what to provide, and what a complete answer covers (the pack's own wording).

For ZST, the report also shows each Z-NADA suggestion and the projected score. The report opens in a new tab, where you can print or save it as PDF, or download it as Word (.doc) or HTML.

## v1.4.1 / scorer.js 1.3.4 (2026-12-11)

- MDA-level checks no longer accept a placeholder as an answer: "To be completed by ...", "complete before submission", "not identified", "Unsigned ..." and TBC-style values now fail the check (seen in the ZDHS 2024 pack, where "Nominated representative" held a to-do note).
- ZDH folder code added to ENTITY_NAMES (ZDHS 2024 response, Zambia Statistics Agency).

## Scorer page 1.13.0 / znada_supplement 1.3.0 (2026-12-11)

- The ZDH folder (the ZDHS 2024 metadata pack from ZamStats) now gets the Z-NADA panel, the suggested answer under each gap, the projected score and the Z-NADA suggestions in the Fix-list report, like ZST.
- A metadata pack is matched to its Z-NADA study by IDNo (e.g. ZMB-ZSA-ZDHS-2024-V1.0). When the pack covers the whole study rather than one file, the suggestions list all its recode files.
- Projection for the ZDH pack: 75.0% Not ready (pack with the Z-NADA suggestions added, scorer 1.4.1). Still blocked by D12 and C2, with D4, D5 and M4 partial. The scorer credits C1, but Z-NADA has no DPC registration, DPIA or DPO, so treat C1 as still open.

## Scorer page 1.14.0 (2026-12-11)

- Each dataset row has a "📄 Dataset report" button. One click opens the fix-list report for that dataset only, titled with the dataset name, whatever is ticked. Print it to PDF, or download it as Word (.doc) or HTML. It includes the Z-NADA suggestions and projection for ZST and ZDH.

## Scorer page 1.15.0 / znada_supplement 1.3.1 (2026-12-11)

- Click a requirement tile (D1 to C5) to show only that item in the list below it, with the MDA's response, Provided?, found and missing items, notes and evidence. Click more tiles to add them, click a tile again to remove it, or use "show all issues". Met and N/A items, normally hidden, appear when their tile is clicked.
- Caveat on C1 for the ZDH projection: the scorer credits C1 because Z-NADA states statistical confidentiality, but Z-NADA has no DPC registration, record of processing, DPIA, DPO or breach procedure. The caveat shows on the page (projection, summary, C1 suggestion) and in the reports.

## v1.5.0 / Scorer page 1.16.0 (2026-12-16): Word documents and table workbooks

- **Word (.docx) is read** (standard library only, nothing to install on the device).
  - The institutional **Response Templates** (sections PF, PLM, PLD, DTM, DTD, CLM, CLH, CLC, CPM, CPD with # / Item / Response columns) are read as institution-level evidence. The answered rows are written to `<stem>__RESPONSES.json`, and the answers are credited to the datasets scored from the same folder for the requirements their sections speak to (`DOCX_MAP`, for example PF-9 focal point to D4/M4, PF-5 hosting to C2, PLM-D2 data-sharing agreements to D13/M9/C4). A requirement is re-scored with the extra evidence and the better result kept; each credited item says so in its notes. D7, D12 and M2 always stay with the dataset's own evidence. The institution name from PF-1 replaces a name taken from the folder.
  - An **MDA Metadata Pack laid out in Word** (rows coded D1-M10/C1-C5 with a response column) is scored like the xlsx pack (layout `mda_pack_docx`).
- **Table workbooks** (layout `table_pack`): a workbook with a Table_Catalog, Data_Dictionary, Integrity_Checks and one `META_<table>` sheet per table (as in ZRA's Register_Tables.xlsx). One dataset per Domain on the META sheets. Requirements are built from the table profile, governance, sensitivity, DQ profile, lineage and column metadata. The D12 gate runs on the master table with the most personal columns; FK columns and columns with value rules count as having code lists. Every table is profiled; the Scorer page's Data profile has a table picker.
- The browser engine (scorer.js) does not read these two new layouts yet; load their results from GitHub on the Scorer page.

## Scorer page 1.17.0 / .py 1.5.1 / scorer.js 1.3.5 (2026-12-23): Inception Report response register

- The fix-list report carries the "Provisional" note until the Client's approval of the MFPI weights is recorded on the console's Inception tab (same browser). It also says that a gap is an acceptable answer.
- The M5 label note adds that the level of an existing Government marking is still to be confirmed.
- Scoring rules are unchanged.

## v1.5.2 / scorer.js 1.3.6 (2026-12-30): NAPSA
- New folder code `NAPSA` = National Pension Scheme Authority (NAPSA) in ENTITY_NAMES (.py and scorer.js).
- An MDA's own data classification inventory (one sheet per department with rows Data Description, Data Sensitivity, Data Ownership, ... Data Lifecycle) is recognised as layout `classification_register`. It is written to `<stem>__CLASSIFICATION.json` as institution evidence and is not scored as datasets.
- Two-column extracts (for example code and name) are now read as data tables.
- Profiles drop trailing columns that have no header and no values.

## v1.5.3 (2026-12-31): copied example answers, masking claims, sample linking
- An answer that names facts from the worked TPIN example (TPIN, TaxOnline, tax year, taxpayer) scores Not met, with a note. An answer that repeats an example answer almost word for word (90% or more) is capped at Partial. Pointer answers (D7, M1, M2, M10) are checked against the sheets instead. ZRA and the example pack are exempt.
- D12 gate: a new G08 check fails when the pack says the sample is masked, hashed or removed but clear NRCs, emails or phone numbers are in the file.
- A pack's D12 is linked to the sample file whose name best matches the dataset title (it used to take the first file in the folder).
- M5 reads the Level 1-4 number from the 05 Classification sheet.
- Checked on the ZRA folder: results are identical to 1.5.2.

## v1.5.4 (2026-12-31): linked sample on the pack row
- When a pack's D12 is scored on a separate sample file, the pack's dataset now carries that sample's gate result, row count and data profile link, so the Scorer page shows the gate verdict and the "📊 Data profile" button on the pack row instead of "sample is a separate file".

## v1.5.5 (2026-12-31): more personal-data columns hidden in profiles
- Social security numbers (SOC_SECURITY_NUM, SSN), NRC fields named CSN and birth dates (BIRTH_DT) are now treated as personal data, so their values, min/max and quartiles are hidden in the data profile.

## v1.5.6 (2026-12-31): dictionary vs sample columns
- When a pack's D12 is linked to a separate sample, the 03 dictionary field names are compared with the sample's column headers. If fewer than half of the sample's columns appear in the dictionary, M2 ("schema and sample align") drops from Met to Partial with a note, and the comparison is stored as `schema_vs_sample` on the dataset. ZRA results unchanged.

## v1.5.7 (2026-12-31): link only the sample the pack names
- If the pack's 06 Evidence Index lists a file for D12, D12 is scored only on that file. If that file is not in the folder, no other file is assumed to be the sample, and D12 gets a note naming the missing file. The best-name match is used only when the pack names no sample file. (NAPSA: the pack names "Member Register_sample_masked.csv", which has not arrived, so Member Details.xlsx is no longer treated as the Member Register sample.)

## v1.5.8 (2026-12-31): no pairing by similar names
- Howard: files must not be paired because their names look alike. A pack's D12 is linked to a data file only when the pack names that file for D12 in its 06 Evidence Index. Otherwise D12 rests on what the pack says, with a note. The 1.5.4-1.5.6 behaviour (gate, profile and M2 comparison on the pack row) still applies, but only to a file the pack names.

## v1.5.9 (2026-12-31): metadata must match the submitted files
Howard validates each MDA's metadata against the files it submitted. If a pack dataset is not linked to a named sample, the scorer now checks whether its title matches any submitted data file and whether its 03 dictionary field names match any file's columns. If it does not, the result is stored in `metadata_consistency`, M2 drops to Partial, and the reasons start with "Metadata does not match the submitted files." No file is guessed as the intended one. The Scorer page (v1.18.0) shows this as a red "Major finding" box on the dataset row and in the dataset report.

## v1.6.0 (2026-12-31): CSV extracts and field-by-field dictionary check
- `.csv` data files are read and profiled. A bare `NULL` is read as an empty value.
- A pack's 06 Evidence Index file name must now match a data file exactly (ignoring case, spaces and punctuation). A file whose name only contains it is not assumed.
- `RENAMED_FILES` records a file Howard renamed after receipt, so the review still states the name the MDA sent. `CONFIRMED_LINKS` holds links Howard confirmed in writing.
- When a pack is linked to its sample, the 03 dictionary is compared with the file's header field by field: exact matches, matches only after a masking prefix (masked_, hashed_), dictionary fields missing from the file, file columns missing from the dictionary, and duplicates. The result goes to `schema_vs_sample` and `metadata_consistency`. Wrong or missing dictionary names lower M2 to Partial. Undocumented extra columns are reported without changing the score.

## v1.6.1 (2026-12-31): one entry per sample
A data file that a pack links as its sample (named in the 06 Evidence Index) is scored only under that pack's dataset. It no longer gets its own `__SCORED.json`/`.xlsx` or register row; its `__PROFILE.json` is still written and shown on the pack row. A stale stand-alone result from an earlier run is removed from the output folder.

## v1.6.2 / Scorer page 1.19.0 (2026-12-31): fix report as a checklist
- The fix report (print/PDF, Word, HTML) lists one point per line under "To fix", each with a tick box (☐, click to tick and cross off in the HTML; prints as a box). Option B alternatives (a), (b), (c) are shown as a "choose one" sub-list. Notes go under "Why it was flagged", and failed intake checks are listed one per line.
- Metadata mismatches now add concrete M2 asks: rename files to the Evidence Index name, correct dictionary names, remove fields not in the file, add undocumented columns, remove duplicates.

## v1.6.3 / Scorer page 1.20.0 (2026-12-31)
The "Major finding" box lists each finding on its own line, with a tick box in the report and its details as sub-points. The summary reasons are listed one per line. Finding wording is MDA-facing ("renamed by the assessment team").

## v1.6.4 (2026-12-31)
`SUBMISSION_NOTES` adds facts from an MDA's covering email to a requirement's notes. NAPSA's sample was sent by email as "Masked Member data.csv", with the masking methodology to follow; `RENAMED_FILES` now records that name.

## v1.7.0 (2026-12-31): template leftovers and title checks
- MoFNP added to ENTITY_NAMES. When 00 Transmittal is blank, the MDA name is taken from the MDA cell at the top of 02.
- 03 parsing skips repeated section titles, header rows and one-cell captions. Worked-example fields (TPIN, TaxpayerName, ...) left in 03 are reported and not counted.
- New metadata findings: the template's worked example left in 01 Nominations, 05 Classification or 06 Evidence Index; a dataset title that does not match the pack's own D1 description; two packs with the same title; a dictionary copied from another pack; a dictionary that lists its fields twice; a missing identifier. ZRA (the example's own institution) is exempt.

## v1.7.1 (2026-12-31)
MoFNP: USER LIST IFMIS is linked as the sample of the IFMIS User/Client Creation pack (PN NUMBER), confirmed by Howard. The confirmation wording in MDA-facing notes says "confirmed by the assessment team".

## v1.7.2 (2027-01-02)
An answer that still carries a placeholder ("TO CONFIRM", "TBC", "to be completed", "complete before submission") is capped at Partial, with a note asking for the confirmed fact. ZamStats 2025 Labour Force Survey pack scored.

## Scorer page v1.21.0: MDA submission summary
One row per MDA at the top of the page: datasets submitted (with metadata, data only), readiness score, M1-M10 score, result counts and where the submission stands. The score averages only datasets that came with metadata (every layout except `sample_only`); the average of all datasets is shown underneath. "Print summary (PDF)" opens the same table as an A4 landscape report. Both follow the Organisation picker.
Submissions that were received but have no score, and remarks on the counts, come from `scored/Submission_Notes.json` in the private storage repo. Remove an `unscored` entry once that submission is scored.

## v1.7.3 and page v1.21.1
- A blank metadata pack template in an MDA's folder is skipped. Before, it stopped the whole batch run.
- The summary shows how many files each count comes from.
- The "updated" time in the header is no longer typed. `stamp-updated.mjs` fills it from the git commit time when the site is published. Leave `<meta name="updated" content="set at publish">` as it is.
