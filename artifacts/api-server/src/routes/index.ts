import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/auth";
import { inputPolicy } from "../middlewares/inputPolicy";
import { writeGuards } from "../middlewares/writeGuards";
import healthRouter from "./health";
import storageRouter from "./storage";
import usersRouter from "./users";
import messagesRouter from "./messages";
import vaultRouter from "./vault";
import eventsRouter from "./events";
import habitsRouter from "./habits";
import intentionsRouter from "./intentions";
import dashboardRouter from "./dashboard";
import journalRouter from "./journal";
import goalsRouter from "./goals";
import affirmationsRouter from "./affirmations";
import gratitudeRouter from "./gratitude";
import peopleRouter from "./people";
import communityRouter from "./community";
import legacyLettersRouter from "./legacy-letters";
import relationshipMomentsRouter from "./relationship-moments";
import workoutsRouter from "./workouts";
import tasksRouter from "./tasks";
import voiceMemosRouter from "./voice-memos";
import feedbackRouter from "./feedback";
import familyMembersRouter from "./family-members";
import storyAnswersRouter from "./story-answers";
import lifeEventsRouter from "./life-events";
import pulseRouter from "./pulse";
import memoryCollectionsRouter from "./memory-collections";
import reviewRouter from "./review";
import adminRouter from "./admin";
import anthropicRouter from "./anthropic";
import circlesRouter from "./circles";
import mediaRouter from "./media";
import { mediaResponses } from "../middlewares/media-responses";
import { requireVaultKey } from "../lib/vaultCrypto";

const router: IRouter = Router({ caseSensitive: true });

// Public routes: health checks and storage (which handles its own auth
// per-route so public assets stay public).
router.use(healthRouter);
router.use(storageRouter);
router.use(mediaRouter);

// Everything below is per-user data and requires a signed-in user.
router.use(requireAuth);
router.use(mediaResponses);
router.use((req, res, next) => {
  if (["POST", "PATCH"].includes(req.method) && /^\/vault(?:\/\d+(?:\/upload)?)?\/?$/.test(req.path)) {
    try { requireVaultKey(); }
    catch {
      res.status(503).json({ code: "VAULT_NOT_CONFIGURED", error: "Vault encryption is not configured. Please contact support before saving." });
      return;
    }
  }
  next();
});
router.use(inputPolicy);
router.use(writeGuards);
router.use(usersRouter);
router.use(messagesRouter);
router.use(vaultRouter);
router.use(eventsRouter);
router.use(habitsRouter);
router.use(intentionsRouter);
router.use(dashboardRouter);
router.use(journalRouter);
router.use(goalsRouter);
router.use(affirmationsRouter);
router.use(gratitudeRouter);
router.use(peopleRouter);
router.use(communityRouter);
router.use(legacyLettersRouter);
router.use(relationshipMomentsRouter);
router.use(workoutsRouter);
router.use(tasksRouter);
router.use(voiceMemosRouter);
router.use(feedbackRouter);
router.use(familyMembersRouter);
router.use(storyAnswersRouter);
router.use(lifeEventsRouter);
router.use(pulseRouter);
router.use(memoryCollectionsRouter);
router.use(reviewRouter);
router.use(adminRouter);
router.use(anthropicRouter);
router.use(circlesRouter);

export default router;
