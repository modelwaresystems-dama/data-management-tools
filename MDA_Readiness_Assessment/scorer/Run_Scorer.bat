@echo off
REM MDA Readiness Scorer v1.0.0 - scores every workbook in ..\Responses into ..\Responses\Scored
REM Needs Python 3 with openpyxl (pip install openpyxl).
cd /d "%~dp0"
python mda_readiness_scorer.py "..\Responses" %*
pause
