import { Router } from "express";

import kanjiRouter from "./kanji.js";

const router = Router();

// Land page da aplicação
router.use("/kanji", kanjiRouter);

// Futuramente:
// router.use("/history", historyRouter);
// router.use("/study", studyRouter);
// router.use("/api/kanji", kanjiApiRouter);

export default router;
