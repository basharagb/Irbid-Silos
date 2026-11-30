const debugEnabled = (process.env.LOG_LEVEL || 'info').toLowerCase() === 'debug';

export const logger = {
  info: (message, ...args) => console.log(`ℹ️  ${message}`, ...args),
  success: (message, ...args) => console.log(`✅ ${message}`, ...args),
  warn: (message, ...args) => console.warn(`⚠️  ${message}`, ...args),
  error: (message, ...args) => console.error(`❌ ${message}`, ...args),
  debug: (message, ...args) => {
    if (debugEnabled) console.log(`🐛 ${message}`, ...args);
  },
};
