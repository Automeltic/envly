# Envly

A lightweight NodeJS CLI for environment variable management that streamlines configuration for developers.

## Features

- **Scan**: Automatically discover `.env.example` files in your project
- **Generate**: Create `.env` files from templates with missing variables
- **Validate**: Check environment variables against regex validation rules
- **Vault**: Securely store secrets in an AES-256-GCM encrypted local vault
- **Export**: Generate configuration files for Docker, GitHub Actions, Heroku, Vercel, and AWS

## Installation

```bash
npm install -g envly
```

Or use with npx:

```bash
npx envly scan
```

## Quick Start

1. **Scan your project** for `.env.example` files:
   ```bash
   envly scan
   ```

2. **Initialize the vault** (one-time setup):
   ```bash
   envly vault init
   ```

3. **Unlock the vault**:
   ```bash
   envly vault unlock
   ```

4. **Generate your `.env` file**:
   ```bash
   envly generate
   ```

5. **Validate your environment**:
   ```bash
   envly validate
   ```

## Commands

### Scan
```bash
envly scan [options]
```
Scan project directory for `.env.example` files.

Options:
- `-d, --dir <path>` - Project directory (default: current directory)
- `-p, --pattern <pattern>` - Glob pattern for env files

### Generate
```bash
envly generate [options]
```
Generate `.env` file from `.env.example`.

Options:
- `-d, --dir <path>` - Project directory
- `-e, --env <name>` - Environment name (default: development)
- `-o, --output <path>` - Output `.env` file path
- `-i, --interactive` - Interactive mode for secrets

### Validate
```bash
envly validate [options]
```
Validate `.env` files against regex rules.

Options:
- `-d, --dir <path>` - Project directory
- `-e, --env <name>` - Environment name
- `-f, --file <path>` - Specific `.env` file to validate

### Vault
```bash
envly vault <command>
```
Manage encrypted vault for secrets.

Commands:
- `init` - Initialize a new vault
- `unlock` - Unlock the vault
- `lock` - Lock the vault
- `list` - List stored secrets
- `delete <variable-id>` - Delete a secret
- `backup` - Backup the vault
- `restore <backup-file>` - Restore from backup
- `backups` - List available backups

### Export
```bash
envly export <platform>
```
Export variables for various platforms.

Platforms:
- `docker` - Export as Docker env file
- `github-actions` - Export as GitHub Actions env file
- `heroku` - Export as Heroku env file
- `vercel` - Export as Vercel env file
- `aws` - Export as AWS CloudFormation parameters

Options:
- `-d, --dir <path>` - Project directory
- `-o, --output <path>` - Output file path

### Config
```bash
envly config <command>
```
Manage envly configuration.

Commands:
- `show` - Show current configuration
- `init` - Initialize a new config file
- `add-rule` - Add a regex validation rule
- `remove-rule <name>` - Remove a rule
- `set` - Set a config value

## Configuration

Envly looks for configuration in:
- `.envlyrc`
- `.envlyrc.json`
- `.envlyrc.yaml`
- `.envlyrc.yml`
- `envly.config.json`
- `envly.config.yaml`
- `package.json` (under `envly` key)

Example `.envlyrc.json`:
```json
{
  "vaultPath": "~/.custom-vault",
  "regexRules": [
    {
      "name": "port",
      "pattern": "^[0-9]+$",
      "description": "Port must be numeric"
    },
    {
      "name": "apiKey",
      "pattern": "^[a-f0-9]{32}$",
      "description": "API key must be 32 character hex"
    }
  ],
  "integrations": {
    "docker": true,
    "githubActions": true,
    "heroku": true,
    "vercel": true,
    "aws": true
  },
  "telemetry": false
}
```

## Security

- Secrets are encrypted using AES-256-GCM
- Master passphrase is derived using PBKDF2 with 600,000 iterations
- Vault data is stored locally in SQLite
- Passphrase is never stored; only a verification hash

## REST API

Envly includes a REST API for remote management and CI/CD integration.

Start the API server:
```bash
envly api
```

API endpoints are available under `/api/v1/`:
- `POST /api/v1/vault/unlock` - Unlock vault
- `POST /api/v1/vault/lock` - Lock vault
- `GET /api/v1/projects` - List projects
- `POST /api/v1/projects` - Create project
- `GET /api/v1/projects/:id` - Get project
- `DELETE /api/v1/projects/:id` - Delete project
- `GET /api/v1/projects/:id/environments` - List environments
- `POST /api/v1/projects/:id/environments` - Create environment
- `GET /api/v1/projects/:id/environments/:envId/variables` - List variables
- `POST /api/v1/projects/:id/environments/:envId/variables` - Create variable
- `PUT /api/v1/projects/:id/environments/:envId/variables/:varId` - Update variable
- `GET /api/v1/projects/:id/regex-rules` - List regex rules
- `POST /api/v1/projects/:id/regex-rules` - Create regex rule

## License

MIT
