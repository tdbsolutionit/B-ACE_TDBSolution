const path = require('path');
const envPath = path.join(__dirname, 'apps', 'api', '.env');
const result = require('dotenv').config({ path: envPath });
if (result.error) console.error(`không nạp được .env tại ${envPath}`);

[
  'DATABASE_URL',
  'JWT_SECRET',
  'JWT_REFRESH_SECRET',
  'JWT_EXPIRES',
  'API_PORT',
  'WEB_ORIGIN',
  'SWAGGER_USER',
  'SWAGGER_PASSWORD',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM_NAME',
].forEach((name) => {
  console.log(`${name}: ${process.env[name] ? 'set' : 'missing'}`);
});

module.exports = {
  apps: [
    {
      name: 'bace-api',
      cwd: './apps/api',
      script: 'dist/main.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        DATABASE_URL: process.env.DATABASE_URL,
        JWT_SECRET: process.env.JWT_SECRET,
        JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
        JWT_EXPIRES: process.env.JWT_EXPIRES,
        API_PORT: process.env.API_PORT,
        WEB_ORIGIN: process.env.WEB_ORIGIN,
        SWAGGER_USER: process.env.SWAGGER_USER,
        SWAGGER_PASSWORD: process.env.SWAGGER_PASSWORD,
      },
      error_file: path.join(__dirname, 'logs', 'api-error.log'),
      out_file: path.join(__dirname, 'logs', 'api-out.log'),
      time: true,
      autorestart: true,
      max_memory_restart: '1G',
      pmx: false,
    },
    {
      name: 'bace-web',
      cwd: './apps/web',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        NEXT_PUBLIC_API_URL: '/api',
      },
      error_file: path.join(__dirname, 'logs', 'web-error.log'),
      out_file: path.join(__dirname, 'logs', 'web-out.log'),
      time: true,
      autorestart: true,
      max_memory_restart: '1G',
    },
  ],
};
