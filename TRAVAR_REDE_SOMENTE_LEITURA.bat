@echo off
chcp 65001 >nul
:: Solicita elevacao de Administrador automaticamente
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -Command "Start-Process '%~f0' -Verb RunAs"
    exit /b
)

echo ============================================================
echo   TRAVANDO COMPARTILHAMENTO DE REDE COMO SOMENTE LEITURA
echo   Pasta: \\TOMAS\arquivos 2024  (E:\arquivos 2024)
echo ============================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s='arquivos 2024';" ^
  "Revoke-SmbShareAccess -Name $s -AccountName 'Todos' -Force -ErrorAction SilentlyContinue | Out-Null;" ^
  "Grant-SmbShareAccess -Name $s -AccountName 'Todos' -AccessRight Read -Force | Out-Null;" ^
  "Revoke-SmbShareAccess -Name $s -AccountName 'BUILTIN\Administradores' -Force -ErrorAction SilentlyContinue | Out-Null;" ^
  "Write-Host 'Permissoes aplicadas com sucesso!' -ForegroundColor Green;" ^
  "Get-SmbShareAccess -Name $s | Format-Table -AutoSize"

echo.
echo [OK] As Routers na rede agora SO PODEM LER os arquivos (nao conseguem renomear, editar ou apagar).
echo [OK] Este PC principal (E:\arquivos 2024) continua com acesso total normal.
echo.
pause
