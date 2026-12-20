// Serverless entry: boots the NestJS app once per instance and hands requests to its Express server.
const { createApp, seedIfRequested } = require('../apps/api/dist/main');
let ready;
module.exports = async (req, res) => {
  if (!ready) {
    ready = (async () => {
      const app = await createApp();
      await app.init();
      // The serverless entry never runs bootstrap(), so the seed has to happen here or not at all.
      await seedIfRequested(app);
      return app.getHttpAdapter().getInstance();
    })();
  }
  const server = await ready;
  return server(req, res);
};
