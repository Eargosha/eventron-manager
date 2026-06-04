const { exec } = require('child_process');
const fs = require('fs').promises;
const path = require('path');

const NGINX_PATH = 'C:/nginx/nginx.exe';
const NGINX_CONF_PATH = 'C:/nginx/conf/nginx.conf';
const NGINX_DIR = 'C:/nginx';
const ERROR_LOG_PATH = 'C:/nginx/logs/error.log';

const SERVICE_NAME = 'Eventron-Nginx'; // Имя службы, которое мы создали через NSSM

module.exports = {
  // ЗАПУСК СЛУЖБЫ
  async startNginx() {
    return new Promise((resolve) => {
      exec(`net start "${SERVICE_NAME}"`, { windowsHide: true }, (error, stdout, stderr) => {
        if (error) {
          // Если служба уже запущена, net start вернет ошибку 2185 или сообщение "already been started"
          if (error.message.includes('already been started') || 
              error.message.includes('2185') ||
              error.message.includes('уже запущена')) {
            return resolve({ success: true, message: 'Nginx уже запущен' });
          }
          return resolve({ 
            success: false, 
            error: 'Не удалось запустить службу Nginx', 
            stderr: stderr || error.message 
          });
        }
        resolve({ success: true, message: 'Служба Nginx запущена' });
      });
    });
  },

  // ОСТАНОВКА СЛУЖБЫ
  async stopNginx() {
    return new Promise((resolve) => {
      exec(`net stop "${SERVICE_NAME}"`, { windowsHide: true }, (error, stdout, stderr) => {
        if (error) {
          // Если служба уже остановлена
          if (error.message.includes('not been started') || 
              error.message.includes('не была запущена')) {
            return resolve({ success: true, message: 'Nginx уже остановлен' });
          }
          return resolve({ 
            success: false, 
            error: 'Не удалось остановить службу Nginx', 
            stderr: stderr || error.message 
          });
        }
        resolve({ success: true, message: 'Служба Nginx остановлена' });
      });
    });
  },

  // ПЕРЕЗАГРУЗКА КОНФИГА (без остановки службы!)
  async reloadNginx() {
    return new Promise((resolve) => {
      // Мы по-прежнему вызываем nginx.exe напрямую с флагом -s reload
      // Это заставит Nginx перечитать конфиги без разрыва соединений
      exec(`"${NGINX_PATH}" -s reload -c "${NGINX_CONF_PATH}"`, {
        cwd: NGINX_DIR,
        windowsHide: true
      }, (error, stdout, stderr) => {
        if (error) {
          return resolve({ 
            success: false, 
            error: 'Ошибка перезагрузки конфига Nginx', 
            stderr: stderr || error.message 
          });
        }
        resolve({ success: true, message: 'Конфигурация Nginx перезагружена' });
      });
    });
  },

  async getErrorLog(lines = 100) {
    try {
      const content = await fs.readFile(ERROR_LOG_PATH, 'utf-8');
      const allLines = content.split('\n').filter(l => l.trim());
      return {
        success: true,
        logs: allLines.slice(-lines).join('\n')
      };
    } catch (err) {
      return { success: false, error: `Не удалось прочитать лог: ${err.message}` };
    }
  },

  // // Опционально: стриминг логов в реальном времени
  // async streamErrorLog(onLog) {
  //   const tail = spawn('powershell', [
  //     '-Command',
  //     `Get-Content "${ERROR_LOG_PATH}" -Wait -Tail 10`
  //   ]);

  //   tail.stdout.on('data', (data) => onLog?.(data.toString()));

  //   return () => tail.kill(); // Возвращаем функцию остановки
  // },

  async isNginxRunning() {
    return new Promise((resolve) => {
      exec('tasklist /FI "IMAGENAME eq nginx.exe" /FO CSV /NH', (error, stdout) => {
        if (error) {
          return resolve({ running: false, error: error.message });
        }
        const isRunning = stdout.toLowerCase().includes('nginx.exe');
        resolve({
          running: isRunning,
          pid: isRunning ? this.extractPid(stdout) : null
        });
      });
    });
  },

  extractPid(tasklistOutput) {
    // Парсинг CSV вывода tasklist для получения PID
    const lines = tasklistOutput.trim().split('\r\n');
    for (const line of lines) {
      if (line.toLowerCase().includes('nginx.exe')) {
        const parts = line.split(',');
        if (parts.length >= 2) {
          const pid = parseInt(parts[1].replace(/"/g, ''));
          if (!isNaN(pid)) return pid;
        }
      }
    }
    return null;
  },

  async getNginxStats() {
    const running = await this.isNginxRunning();
    if (!running.running) {
      return { running: false, error: 'Nginx не запущен' };
    }

    const pid = running.pid;
    if (!pid) {
      return { running: true, pid: null, memory: null, cpu: null };
    }

    return new Promise((resolve) => {
      // Используем CSV формат — его проще парсить
      exec(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, (error, stdout) => {
        if (error) {
          console.error('[NginxStats] tasklist error:', error.message);
          return resolve({ running: true, pid, memory: null, cpu: null, error: error.message });
        }

        // Парсим CSV: "Image Name","PID","Session Name","Session #","Mem Usage",...
        const lines = stdout.trim().split('\r\n');
        if (lines.length === 0) {
          return resolve({ running: true, pid, memory: null, cpu: null });
        }

        // Разбиваем по запятой, убираем кавычки
        const fields = lines[0].split(',').map(f => f.replace(/"/g, '').trim());

        // Mem Usage обычно на 5-й позиции (индекс 4), формат: "5,432 K"
        const memUsageRaw = fields[4];
        let memory = null;

        if (memUsageRaw) {
          // Извлекаем только цифры и запятые: "5,432 K" -> "5,432"
          const memMatch = memUsageRaw.match(/([\d,]+)\s*[KMG]?B?/i);
          if (memMatch) {
            const kb = parseInt(memMatch[1].replace(/,/g, ''));
            if (!isNaN(kb)) {
              memory = Math.round(kb / 1024); // Конвертируем KB -> MB
            }
          }
        }

        resolve({
          running: true,
          pid: pid,
          memory: memory,
          cpu: null // tasklist не даёт реальное время ЦП
        });
      });
    });
  },

  async getAccessLogStats(lines = 50) {
    const accessLogPath = 'C:/nginx/logs/access.log';

    try {
      // Проверяем существование файла перед чтением
      try {
        await fs.access(accessLogPath);
      } catch {
        return {
          success: true,
          stats: {
            total: 0,
            statusCodes: {},
            lastRequest: null,
            note: 'access.log не найден или пуст'
          }
        };
      }

      const content = await fs.readFile(accessLogPath, 'utf-8');
      const allLines = content.split('\n').filter(l => l.trim());

      if (allLines.length === 0) {
        return { success: true, stats: { total: 0, statusCodes: {}, lastRequest: null } };
      }

      const recent = allLines.slice(-lines);
      const stats = {
        total: recent.length,
        statusCodes: {},
        lastRequest: recent[recent.length - 1] || null
      };

      for (const line of recent) {
        // nginx combined log format: ... "METHOD /path HTTP/x.x" STATUS SIZE ...
        const match = line.match(/"\s*(\d{3})\s+\d+/);
        if (match) {
          const code = match[1];
          stats.statusCodes[code] = (stats.statusCodes[code] || 0) + 1;
        }
      }

      return { success: true, stats };
    } catch (err) {
      console.error('[NginxStats] access.log error:', err.message);
      return { success: false, error: `Не удалось прочитать access.log: ${err.message}` };
    }
  }
};