const simpleGit = require('simple-git');
const path = require('path');

const REPO_PATH = 'C:/eventron_web/eventron';
const REMOTE_URL = 'https://github.com/Stanlycore/eventron.git';
const BRANCH = 'eargosha';

module.exports = {
  async pullUpdates() {
    try {
      const git = simpleGit(REPO_PATH);

      // Проверка репозитория
      const isRepo = await git.checkIsRepo();
      if (!isRepo) {
        // Клонирование если не инициализировано
        await simpleGit().clone(REMOTE_URL, REPO_PATH, ['-b', BRANCH]);
        return { success: true, message: 'Репозиторий клонирован' };
      }

      // Fetch и merge
      await git.fetch('origin');
      const status = await git.status();

      if (status.behind > 0) {
        await git.pull('origin', BRANCH);
        return {
          success: true,
          message: `Обновлено: ${status.behind} коммит(ов)`,
          commits: status.behind
        };
      }

      return { success: true, message: 'Обновлений нет' };

    } catch (err) {
      return { success: false, error: err.message };
    }
  },

  async getVersionInfo() {
    try {
      const git = simpleGit(REPO_PATH);

      // Проверка репозитория
      const isRepo = await git.checkIsRepo();
      if (!isRepo) {
        return {
          success: false,
          error: 'Папка не является Git-репозиторием',
          local: null,
          remote: null
        };
      }

      // Получаем инфо о текущем локальном коммите
      const localLog = await git.log({ '-1': null });
      const localCommit = localLog.latest;

      // Fetch обновлений с удалённого репозитория (без слияния)
      await git.fetch('origin', BRANCH);

      // Получаем инфо о последнем коммите в удалённой ветке
      const remoteLog = await git.log({
        '-1': null,
        [`origin/${BRANCH}`]: null
      });
      const remoteCommit = remoteLog.latest;

      // Сравниваем хеши
      const isUpToDate = localCommit?.hash === remoteCommit?.hash;

      // === ИСПРАВЛЕНИЕ: считаем коммиты через git.raw ===
      let behindCount = 0;
      if (!isUpToDate && localCommit?.hash && remoteCommit?.hash) {
        try {
          // Команда: сколько коммитов есть в remote, но нет в local
          const count = await git.raw(['rev-list', '--count', `${localCommit.hash}..origin/${BRANCH}`]);
          behindCount = parseInt(count.trim()) || 0;
        } catch (e) {
          console.warn('[gitUpdater] Could not count commits:', e.message);
          behindCount = -1; // -1 означает "не удалось подсчитать"
        }
      }

      return {
        success: true,
        isUpToDate,
        behind: behindCount,
        local: localCommit ? {
          hash: localCommit.hash.substring(0, 7),
          message: localCommit.message.split('\n')[0], // Берём только первую строку сообщения
          date: localCommit.date,
          author: localCommit.author_name
        } : null,
        remote: remoteCommit ? {
          hash: remoteCommit.hash.substring(0, 7),
          message: remoteCommit.message.split('\n')[0],
          date: remoteCommit.date,
          author: remoteCommit.author_name
        } : null
      };

    } catch (err) {
      return {
        success: false,
        error: err.message,
        local: null,
        remote: null
      };
    }
  },

  async getCurrentBranch() {
    try {
      const git = simpleGit(REPO_PATH);
      const status = await git.status();
      return status.current;
    } catch {
      return null;
    }
  }
};