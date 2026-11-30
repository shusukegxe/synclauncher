@echo off
setlocal EnableExtensions
title QUITAR OPENGL de Mesa
rem Borra el opengl32.dll de Mesa de todos los runtime del launcher.
rem Solo hace falta si le instalaron una tarjeta de video real (con driver nuevo),
rem para que el juego vuelva a usar la GPU en vez del render por software.

set "RAIZ=%~dp0"
set /a N=0
for /d %%R in ("%RAIZ%runtime*") do if exist "%%R\bin\opengl32.dll" (
  for %%F in (opengl32.dll libglapi.dll libgallium_wgl.dll) do if exist "%%R\bin\%%F" (
    del "%%R\bin\%%F"
    echo [+] Quitado: %%R\bin\%%F
  )
  set /a N+=1
)
if %N%==0 echo No habia opengl32.dll de Mesa instalado.
echo.
pause
