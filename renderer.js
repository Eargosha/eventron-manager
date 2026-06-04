// Состояние приложения
const state = {
  buildRequired: false,
  logsEnabled: { pm2: false, nginx: false },
  nginxLogInterval: null
};

// DOM Elements
const els = {
  pm2LogOutput: document.getElementById('pm2LogOutput'),
  nginxLogOutput: document.getElementById('nginxLogOutput'),
  buildLogOutput: document.getElementById('buildLogOutput'),
  updateStatus: document.getElementById('updateStatus'),
  dbStatus: document.getElementById('dbStatus'),
  systemStatus: document.getElementById('systemStatus'),
  backupFiles: document.getElementById('backupFiles'),
  frontendBuild: document.getElementById('frontendBuild'),
  gitUpdate: document.getElementById('gitUpdate')
};


// ========== BUTTON STATE MANAGEMENT ==========



/**
 * Обновляет состояние кнопок Nginx на основе статуса
 * @param {boolean} isRunning - Запущен ли Nginx
 */
function updateNginxButtonStates(isRunning) {
  const startBtn = document.getElementById('nginxStart');
  const stopBtn = document.getElementById('nginxStop');
  // const reloadBtn = document.getElementById('nginxReload');

  if (!startBtn || !stopBtn) return;

  if (isRunning) {
    // Nginx запущен: можно остановить или перезагрузить
    startBtn.disabled = true;
    startBtn.title = 'Nginx уже запущен';
    stopBtn.disabled = false;
    stopBtn.title = '';
    // reloadBtn.disabled = false;
    // reloadBtn.title = '';
  } else {
    // Nginx остановлен: можно только запустить
    startBtn.disabled = false;
    startBtn.title = '';
    stopBtn.disabled = true;
    stopBtn.title = 'Nginx не запущен';
    // reloadBtn.disabled = true;
    // reloadBtn.title = 'Nginx не запущен';
  }
}

/**
 * Обновляет состояние кнопок PM2 на основе статуса процесса
 * @param {boolean} isRunning - Запущен ли процесс
 */
function updatePm2ButtonStates(isRunning) {
  const startBtn = document.getElementById('pm2Start');
  const stopBtn = document.getElementById('pm2Stop');
  // const restartBtn = document.getElementById('pm2Restart');

  if (!startBtn || !stopBtn) return;

  if (isRunning) {
    // Процесс запущен: можно остановить или перезапустить
    startBtn.disabled = true;
    startBtn.title = 'Процесс уже запущен';
    stopBtn.disabled = false;
    stopBtn.title = '';
    // restartBtn.disabled = false;
    // restartBtn.title = '';
  } else {
    // Процесс остановлен: можно только запустить
    startBtn.disabled = false;
    startBtn.title = '';
    stopBtn.disabled = true;
    stopBtn.title = 'Процесс не запущен';
    // restartBtn.disabled = true;
    // restartBtn.title = 'Процесс не запущен';
  }
}

// ========== EVENT LISTENERS ==========
// Nginx Controls с индикацией загрузки
// Nginx Controls с индикацией загрузки
async function performNginxAction(action, buttonId) {
  const button = document.getElementById(buttonId);
  const originalText = button.textContent;

  try {
    // Блокируем кнопку и показываем состояние загрузки
    button.disabled = true;
    button.textContent =
      action === 'start' ? 'Запуск...' :
        action === 'stop' ? 'Остановка...' : 'Перезагрузка...';
    button.classList.add('btn-loading');

    // Выполняем действие через IPC
    const res = await window.api.nginx[action]();

    // Показываем результат пользователю
    if (res.success) {
      showToast('✅ ' + res.message, 'success');
    } else {
      const errorMsg = res.stderr
        ? `${res.error}\n\nДетали:\n${res.stderr}`
        : res.error;
      showToast('❌ Ошибка: ' + errorMsg, 'error');
    }

    return res;
  } catch (err) {
    // Обработка непредвиденных ошибок (сеть, таймауты и т.п.)
    console.error(`[Nginx] ${action} exception:`, err);
    showToast('❌ Неожиданная ошибка: ' + err.message, 'error');
    return { success: false, error: err.message };
  } finally {
    // === ВСЕГДА разблокируем кнопку ===
    button.disabled = false;
    button.textContent = originalText;
    button.classList.remove('btn-loading');

    // === Обновляем кнопки по АКТУАЛЬНОМУ статусу, а не по предположению ===
    // Небольшая задержка, чтобы nginx успел изменить состояние
    setTimeout(async () => {
      try {
        const stats = await Promise.race([
          window.api.nginx.stats.get(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('timeout')), 4000)
          )
        ]);
        updateNginxButtonStates(stats.running);
      } catch (e) {
        // Если не удалось получить статистику — не меняем кнопки,
        // они обновятся автоматически при следующем опросе (каждые 3 сек)
        console.log('[UI] Nginx stats update skipped:', e.message);
      }
    }, 400);
  }
}


// PM2 Controls

document.getElementById('pm2Start').onclick = () =>
  performPm2Action('start', 'pm2Start');

document.getElementById('pm2Stop').onclick = () =>
  performPm2Action('stop', 'pm2Stop');

// document.getElementById('pm2Restart').onclick = () =>
//   performPm2Action('restart', 'pm2Restart');

// PM2 Logs Toggle
document.getElementById('pm2LogToggle').onchange = async (e) => {
  state.logsEnabled.pm2 = e.target.checked;
  if (e.target.checked) {
    await window.api.pm2.logs.start('eventron-server-api');
  } else {
    await window.api.pm2.logs.stop();
  }
};

// PM2 Controls с индикацией загрузки
// PM2 Controls — упрощённая версия
async function performPm2Action(action, buttonId) {
  const button = document.getElementById(buttonId);
  const name = document.getElementById('pm2ProcessName').value;
  const originalText = button.textContent;

  try {
    button.disabled = true;
    button.textContent = action === 'start' ? 'Запуск...' :
      action === 'stop' ? 'Остановка...' : 'Перезапуск...';
    button.classList.add('btn-loading');

    const res = await window.api.pm2[action](name);

    if (res.success) {
      showToast('✅ ' + res.message, 'success');
    } else {
      showToast('❌ Ошибка: ' + res.error, 'error');
    }
    return res;
  } catch (err) {
    showToast('❌ Неожиданная ошибка: ' + err.message, 'error');
    return { success: false, error: err.message };
  } finally {
    // Всегда разблокируем кнопку
    button.disabled = false;
    button.textContent = originalText;
    button.classList.remove('btn-loading');

    // НЕ пытаемся угадать состояние — просто ждём следующего обновления статистики (каждые 2 сек)
    // Если нужно мгновенное обновление — вызываем stats.get() с таймаутом:
    try {
      const stats = await Promise.race([
        window.api.pm2.stats.get(name),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000))
      ]);
      updatePm2ButtonStates(stats.running);
    } catch (e) {
      // Если не удалось получить статистику — не меняем кнопки, пусть обновятся автоматически
      console.log('[UI] Stats update skipped:', e.message);
    }
  }
}


// Nginx Controls
document.getElementById('nginxStart').onclick = () =>
  performNginxAction('start', 'nginxStart');

document.getElementById('nginxStop').onclick = () =>
  performNginxAction('stop', 'nginxStop');

// document.getElementById('nginxReload').onclick = () =>
//   performNginxAction('reload', 'nginxReload');

// Nginx Logs Toggle
document.getElementById('nginxLogToggle').onchange = async (e) => {
  state.logsEnabled.nginx = e.target.checked;

  if (e.target.checked) {

    // Сразу загрузить лог
    const loadLogs = async () => {
      const res = await window.api.nginx.getErrorLog();

      if (res.success) {
        els.nginxLogOutput.textContent = res.logs || 'Нет ошибок в логе';
      } else {
        els.nginxLogOutput.textContent = 'Ошибка: ' + res.error;
      }
    };

    // Первая загрузка
    await loadLogs();

    // Автообновление
    state.nginxLogInterval = setInterval(loadLogs, 3000);

  } else {

    clearInterval(state.nginxLogInterval);

  }
};

// Git Update

// Добавьте функцию для форматирования информации о коммите
function formatCommitInfo(commit, isRemote = false) {
  if (!commit) return '<span style="color: var(--danger)">Недоступно</span>';

  const cls = isRemote ? 'remote' : 'local';
  return `
    <code>${commit.hash}</code><br>
    <strong>${commit.message}</strong><br>
    <span class="author">${commit.author}</span>
    <span class="date">${new Date(commit.date).toLocaleString('ru-RU')}</span>
  `;
}

// Функция обновления информации о версиях
async function updateVersionInfo() {
  const localEl = document.getElementById('localVersionInfo');
  const remoteEl = document.getElementById('remoteVersionInfo');
  const promptEl = document.getElementById('updatePrompt');
  const behindEl = document.getElementById('behindCount');
  const remoteBlock = document.querySelector('.version-block.remote');

  if (!localEl || !remoteEl) return;

  localEl.textContent = 'Загрузка...';
  remoteEl.textContent = 'Загрузка...';

  try {
    const versionInfo = await window.api.git.versionInfo();

    if (!versionInfo.success) {
      localEl.textContent = `Ошибка: ${versionInfo.error}`;
      remoteEl.textContent = '—';
      return;
    }

    // Отображаем локальную версию
    localEl.innerHTML = formatCommitInfo(versionInfo.local);

    // Отображаем удалённую версию
    if (versionInfo.remote) {
      remoteEl.innerHTML = formatCommitInfo(versionInfo.remote, true);

      // Подсвечиваем, если есть обновления
      if (!versionInfo.isUpToDate && versionInfo.behind > 0) {
        remoteBlock?.classList.add('outdated');
        behindEl.textContent = versionInfo.behind;
        promptEl?.classList.remove('hidden');
      } else {
        remoteBlock?.classList.remove('outdated');
        promptEl?.classList.add('hidden');
      }
    } else {
      remoteEl.textContent = 'Не удалось получить данные';
      promptEl?.classList.add('hidden');
    }

  } catch (err) {
    console.error('[VersionInfo] Error:', err);
    localEl.textContent = 'Ошибка загрузки';
    remoteEl.textContent = 'Ошибка загрузки';
    promptEl?.classList.add('hidden');
  }
};

// Обработчик кнопки обновления 
document.getElementById('gitUpdate').onclick = async () => {
  // Сначала обновляем информацию о версиях
  await updateVersionInfo();

  // Если кнопка внутри updatePrompt — это та же кнопка, просто запускаем обновление
  els.gitUpdate.disabled = true;
  els.updateStatus.textContent = 'Загрузка обновлений...';

  const res = await window.api.git.update();

  if (res.success) {
    els.updateStatus.textContent = '✅ ' + res.message;
    // if (res.needsBuild) {
    //   state.buildRequired = true;
    //   els.frontendBuild.disabled = false;
    //   showToast('⚠️ Требуется сборка фронтенда!', 'warning');
    // }
    // После обновления — снова проверяем версии
    await updateVersionInfo();
  } else {
    els.updateStatus.textContent = '❌ Ошибка: ' + res.error;
  }

  els.gitUpdate.disabled = false;
};

// Frontend Build
els.frontendBuild.onclick = async () => {
  if (!confirm('Запустить сборку production-версии фронтенда?\nЭто может занять несколько минут.')) {
    return;
  }

  els.frontendBuild.disabled = true;
  els.buildLogOutput.textContent = 'Запуск сборки...\n';

  const res = await window.api.frontend.build();

  if (res.success) {
    els.buildLogOutput.textContent += '\nСборка завершена!';
    state.buildRequired = false;
    showToast('Фронтенд собран!', 'success');
    // Разблокируем кнопки запуска после успешной сборки
    // document.querySelectorAll('#pm2Start, #nginxStart').forEach(btn => btn.disabled = false);
  } else {
    els.buildLogOutput.textContent += '\n❌ Ошибка сборки: ' + res.output;
    showToast('❌ Ошибка сборки!', 'error');
  }

  els.frontendBuild.disabled = false;
};

// Database Backup
document.getElementById('dbBackup').onclick = async () => {
  const timestamp = new Date()
    .toISOString()
    .replace(/[:.-]/g, '')
    .replace('T', '_')
    .slice(0, 15);
  const path = `C:/backup/eventron_full_${timestamp}.dump`;

  els.dbStatus.textContent = 'Создание бэкапа...';
  const res = await window.api.db.backup({ path });

  if (res.success) {
    els.dbStatus.textContent = '✅ ' + res.message;
    showToast('Бэкап создан!', 'success');
    loadBackupList(); // Обновить список
  } else {
    els.dbStatus.textContent = '❌ Ошибка: ' + res.error;
    showToast('Ошибка бэкапа!', 'error');
  }
};



// Database Restore -> Показ инструкции
document.getElementById('dbRestore').onclick = () => {
  const modal = document.getElementById('restoreModal');
  if (modal) {
    modal.classList.add('active');
  }
};

// Закрытие модального окна
document.getElementById('closeRestoreModal')?.addEventListener('click', () => {
  const modal = document.getElementById('restoreModal');
  if (modal) modal.classList.remove('active');
});

// Закрытие по клику вне окна
document.getElementById('restoreModal')?.addEventListener('click', (e) => {
  if (e.target.id === 'restoreModal') {
    e.target.classList.remove('active');
  }
});

// System Check
document.getElementById('systemCheck').onclick = async () => {
  els.systemStatus.innerHTML = 'Проверка...';
  const status = await window.api.system.check();
  updateSystemStatus(status);
};

// ========== EVENT SUBSCRIPTIONS ==========

window.api.on('pm2:log', (data) => {
  if (state.logsEnabled.pm2) {
    els.pm2LogOutput.textContent += data;
    els.pm2LogOutput.scrollTop = els.pm2LogOutput.scrollHeight;
  }
});

window.api.on('build:log', (data) => {
  els.buildLogOutput.textContent += data;
  els.buildLogOutput.scrollTop = els.buildLogOutput.scrollHeight;
});

window.api.on('update:completed', (data) => {
  if (data.needsBuild) {
    els.frontendBuild.disabled = false;
    state.buildRequired = true;
  }
});

window.api.on('system-status', (status) => {
  updateSystemStatus(status);
});

// ========== HELPER FUNCTIONS ==========

function showToast(message, type = 'info') {
  // Простая реализация - можно заменить на библиотеку
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  toast.style.cssText = `
    position: fixed; bottom: 20px; right: 20px;
    padding: 12px 24px; border-radius: 8px;
    background: ${type === 'success' ? '#2ecc71' : type === 'error' ? '#e74c3c' : '#3498db'};
    color: white; z-index: 1000; animation: slideIn 0.3s;
  `;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

async function loadBackupList() {
  console.log('[Renderer] loadBackupList() called');

  try {
    const result = await window.api.db.listBackups('C:/backup');
    console.log('[Renderer] listBackups result:', result);

    // === ИЗВЛЕКАЕМ МАССИВ ИЗ ОБЪЕКТА ===
    const backups = result?.success && Array.isArray(result.backups)
      ? result.backups
      : [];
    // ====================================

    console.log(`[Renderer] Processing ${backups.length} backups`);

    const container = document.getElementById('backupFiles');
    if (!container) {
      console.error('[Renderer] Element #backupFiles not found');
      return;
    }

    if (backups.length === 0) {
      container.innerHTML = '<li>Нет доступных бэкапов</li>';
      return;
    }

    container.innerHTML = backups.map(b => {
      // Безопасное форматирование даты
      const dateStr = b.date instanceof Date
        ? b.date.toLocaleString('ru-RU')
        : new Date(b.date).toLocaleString('ru-RU');

      const sizeStr = b.size
        ? `, ${Math.round(b.size / 1024 / 1024)} МБ`
        : '';

      // Экранируем путь для HTML-атрибута
      const safePath = b.path.replace(/'/g, "\\'");

      return `
        <li>
          <code>${b.name}</code> 
          <small>(${dateStr}${sizeStr})</small> 
         
        </li>
      `;
    }).join('');

  } catch (err) {
    console.error('[Renderer] loadBackupList error:', err);
    const container = document.getElementById('backupFiles');
    if (container) {
      container.innerHTML = `<li style="color: #e74c3c">Ошибка: ${err.message}</li>`;
    }
  }
}

function updateSystemStatus(status) {
  const items = [];

  if (status.pm2?.installed) items.push('✅ PM2');
  else items.push('❌ PM2');

  if (status.nginx?.installed) items.push('✅ Nginx');
  else items.push('❌ Nginx');

  if (status.postgres?.installed) items.push('✅ PostgreSQL');
  else items.push('❌ PostgreSQL');

  if (status.project?.depsInstalled) items.push('✅ Зависимости сайта');
  else items.push('⚠️ Зависимости сайта');

  els.systemStatus.innerHTML = items.join(' | ');
}

// Глобальное состояние
const monitorState = {
  pm2StatsActive: false,
  nginxStatsActive: false
};

// Форматирование времени
function formatUptime(ms) {
  if (!ms || ms < 0) return '--';
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) return `${hours}ч ${minutes % 60}м`;
  if (minutes > 0) return `${minutes}м ${seconds % 60}с`;
  return `${seconds}с`;
}

// Обновление UI для PM2
function updatePm2Stats(stats) {
  const dot = document.getElementById('pm2StatusDot');
  const text = document.getElementById('pm2StatusText');

  if (stats.running) {
    dot.className = 'status-dot running';
    text.textContent = 'Запущен';
  } else {
    dot.className = 'status-dot stopped';
    text.textContent = stats.status === 'stopped' ? 'Остановлен' : 'Не запущен';
  }

  document.getElementById('pm2Cpu').textContent = stats.cpu !== null ? stats.cpu : '--';
  document.getElementById('pm2Memory').textContent = stats.memory !== null ? stats.memory : '--';
  document.getElementById('pm2Uptime').textContent = formatUptime(stats.uptime);
  // document.getElementById('pm2Restarts').textContent = stats.restarts ?? '--';

  updatePm2ButtonStates(stats.running);
}

// Обновление UI для Nginx
function updateNginxStats(stats) {
  const dot = document.getElementById('nginxStatusDot');
  const text = document.getElementById('nginxStatusText');

  if (stats.running) {
    dot.className = 'status-dot running';
    text.textContent = 'Запущен';
  } else {
    dot.className = 'status-dot stopped';
    text.textContent = 'Не запущен';
  }

  document.getElementById('nginxPid').textContent = stats.pid ?? '--';
  document.getElementById('nginxMemory').textContent = stats.memory ?? '--';

  updateNginxButtonStates(stats.running);
}

// Загрузка статистики access.log для Nginx
async function loadNginxAccessStats() {
  const res = await window.api.nginx.accessLogStats(100);
  const container = document.getElementById('nginxAccessStats');

  // Обновляем метрику "Запросов" в верхней панели
  const requestsEl = document.getElementById('nginxRequests');

  if (!res.success) {
    container.innerHTML = `<div>Ошибка: ${res.error}</div>`;
    if (requestsEl) requestsEl.textContent = '--';
    return;
  }

  const { stats } = res;

  // === ОБНОВЛЯЕМ МЕТРИКУ ЗАПРОСОВ ===
  if (requestsEl) {
    requestsEl.textContent = stats.total > 0 ? stats.total : '0';
  }
  // =================================

  let html = `<div><strong>Всего запросов:</strong> ${stats.total}</div>`;

  if (stats.note) {
    html += `<div style="color: var(--text-secondary); font-size: 0.8rem; margin-top: 0.3rem">${stats.note}</div>`;
  }

  if (Object.keys(stats.statusCodes).length > 0) {
    html += '<div style="margin-top: 0.5rem"><strong>Коды ответов:</strong></div>';
    for (const [code, count] of Object.entries(stats.statusCodes)) {
      const cls = code.startsWith('2') ? 'success' : code.startsWith('3') ? 'redirect' : 'error';
      html += `<code><span class="status-code ${cls}">${code}</span> × ${count}</code>`;
    }
  }

  if (stats.lastRequest) {
    html += `<details style="margin-top: 0.5rem"><summary>Последний запрос</summary><code style="display: block; margin-top: 0.3rem; white-space: pre-wrap; font-size: 0.75rem">${stats.lastRequest}</code></details>`;
  }

  container.innerHTML = html;
};

// Подписка на обновления в реальном времени
window.api.on('pm2:stats:update', (stats) => {
  updatePm2Stats(stats);
});

window.api.on('nginx:stats:update', (stats) => {
  updateNginxStats(stats);
});

// Обработчики кнопок обновления статистики
document.getElementById('pm2RefreshStats').onclick = async () => {
  const stats = await window.api.pm2.stats.get('eventron-server-api');
  updatePm2Stats(stats);
};

document.getElementById('nginxRefreshStats').onclick = async () => {
  const stats = await window.api.nginx.stats.get();
  updateNginxStats(stats);
  loadNginxAccessStats();
};

// Автоматический запуск мониторинга при загрузке
document.addEventListener('DOMContentLoaded', async () => {
  // Инициализация статусов
  const pm2Stats = await window.api.pm2.stats.get('eventron-server-api');
  updatePm2Stats(pm2Stats);

  const nginxStats = await window.api.nginx.stats.get();
  updateNginxStats(nginxStats);
  loadNginxAccessStats();

  // Запуск авто-обновления метрик
  await window.api.pm2.stats.start('eventron-server-api', 2000);
  monitorState.pm2StatsActive = true;

  await window.api.nginx.stats.start(3000);
  monitorState.nginxStatsActive = true;

  // Загружаем информацию о версиях
  await updateVersionInfo();
  // Обновляем версию каждые 5 минут (опционально)
  setInterval(updateVersionInfo, 5 * 60 * 1000);
});


// ========== DOMAIN HEALTH CHECK ==========

function updateHealthStatus(type, data) {
  const dot = document.getElementById(`${type}Dot`);
  const status = document.getElementById(`${type}Status`);
  const meta = document.getElementById(`${type}Meta`);
  const item = document.getElementById(`${type}Health`);

  if (!dot || !status || !meta) return;

  // Сброс классов
  dot.className = 'health-dot';
  item.removeAttribute('title');

  if (data.available) {
    dot.classList.add('online');
    status.textContent = 'Доступен';

    // Дополнительная информация
    if (type === 'backend' && data.apiInfo) {
      meta.textContent = `v${data.apiInfo.version} • ${data.apiInfo.endpoints} endpoints`;
    } else {
      meta.textContent = `${data.responseTime}ms`;
    }
  } else {
    dot.classList.add('offline');
    status.textContent = 'Недоступен';
    meta.textContent = data.status ? `HTTP ${data.status}` : '';

    // Tooltip с ошибкой
    if (data.error || data.message) {
      item.setAttribute('title', `${data.message}${data.error ? ': ' + data.error : ''}`);
    }
  }
}

async function refreshHealthStatus() {
  try {
    // Показываем состояние "проверка"
    ['frontend', 'backend'].forEach(type => {
      const dot = document.getElementById(`${type}Dot`);
      const status = document.getElementById(`${type}Status`);
      if (dot) dot.className = 'health-dot checking';
      if (status) status.textContent = 'Проверка...';
    });

    const result = await window.api.domain.checkAll();

    updateHealthStatus('frontend', result.frontend);
    updateHealthStatus('backend', result.backend);

  } catch (err) {
    console.error('[HealthCheck] Error:', err);
    // При ошибке просто не обновляем, оставляем предыдущее состояние
  }
}

// Обработчик кнопки обновления
document.getElementById('healthRefresh')?.addEventListener('click', refreshHealthStatus);

// Подписка на авто-обновления от main процесса
window.api.on('domain:status-update', (data) => {
  updateHealthStatus('frontend', data.frontend);
  updateHealthStatus('backend', data.backend);
});

// Остановка мониторинга при закрытии (опционально)
window.addEventListener('beforeunload', async () => {
  if (monitorState.pm2StatsActive) {
    await window.api.pm2.stats.stop('eventron-server-api');
  }
  if (monitorState.nginxStatsActive) {
    await window.api.nginx.stats.stop();
  }
});

// Глобальная функция для кнопок восстановления
window.restoreBackup = async (path) => {
  if (!confirm(`Восстановить из ${path}?`)) return;
  document.getElementById('dbRestore').click();
};

// Остановка мониторинга при закрытии
window.addEventListener('beforeunload', async () => {
  await window.api.domain.stopMonitoring();
});

// Инициализация
document.addEventListener('DOMContentLoaded', async () => {  // ← Добавьте async
  loadBackupList();
  window.api.system.check();
  
  // Первая проверка здоровья домена
  await refreshHealthStatus();
  
  // Запуск авто-мониторинга
  await window.api.domain.startMonitoring(30000);
});