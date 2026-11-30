@echo off
setlocal EnableExtensions
title ARREGLAR OPENGL - Mesa3D llvmpipe
rem Coloca los 3 DLLs de Mesa3D (opengl32 + libgallium_wgl + libglapi) junto al
rem javaw.exe del launcher. Sirve para PCs sin OpenGL 3.2 (Intel HD 2000/3000...):
rem MC 1.17+ abre con render por software (llvmpipe), FPS bajos pero funciona.
rem USO: poner este .cmd en la carpeta del launcher (junto a SyncApp.exe) y ejecutarlo.

set "BASEURL=https://github.com/shusukegxe/modsitosde-miencraft-.v/releases/download/mesa-24.3.4"
set "DL=%TEMP%\mesa_fix"

echo === ARREGLAR OPENGL (Mesa3D llvmpipe) ===
echo.

set "RAIZ=%~dp0"
if not exist "%RAIZ%SyncApp.exe" (
  echo [X] No encontre SyncApp.exe junto a este .cmd.
  echo     Pon este archivo en la carpeta del launcher y vuelve a ejecutarlo.
  pause
  exit /b 1
)
echo [+] Launcher encontrado en %RAIZ%

where curl >nul 2>nul
if %errorlevel%==0 (set "BAJADOR=curl -L --retry 5 --retry-delay 3 -o") else (set "BAJADOR=powershell")

if not exist "%DL%" mkdir "%DL%"

for %%F in (opengl32.dll libglapi.dll libgallium_wgl.dll) do (
  if not exist "%DL%\%%F" (
    echo [+] Descargando %%F ...
    if "%BAJADOR%"=="powershell" (
      powershell -NoProfile -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri '%BASEURL%/%%F' -OutFile '%DL%\%%F'"
    ) else (
      curl -L --retry 5 --retry-delay 3 -o "%DL%\%%F" "%BASEURL%/%%F"
    )
  )
)

rem -- verificacion de tamanos minimos
for %%F in (opengl32.dll libglapi.dll libgallium_wgl.dll) do (
  if not exist "%DL%\%%F" goto fallo
  for %%B in ("%DL%\%%F") do (
    if %%~zB LSS 100000 goto fallo
  )
)
if not exist "%DL%\libgallium_wgl.dll" goto fallo
for %%B in ("%DL%\libgallium_wgl.dll") do if %%~zB LSS 50000000 goto fallo

set /a N=0
for /d %%R in ("%RAIZ%runtime*") do if exist "%%R\bin\javaw.exe" (
  for %%F in (opengl32.dll libglapi.dll libgallium_wgl.dll) do copy /y "%DL%\%%F" "%%R\bin\%%F" >nul
  echo [+] Instalado en %%R\bin\
  set /a N+=1
)
if %N%==0 (
  echo [X] No encontre runtime\bin con javaw.exe.
  echo     Abre el launcher una vez para que baje Java y vuelve a ejecutar este .cmd.
  pause
  exit /b 1
)
rd /s /q "%DL%" >nul 2>nul
echo.
echo === LISTO ===
echo Abre el launcher y dale JUGAR. El FPS sera bajito (render por software):
echo en Opciones baja la distancia de render a 4 y la de simulacion a 4-5.
echo Si algun dia le instalan una tarjeta de video real, corre QUITAR-OPENGL.cmd
pause
exit /b 0

:fallo
echo [X] No pude descargar los DLLs (internet?). Vuelve a intentar.
rd /s /q "%DL%" >nul 2>nul
pause
exit /b 1
