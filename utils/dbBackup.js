const { exec } = require('child_process');
const fs = require('fs').promises;
const path = require('path');

module.exports = {
  async createBackup(config) {
    const { pgDumpPath, user, password, database, format, outputPath } = config;

    // Создаём папку бэкапа если нет
    const backupDir = path.dirname(outputPath);
    await fs.mkdir(backupDir, { recursive: true });

    const command = `"${pgDumpPath}" -U ${user} -d ${database} -F ${format} -f "${outputPath}"`;

    return new Promise((resolve) => {
      exec(command, {
        env: { ...process.env, PGPASSWORD: password },
        windowsHide: true
      }, (error, stdout, stderr) => {
        if (error) {
          return resolve({
            success: false,
            error: error.message,
            stderr
          });
        }
        resolve({
          success: true,
          message: `Бэкап создан: ${outputPath}`,
          path: outputPath,
          size: stdout
        });
      });
    });
  },

  async restoreBackup(config) {
    const { pgRestorePath, user, password, database, backupPath } = config;

    // Сначала дропнем существующую БД (опционально, с подтверждением на фронтенде!)
    // Лучше делать DROP/CREATE отдельно через интерфейс

    const command = `"${pgRestorePath}" -U ${user} -d ${database} "${backupPath}"`;

    return new Promise((resolve) => {
      exec(command, {
        env: { ...process.env, PGPASSWORD: password },
        windowsHide: true
      }, (error, stdout, stderr) => {
        if (error) {
          return resolve({
            success: false,
            error: error.message,
            stderr
          });
        }
        resolve({
          success: true,
          message: 'База данных восстановлена',
          output: stdout
        });
      });
    });
  },

  async listBackups(backupDir = 'C:/backup') {
    console.log(`[DBBackup] listBackups called with dir: ${backupDir}`);

    try {
      // Проверяем существование папки
      try {
        await fs.access(backupDir);
        console.log(`[DBBackup] Directory exists: ${backupDir}`);
      } catch (accessErr) {
        console.warn(`[DBBackup] Directory not accessible: ${backupDir}`, accessErr.message);
        return [];
      }

      const files = await fs.readdir(backupDir);
      console.log(`[DBBackup] Found ${files.length} files in directory:`, files);

      const dumpFiles = files.filter(f => f.endsWith('.dump'));
      console.log(`[DBBackup] Filtered .dump files:`, dumpFiles);

      if (dumpFiles.length === 0) {
        console.log('[DBBackup] No .dump files found');
        return [];
      }

      const backups = [];

      for (const file of dumpFiles) {
        const filePath = path.join(backupDir, file);
        console.log(`[DBBackup] Processing file: ${filePath}`);

        try {
          const stats = await fs.stat(filePath);
          console.log(`[DBBackup] File stats: ${file} - size: ${stats.size} bytes, mtime: ${stats.mtime}`);

          backups.push({
            name: file,
            path: filePath,
            date: new Date(stats.mtime),
            size: stats.size
          });
        } catch (statErr) {
          console.warn(`[DBBackup] Skipping unreadable file: ${file}`, statErr.message);
          continue;
        }
      }

      backups.sort((a, b) => b.date.getTime() - a.date.getTime());
      console.log(`[DBBackup] Returning ${backups.length} backups:`, backups.map(b => b.name));

      return backups;

    } catch (err) {
      console.error('[DBBackup] CRITICAL ERROR in listBackups:', err);
      console.error('[DBBackup] Stack:', err.stack);
      return [];
    }
  }
};