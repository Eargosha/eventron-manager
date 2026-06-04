const https = require('https');
const http = require('http');

const CONFIG = {
  frontend: {
    url: 'https://eventron.chitgma.ru/events-page',
    timeout: 5000,
    expectedStatus: 200
  },
  backend: {
    url: 'https://eventron.chitgma.ru/api/',
    timeout: 5000,
    expectedStatus: 200,
    // Ожидаем, что в ответе есть поле "success": true
    validateResponse: (data) => {
      try {
        const json = JSON.parse(data);
        return json.success === true && json.message?.includes('Eventron API');
      } catch {
        return false;
      }
    }
  }
};

function httpRequest(url, timeout) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;
    
    const req = protocol.get(url, { timeout }, (res) => {
      let data = '';
      
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: data,
          responseTime: Date.now()
        });
      });
    });
    
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timeout'));
    });
    
    req.end();
  });
}

module.exports = {
  async checkFrontend() {
    const { url, timeout, expectedStatus } = CONFIG.frontend;
    const startTime = Date.now();
    
    try {
      const response = await httpRequest(url, timeout);
      const responseTime = Date.now() - startTime;
      
      if (response.status === expectedStatus) {
        return {
          available: true,
          status: response.status,
          responseTime,
          message: 'Фронтенд доступен'
        };
      }
      
      return {
        available: false,
        status: response.status,
        responseTime,
        message: `HTTP ${response.status}`
      };
    } catch (err) {
      return {
        available: false,
        status: null,
        responseTime: Date.now() - startTime,
        message: err.message === 'Timeout' ? 'Превышено время ожидания' : 'Не удалось подключиться',
        error: err.message
      };
    }
  },

  async checkBackend() {
    const { url, timeout, expectedStatus, validateResponse } = CONFIG.backend;
    const startTime = Date.now();
    
    try {
      const response = await httpRequest(url, timeout);
      const responseTime = Date.now() - startTime;
      
      if (response.status !== expectedStatus) {
        return {
          available: false,
          status: response.status,
          responseTime,
          message: `HTTP ${response.status}`,
          rawBody: response.body?.substring(0, 200)
        };
      }
      
      // Валидируем содержимое ответа
      if (validateResponse && !validateResponse(response.body)) {
        return {
          available: false,
          status: response.status,
          responseTime,
          message: 'Ответ не соответствует ожидаемому формату',
          rawBody: response.body?.substring(0, 300)
        };
      }
      
      // Парсим и извлекаем полезную информацию
      let apiInfo = null;
      try {
        const json = JSON.parse(response.body);
        apiInfo = {
          version: json.version,
          message: json.message,
          endpoints: Object.keys(json.endpoints || {}).length,
          timestamp: json.timestamp
        };
      } catch (e) {
        // Не критично, если не удалось распарсить
      }
      
      return {
        available: true,
        status: response.status,
        responseTime,
        message: 'API доступен',
        apiInfo
      };
    } catch (err) {
      return {
        available: false,
        status: null,
        responseTime: Date.now() - startTime,
        message: err.message === 'Timeout' ? 'Превышено время ожидания' : 'Не удалось подключиться',
        error: err.message
      };
    }
  },

  async checkAll() {
    const [frontend, backend] = await Promise.allSettled([
      this.checkFrontend(),
      this.checkBackend()
    ]);
    
    return {
      frontend: frontend.status === 'fulfilled' ? frontend.value : { 
        available: false, message: 'Ошибка проверки', error: frontend.reason?.message 
      },
      backend: backend.status === 'fulfilled' ? backend.value : { 
        available: false, message: 'Ошибка проверки', error: backend.reason?.message 
      },
      timestamp: new Date().toISOString()
    };
  }
};