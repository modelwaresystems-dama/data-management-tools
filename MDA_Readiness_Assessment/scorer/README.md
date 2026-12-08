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

Validated: the completed TPIN example scores Ready (100%); the NOT READY Vehicle Registry example
scores Not ready with blocking D4, D7, D12, M2, M4, as the template states.

## v1.1.0: sample usefulness for classification
D12 now tests whether the sample can support classification: at least 20 rows, no placeholder values (SAMPLE, DEMO, Sample Road), no invented sequential identifiers, value variety, code lists for coded columns, and the catalogue's sensitive fields present as columns. A synthetic sample that fails rows, placeholders or sequences is "Not usable for classification" and D12 is Not met (blocking). Reported on a "Sample usefulness" sheet.
