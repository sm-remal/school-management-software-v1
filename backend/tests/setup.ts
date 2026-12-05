const testEnvironment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  PORT: "5001",
  APP_URL: "http://localhost:3000",
  CORS_ALLOWED_ORIGINS: "http://localhost:3000",
  DATABASE_URL: "postgresql://user:password@localhost:5432/markajul_test",
  BCRYPT_SALT_ROUNDS: "12",
  JWT_ACCESS_SECRET: "a".repeat(32),
  JWT_ACCESS_EXPIRES_IN: "15m",
  JWT_REFRESH_SECRET: "r".repeat(32),
  JWT_REFRESH_EXPIRES_IN: "7d",
  LOG_LEVEL: "silent",
  DATA_ENCRYPTION_KEY: "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=",
};

Object.assign(process.env, testEnvironment);
