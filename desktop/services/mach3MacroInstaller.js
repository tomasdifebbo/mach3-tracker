const fs = require('fs');
const path = require('path');

function sanitizeMachineTag(routerName) {
  const clean = String(routerName || 'ROUTER')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[,;"'\r\n]/g, '')
    .trim();
  return clean || 'ROUTER';
}

function buildM101Content(machineTag) {
  return [
    `' M101.m1s - MACH3 Tracker Start Job Tracking (${machineTag})`,
    'If Not IsLoading() Then',
    '    Dim timestamp, filepath, fso, f, dtStr, tmStr',
    '    timestamp = Now()',
    '    filepath = FileName()',
    '    If filepath = "" Then filepath = "Desconhecido"',
    '',
    '    Set fso = CreateObject("Scripting.FileSystemObject")',
    '',
    '    On Error Resume Next',
    '    Set f = fso.OpenTextFile("C:\\Mach3\\log_oficial.csv", 8, True)',
    '',
    '    If Err.Number = 0 Then',
    '        dtStr = Right("0" & Day(timestamp), 2) & "/" & Right("0" & Month(timestamp), 2) & "/" & Year(timestamp)',
    '        tmStr = Right("0" & Hour(timestamp), 2) & ":" & Right("0" & Minute(timestamp), 2) & ":" & Right("0" & Second(timestamp), 2)',
    '',
    `        f.WriteLine(dtStr & "," & tmStr & "," & filepath & ",${machineTag},INICIO")`,
    '        f.Close',
    '',
    `        Message "MACH3 TRACKER: INICIO REGISTRADO (${machineTag})!"`,
    '    Else',
    '        Message "ERRO CRITICO MACRO M101: " & Err.Description',
    '    End If',
    '    On Error GoTo 0',
    'End If',
    '',
  ].join('\r\n');
}

function buildM102Content(machineTag) {
  return [
    `' M102.m1s - MACH3 Tracker End Job Tracking (${machineTag})`,
    'If Not IsLoading() Then',
    '    Dim timestamp, fso, f, dtStr, tmStr',
    '    timestamp = Now()',
    '',
    '    Set fso = CreateObject("Scripting.FileSystemObject")',
    '',
    '    On Error Resume Next',
    '    Set f = fso.OpenTextFile("C:\\Mach3\\log_oficial.csv", 8, True)',
    '',
    '    If Err.Number = 0 Then',
    '        dtStr = Right("0" & Day(timestamp), 2) & "/" & Right("0" & Month(timestamp), 2) & "/" & Year(timestamp)',
    '        tmStr = Right("0" & Hour(timestamp), 2) & ":" & Right("0" & Minute(timestamp), 2) & ":" & Right("0" & Second(timestamp), 2)',
    '',
    `        f.WriteLine(dtStr & "," & tmStr & ",Desconhecido,${machineTag},FIM")`,
    '        f.Close',
    '',
    `        Message "MACH3 TRACKER: FIM REGISTRADO (${machineTag})!"`,
    '    Else',
    '        Message "ERRO CRITICO MACRO M102: " & Err.Description',
    '    End If',
    '    On Error GoTo 0',
    'End If',
    '',
  ].join('\r\n');
}

function installMach3Macros(selectedDir, routerName) {
  if (!selectedDir || !fs.existsSync(selectedDir)) {
    return { ok: false, error: 'Pasta selecionada não encontrada ou inacessível.' };
  }

  const cleanDir = selectedDir.replace(/[\\/]+$/, '');
  const baseLower = path.basename(cleanDir).toLowerCase();
  const parentLower = path.basename(path.dirname(cleanDir)).toLowerCase();

  let mach3Root = cleanDir;
  let targetProfileDirs = [];

  if (parentLower === 'macros') {
    // Usuário selecionou diretamente uma pasta de perfil (ex: C:\Mach3\macros\Mach3Mill)
    mach3Root = path.dirname(path.dirname(cleanDir));
    targetProfileDirs = [cleanDir];
  } else if (baseLower === 'macros') {
    // Usuário selecionou a pasta macros (ex: C:\Mach3\macros)
    mach3Root = path.dirname(cleanDir);
    const entries = fs.readdirSync(cleanDir, { withFileTypes: true }).filter((e) => e.isDirectory());
    targetProfileDirs = entries.length > 0
      ? entries.map((e) => path.join(cleanDir, e.name))
      : [path.join(cleanDir, 'Mach3Mill')];
  } else {
    // Usuário selecionou a raiz do Mach3 (ex: C:\Mach3 ou \\PC-ROUTER\Mach3)
    const macrosDir = path.join(cleanDir, 'macros');
    if (fs.existsSync(macrosDir) && fs.statSync(macrosDir).isDirectory()) {
      const entries = fs.readdirSync(macrosDir, { withFileTypes: true }).filter((e) => e.isDirectory());
      targetProfileDirs = entries.length > 0
        ? entries.map((e) => path.join(macrosDir, e.name))
        : [path.join(macrosDir, 'Mach3Mill')];
    } else {
      targetProfileDirs = [path.join(macrosDir, 'Mach3Mill')];
    }
  }

  const machineTag = sanitizeMachineTag(routerName);
  const m101 = Buffer.from(buildM101Content(machineTag), 'latin1');
  const m102 = Buffer.from(buildM102Content(machineTag), 'latin1');

  const installedProfiles = [];
  try {
    for (const profDir of targetProfileDirs) {
      fs.mkdirSync(profDir, { recursive: true });
      fs.writeFileSync(path.join(profDir, 'M101.m1s'), m101);
      fs.writeFileSync(path.join(profDir, 'M102.m1s'), m102);
      installedProfiles.push(path.basename(profDir));
    }

    const suggestedLogFile = path.join(mach3Root, 'log_oficial.csv');
    if (!fs.existsSync(suggestedLogFile)) {
      fs.writeFileSync(suggestedLogFile, '', 'latin1');
    }

    return {
      ok: true,
      profiles: installedProfiles,
      suggestedLogFile,
      machineTag,
    };
  } catch (err) {
    return {
      ok: false,
      error: `Falha ao gravar macros (verifique permissão de escrita na pasta): ${err.message}`,
    };
  }
}

function buildRouterInstallerBat(machineTag) {
  return [
    '@echo off',
    'chcp 65001 >nul',
    'color 0B',
    'echo ============================================================',
    `echo   MACH3 TRACKER — INSTALADOR DE MACROS (${machineTag})`,
    'echo ============================================================',
    'echo.',
    'set "MACH3_DIR=C:\\Mach3"',
    'if not exist "%MACH3_DIR%" (',
    '    echo [AVISO] Pasta C:\\Mach3 nao encontrada automaticamente.',
    '    set /p "MACH3_DIR=Digite o caminho da pasta Mach3 (ex: C:\\Mach3): "',
    ')',
    'if not exist "%MACH3_DIR%\\macros" mkdir "%MACH3_DIR%\\macros"',
    'set "FOUND=0"',
    'for /d %%D in ("%MACH3_DIR%\\macros\\*") do (',
    '    copy /Y "%~dp0M101.m1s" "%%D\\M101.m1s" >nul',
    '    copy /Y "%~dp0M102.m1s" "%%D\\M102.m1s" >nul',
    '    echo [OK] Macros instaladas no perfil: %%~nxD',
    '    set "FOUND=1"',
    ')',
    'if "%FOUND%"=="0" (',
    '    mkdir "%MACH3_DIR%\\macros\\Mach3Mill" 2>nul',
    '    copy /Y "%~dp0M101.m1s" "%MACH3_DIR%\\macros\\Mach3Mill\\M101.m1s" >nul',
    '    copy /Y "%~dp0M102.m1s" "%MACH3_DIR%\\macros\\Mach3Mill\\M102.m1s" >nul',
    '    echo [OK] Macros instaladas no perfil padrao: Mach3Mill',
    ')',
    'if not exist "%MACH3_DIR%\\log_oficial.csv" (',
    '    type nul > "%MACH3_DIR%\\log_oficial.csv"',
    ')',
    'echo.',
    'echo ============================================================',
    'echo   INSTALACAO CONCLUIDA COM SUCESSO!',
    'echo   Agora basta compartilhar C:\\Mach3 (somente leitura) na rede',
    'echo   ou abrir o MACH3 Tracker neste computador.',
    'echo ============================================================',
    'pause',
    '',
  ].join('\r\n');
}

function exportMach3MacrosPackage(destBaseDir, routerName) {
  if (!destBaseDir || !fs.existsSync(destBaseDir)) {
    return { ok: false, error: 'Pasta de destino não encontrada.' };
  }
  const machineTag = sanitizeMachineTag(routerName);
  const safeFolderName = `Kit_Mach3_${machineTag.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const outDir = path.join(destBaseDir, safeFolderName);

  try {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'M101.m1s'), Buffer.from(buildM101Content(machineTag), 'latin1'));
    fs.writeFileSync(path.join(outDir, 'M102.m1s'), Buffer.from(buildM102Content(machineTag), 'latin1'));
    fs.writeFileSync(path.join(outDir, 'INSTALAR_MACROS_NA_ROUTER.bat'), Buffer.from(buildRouterInstallerBat(machineTag), 'utf8'));
    fs.writeFileSync(
      path.join(outDir, 'LEIA-ME.txt'),
      [
        `MACH3 TRACKER — KIT DE INSTALACAO NA ROUTER (${machineTag})`,
        '============================================================',
        '1. Leve esta pasta (via Pen Drive) para o computador da Router CNC.',
        '2. Clique duas vezes em INSTALAR_MACROS_NA_ROUTER.bat.',
        '3. Pronto! As macros M101.m1s e M102.m1s serao instaladas em C:\\Mach3\\macros\\.',
        '4. Se o Dashboard rodar em outro PC, compartilhe C:\\Mach3 na rede (somente leitura).',
        '',
      ].join('\r\n'),
      'utf8'
    );

    return { ok: true, outDir, machineTag };
  } catch (err) {
    return { ok: false, error: `Falha ao exportar kit de macros: ${err.message}` };
  }
}

module.exports = { installMach3Macros, exportMach3MacrosPackage, buildM101Content, buildM102Content };
