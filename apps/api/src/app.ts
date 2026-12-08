import compress from "@fastify/compress";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyServerOptions } from "fastify";
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from "fastify-type-provider-zod";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { authPlugin } from "./auth.ts";
import type { Deps } from "./deps.ts";
import { accountRoutes } from "./routes/accounts.ts";
import { healthRoutes } from "./routes/health.ts";
import { mediaRoutes } from "./routes/media.ts";
import { participantRoutes } from "./routes/participant.ts";
import { practiceTaskRoutes } from "./routes/practice-tasks.ts";
import { studyRoutes } from "./routes/studies.ts";

export const buildApp = (deps: Deps, options: FastifyServerOptions = {}) => {
  const app = Fastify(options).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  const mediaRoot = path.resolve(deps.config.MEDIA_DIR);
  mkdirSync(mediaRoot, { recursive: true });

  // Lists of studies and media shrink to a tenth or less, which matters on slow connections (#69).
  app.register(compress);
  app.register(cookie);
  app.register(multipart);
  app.register(authPlugin, { db: deps.db });

  app.register(healthRoutes, { prefix: "/api", db: deps.db });
  app.register(accountRoutes, { prefix: "/api", ...deps });
  app.register(mediaRoutes, { prefix: "/api", ...deps });
  app.register(studyRoutes, { prefix: "/api", ...deps });
  app.register(practiceTaskRoutes, { prefix: "/api", ...deps });
  app.register(participantRoutes, { prefix: "/api", ...deps });
  // Uploaded media are public, as in the reference version: participants load them without login.
  app.register(fastifyStatic, { root: mediaRoot, prefix: "/api/files/", decorateReply: false, dotfiles: "deny" });

  if (deps.config.DEV_MAILBOX) {
    app.get("/api/dev/mails", async () => deps.mailer.sent);
  }

  return app;
};
