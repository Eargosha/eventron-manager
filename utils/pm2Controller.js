const pm2 = require('pm2');
const { spawn } = require('child_process');

let logStream = null;
let pm2Ready = false;

// Подключаемся к PM2 один раз при первом вызове
function ensurePm2Connected() {
  return new Promise((resolve, reject) => {
    if (pm2Ready) return resolve();

    pm2.connect((err) => {
      if (err) {
        console.error('[PM2] Connect error:', err.message);
        reject(err);
      } else {
        pm2Ready = true;
        console.log('[PM2] Connected');
        resolve();
      }
    });
  });
}

module.exports = {
  async startProcess(name, script = 'server.js') {  
    try {
      await ensurePm2Connected();
      return new Promise((resolve) => {
        pm2.start({
          script,
          name,
          cwd: 'C:/eventron_web/eventron/server',  
          exec_mode: 'fork',
          watch: false,
          env: { NODE_ENV: 'production' }
        }, (err) => {
          if (err) return resolve({ success: false, error: err.message });
          resolve({ success: true, message: `Процесс ${name} запущен` });
        });
      });
    } catch (err) {
      return { success: false, error: `PM2 connect: ${err.message}` };
    }
  },

  async stopProcess(name) {
    try {
      await ensurePm2Connected();

      return new Promise((resolve) => {
        pm2.stop(name, (err) => {
          if (err) return resolve({ success: false, error: err.message });
          resolve({ success: true, message: `Процесс ${name} остановлен` });
        });
      });
    } catch (err) {
      return { success: false, error: `PM2 connect: ${err.message}` };
    }
  },

  async restartProcess(name) {
    try {
      await ensurePm2Connected();

      return new Promise((resolve) => {
        pm2.restart(name, (err) => {
          if (err) return resolve({ success: false, error: err.message });
          resolve({ success: true, message: `Процесс ${name} перезапущен` });
        });
      });
    } catch (err) {
      return { success: false, error: `PM2 connect: ${err.message}` };
    }
  },

  async startLogStream(name, onLog) {
    if (logStream) this.stopLogStream();

    logStream = spawn('pm2', ['logs', name, '--raw', '--no-daemon'], {
      cwd: 'C:/eventron_web/eventron',
      shell: true
    });

    logStream.stdout.on('data', (data) => onLog?.(data.toString()));
    logStream.stderr.on('data', (data) => onLog?.(`[STDERR] ${data.toString()}`));

    return { success: true };
  },

  stopLogStream() {
    if (logStream) {
      logStream.kill();
      logStream = null;
    }
  },

  async getProcessStats(name) {
    try {
      await ensurePm2Connected();

      return new Promise((resolve) => {
        pm2.describe(name, (err, processes) => {
          if (err || !processes || processes.length === 0) {
            return resolve({
              success: false,
              error: err?.message || 'Процесс не найден',
              running: false
            });
          }

          const proc = processes[0];
          const monit = proc.monit || {};

          resolve({
            success: true,
            running: proc.pm2_env?.status === 'online',
            status: proc.pm2_env?.status,
            cpu: monit.cpu !== undefined ? monit.cpu.toFixed(1) : null,
            memory: monit.memory !== undefined ? Math.round(monit.memory / 1024 / 1024) : null,
            uptime: proc.pm2_env?.pm_uptime ? Date.now() - proc.pm2_env.pm_uptime : null,
            restarts: proc.pm2_env?.restart_time || 0,
            pid: proc.pid
          });
        });
      });
    } catch (err) {
      return { success: false, error: `PM2 stats: ${err.message}`, running: false };
    }
  },

  async listProcesses() {
    try {
      await ensurePm2Connected();

      return new Promise((resolve) => {
        pm2.list((err, processes) => {
          if (err) return resolve({ success: false, error: err.message });

          resolve({
            success: true,
            processes: processes.map(p => ({
              name: p.name,
              status: p.pm2_env?.status,
              cpu: p.monit?.cpu,
              memory: p.monit?.memory ? Math.round(p.monit.memory / 1024 / 1024) : null,
              uptime: p.pm2_env?.pm_uptime,
              pid: p.pid
            }))
          });
        });
      });
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
};