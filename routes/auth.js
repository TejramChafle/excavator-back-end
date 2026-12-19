
// Express
var express = require('express');
var jwt = require('jsonwebtoken');
// Models import
var User = require('../models/User');
// Router
var router = express.Router();
const { OAuth2Client } = require('google-auth-library');
const client = new OAuth2Client(process.env.CLIENT_ID);

/**
 * @swagger
 * /auth/login:
 *   post:
 *     tags:
 *       - Auth
 *     description: login to application with email and password
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: credentials
 *         description: credentials include email & password
 *         in: body
 *         required: true
 *     responses:
 *       200:
 *         description: Successfully authenticated
 */
// USER LOGIN
router.post("/login", async (req, resp, next) => {
    try {
        const user = await User.findOne({
            email: req.body.username,
            isActive: true
        }).select('+password').populate('business').exec();

        if (!user || !await user.comparePassword(req.body.password) ||
            !user.business || !user.business.isActive) {
            return resp.status(401).json({
                message: 'Authentication failed. Your email address or password is incorrect!'
            });
        }

        const token = jwt.sign({ email: user.email, id: user._id }, process.env.JWT_ACCESS_KEY, { expiresIn: "30d" });
        const userData = user.toObject();
        delete userData.password;
        delete userData.otp;
        delete userData.token;

        return resp.status(201).json({
            user: userData,
            token: token
        });
    } catch (error) {
        return next(error);
    }
});


// User login/signup with google/facebook
router.post("/login-with-social", async (req, resp, next) => {
    let payload;
    try {
        const ticket = await client.verifyIdToken({
            idToken: req.body.token,
            audience: process.env.CLIENT_ID
        });
        payload = ticket.getPayload();
    } catch (error) {
        return resp.status(401).json({ message: 'Authentication failed.' });
    }

    if (!payload || !payload.email || payload.email_verified !== true) {
        return resp.status(401).json({ message: 'Authentication failed.' });
    }

    try {
        const user = await User.findOne({
            email: payload.email,
            isActive: true
        }).populate('business').exec();
        if (!user || !user.business || !user.business.isActive) {
            return resp.status(401).json({ message: 'Authentication failed.' });
        }

        const token = jwt.sign({ email: user.email, id: user._id }, process.env.JWT_ACCESS_KEY, { expiresIn: "24h" });
        const userData = user.toObject();
        delete userData.password;
        delete userData.otp;
        delete userData.token;

        return resp.status(201).json({
            user: userData,
            token: token
        });
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
