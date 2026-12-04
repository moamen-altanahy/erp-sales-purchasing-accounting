// Serverless entry: boots the NestJS app once per instance and hands requests to its Express server.
const { createApp } = require('../apps/api/dist/main');
let ready;
module.exports = async (req, res) => {
  if (!ready) {
    ready = (async () => {
      const app = await createApp();
      await app.init();
      return app.getHttpAdapter().getInstance();
    })();
  }
  const server = await ready;
  return server(req, res);
};
