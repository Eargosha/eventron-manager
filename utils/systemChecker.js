const { exec } = require('child_process');
const fs = require('fs').promises;
const path = require('path');

module.exports = {
  async checkAll() {
    const results = {};

    // PM2
    results.pm2 = await this.checkCommand('pm2', '--version');

    // Nginx
    results.nginx = await this.checkFile('C:/nginx/nginx.exe');

    // Node.js
    results.node = await this.checkCommand('node', '--version');

    // PostgreSQL
    results.postgres = await this.checkFile('C:/Program Files/PostgreSQL/13/bin/pg_dump.exe');

    // Git
    results.git = await this.checkCommand('git', '--version');

    // Project dependencies
    results.project = await this.checkProjectDeps();

    // Nginx config
    results.nginxConfig = await this.checkFile('C:/nginx/conf/nginx.conf');

    return results;
  },

  async checkCommand(cmd, arg) {
    const fullCmd = `${cmd} ${arg}`;
    console.log(`[SystemCheck] Executing: ${fullCmd}`); // <-- Лог для отладки
    console.log(`[SystemCheck] PATH: ${process.env.PATH}`); // <-- Показываем PATH

    try {
      const { stdout, stderr } = await this.execPromise(fullCmd);
      console.log(`[SystemCheck] ${cmd} output:`, stdout.trim());
      return {
        installed: true,
        version: stdout.trim(),
        error: null
      };
    } catch (error) {
      console.error(`[SystemCheck] ${cmd} error:`, {
        message: error.message,
        code: error.code,
        cmd: error.cmd
      });
      return {
        installed: false,
        version: null,
        error: error.message
      };
    }
  },

  async checkFile(filePath) {
    try {
      await fs.access(filePath);
      return { installed: true, path: filePath };
    } catch {
      return { installed: false, path: filePath };
    }
  },

  // Обертка над exec для использования await
  execPromise(command) {
    return new Promise((resolve, reject) => {
      exec(command, { timeout: 5000 }, (error, stdout, stderr) => {
        if (error) {
          reject(error);
        } else {
          resolve({ stdout, stderr });
        }
      });
    });
  },

  async checkProjectDeps() {
    const projectPath = 'C:/eventron_web/eventron';
    try {
      const pkgContent = await fs.readFile(path.join(projectPath, 'package.json'), 'utf-8');
      const pkg = JSON.parse(pkgContent);

      const allDeps = [
        ...Object.keys(pkg.dependencies || {}),
        ...Object.keys(pkg.devDependencies || {})
      ];

      const missingDeps = [];

      // Проверяем наличие каждого пакета физически
      for (const dep of allDeps) {
        try {
          await fs.access(path.join(projectPath, 'node_modules', dep));
        } catch {
          missingDeps.push(dep);
        }
      }

      const isFullyInstalled = allDeps.length > 0 && missingDeps.length === 0;

      return {
        exists: true,
        depsInstalled: isFullyInstalled,
        totalCount: allDeps.length,
        missingCount: missingDeps.length,
        missingDeps: missingDeps, // Список того, чего не хватает
        dependencies: Object.keys(pkg.dependencies || {}),
        devDependencies: Object.keys(pkg.devDependencies || {})
      };
    } catch (err) {
      return { exists: false, error: err.message };
    }
  },


  async installMissing(component) {
    // Здесь можно добавить логику авто-установки
    return { success: false, message: 'Авто-установка не реализована' };
  }
};