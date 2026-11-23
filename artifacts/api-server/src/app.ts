import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import * as Sentry from "@sentry/node";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";
import router from "./routes";
import { logger } from "./lib/logger";
import { globalErrorHandler } from "./middlewares/errorHandler";
import { allowOrigin, clerkSecurityOptions, createUserRateLimit, createSignedOutRateLimit, enforceAuthorizedParty, logProxyHops } from "./middlewares/security";
import { requireAuth } from "./middlewares/auth";
// asyncHandler (lib/asyncHandler.ts) is available for wrapping async route
// handlers that need explicit error forwarding. Express 5 propagates async
// rejections natively, so the global error handler below covers all routes.

const app: Express = express();
app.set("case sensitive routing", true);
// Replit's ingress is the single trusted hop immediately in front of Express.
// Express uses the rightmost forwarded address; additional client-supplied
// leftmost addresses are not trusted.
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

app.use(logProxyHops);
// The Clerk proxy streams raw bytes — it must be mounted before body parsers.
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());

// The API artifact serves /api only; the web artifact serves HTML separately.
// Scope headers to the API and omit CSP so shared hosting remains compatible.
app.use("/api", helmet({ contentSecurityPolicy: false, frameguard: { action: "deny" }, referrerPolicy: { policy: "no-referrer" }, crossOriginResourcePolicy: false }));
app.use(cors({ credentials: true, origin: allowOrigin }));

// Resolve the publishable key from the incoming request host so the same
// server can serve multiple Clerk custom domains. Falls back to
// CLERK_PUBLISHABLE_KEY when the host doesn't map to a custom domain.
app.use(
  clerkMiddleware((req) => clerkSecurityOptions(req)),
);
app.use(enforceAuthorizedParty);
app.use("/api", createUserRateLimit());
app.use("/api", createSignedOutRateLimit());

// Never read a vault upload before requireAuth in the API router. Skip both
// generic parsers even for application/json binary uploads.
const jsonParser = express.json({ limit: "100kb" });
const formParser = express.urlencoded({ extended: true, limit: "100kb" });
const longJsonParser = express.json({ limit: "1mb" });
const longFormParser = express.urlencoded({ extended: true, limit: "1mb" });
app.use("/api", (req, res, next) => {
  if (["GET", "HEAD"].includes(req.method) && (req.path === "/healthz" || req.path === "/media/stream" || req.path.startsWith("/storage/public-objects/"))) return next();
  return requireAuth(req, res, (err?: unknown) => {
    if (err) return next(err);
    if (/^\/vault\/[^/]+\/upload\/?$/.test(req.path)) return next();
    if (/^\/(?:journal|legacy-letters|story-answers|vault)(?:\/|$)/.test(req.path)) {
      longJsonParser(req, res, error => error ? next(error) : longFormParser(req, res, next)); return;
    }
    jsonParser(req, res, (error) => error ? next(error) : formParser(req, res, next));
  });
});

// Development-only observability check. It is intentionally unavailable in
// production so no public route can generate artificial production incidents.
if (process.env.NODE_ENV !== "production") {
  app.post("/api/_internal/sentry-verification", async (_req, res) => {
    Sentry.captureException(
      new Error("333 Lives controlled Sentry verification (development only)"),
      {
        tags: {
          source: "api-verification-route",
          test_event: "true",
        },
      },
    );

    await Sentry.flush(2_000);
    res.status(204).end();
  });
}

app.use("/api", router);

// Must be last — catches any error thrown in a route or middleware and
// returns JSON instead of Express's default HTML error page.
app.use(globalErrorHandler);

export default app;
