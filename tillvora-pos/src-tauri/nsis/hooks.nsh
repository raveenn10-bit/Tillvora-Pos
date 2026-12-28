; TILLVORA POS installer hooks.
; Store data lives in C:\ProgramData\TillvoraPOS and is never deleted by install, update, repair or uninstall.

!macro NSIS_HOOK_PREINSTALL
  ; Before replacing the program, keep a plain copy of an existing database next to the automatic backups.
  ; (The application also makes a verified backup itself before any database upgrade.)
  IfFileExists "$COMMONPROGRAMDATA\TillvoraPOS\Database\tillvora.db" 0 tv_no_db
    DetailPrint "Existing store found. Keeping a copy before updating."
    CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS\Backups\BeforeInstall"
    CopyFiles /SILENT "$COMMONPROGRAMDATA\TillvoraPOS\Database\tillvora.db*" "$COMMONPROGRAMDATA\TillvoraPOS\Backups\BeforeInstall"
  tv_no_db:
!macroend

!macro NSIS_HOOK_POSTINSTALL
  CreateDirectory "$COMMONPROGRAMDATA\TillvoraPOS"
  ; Cashiers may be standard Windows users, so the people who sign in to this PC need to change this one folder:
  ; SYSTEM and Administrators full control, INTERACTIVE (S-1-5-4) modify. Inherited access for everyone else
  ; (network logons, guests, services) is removed. No other folder is touched.
  nsExec::ExecToLog 'icacls "$COMMONPROGRAMDATA\TillvoraPOS" /inheritance:r /grant:r *S-1-5-18:(OI)(CI)F *S-1-5-32-544:(OI)(CI)F *S-1-5-4:(OI)(CI)M /C'
  Pop $0
  ${If} $0 != 0
    DetailPrint "Could not set folder permissions (icacls code $0)."
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DetailPrint "Your store database and backups stay in $COMMONPROGRAMDATA\TillvoraPOS"
!macroend
