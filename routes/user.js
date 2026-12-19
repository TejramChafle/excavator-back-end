
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const router = express.Router();
const auth = require('../auth');
const requireAdmin = require('../helper/require-admin');
require('../helper/handler');
require('../helper/mailer');
router.use(requireAdmin);

// USER SIGNUP
router.post("/", auth, async (req, resp) => {
    if (typeof req.body.password !== 'string' || req.body.password.length < 12) {
        return resp.status(400).json({
            message: 'Password must be at least 12 characters.'
        });
    }

    // console.log({req});
    // CHECK if the email & password matches with the password present in db
    User.findOne({ email: req.body.email, isActive: true }).populate('user').exec()
        .then(async (user) => {
            // Throw error if user already exist with provided email address and active 
            if (user) {
                throw ({
                    STATUS_CODE: 409,
                    message: 'The provided email id is already in use!'
                });
            }
        })
        .then(async (error) => {
            // Since the user doesn't exist, then save the detail
            try {
                // if the provided token is valid, save user information and login user
                const password = await bcrypt.hash(req.body.password, 12);
                const _user = new User({
                    _id: new mongoose.Types.ObjectId(),
                    name: req.body.name,
                    email: req.body.email,
                    phone: req.body.phone,
                    role: req.body.role,
                    designation: req.body.designation,
                    avatar: req.body.avatar,
                    business: req.body.business,
                    password: password
                });
                await _user.save().then(registeredUser => {
                    // reset password email 
                    const mailDetails = {
                        from: process.env.MAIL_ID,
                        to: req.body.email,
                        subject: "Registration successful with Excavator Application",
                        text: "Hi " + req.body.name + ",\nYou have been registered on Excavator Application\n\n"
                            + "You can now sign in to the Excavator Application with the credentials you created:\n"
                            + "URL: https://ng-excavator.web.app/\n"
                            + "Username: " + req.body.email + "\n"
                            + "For any queries, please feel free to write us. We would be happy to help you.\n"
                            + "Thank you.\n\nRegards, \nSupport Team\nExcavator Application\nhttps://ng-excavator.web.app/\n"
                    };
                    // Send registration successful mail
                    sendMail(mailDetails);
                    return resp.status(201).json({
                        message: 'User account created successfully.',
                        user: {
                            id: registeredUser._id,
                            name: registeredUser.name,
                            email: registeredUser.email,
                            role: registeredUser.role,
                            designation: registeredUser.designation
                        }
                    });
                })
            } catch (error) {
                throw error;
            }
        })
        .catch(error => {
            resp.status(401).json({
                message: 'User registration failed.'
            });
        });
});

// GET users WITH filter, sorting & pagination
router.get('/', auth, async (req, resp) => {
    let filter = {};
    // filter.isActive = req.query.is_active || true;
    filter.business = req.query.businessId;
    if (req.query.name) filter.name = new RegExp('.*' + req.query.name + '.*', 'i');
    if (req.query.phone) filter.phone = new RegExp('.*' + req.query.phone + '.*', 'i');
    if (req.query.email) filter.email = new RegExp('.*' + req.query.email + '.*', 'i');
    if (req.query.role) filter.role = new RegExp('.*' + req.query.role + '.*', 'i');
    if (req.query.designation) filter.designation = new RegExp('.*' + req.query.designation + '.*', 'i');
    User.paginate(filter, {
            select: '-password -otp -token',
            sort: { _id: req.query.sort_order },
            page: parseInt(req.query.page),
            limit: parseInt(req.query.limit)
        }, (error, result) => {
        console.log({error, result});
        // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
        if (error) return resp.status(500).json({
            error: error
        });
        return resp.status(200).json(result);
    });
});

/**
* @swagger
* /users/{id}:
*   put:
*     tags:
*       - Users
*     description: Updates a single user
*     produces:
*       - application/json
*     parameters:
*       - name: id
*         in: path
*         description: Resource ID
*         required: true
*         type: string
*       - name: user
*         in: body
*         description: Fields for the Users resource
*         schema:
*           $ref: '#/definitions/Users'
*     responses:
*       200:
*         description: Successfully updated
*/
// UPDATE USER
router.put('/:id', auth, async(req, resp, next) => {
    // UPDATE user
    const updates = {};
    ['name', 'email', 'phone', 'role', 'designation', 'avatar', 'isActive'].forEach(field => {
        if (Object.prototype.hasOwnProperty.call(req.body, field)) {
            updates[field] = req.body[field];
        }
    });

    try {
        const user = await User.findOneAndUpdate(
            { _id: req.params.id, business: req.auth.businessId },
            { $set: updates },
            { new: true, runValidators: true }
        ).select('-password -otp -token').exec();
        return resp.status(200).json(user);
    } catch (error) {
        return errorHandler(error, req, resp, next);
    }
});

/**
 * @swagger
 * /user/{id}:
 *   delete:
 *     tags:
 *       - User
 *     description: Deletes a single user
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: id
 *         description: User's id
 *         in: path
 *         required: true
 *         type: integer
 *     responses:
 *       200:
 *         description: Successfully deleted
 */
// DELETE USER (Hard delete. This will delete the entire user detail. Only application admin should be allowed to perform this action )
router.delete('/:id', auth, (req, resp, next) => {
    User.findOneAndRemove({
        _id: req.params.id,
        business: req.auth.businessId
    }).select('-password -otp -token').exec().then(user => {
        return resp.status(200).json(user);
    }).catch(error => {
        console.log('error : ', error);
        // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
        return resp.status(500).json({
            error: error
        });
    });
});

module.exports = router;
