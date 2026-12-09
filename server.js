const config = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { createApp } = require('./app');

async function startServer() {
  try {
    await connectDB(config.mongodbUri);
    const app = createApp({ mongodbUri: config.mongodbUri });

    const server = app.listen(config.port, () => {
      console.log(`Kove marketplace running in ${config.nodeEnv} mode at ${config.appUrl}`);
    });

    const shutdown = async (signal) => {
      console.log(`${signal} received. Shutting down gracefully...`);
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('Failed to start Kove server:', err);
    process.exit(1);
  }
}

startServer();

