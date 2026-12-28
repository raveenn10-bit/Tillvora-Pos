; =============================================================================
; TILLVORA POS — NSIS Installer Hooks (TillvoraPOS-Setup-v1.0.0.exe)
; Ensures shared-machine ProgramData layout, existing DB detection, and
; strictly preserves all customer databases during updates and uninstalls.
; =============================================================================

!macro NSIS_HOOK_PREINSTALL
  ; Detect existing TillvoraPOS database before upgrade/repair
  IfFileExists "$COMMONPROGRAMDATA\TillvoraPOS\Database\tillvora.db" 0 +2
    DetailPrint "Existing TILLVORA POS database detected. Customer data will be preserved."
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Create shared-machine writable data hierarchy under C:\ProgramData\TillvoraPOS\
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS"
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\Database"
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\Backups"
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\BusinessLogos"
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\InvoiceTemplates"
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\BarcodeTemplates"
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\Reports"
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\Documents"
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\Settings"
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\Logs"

  ; Grant local Users modify rights ONLY to the TillvoraPOS data directory (never Program Files)
  nsExec::ExecToLog 'icacls "$COMMONPROGRAMDATA\TillvoraPOS" /grant *S-1-5-32-545:(OI)(CI)M /T /C'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; CRITICAL: Never delete C:\ProgramData\TillvoraPOS\Database or Backups on uninstall.
  DetailPrint "Preserving business database and backups in $COMMONPROGRAMDATA\TillvoraPOS\"
!macroend
