import { app } from './app';
import { connectDB } from './config/db';
import { env } from './config/env';

(async () => {
  await connectDB();
  app.listen(env.port, () => console.log(`API en http://localhost:${env.port}`));
})();