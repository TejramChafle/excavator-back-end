const express = require('express');
const mongoose = require('mongoose');
const Purchases = require('../models/Purchases');
const Expenditures = require('../models/Expenditure');
const Payments = require('../models/Payment');
const Transactions = require('../models/Transaction');
const Employees = require('../models/Employee');
const Users = require('../models/User');
const auth = require('../auth');
const requireAdmin = require('../helper/require-admin');
const router = express.Router();

const getReferenceId = value => value && typeof value === 'object' && value._id
    ? value._id
    : value;

const findBusinessUser = async (userId, businessId) => {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
        return null;
    }

    return Users.findOne({ _id: userId, business: businessId })
        .select('_id')
        .lean()
        .exec();
};

const hideForeignPayment = purchase => {
    const expenditure = purchase && purchase.expenditure;
    if (expenditure && expenditure.payment && !expenditure.payment.createdBy) {
        expenditure.payment = null;
    }
};

const getBusinessExpenditureIds = async (businessId, filters = {}) => {
    const expenditures = await Expenditures.find({
        ...filters,
        business: businessId
    }).select('_id').lean().exec();

    return expenditures.map(expenditure => expenditure._id);
};

const findPurchaseForBusiness = async (purchaseId, businessId) => {
    if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
        return null;
    }

    const purchase = await Purchases.findById(purchaseId)
        .select('_id expenditure')
        .lean()
        .exec();
    if (!purchase) {
        return null;
    }

    const expenditure = await Expenditures.findOne({
        _id: purchase.expenditure,
        business: businessId
    }).select('_id').lean().exec();

    return expenditure ? { purchase, expenditure } : null;
};

const validateBusinessReference = async (Model, value, businessId) => {
    const id = getReferenceId(value);
    if (!mongoose.Types.ObjectId.isValid(id)) {
        return null;
    }

    return Model.findOne({ _id: id, business: businessId })
        .select('_id')
        .lean()
        .exec();
};

const paginatePurchases = (filter, options) => new Promise((resolve, reject) => {
    Purchases.paginate(filter, options, (error, result) => {
        if (error) {
            return reject(error);
        }
        return resolve(result);
    });
});

/**
 * @swagger
 * /purchases:
 *   get:
 *     tags:
 *       - Purchases
 *     description: Returns all purchases
 *     security:
 *       - bearerAuth: []
 *     produces:
 *       - application/json
 *     responses:
 *       200:
 *         description: An array of purchases
 */
// GET PURCHASES (Only active) WITH filter & pagination
router.get('/', auth, async (req, resp, next) => {
    try {
        const expenditureFilter = {};
        if (req.query.purpose) expenditureFilter.purpose = req.query.purpose;
        if (req.query.place) expenditureFilter.place = new RegExp('.*' + req.query.place + '.*', 'i');
        if (req.query.date) expenditureFilter.date = new Date(req.query.date);

        const expenditureIds = await getBusinessExpenditureIds(req.auth.businessId, expenditureFilter);
        const filter = {
            expenditure: { $in: expenditureIds },
            isActive: req.query.isActive === undefined ? true : req.query.isActive === 'true'
        };

        if (req.query.createdBy) {
            const creator = await findBusinessUser(req.query.createdBy, req.auth.businessId);
            if (!creator) {
                return resp.sendStatus(404);
            }
            filter.createdBy = creator._id;
        }

        const result = await paginatePurchases(filter, {
            sort: { createdDate: req.query.sortOrder },
            page: parseInt(req.query.page, 10),
            limit: parseInt(req.query.limit, 10),
            populate: {
                path: 'expenditure',
                model: 'Expenditures',
                match: { business: req.auth.businessId, ...expenditureFilter },
                populate: {
                    path: 'payment',
                    model: 'Payments',
                    populate: {
                        path: 'createdBy',
                        model: 'User',
                        match: { business: req.auth.businessId },
                        select: '_id'
                    }
                }
            }
        });
        result.docs = result.docs.filter(doc => doc.expenditure);
        result.docs.forEach(hideForeignPayment);
        return resp.status(200).json(result);
    } catch (error) {
        return next(error);
    }
});





// GET items from PURCHASES for the specified purpose (Only active) WITH filter & pagination
router.get('/browse', auth, async (req, resp, next) => {
    try {
        const expenditureFilter = {};
        if (req.query.purpose) expenditureFilter.purpose = req.query.purpose;
        if (req.query.place) expenditureFilter.place = req.query.place;

        const expenditureIds = await getBusinessExpenditureIds(req.auth.businessId, expenditureFilter);
        const filter = { expenditure: { $in: expenditureIds } };
        if (req.query.createdBy) {
            const creator = await findBusinessUser(req.query.createdBy, req.auth.businessId);
            if (!creator) {
                return resp.sendStatus(404);
            }
            filter.createdBy = creator._id;
        }

        const result = await paginatePurchases(filter, {
            sort: { createdDate: req.query.sortOrder },
            page: parseInt(req.query.page, 10),
            limit: parseInt(req.query.limit, 10),
            populate: {
                path: 'expenditure',
                model: 'Expenditures',
                match: { business: req.auth.businessId, ...expenditureFilter }
            }
        });
        const items = result.docs
            .filter(item => item.expenditure && Array.isArray(item.items))
            .flatMap(item => item.items.map(entry => entry && entry.name).filter(Boolean));
        result.docs = Array.from(new Set(items));
        return resp.status(200).json(result);
    } catch (error) {
        return next(error);
    }
});


/**
 * @swagger
 * /purchases/{id}:
 *   get:
 *     tags:
 *       - Purchases
 *     description: Returns a single purchase
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: id
 *         description: Purchases's id
 *         in: path
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: A single purchase
 */

// GET SINGLE PURCHASE BY ID
router.get('/:id', auth, async (req, resp, next) => {
    try {
        const scope = await findPurchaseForBusiness(req.params.id, req.auth.businessId);
        if (!scope) {
            return resp.sendStatus(404);
        }

        const purchase = await Purchases.findById(scope.purchase._id)
            .populate({
                path: 'expenditure',
                match: { business: req.auth.businessId },
                populate: {
                    path: 'payment',
                    model: 'Payments',
                    populate: {
                        path: 'createdBy',
                        model: 'User',
                        match: { business: req.auth.businessId },
                        select: '_id'
                    }
                }
            })
            .exec();
        if (!purchase || !purchase.expenditure) {
            return resp.sendStatus(404);
        }
        hideForeignPayment(purchase);
        return resp.status(200).json(purchase);
    } catch (error) {
        return next(error);
    }
});


/**
 * @swagger
 * /purchases:
 *   post:
 *     tags:
 *       - Purchases
 *     description: Creates a new purchase
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: purchase
 *         description: Purchases object
 *         in: body
 *         required: true
 *         schema:
 *           $ref: '#/definitions/Purchases'
 *     responses:
 *       201:
 *         description: Purchases created successfully
 */
// SAVE PURCHASE
router.post('/', auth, async (req, resp, next) => {
    try {
        const { items, date, place, purpose, description } = req.body;
        const transactionId = getReferenceId(req.body.transaction);
        if (!Array.isArray(items) || !mongoose.Types.ObjectId.isValid(transactionId)) {
            return resp.status(400).json({ message: 'A valid transaction and purchase items are required.' });
        }

        const transaction = await validateBusinessReference(
            Transactions,
            transactionId,
            req.auth.businessId
        );
        if (!transaction) {
            return resp.sendStatus(404);
        }

        let employeeId;
        if (req.body.employee) {
            employeeId = getReferenceId(req.body.employee);
            const employee = await validateBusinessReference(
                Employees,
                employeeId,
                req.auth.businessId
            );
            if (!employee) {
                return resp.sendStatus(404);
            }
            employeeId = employee._id;
        }

        const now = new Date();
        const expenditure = new Expenditures({
            _id: new mongoose.Types.ObjectId(),
            date,
            place,
            purpose,
            description,
            employee: employeeId,
            transaction: transaction._id,
            business: req.auth.businessId,
            createdBy: req.auth.userId,
            updatedBy: req.auth.userId
        });
        await expenditure.save();

        const purchase = new Purchases({
            _id: new mongoose.Types.ObjectId(),
            expenditure: expenditure._id,
            items,
            createdBy: req.auth.userId,
            createdDate: now,
            updatedDate: now
        });
        const result = await purchase.save();
        return resp.status(201).json({
            message: purpose + ' information saved successfully',
            result
        });
    } catch (error) {
        return next(error);
    }
});

/**
* @swagger
* /purchases/{id}:
*   put:
*     tags:
*       - Purchases
*     description: Updates a single purchase
*     produces:
*       - application/json
*     parameters:
*       - name: id
*         in: path
*         description: Resource ID
*         required: true
*         type: string
*       - name: purchase
*         in: body
*         description: Fields for the Purchases resource
*         schema:
*           $ref: '#/definitions/Purchases'
*     responses:
*       200:
*         description: Successfully updated
*/
// UPDATE PURCHASE
router.put('/:id', auth, async (req, resp, next) => {
    try {
        const scope = await findPurchaseForBusiness(req.params.id, req.auth.businessId);
        if (!scope) {
            return resp.sendStatus(404);
        }

        const expenditureInput = req.body.expenditure;
        if (!expenditureInput || typeof expenditureInput !== 'object') {
            return resp.status(400).json({ message: 'Expenditure details are required.' });
        }
        if (expenditureInput._id &&
            String(getReferenceId(expenditureInput._id)) !== String(scope.purchase.expenditure)) {
            return resp.sendStatus(404);
        }

        if (req.body.items !== undefined && !Array.isArray(req.body.items)) {
            return resp.status(400).json({ message: 'Purchase items must be an array.' });
        }

        const expenditureUpdates = {};
        ['date', 'place', 'purpose', 'description'].forEach(field => {
            if (Object.prototype.hasOwnProperty.call(expenditureInput, field)) {
                expenditureUpdates[field] = expenditureInput[field];
            }
        });

        if (Object.prototype.hasOwnProperty.call(expenditureInput, 'transaction')) {
            const transaction = await validateBusinessReference(
                Transactions,
                expenditureInput.transaction,
                req.auth.businessId
            );
            if (!transaction) {
                return resp.sendStatus(404);
            }
            expenditureUpdates.transaction = transaction._id;
        }

        if (Object.prototype.hasOwnProperty.call(expenditureInput, 'employee')) {
            if (expenditureInput.employee === null) {
                expenditureUpdates.employee = null;
            } else {
                const employee = await validateBusinessReference(
                    Employees,
                    expenditureInput.employee,
                    req.auth.businessId
                );
                if (!employee) {
                    return resp.sendStatus(404);
                }
                expenditureUpdates.employee = employee._id;
            }
        }

        if (req.body.payment) {
            const paymentInput = req.body.payment;
            let paymentId;
            if (paymentInput._id) {
                const requestedPaymentId = getReferenceId(paymentInput._id);
                if (!mongoose.Types.ObjectId.isValid(requestedPaymentId)) {
                    return resp.status(400).json({ message: 'A valid payment ID is required.' });
                }
                const payment = await Payments.findById(requestedPaymentId)
                    .select('createdBy')
                    .lean()
                    .exec();
                if (!payment || !await findBusinessUser(payment.createdBy, req.auth.businessId)) {
                    return resp.sendStatus(404);
                }
                paymentId = payment._id;
            } else {
                const now = new Date();
                const payment = new Payments({
                    _id: new mongoose.Types.ObjectId(),
                    amount: paymentInput.amount,
                    method: paymentInput.method,
                    status: paymentInput.status,
                    purpose: paymentInput.purpose,
                    createdDate: now,
                    updatedDate: now,
                    createdBy: req.auth.userId
                });
                const savedPayment = await payment.save();
                paymentId = savedPayment._id;
            }
            expenditureUpdates.payment = paymentId;
        }

        const updatedDate = new Date();
        const expenditureResult = await Expenditures.updateOne(
            { _id: scope.expenditure._id, business: req.auth.businessId },
            {
                $set: {
                    ...expenditureUpdates,
                    updatedDate,
                    updatedBy: req.auth.userId
                }
            }
        ).exec();
        if (!expenditureResult.n) {
            return resp.sendStatus(404);
        }

        const purchaseUpdates = { updatedDate };
        if (req.body.items !== undefined) {
            purchaseUpdates.items = req.body.items;
        }
        const purchaseResult = await Purchases.updateOne(
            { _id: scope.purchase._id, expenditure: scope.expenditure._id },
            { $set: purchaseUpdates }
        ).exec();
        if (!purchaseResult.n) {
            return resp.sendStatus(404);
        }
        return resp.status(200).json(purchaseResult);
    } catch (error) {
        return next(error);
    }
});


/**
 * @swagger
 * /purchases/{id}:
 *   delete:
 *     tags:
 *       - Purchases
 *     description: Deletes a single purchase
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: id
 *         description: Purchases's id
 *         in: path
 *         required: true
 *         type: integer
 *     responses:
 *       200:
 *         description: Successfully deleted
 */
// DELETE PURCHASE (Hard delete. This will delete the entire purchase detail. Only application admin should be allowed to perform this action )
router.delete('/:id', auth, requireAdmin, async (req, resp, next) => {
    try {
        const scope = await findPurchaseForBusiness(req.params.id, req.auth.businessId);
        if (!scope) {
            return resp.sendStatus(404);
        }

        const result = await Purchases.deleteOne({
            _id: scope.purchase._id,
            expenditure: scope.expenditure._id
        }).exec();
        if (!result.n) {
            return resp.sendStatus(404);
        }
        return resp.status(200).json(result);
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
