const { Router } = require("express");
const authController = require("../controllers/authController");

const router = Router();

router.post("/register", authController.register);
router.post("/login", authController.login);
router.post("/logout", authController.logout);
router.get("/config", authController.config);
router.post("/google", authController.googleSignIn);

module.exports = router;
