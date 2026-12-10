const http = require('http');
const config = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { createApp } = require('./app');
const { configureSocket } = require('./config/socket');

async function startServer() {
  try {
    await connectDB(config.mongodbUri);
    const app = createApp({ mongodbUri: config.mongodbUri });
    const httpServer = http.createServer(app);
    configureSocket(httpServer, app.sessionMiddleware);

    httpServer.listen(config.port, () => {
      console.log(`Kove marketplace running in ${config.nodeEnv} mode at ${config.appUrl}`);
    });

    const shutdown = async (signal) => {
      console.log(`${signal} received. Shutting down gracefully...`);
      httpServer.close(async () => {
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
