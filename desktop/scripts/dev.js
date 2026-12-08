const { spawn } = require('child_process');
const path = require('path');

const electronBin = require('electron');
const child = spawn(electronBin, [path.resolve(__dirname, '..')], {
  stdio: 'inherit',
  env: {
    ...process.env,
    MACH3_DEV_URL: process.env.MACH3_DEV_URL || 'http://localhost:5173',
  },
});

child.on('close', (code) => process.exit(code ?? 0));
