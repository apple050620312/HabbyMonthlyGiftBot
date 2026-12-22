const { REST, Routes } = require('discord.js');
const config = require('./src/config');
const logger = require('./src/utils/logger');
const { loadCommandModules } = require('./src/utils/commandLoader');

const deployCommands = async () => {
    try {
        const commands = loadCommandModules().map(command => command.data.toJSON());
        const rest = new REST({ version: '10' }).setToken(config.token);

        logger.info(`Started refreshing ${commands.length} application (/) commands.`);

        // Deployed globally, not per guild
        const data = await rest.put(
            Routes.applicationCommands(config.clientId),
            { body: commands },
        );

        logger.info(`Successfully reloaded ${data.length} application (/) commands.`);
        return true;
    } catch (error) {
        logger.error(error);
        return false;
    }
};

// Check if run directly
if (require.main === module) {
    deployCommands().then(ok => { process.exitCode = ok ? 0 : 1; });
}

module.exports = { deployCommands };
