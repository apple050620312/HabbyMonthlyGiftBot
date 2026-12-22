const fs = require('fs');
const path = require('path');
const logger = require('./logger');

const commandsPath = path.join(__dirname, '../commands');

function loadCommandModules() {
    const commands = [];
    for (const file of fs.readdirSync(commandsPath).filter(name => name.endsWith('.js'))) {
        const command = require(path.join(commandsPath, file));
        if ('data' in command && 'execute' in command) {
            commands.push(command);
        } else {
            logger.warn(`The command at ${file} is missing a required "data" or "execute" property.`);
        }
    }
    return commands;
}

module.exports = { loadCommandModules };
