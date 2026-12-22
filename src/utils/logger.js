const { inspect } = require('util');

function format(level, message) {
    const timestamp = new Date().toLocaleString('sv-SE'); // YYYY-MM-DD HH:mm:ss（本地時間）
    const text = typeof message === 'string' ? message : inspect(message);
    return `[${timestamp}] [${level.toUpperCase()}] ${text}`;
}

module.exports = {
    info: (msg) => console.log(format('info', msg)),
    warn: (msg) => console.warn(format('warn', msg)),
    error: (msg) => console.error(format('error', msg)),
    debug: (msg) => console.debug(format('debug', msg)),
};
