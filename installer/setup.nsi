; Build: makensis -INPUTCHARSET UTF8 installer/setup.nsi   (the result goes to dist/)
Unicode true
!include "MUI2.nsh"
!define VERSION "1.0"
!define NAME "Qichu Edit"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\qichu_edit"
Name "${NAME}"
OutFile "..\dist\Qichu-Edit-${VERSION}-Setup.exe"
; all users: the folder every CEP host reads
InstallDir "$COMMONFILES32\Adobe\CEP\extensions\qichu_edit"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
ManifestDPIAware true
BrandingText "${NAME} ${VERSION}"
VIProductVersion "${VERSION}.0.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "qichu"

!define MUI_ICON "qichu_edit.ico"
!define MUI_UNICON "qichu_edit.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME)"
!define MUI_FINISHPAGE_TEXT "$(T_FINISH)"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
; the language of Windows is used, English for everything else
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "Uzbek"

LangString T_WELCOME ${LANG_ENGLISH} "Qichu Edit is a panel for After Effects and Premiere Pro 2022 and newer.$\r$\n$\r$\nSave your work and close both apps, then press Install.$\r$\n$\r$\nThe panel is not signed by Adobe, so Setup also turns on Adobe's PlayerDebugMode setting, which allows unsigned panels."
LangString T_WELCOME ${LANG_RUSSIAN} "Qichu Edit - панель для After Effects и Premiere Pro 2022 и новее.$\r$\n$\r$\nСохраните работу, закройте обе программы и нажмите «Установить».$\r$\n$\r$\nПанель не подписана Adobe, поэтому установщик включает параметр Adobe PlayerDebugMode, который разрешает неподписанные панели."
LangString T_WELCOME ${LANG_UZBEK} "Qichu Edit - After Effects va Premiere Pro 2022 va yangiroq versiyalari uchun panel.$\r$\n$\r$\nIshingizni saqlang, ikkala dasturni yoping va o'rnatishni boshlang.$\r$\n$\r$\nPanel Adobe tomonidan imzolanmagan, shuning uchun o'rnatuvchi imzosiz panellarga ruxsat beruvchi PlayerDebugMode sozlamasini yoqadi."
LangString T_FINISH ${LANG_ENGLISH} "Done. Open After Effects or Premiere Pro, then choose Window > Extensions > Qichu Edit."
LangString T_FINISH ${LANG_RUSSIAN} "Готово. Откройте After Effects или Premiere Pro и выберите Window > Extensions > Qichu Edit (Окно > Расширения)."
LangString T_FINISH ${LANG_UZBEK} "Tayyor. After Effects yoki Premiere Pro'ni oching: Window > Extensions > Qichu Edit."
LangString T_RUNNING ${LANG_ENGLISH} "is running. Save your work, close it and press Retry."
LangString T_RUNNING ${LANG_RUSSIAN} "запущен. Сохраните работу, закройте программу и нажмите «Повтор»."
LangString T_RUNNING ${LANG_UZBEK} "ochiq turibdi. Ishingizni saqlab, uni yoping va qayta urining."
LangString T_LOCKED ${LANG_ENGLISH} "The old version could not be removed. Restart Windows and run Setup again."
LangString T_LOCKED ${LANG_RUSSIAN} "Не удалось удалить старую версию. Перезагрузите Windows и запустите установку снова."
LangString T_LOCKED ${LANG_UZBEK} "Eski versiyani o'chirib bo'lmadi. Windows'ni qayta yoqib, o'rnatishni takrorlang."
LangString T_FILES ${LANG_ENGLISH} "Some files could not be copied. Check free space and antivirus, then run Setup again."
LangString T_FILES ${LANG_RUSSIAN} "Не все файлы скопированы. Проверьте место на диске и антивирус, затем запустите установку снова."
LangString T_FILES ${LANG_UZBEK} "Ba'zi fayllar ko'chirilmadi. Diskdagi joy va antivirusni tekshirib, o'rnatishni takrorlang."

; files of a running app are locked and would be half updated
!macro CloseApp PROC TITLE
  !define L ${__LINE__}
  again_${L}:
  nsExec::ExecToStack 'cmd /c tasklist /NH /FI "IMAGENAME eq ${PROC}" | find /I "${PROC}"'
  Pop $0
  Pop $1
  StrCmp $0 "0" 0 done_${L}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${TITLE} $(T_RUNNING)" /SD IDCANCEL IDRETRY again_${L}
  Abort
  done_${L}:
  !undef L
!macroend
!macro CloseApps
  !insertmacro CloseApp "AfterFX.exe" "After Effects"
  !insertmacro CloseApp "AfterFX (Beta).exe" "After Effects (Beta)"
  !insertmacro CloseApp "Adobe Premiere Pro.exe" "Premiere Pro"
  !insertmacro CloseApp "Adobe Premiere.exe" "Premiere"
!macroend

; Runs once per signed-in Windows account. With an administrator password from another account, HKCU would be
; the administrator's registry and not the one of the person who edits, so every loaded account is covered.
!macro EachUser BODY
  !define E ${__LINE__}
  StrCpy $R0 0
  next_${E}:
    EnumRegKey $R1 HKU "" $R0
    StrCmp $R1 "" end_${E}
    IntOp $R0 $R0 + 1
    StrCpy $R2 $R1 9
    StrCmp $R2 "S-1-5-21-" ok_${E}
    StrCmp $R2 "S-1-12-1-" ok_${E}
    Goto next_${E}
  ok_${E}:
    StrCpy $R2 $R1 "" -8
    StrCmp $R2 "_Classes" next_${E}
    !insertmacro ${BODY}
    Goto next_${E}
  end_${E}:
  !undef E
!macroend

!macro DebugOn
  WriteRegStr HKU "$R1\Software\Adobe\CSXS.11" "PlayerDebugMode" "1"
  WriteRegStr HKU "$R1\Software\Adobe\CSXS.12" "PlayerDebugMode" "1"
  WriteRegStr HKU "$R1\Software\Adobe\CSXS.13" "PlayerDebugMode" "1"
  WriteRegStr HKU "$R1\Software\Adobe\CSXS.14" "PlayerDebugMode" "1"
  WriteRegStr HKU "$R1\Software\Adobe\CSXS.15" "PlayerDebugMode" "1"
  WriteRegStr HKU "$R1\Software\Adobe\CSXS.16" "PlayerDebugMode" "1"
!macroend

; up to 2.1 the panel was called AvazHub and lived in each user's own folder; two copies would show up as two panels
!macro RemoveOld
  !define O ${__LINE__}
  ReadRegStr $R3 HKU "$R1\Volatile Environment" "APPDATA"
  StrCmp $R3 "" skip_${O}
  IfFileExists "$R3\Adobe\CEP\extensions\AvazHub\CSXS\manifest.xml" 0 skip_${O}
  RMDir /r "$R3\Adobe\CEP\extensions\AvazHub"
  Delete "$R3\AvazHub\uninstall.exe"
  skip_${O}:
  DeleteRegKey HKU "$R1\Software\Microsoft\Windows\CurrentVersion\Uninstall\AvazHub"
  !undef O
!macroend

Section
  !insertmacro CloseApps
  RMDir /r "$INSTDIR"
  IfFileExists "$INSTDIR\client\app.js" 0 +3
    MessageBox MB_OK|MB_ICONSTOP "$(T_LOCKED)" /SD IDOK
    Abort
  !insertmacro EachUser RemoveOld
  ; 2.2 used the same shared folders under the old name
  RMDir /r "$COMMONFILES32\Adobe\CEP\extensions\AvazHub"
  Delete "$PROGRAMFILES32\AvazHub\avazhub.ico"
  Delete "$PROGRAMFILES32\AvazHub\uninstall.exe"
  RMDir "$PROGRAMFILES32\AvazHub"
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\AvazHub"
  ClearErrors
  SetOutPath "$INSTDIR"
  File /r "..\ext\*.*"
  IfErrors 0 +3
    MessageBox MB_OK|MB_ICONSTOP "$(T_FILES)" /SD IDOK
    Abort
  !insertmacro EachUser DebugOn

  SetOutPath "$PROGRAMFILES32\qichu_edit"
  File "qichu_edit.ico"
  WriteUninstaller "$PROGRAMFILES32\qichu_edit\uninstall.exe"
  WriteRegStr HKLM "${UNKEY}" "DisplayName" "${NAME}"
  WriteRegStr HKLM "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNKEY}" "DisplayIcon" "$PROGRAMFILES32\qichu_edit\qichu_edit.ico"
  WriteRegStr HKLM "${UNKEY}" "UninstallString" '"$PROGRAMFILES32\qichu_edit\uninstall.exe"'
  WriteRegStr HKLM "${UNKEY}" "QuietUninstallString" '"$PROGRAMFILES32\qichu_edit\uninstall.exe" /S'
  WriteRegDWORD HKLM "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro CloseApps
  ; saved comps and favourites in %APPDATA%\qichu_edit are kept on purpose
  RMDir /r "$COMMONFILES32\Adobe\CEP\extensions\qichu_edit"
  Delete "$PROGRAMFILES32\qichu_edit\qichu_edit.ico"
  Delete "$PROGRAMFILES32\qichu_edit\uninstall.exe"
  RMDir "$PROGRAMFILES32\qichu_edit"
  DeleteRegKey HKLM "${UNKEY}"
SectionEnd
