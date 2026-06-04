const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { exec, spawn } = require('child_process');
const fs = require('fs').promises;
const log = require('electron-log');

// Импорт модулей
const pm2Ctrl = require('./utils/pm2Controller');
const nginxCtrl = require('./utils/nginxController');
const gitUpdater = require('./utils/gitUpdater');
const dbBackup = require('./utils/dbBackup');
const systemChecker = require('./utils/systemChecker');
const domainChecker = require('./utils/domainChecker');

function checkAdminRights() {
  return new Promise((resolve) => {
    // Проверяем доступ к защищённой системной папке
    // Если процесс не от админа — доступ будет запрещён
    const { exec } = require('child_process');

    exec('net session >nul 2>&1', { shell: 'cmd.exe' }, (error) => {
      // Код ошибки 1 = нет прав администратора
      resolve(error ? false : true);
    });
  });
}

let mainWindow;
let logStream = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 1000,
    minHeight: 700,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build/icon-admin.ico'),
    title: 'Eventron Manager',  // ← Также задайте заголовок окна
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    },
    icon: path.join(__dirname, 'build/icon.png'),
    title: 'Eventron Manager'
  });

  mainWindow.loadFile('index.html');

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

// Вызов проверки
app.whenReady().then(async () => {
  const isAdmin = await checkAdminRights();

  if (!isAdmin) {
    // Показываем диалог и завершаем приложение
    const { dialog } = require('electron');

    dialog.showErrorBox(
      'Требуются права администратора',
      'Eventron Manager должен быть запущен от имени администратора для:\n' +
      '• Управления службами (PM2, Nginx)\n' +
      '• Доступа к системным путям (C:/Program Files, C:/backup)\n' +
      '• Работы с базой данных PostgreSQL\n\n' +
      'Пожалуйста, закройте приложение и запустите его повторно, нажав правой кнопкой мыши → "Запуск от имени администратора".'
    );

    app.exit(1);
    return;
  }

  // Если всё ок — продолжаем загрузку
  createWindow();
  const systemStatus = await systemChecker.checkAll();
  mainWindow.webContents.send('system-status', systemStatus);

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ========== IPC HANDLERS ==========

// --- PM2 Operations ---
ipcMain.handle('pm2:start', async (e, processName) => {
  const result = await pm2Ctrl.startProcess(processName || 'eventron-server-api');
  return result;
});

ipcMain.handle('pm2:stop', async (e, processName) => {
  const result = await pm2Ctrl.stopProcess(processName || 'eventron-server-api');
  return result;
});

ipcMain.handle('pm2:restart', async (e, processName) => {
  const result = await pm2Ctrl.restartProcess(processName || 'eventron-server-api');
  return result;
});

ipcMain.handle('pm2:logs:start', async (e, processName) => {
  return await pm2Ctrl.startLogStream(processName || 'eventron-server-api', (data) => {
    mainWindow?.webContents?.send('pm2:log', data);
  });
});

ipcMain.handle('pm2:logs:stop', async () => {
  pm2Ctrl.stopLogStream();
});

// --- Domain/Health Check ---
ipcMain.handle('domain:check-frontend', async () => {
  return await domainChecker.checkFrontend();
});

ipcMain.handle('domain:check-backend', async () => {
  return await domainChecker.checkBackend();
});

ipcMain.handle('domain:check-all', async () => {
  return await domainChecker.checkAll();
});

// Авто-проверка по интервалу (опционально)
let domainCheckTimer = null;

ipcMain.handle('domain:start-monitoring', async (e, interval = 30000) => {
  if (domainCheckTimer) clearInterval(domainCheckTimer);

  // Сразу выполняем первую проверку
  const result = await domainChecker.checkAll();
  mainWindow?.webContents?.send('domain:status-update', result);

  // Запускаем интервал
  domainCheckTimer = setInterval(async () => {
    const result = await domainChecker.checkAll();
    mainWindow?.webContents?.send('domain:status-update', result);
  }, interval);

  return { success: true };
});

ipcMain.handle('domain:stop-monitoring', async () => {
  if (domainCheckTimer) {
    clearInterval(domainCheckTimer);
    domainCheckTimer = null;
  }
  return { success: true };
});

// --- Nginx Operations ---
ipcMain.handle('nginx:start', async () => {
  const result = await nginxCtrl.startNginx();
  return result;
});

ipcMain.handle('nginx:stop', async () => {
  const result = await nginxCtrl.stopNginx();
  return result;
});

ipcMain.handle('nginx:reload', async () => {
  const result = await nginxCtrl.reloadNginx();
  return result;
});

ipcMain.handle('nginx:logs', async () => {
  return await nginxCtrl.getErrorLog();
});

// --- Git Update ---
ipcMain.handle('git:update', async () => {
  try {
    // Блокируем кнопки на фронтенде
    mainWindow?.webContents?.send('update:started');

    const result = await gitUpdater.pullUpdates();

    if (result.success) {
      mainWindow?.webContents?.send('update:completed', {
        message: 'Обновление загружено! Требуется сборка фронтенда.',
        needsBuild: true
      });
    }
    return result;
  } catch (err) {
    mainWindow?.webContents?.send('update:error', err.message);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('git:version-info', async () => {
  return await gitUpdater.getVersionInfo();
});

// --- Frontend Build ---
ipcMain.handle('frontend:build', async () => {
  return new Promise((resolve) => {
    const clientPath = 'C:/eventron_web/eventron/client';
    const build = spawn('npm', ['run', 'build'], {
      cwd: clientPath,
      shell: true
    });

    let output = '';

    build.stdout.on('data', (data) => {
      output += data.toString();
      mainWindow?.webContents?.send('build:log', data.toString());
    });

    build.stderr.on('data', (data) => {
      output += data.toString();
      mainWindow?.webContents?.send('build:log', `[ERROR] ${data.toString()}`);
    });

    build.on('close', (code) => {
      resolve({
        success: code === 0,
        output,
        distExists: code === 0 // Можно добавить проверку папки dist
      });
    });
  });
});

// --- Database Backup ---
ipcMain.handle('db:backup', async (e, options = {}) => {
  const timestamp = new Date()
    .toISOString()
    .replace(/[:.-]/g, '')
    .replace('T', '_')
    .slice(0, 15);
  const config = {
    pgDumpPath: 'C:/Program Files/PostgreSQL/13/bin/pg_dump.exe',
    user: 'postgres',
    password: 'pass_2025',
    database: 'chgma_events_db',
    format: 'c',
    outputPath: options.path || `C:/backup/eventron_full_${timestamp}.dump`
  };

  return await dbBackup.createBackup(config);
});

ipcMain.handle('db:listBackups', async (e, backupDir) => {
  try {
    const backups = await dbBackup.listBackups(backupDir || 'C:/backup');
    return { success: true, backups };
  } catch (err) {
    console.error('[IPC] listBackups error:', err);
    return { success: false, error: err.message, backups: [] };
  }
});

ipcMain.handle('db:restore', async (e, backupPath) => {
  const config = {
    pgRestorePath: 'C:/Program Files/PostgreSQL/13/bin/pg_restore.exe',
    user: 'postgres',
    password: 'pass_2025',
    database: 'chgma_events_db',
    backupPath
  };

  return await dbBackup.restoreBackup(config);
});

// --- System Check ---
ipcMain.handle('system:check', async () => {
  return await systemChecker.checkAll();
});

// --- Log Streaming Control ---
ipcMain.on('logs:toggle', (e, { type, enabled }) => {
  if (type === 'pm2' && enabled) {
    pm2Ctrl.startLogStream('eventron-server-api', (data) => {
      mainWindow?.webContents?.send('pm2:log', data);
    });
  } else if (type === 'pm2' && !enabled) {
    pm2Ctrl.stopLogStream();
  }
  // Можно добавить аналогично для nginx логов
});

// --- PM2 Stats ---
ipcMain.handle('pm2:stats', async (e, processName) => {
  return await pm2Ctrl.getProcessStats(processName || 'eventron-server-api');
});

ipcMain.handle('pm2:stats:start', async (e, processName, interval = 2000) => {
  const name = processName || 'eventron-server-api';

  // Запускаем интервал отправки статистики
  const timer = setInterval(async () => {
    const stats = await pm2Ctrl.getProcessStats(name);
    mainWindow?.webContents?.send('pm2:stats:update', stats);
  }, interval);

  // Сохраняем таймер для последующей остановки
  if (!global.pm2StatsTimers) global.pm2StatsTimers = {};
  global.pm2StatsTimers[name] = timer;

  // Сразу отправляем первое значение
  const initial = await pm2Ctrl.getProcessStats(name);
  mainWindow?.webContents?.send('pm2:stats:update', initial);

  return { success: true };
});

ipcMain.handle('pm2:stats:stop', async (e, processName) => {
  const name = processName || 'eventron-server-api';
  if (global.pm2StatsTimers?.[name]) {
    clearInterval(global.pm2StatsTimers[name]);
    delete global.pm2StatsTimers[name];
  }
  return { success: true };
});

// --- Nginx Stats ---
ipcMain.handle('nginx:status', async () => {
  return await nginxCtrl.isNginxRunning();
});

ipcMain.handle('nginx:stats', async () => {
  return await nginxCtrl.getNginxStats();
});

ipcMain.handle('nginx:stats:start', async (e, interval = 3000) => {
  const timer = setInterval(async () => {
    const stats = await nginxCtrl.getNginxStats();
    mainWindow?.webContents?.send('nginx:stats:update', stats);
  }, interval);

  if (!global.nginxStatsTimer) global.nginxStatsTimer = {};
  global.nginxStatsTimer.main = timer;

  const initial = await nginxCtrl.getNginxStats();
  mainWindow?.webContents?.send('nginx:stats:update', initial);

  return { success: true };
});

ipcMain.handle('nginx:stats:stop', async () => {
  if (global.nginxStatsTimer?.main) {
    clearInterval(global.nginxStatsTimer.main);
    delete global.nginxStatsTimer.main;
  }
  return { success: true };
});

ipcMain.handle('nginx:access-log-stats', async (e, lines) => {
  return await nginxCtrl.getAccessLogStats(lines);
});