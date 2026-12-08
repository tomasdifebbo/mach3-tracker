@echo off
chcp 65001 >nul
:: Solicita elevacao de Administrador automaticamente
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -Command "Start-Process '%~f0' -Verb RunAs"
    exit /b
)

echo ============================================================
echo   RESTAURANDO ESCRITA NA REDE (DESTRAVAR)
echo   Pasta: \\TOMAS\arquivos 2024  (E:\arquivos 2024)
echo ============================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s='arquivos 2024';" ^
  "Revoke-SmbShareAccess -Name $s -AccountName 'Todos' -Force -ErrorAction SilentlyContinue | Out-Null;" ^
  "Grant-SmbShareAccess -Name $s -AccountName 'Todos' -AccessRight Full -Force | Out-Null;" ^
  "Grant-SmbShareAccess -Name $s -AccountName 'BUILTIN\Administradores' -AccessRight Full -Force | Out-Null;" ^
  "Write-Host 'Permissoes restauradas!' -ForegroundColor Yellow;" ^
  "Get-SmbShareAccess -Name $s | Format-Table -AutoSize"

echo.
pause
