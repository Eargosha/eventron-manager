const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // ========== PM2 ==========
  pm2: {
    // Управление процессами
    start: (name) => ipcRenderer.invoke('pm2:start', name),
    stop: (name) => ipcRenderer.invoke('pm2:stop', name),
    restart: (name) => ipcRenderer.invoke('pm2:restart', name),

    // Логи
    logs: {
      start: (name) => ipcRenderer.invoke('pm2:logs:start', name),
      stop: () => ipcRenderer.invoke('pm2:logs:stop')
    },

    // Статистика и метрики
    stats: {
      get: (name) => ipcRenderer.invoke('pm2:stats', name),
      start: (name, interval) => ipcRenderer.invoke('pm2:stats:start', name, interval),
      stop: (name) => ipcRenderer.invoke('pm2:stats:stop', name)
    }
  },

  // ========== Nginx ==========
  nginx: {
    // Управление
    start: () => ipcRenderer.invoke('nginx:start'),
    stop: () => ipcRenderer.invoke('nginx:stop'),
    reload: () => ipcRenderer.invoke('nginx:reload'),

    // Логи
    getErrorLog: () => ipcRenderer.invoke('nginx:logs'),

    // Статистика
    status: () => ipcRenderer.invoke('nginx:status'),
    stats: {
      get: () => ipcRenderer.invoke('nginx:stats'),
      start: (interval) => ipcRenderer.invoke('nginx:stats:start', interval),
      stop: () => ipcRenderer.invoke('nginx:stats:stop')
    },
    accessLogStats: (lines) => ipcRenderer.invoke('nginx:access-log-stats', lines)
  },

  // ========== Git & Build ==========
  git: {
    update: () => ipcRenderer.invoke('git:update'),
    versionInfo: () => ipcRenderer.invoke('git:version-info') // <-- Новая строка
  },
  frontend: {
    build: () => ipcRenderer.invoke('frontend:build')
  },


  // ========== Domain/Health Check ==========
  domain: {
    checkFrontend: () => ipcRenderer.invoke('domain:check-frontend'),
    checkBackend: () => ipcRenderer.invoke('domain:check-backend'),
    checkAll: () => ipcRenderer.invoke('domain:check-all'),
    startMonitoring: (interval) => ipcRenderer.invoke('domain:start-monitoring', interval),
    stopMonitoring: () => ipcRenderer.invoke('domain:stop-monitoring')
  },


  // ========== Database ==========
  db: {
    backup: (options) => ipcRenderer.invoke('db:backup', options),
    restore: (path) => ipcRenderer.invoke('db:restore', path),
    listBackups: (dir) => ipcRenderer.invoke('db:listBackups', dir)
  },

  // ========== System ==========
  system: {
    check: () => ipcRenderer.invoke('system:check')
  },

  // ========== Event Listeners ==========
  on: (channel, callback) => {
    const validChannels = [
      'pm2:log',
      'build:log',
      'system-status',
      'update:started',
      'update:completed',
      'update:error',
      'pm2:stats:update',
      'nginx:stats:update',
      'domain:status-update'
    ];
    if (validChannels.includes(channel)) {
      ipcRenderer.on(channel, (event, ...args) => callback(...args));
    }
  },
  off: (channel, callback) => {
    ipcRenderer.removeListener(channel, callback);
  }
});