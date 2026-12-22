const { inspect } = require('util');

function format(level, message) {
    const timestamp = new Date().toLocaleString('sv-SE'); // YYYY-MM-DD HH:mm:ss（本地時間）
    // 錯誤只印 stack：DiscordAPIError 的 url 與 requestBody 含有 interaction token
    const text = typeof message === 'string' ? message
        : message instanceof Error ? (message.stack || message.message)
            : inspect(message);
    return `[${timestamp}] [${level.toUpperCase()}] ${text}`;
}

module.exports = {
    info: (msg) => console.log(format('info', msg)),
    warn: (msg) => console.warn(format('warn', msg)),
    error: (msg) => console.error(format('error', msg)),
    debug: (msg) => console.debug(format('debug', msg)),
};
