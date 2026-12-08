@echo off
chcp 65001 >nul
echo ============================================================
echo   MACH3 TRACKER — GERADOR DE INSTALADOR WINDOWS (.EXE)
echo ============================================================
echo.

cd /d "%~dp0desktop"
if not exist "node_modules" (
    echo [1/2] Instalando dependencias do Desktop (Electron)...
    call npm.cmd install
    if errorlevel 1 (
        echo ERRO ao instalar dependencias!
        pause
        exit /b 1
    )
)

echo [2/2] Compilando Dashboard e gerando instalador .exe...
call npm.cmd run dist
if errorlevel 1 (
    echo ERRO ao gerar instalador!
    pause
    exit /b 1
)

echo.
echo ============================================================
echo   INSTALADOR GERADO COM SUCESSO!
echo   Pasta: %~dp0desktop\dist
echo ============================================================
explorer "%~dp0desktop\dist"
pause
