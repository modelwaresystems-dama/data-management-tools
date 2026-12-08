# MDA Readiness Scorer v1.0.0 (2026-12-08)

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
