; Additions to the installer and uninstaller that Tauri generates. Its template includes
; this file and inserts the NSIS_HOOK macros.

; ---- Over another version ----
;
; An older installer is refused. Tauri's template does that only in a silent, passive or
; `/UPDATE` run. In its window, the default is to uninstall the newer version first, and then
; to install the older one.
;
; An update never deletes data. When the user starts a newer installer, its default is to run
; the old uninstaller first, with its windows. That would offer to delete the data. So the
; installer tells the uninstaller, through an environment variable, that this is an update.

!define UPDATING "REPOVAULT_UPDATING"
!define MUI_CUSTOMFUNCTION_GUIINIT CheckInstalledVersion
!define MUI_CUSTOMFUNCTION_UNGUIINIT un.NoticeUpdate

; This one is inserted outside the sections, after the template's variables, so functions can
; go here.
!macro NSIS_HOOK_PREFINISHPAGE
  Function CheckInstalledVersion
    ReadRegStr $0 SHCTX "${UNINSTKEY}" "DisplayVersion"
    ${If} $0 != ""
      nsis_tauri_utils::SemverCompare "${VERSION}" $0
      Pop $0
      ${If} $0 = -1
        MessageBox MB_ICONSTOP "$(silentDowngrades)"
        Quit
      ${ElseIf} $0 = 1
        System::Call 'kernel32::SetEnvironmentVariableW(w "${UPDATING}", w "1")'
      ${EndIf}
    ${EndIf}
  FunctionEnd

  Function un.NoticeUpdate
    ReadEnvStr $0 "${UPDATING}"
    ${If} $0 == "1"
      ; Keeps the data and the shortcuts.
      StrCpy $UpdateMode 1
      ; Skips the page with the box.
      StrCpy $PassiveMode 1
    ${EndIf}
  FunctionEnd
!macroend

; ---- Closing the app ----
;
; Tauri's template aborts when anything else has the program open. A silent update then
; fails without a message. But Windows holds on to the program for a moment after the app
; ends, and a virus scanner can open it at any time. So this deletes the program before the
; template looks at it, and tries again for a while. The program of an app that is running
; can't be deleted.

; Deletes the program, for at most this many tenths of a second.
!macro DeleteProgram tenths
  ${For} $9 1 ${tenths}
    Delete "$INSTDIR\${MAINBINARYNAME}.exe"
    ${IfNot} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
      ${Break}
    ${EndIf}
    Sleep 100
  ${Next}
  ClearErrors
!macroend

!macro CloseApp
  !insertmacro DeleteProgram 20
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    ; The app is running. This asks the user before it closes the app, except in a silent
    ; or passive update.
    !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
    !insertmacro DeleteProgram 100
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro CloseApp
!macroend

; ---- Deleting the data ----

; Whether the user wants the data and the master key deleted. The template's own variable,
; $DeleteAppDataCheckboxState, stays 1 only when the folders are gone.
Var DeletesData

; For `DeleteFolder`: the real paths of the folder that REPOVAULT_DATA_DIR names and of the
; one to delete, and whether the second one may be deleted.
Var ChosenPath
Var FolderPath
Var MayDelete

; Gives the real path of a folder, without links, short names or a different case. It's
; empty when there is no such folder.
!macro RealPath path result
  StrCpy ${result} ""
  ; Any access, shared with everyone, and only if it exists. The flag allows folders.
  System::Call 'kernel32::CreateFileW(w "${path}", i 0, i 7, p 0, i 3, i 0x02000000, p 0) p .r0'
  ${If} $0 P<> -1
    System::Call 'kernel32::GetFinalPathNameByHandleW(p r0, w .s, i ${NSIS_MAX_STRLEN}, i 0)'
    Pop ${result}
    System::Call 'kernel32::CloseHandle(p r0)'
  ${EndIf}
!macroend

; Deletes a folder of the app, unless the folder that REPOVAULT_DATA_DIR names is in it.
; The template would delete the second one too, and it would follow links to other folders.
; So this does it first, and stops the template if anything is left.
!macro DeleteFolder folder
  StrCpy $MayDelete 1
  ReadEnvStr $1 "REPOVAULT_DATA_DIR"
  ${If} $1 != ""
    !insertmacro RealPath "$1" $ChosenPath
    !insertmacro RealPath "${folder}" $FolderPath
    ${If} $ChosenPath != ""
    ${AndIf} $FolderPath != ""
      ; Whether the chosen path starts with the other one.
      StrLen $0 "$FolderPath\"
      StrCpy $0 "$ChosenPath\" $0
      ${If} $0 == "$FolderPath\"
        StrCpy $MayDelete 0
        StrCpy $DeleteAppDataCheckboxState 0
        DetailPrint "REPOVAULT_DATA_DIR names a folder in ${folder}, so that is kept."
      ${EndIf}
    ${EndIf}
  ${EndIf}

  ${If} $MayDelete = 1
    ; WebView2 can hold files for a moment after the app ends.
    ${For} $0 1 30
      ${IfNot} ${FileExists} "${folder}\*.*"
        ${Break}
      ${EndIf}
      ${If} $0 > 1
        Sleep 500
      ${EndIf}
      ; Unlike NSIS's own RMDir /r, this removes a link without touching what it leads to.
      nsExec::Exec '"$SYSDIR\cmd.exe" /d /c rmdir /s /q "${folder}"'
      Pop $1
    ${Next}
    ${If} ${FileExists} "${folder}\*.*"
      StrCpy $DeleteAppDataCheckboxState 0
      MessageBox MB_ICONEXCLAMATION "$(dataNotDeleted)$\n$\n${folder}" /SD IDOK
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro CloseApp
  StrCpy $DeletesData 0
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    StrCpy $DeletesData 1
    !insertmacro DeleteFolder "$LOCALAPPDATA\${BUNDLEID}"
    !insertmacro DeleteFolder "$APPDATA\${BUNDLEID}"
  ${EndIf}
!macroend

; The template doesn't know about the master key in Windows Credential Manager.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeletesData = 1
    ; The name that `master_key` in `src/key.rs` gives it. 1 is CRED_TYPE_GENERIC, and 1168
    ; means that there is none.
    System::Call 'advapi32::CredDeleteW(w "master-key.${BUNDLEID}", i 1, i 0) i .r0 ?e'
    Pop $1
    ${If} $0 = 0
    ${AndIf} $1 <> 1168
      MessageBox MB_ICONEXCLAMATION "$(keyNotDeleted)" /SD IDOK
    ${EndIf}
  ${EndIf}
!macroend
