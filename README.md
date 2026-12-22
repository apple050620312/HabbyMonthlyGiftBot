# Monthly Gift Bot for Habby Games

## About
Original developed by **Reformed(mayvary)**, but he deleted his Discord and GitHub account.

Currently using by Survivor.io, SOULS, Archero2, Wittle Defender

Maintaining by **sangege**, contact me through [Discord](https://discord.com/users/523114942434639873) or create an issue.

## Bot always said captcha failed / don't work?
Update the code to newest version by downloading main branch.

If after updated it still doesn't work, contact me to debug.

## Bot can't do reset or backup by using the command?
The bot no longer uses text commands! Please use the Discord Slash Commands like `/codes upload`, `/system status` and `/system backup` instead.

`/system backup` uploads the database to Discord, so it must fit within your server's file size limit.

## Requirements
Node.js 20.9 or newer.

## .env
```
TOKEN=            Create a Discord bot and get the token (required)
CLIENT_ID=        Copy the bot's Client ID (required)
API_HOST=         For example Survivor.io is `mail.survivorio.com`, SOULS is `mail.soulssvc.com` (required)
LOG_CHANNEL_ID=   Bot will send redeem logs in this channel ID
GAME_STATUS=      Fill in the game's name so bot will display the activity
DEVELOPER_IDS=    Comma separated list of Discord User IDs with full developer access
ADMIN_GUILD_IDS=  (Recommended) Comma separated list of trusted server IDs. If set, only their administrators can use admin commands and only their boosters get booster perks. If empty, administrators of EVERY server the bot is in can use admin commands, including downloading the whole database.
DB_MAX_SIZE_MB=   (Optional) Max Database Size in MB (1MB = 1,000,000 bytes). If exceeded, the oldest claim history is purged month by month (the current month is always kept). Default 100.
```

## Setup
```
cp example.env .env
npm install
npm start
```
Slash commands are registered automatically on startup. Use `npm run deploy` to register them without starting the bot.

## Development
```
npm run watch   # restart on file changes
npm test        # run the test suite
```

## Command Reference

### Normal User Commands
- `/redeem [code]`: Redeems a specific gift code through the private (ephemeral) claim flow. Monthly codes are claimed with the button posted by `/button monthly`.
- `/about`: Shows bot ping, latency, and developer credits.
- `/help`: Lists available commands.

### Admin Commands (Grouped)
Admin commands are grouped by function and restricted to users with the **Administrator** permission or listed in `DEVELOPER_IDS`.

#### 1. Code Lifecycle Management (`/codes`)
- **`/codes upload [file] [type] [month]`**: Bulk upload gift codes from a `.txt` or `.csv` file. `month` (e.g. `2024-05`, UTC) is when the codes can be claimed; it can be a future month. Codes of past months are deleted automatically.
- **`/codes remove [type] [month]`**: Clean up unused codes by month if a mistake was made during upload. Keeps claimed code history intact.
- **`/codes get`**: Fetches a single unused code directly for manual distribution.

#### 2. Interactive Buttons (`/button`)
- **`/button monthly [channel]`**: Opens a form for the message and button label, then posts the primary claim button for users to get random monthly codes.
- **`/button custom [channel] [message_id]`**: Opens a form for the message and codes (comma-separated, max 25), then posts one claim button per code. Give a `message_id` to edit an existing bot message instead.

#### 3. System Health (`/system`)
- **`/system status`**: Checks API/WS latency, Database read time, Database file size, and provides a statistical breakdown of how many codes remain active.
- **`/system backup`**: Sends a downloadable copy of `database.sqlite` directly to the channel.

#### 4. Audit & Lookup (`/lookup`)
- **`/lookup user [@User | Discord ID]`**: Shows the claim history of a specific Discord account.
- **`/lookup id [Player ID]`**: Shows the claim history of a specific game Player ID.
