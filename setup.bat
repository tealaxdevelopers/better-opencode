@echo off
chcp 65001 >nul
title OpenCode Setup Wizard
mode con: cols=78 lines=42
color 0B
setlocal
set "HAS_GITHUB="
set "HAS_BRAVE="
set "HAS_GITHUB_MULTI="

echo.
echo  ============================================
echo    OpenCode Setup Wizard
echo    ~ Fully automated configuration ~
echo  ============================================
echo.

:ask_lang
set "lang="
set /p "lang=  Dil / Language / Yazyk (tr / us / ru): "
if /i "%lang%"=="tr" goto lang_tr
if /i "%lang%"=="us" goto lang_us
if /i "%lang%"=="ru" goto lang_ru
echo  ** type tr, us or ru **
goto ask_lang

:lang_ok
echo.
REM ---- 1. Canonical Filesystem Path and Username Separation ----
set "WINDOWS_HOME=%USERPROFILE%"
set "target_dir=%USERPROFILE%\.config\opencode"
set "default_username=%USERNAME%"
set "username="
set /p "username=  %L_USER_ASK% (ENTER = %default_username%): "
if "%username%"=="" set "username=%default_username%"
set "AGENT_USERNAME=%username%"
set "OC_USERNAME=%username%"

set "addressing=%L_ADDR_DEF%"
set "addr_in="
set /p "addr_in=  %L_ADDR_ASK% (ENTER = %addressing%): "
if not "%addr_in%"=="" set "addressing=%addr_in%"

echo.
echo  %L_PERSONA_HEAD%
echo  %L_PERSONA_OPT1%
echo  %L_PERSONA_OPT2%
echo  %L_PERSONA_OPT3%
set "persona="
set /p "persona=  %L_PERSONA_ASK% (ENTER = 1): "
if "%persona%"=="" set "persona=1"
if "%persona%"=="2" (set "OC_PERSONA_MODE=remote") else (set "OC_PERSONA_MODE=local")

echo.
echo  %L_GH_INFO%

REM ================= GITHUB KEY =================
:ask_ghkey
set "GH_STATUS="
set "GH_LOGIN="
set "DETECTED_GH_KEY="
set "DETECTED_GH_COUNT="

for /f "tokens=1,2 delims==" %%A in ('node "%~dp0scripts\verify-credentials.mjs" detect-github 2^>nul') do (
  if "%%A"=="STATUS" set "GH_STATUS=%%B"
  if "%%A"=="LOGIN" set "GH_LOGIN=%%B"
  if "%%A"=="KEY" set "DETECTED_GH_KEY=%%B"
  if "%%A"=="COUNT" set "DETECTED_GH_COUNT=%%B"
)

if "%GH_STATUS%"=="LIVE" goto gh_live
if "%GH_STATUS%"=="INVALID" goto gh_invalid
if "%GH_STATUS%"=="EXISTS" goto gh_exists
goto gh_prompt

:gh_live
echo.
echo  %L_KEY_GH_LIVE%%GH_LOGIN%)
if defined DETECTED_GH_COUNT if not "%DETECTED_GH_COUNT%"=="1" echo      Token pool: %DETECTED_GH_COUNT%
goto gh_keep_ask

:gh_exists
echo.
echo  %L_KEY_GH_EXISTS%
goto gh_keep_ask

:gh_invalid
echo.
echo  %L_KEY_GH_INVALID%
goto gh_prompt

:gh_keep_ask
set "use_detected="
set /p "use_detected=  %L_KEY_KEEP_ASK% (ENTER = yes): "
if "%use_detected%"=="" goto gh_use_detected
set "ghkey=%use_detected%"
goto process_ghkey

:gh_use_detected
set "HAS_GITHUB=1"
if defined DETECTED_GH_COUNT if not "%DETECTED_GH_COUNT%"=="1" set "HAS_GITHUB_MULTI=1"
goto ask_bravekey

:gh_prompt
set "ghkey="
set /p "ghkey=  %L_GH_ASK%: "
if "%ghkey%"=="" goto gh_skip

:process_ghkey
set "gh_n=0"
set "single_gh_key="
set "ghrest=%ghkey%"

:gh_split
set "tok="
for /f "tokens=1* delims=," %%A in ("%ghrest%") do (
  set "tok=%%A"
  set "ghrest=%%B"
)
if "%tok%"=="" goto gh_finish
for /f "tokens=* delims= " %%X in ("%tok%") do set "tok=%%X"
if "%tok%"=="" goto gh_split
call :check_chars tok
if errorlevel 1 goto gh_badchars
set /a gh_n+=1
setx GITHUB_API_KEY_%gh_n% "%tok%" >nul
set "GITHUB_API_KEY_%gh_n%=%tok%"
if "%gh_n%"=="1" set "single_gh_key=%tok%"
set "KEYLENCHK="
for /f %%L in ('powershell -NoProfile -Command "if('%tok%'.Length -gt 1000){'LONG'}"') do set "KEYLENCHK=%%L"
if "%KEYLENCHK%"=="LONG" echo  [!] Warning: API key may be truncated - setx limit 1024 chars.
set "KEYLENCHK="
goto gh_split

:gh_badchars
echo  %L_BAD_CHARS%
set "ghkey="
goto gh_prompt

:gh_skip
echo  %L_GH_SKIP%
goto ask_bravekey

:gh_finish
if "%gh_n%"=="0" goto gh_skip
set "HAS_GITHUB=1"
set "GITHUB_API_KEY=%single_gh_key%"
if not "%gh_n%"=="1" goto gh_multi
setx GITHUB_API_KEY "%single_gh_key%" >nul
echo  [+] GITHUB_API_KEY saved.
goto ask_bravekey

:gh_multi
set "HAS_GITHUB_MULTI=1"
set "GITHUB_TOKEN_COUNT=%gh_n%"
setx GITHUB_TOKEN_COUNT "%gh_n%" >nul
setx GITHUB_API_KEY "%single_gh_key%" >nul
echo  %L_GH_SET1%%gh_n%%L_GH_SET2%
goto ask_bravekey

REM ================= BRAVE KEY =================
:ask_bravekey
set "BRAVE_STATUS="
set "DETECTED_BRAVE="
for /f "tokens=1,2 delims==" %%A in ('node "%~dp0scripts\verify-credentials.mjs" detect-brave 2^>nul') do (
  if "%%A"=="STATUS" set "BRAVE_STATUS=%%B"
  if "%%A"=="KEY" set "DETECTED_BRAVE=%%B"
)

if not "%BRAVE_STATUS%"=="EXISTS" goto brave_prompt
echo.
echo  %L_KEY_BRAVE_FOUND%
set "use_brave="
set /p "use_brave=  %L_KEY_KEEP_ASK% (ENTER = yes): "
if "%use_brave%"=="" goto brave_use_detected
set "bravekey=%use_brave%"
goto process_bravekey

:brave_use_detected
set "HAS_BRAVE=1"
goto install_start

:brave_prompt
echo.
echo  %L_BRAVE_INFO%
set "bravekey="
set /p "bravekey=  %L_BRAVE_ASK%: "
if "%bravekey%"=="" goto brave_skip

:process_bravekey
call :check_chars bravekey
if errorlevel 1 goto brave_badchars
setx BRAVE_API_KEY "%bravekey%" >nul
set "BRAVE_API_KEY=%bravekey%"
set "HAS_BRAVE=1"
echo  %L_BRAVE_SET%
goto install_start

:brave_badchars
echo  %L_BAD_CHARS%
goto brave_prompt

:brave_skip
echo  %L_BRAVE_SKIP%
goto install_start

REM ================= INSTALL =================
:install_start
set "source_dir=%~dp0source"
set "OC_USERNAME=%username%"
set "AGENT_USERNAME=%username%"
set "OC_ADDRESSING=%addressing%"
set "OC_LANGUAGE=%L_LANG_WORD%"
set "OC_TARGET=%target_dir%"
set "OC_SOURCE=%source_dir%"

echo.
echo  ============================================
echo  %L_SUM_HEAD%
echo    %L_USER%:    %username%
echo    %L_ADDR%:   %addressing%
echo    %L_LANG%:    %L_LANG_WORD%
echo    %L_TARG%:  %target_dir%
echo  ============================================
echo.

echo  [1/7] %L_S1%
if not exist "%target_dir%" mkdir "%target_dir%" 2>nul
if not exist "%target_dir%" goto err_mkdir
for %%D in (skills agents commands instructions agent scripts) do (
  if not exist "%target_dir%\%%D" mkdir "%target_dir%\%%D" 2>nul
  if not exist "%target_dir%\%%D" goto err_mkdir
)
echo         OK

echo  [2/7] %L_S2%
xcopy "%source_dir%\skills\*" "%target_dir%\skills\" /E /I /Y /Q >nul 2>nul
echo         OK

echo  [3/7] %L_S3%
xcopy "%source_dir%\agents\*" "%target_dir%\agents\" /E /I /Y /Q >nul 2>nul
xcopy "%source_dir%\commands\*" "%target_dir%\commands\" /E /I /Y /Q >nul 2>nul
xcopy "%source_dir%\instructions\*" "%target_dir%\instructions\" /E /I /Y /Q >nul 2>nul
echo         OK

echo  [4/7] %L_S4% (%addressing%, %L_LANG_WORD%)
echo         (handled by build-config)
echo         OK

echo  [5/7] %L_S5% (%username%)
if "%HAS_GITHUB_MULTI%"=="1" set "OC_GH_MULTI=1"
REM Persist kit root for update-checker (strip trailing backslash so setx quoting works)
set "KIT_DIR=%~dp0"
if "%KIT_DIR:~-1%"=="\" set "KIT_DIR=%KIT_DIR:~0,-1%"
setx OC_KIT_DIR "%KIT_DIR%" >nul 2>nul
where node >nul 2>nul
if errorlevel 1 goto err_node
node "%~dp0scripts\build-config.mjs"
if errorlevel 1 goto err_build
echo         OK

echo  [6/7] %L_S6%
echo         (handled by build-config)
echo         OK

echo  [7/7] %L_S7%
echo         (handled by build-config)
echo         OK

echo.
echo  ============================================
echo  %L_DONE_HEAD%
echo    %L_USER%:    %username%
echo    %L_ADDR%:   %addressing%
echo    %L_LANG%:    %L_LANG_WORD%
if not "%HAS_GITHUB%"=="1" goto done_nogh
if "%HAS_GITHUB_MULTI%"=="1" goto done_ghmulti
echo    GitHub API key: OK
goto done_brave
:done_ghmulti
echo    GitHub API key: OK [multi-token auto-rotator]
goto done_brave
:done_nogh
echo    %L_DONE_NOGH%
:done_brave
if "%HAS_BRAVE%"=="1" (echo    Brave API key:  OK) else (echo    %L_DONE_NOBRAVE%)
echo    Persona: %OC_PERSONA_MODE%
echo  ============================================
echo.
echo  %L_RUN_HINT1%
echo    opencode
echo.
pause
exit /b 0

:err_mkdir
echo  [!] Error: cannot create directory in %target_dir%
echo      Check permissions or run as administrator.
pause
exit /b 1

:err_node
echo         node not found
pause
exit /b 1

:err_build
echo         ERROR!
pause
exit /b 1

:check_chars
call set "CHK_VAL=%%%~1%%"
REM Block characters that break cmd/setx parsing: & < > ! ^ % and double quote
powershell -NoProfile -Command "if ($env:CHK_VAL -match '[&<>!^%%\x22]') { exit 1 } else { exit 0 }"
exit /b %errorlevel%

:lang_tr
set "L_LANG_WORD=Turkce"
set "L_USER_ASK=Kullanici adin ne?"
set "L_ADDR_ASK=Sana nasil hitap edilsin?"
set "L_ADDR_DEF=Tealax"
set "L_LANG=Dil"
set "L_GH_INFO=Birincil: GitHub API key. Bos birakirsan GitHub MCP kapali kurulur."
set "L_GH_ASK=GitHub API key'ler - birden fazla ise virgulle ayir (ENTER = atla)"
set "L_GH_SKIP=[i] Atlandi. Sonra eklemek icin: setx GITHUB_API_KEY ..."
set "L_GH_SET1=[+] "
set "L_GH_SET2= GitHub anahtari kaydedildi (GITHUB_API_KEY_1..N). Runtime rotator aktif."
set "L_BRAVE_INFO=Ikincil: Brave Search API key. Varsa web aramasi acilir."
set "L_BRAVE_ASK=Brave API key (ENTER = atla)"
set "L_BRAVE_SKIP=[i] Atlandi. Brave web aramasi kapali kuruldu."
set "L_BRAVE_SET=[+] BRAVE_API_KEY kaydedildi, brave-search MCP aktif olacak."
set "L_PERSONA_HEAD=Agent persona kaynagi sec:"
set "L_PERSONA_OPT1=  [1] Yerel persona (ag gerektirmez, dahili varsayilan)"
set "L_PERSONA_OPT2=  [2] Uzak onerilen persona (sunucudan guncellenebilir)"
set "L_PERSONA_OPT3=  Varsayilan: 1 (yerel)"
set "L_PERSONA_ASK=Secim numarasi"
set "L_BAD_CHARS=[!] Gecersiz karakter algilandi, tekrar gir."
set "L_SUM_HEAD=KURULUM BASLIYOR"
set "L_USER=User"
set "L_ADDR=Hitap"
set "L_TARG=Hedef"
set "L_S1=Klasorler olusturuluyor"
set "L_S2=Skills dosyalari kopyalaniyor"
set "L_S3=Agent, command, instruction, plugin kopyalaniyor"
set "L_S4=Rules.md olusturuluyor"
set "L_S5=opencode.jsonc olusturuluyor"
set "L_S6=Manifest yaziliyor"
set "L_S7=Arastirma skill'ine hitap isleniyor"
set "L_DONE_HEAD=KURULUM TAMAMLANDI!"
set "L_DONE_NOGH=GitHub MCP: kapali - key verilmedi"
set "L_DONE_NOBRAVE=Brave arama: kapali - key verilmedi"
set "L_RUN_HINT1=[*] Baslatmak icin:"
set "L_KEY_GH_FOUND=[+] GitHub API key bulundu - otomatik aktif"
set "L_KEY_BRAVE_FOUND=[+] Brave API key bulundu - otomatik aktif"
set "L_KEY_KEEP_ASK=Mevcut key kullanilsin mi?"
set "L_KEY_GH_LIVE=[+] GitHub API key dogrulandi (aktif / live: @"
set "L_KEY_GH_EXISTS=[+] Kayitli GitHub API key bulundu (otomatik aktif)"
set "L_KEY_GH_INVALID=[!] Kayitli GitHub API key gecersiz veya suresi dolmus (401). Lutfen gecerli bir token girin."
goto lang_ok

:lang_us
set "L_LANG_WORD=English"
set "L_USER_ASK=What is your username?"
set "L_ADDR_ASK=How should the agent address you?"
set "L_ADDR_DEF=Boss"
set "L_LANG=Language"
set "L_GH_INFO=Primary: GitHub API key(s). Leave empty to install GitHub MCP disabled."
set "L_GH_ASK=GitHub API keys - separate multiple with commas (ENTER = skip)"
set "L_GH_SKIP=[i] Skipped. To add later: setx GITHUB_API_KEY ..."
set "L_GH_SET1=[+] "
set "L_GH_SET2= GitHub keys saved (GITHUB_API_KEY_1..N). Runtime rotator enabled."
set "L_BRAVE_INFO=Secondary: Brave Search API key. Enables web search if provided."
set "L_BRAVE_ASK=Brave API key (ENTER = skip)"
set "L_BRAVE_SKIP=[i] Skipped. Brave web search installed disabled."
set "L_BRAVE_SET=[+] BRAVE_API_KEY saved, brave-search MCP will be enabled."
set "L_PERSONA_HEAD=Choose agent persona source:"
set "L_PERSONA_OPT1=  [1] Local persona (no network needed, built-in default)"
set "L_PERSONA_OPT2=  [2] Remote recommended persona (updatable from server)"
set "L_PERSONA_OPT3=  Default: 1 (local)"
set "L_PERSONA_ASK=Option number"
set "L_BAD_CHARS=[!] Invalid characters detected, try again."
set "L_SUM_HEAD=STARTING SETUP"
set "L_USER=User"
set "L_ADDR=Addressing"
set "L_TARG=Target"
set "L_S1=Creating folders"
set "L_S2=Copying skill files"
set "L_S3=Copying agents, commands, instructions, plugins"
set "L_S4=Generating rules.md"
set "L_S5=Generating opencode.jsonc"
set "L_S6=Writing manifest"
set "L_S7=Patching addressing into research skill"
set "L_DONE_HEAD=SETUP COMPLETE!"
set "L_DONE_NOGH=GitHub MCP: off - no key given"
set "L_DONE_NOBRAVE=Brave search: off - no key given"
set "L_RUN_HINT1=[*] To launch:"
set "L_KEY_GH_FOUND=[+] GitHub API key found - auto-activated"
set "L_KEY_BRAVE_FOUND=[+] Brave API key found - auto-activated"
set "L_KEY_KEEP_ASK=Use existing key?"
set "L_KEY_GH_LIVE=[+] GitHub API key verified (active / live: @"
set "L_KEY_GH_EXISTS=[+] Existing GitHub API key found (auto-activated)"
set "L_KEY_GH_INVALID=[!] Existing GitHub API key is invalid or expired (401). Please enter a valid token."
goto lang_ok

:lang_ru
set "L_LANG_WORD=Russkiy"
set "L_USER_ASK=Vvedite imya polzovatelya?"
set "L_ADDR_ASK=Kak k vam obrashchatsya?"
set "L_ADDR_DEF=Tealax"
set "L_LANG=Yazyk"
set "L_GH_INFO=Pervichnyy: GitHub API klyuchi. Pustoy propusk = GitHub MCP vyklyuchen."
set "L_GH_ASK=GitHub API klyuchi - neskolko cherez zapyatuyu (ENTER = propustit)"
set "L_GH_SKIP=[i] Propushcheno. Dobavit pozzhe: setx GITHUB_API_KEY ..."
set "L_GH_SET1=[+] "
set "L_GH_SET2= GitHub klyucha sokhraneny (GITHUB_API_KEY_1..N). Runtime rotator aktivirovan."
set "L_BRAVE_INFO=Vtorichnyy: Brave Search API key. Vklyuchaet veb-poisk."
set "L_BRAVE_ASK=Brave API key (ENTER = propustit)"
set "L_BRAVE_SKIP=[i] Propushcheno. Brave veb-poisk ustanovlen vyklyuchennym."
set "L_BRAVE_SET=[+] BRAVE_API_KEY sokhranen, brave-search MCP budet aktivirovan."
set "L_PERSONA_HEAD=Vyberite istochnik personalii agenta:"
set "L_PERSONA_OPT1=  [1] Lokalnaya personaliya (bez seti, vstroyennyy standart)"
set "L_PERSONA_OPT2=  [2] Udalennaya rekomenduyemaya personaliya (obnovlyayetsya s servera)"
set "L_PERSONA_OPT3=  Po umolchaniyu: 1 (lokalnaya)"
set "L_PERSONA_ASK=Nomer varianta"
set "L_BAD_CHARS=[!] Nedopustimye simvoly, povtorite."
set "L_SUM_HEAD=NACHINAEM USTANOVKU"
set "L_USER=Polzovatel"
set "L_ADDR=Obrashcheniye"
set "L_TARG=Put"
set "L_S1=Sozdayu papki"
set "L_S2=Kopiruyu fayly navykov"
set "L_S3=Kopiruyu agentov, komandy, instruktsii, plaginy"
set "L_S4=Generiruyu rules.md"
set "L_S5=Generiruyu opencode.jsonc"
set "L_S6=Pishu manifest"
set "L_S7=Vnosyu obrashcheniye v navyk issledovaniya"
set "L_DONE_HEAD=USTANOVKA ZAVERSHENA!"
set "L_DONE_NOGH=GitHub MCP: vykl - klyuch ne dan"
set "L_DONE_NOBRAVE=Brave poisk: vykl - klyuch ne dan"
set "L_RUN_HINT1=[*] Zapusk:"
set "L_KEY_GH_FOUND=[+] GitHub API key nayden - avtoaktivirovan"
set "L_KEY_BRAVE_FOUND=[+] Brave API key nayden - avtoaktivirovan"
set "L_KEY_KEEP_ASK=Ispolzovat sushchestvuyushchiy klyuch?"
set "L_KEY_GH_LIVE=[+] GitHub API key proveren (aktivnyy: @"
set "L_KEY_GH_EXISTS=[+] Sushchestvuyushchiy GitHub API key nayden (avtoaktivirovan)"
set "L_KEY_GH_INVALID=[!] Sushchestvuyushchiy GitHub API key nedeystvitelen (401). Vvedite deystvitelnyy token."
goto lang_ok
