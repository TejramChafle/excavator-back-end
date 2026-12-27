const express     = require('express');
const mongoose    = require('mongoose');
const auth      = require('../auth');
const requireAdmin = require('../helper/require-admin');
const router      = express.Router();
const Invoice     = require('../models/Invoice');
const Transaction = require('../models/Transaction');
const Work  = require('../models/Work');
const Customer = require('../models/Customer');

/**
 * @swagger
 * /invoice:
 *   get:
 *     tags:
 *       - Invoice
 *     description: Returns all invoices
 *     security:
 *       - bearerAuth: []
 *     produces:
 *       - application/json
 *     responses:
 *       200:
 *         description: An array of invoices
 */
// GET invoices WITH filter, sorting & pagination
router.get('/', auth, (req, resp) => {
    let filter = {};
    filter.active = req.query.is_active || true;
    if (req.query.description) filter.description = new RegExp('.*' + req.query.description + '.*', 'i');
    if (req.query.invoiceNumber) filter.invoiceNumber = req.query.invoiceNumber;
    if (req.query.invoiceDate) filter.date = new Date(+req.query.invoiceDate).setHours(0,0,0,0);
    if (req.query.status) filter.status = req.query.status;
    if (req.query.total) filter.invoicedAmount = req.query.total;
    if (req.query.customer) filter.invoiceTo = req.query.customer;
    filter.business = req.query.businessId;
    Invoice.paginate(filter, {
            sort: { _id: req.query.sort_order },
            page: parseInt(req.query.page),
            limit: parseInt(req.query.limit),
            populate: [
                { path: 'updatedBy', match: { business: req.auth.businessId } },
                { path: 'invoiceTo', match: { business: req.auth.businessId } }
            ]
        }, (error, result) => {
        // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
        if (error) return resp.status(500).json({
            error: error
        });
        return resp.status(200).json(result);
    });
});


/**
 * @swagger
 * /invoice/{id}:
 *   get:
 *     tags:
 *       - Invoice
 *     description: Returns a single invoice
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: id
 *         description: Invoice's id
 *         in: path
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: A single invoice
 */

// GET SINGLE Invoice BY ID
router.get('/:id', auth, (req, resp, next) => {
    Invoice.findOne({ _id: req.params.id, business: req.auth.businessId })
    .populate({ path: 'transaction', match: { business: req.auth.businessId } })
    .populate({ path: 'invoiceTo', match: { business: req.auth.businessId } })
    .populate({ path: 'works', match: { business: req.auth.businessId }, populate: {
        path: 'service',
        model: 'Service',
        match: { business: req.auth.businessId }
    }})
    .exec().then(invoice => {
        return resp.status(200).json(invoice);
    }).catch(error => {
        console.log('error : ', error);
        // 204 : No content. There is no content to send for this request, but the headers may be useful.
        return resp.status(204).json({
            error: error
        });
    });
});


/**
 * @swagger
 * /invoice:
 *   post:
 *     tags:
 *       - Invoice
 *     description: Creates a new invoice
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: invoice
 *         description: Invoice object
 *         in: body
 *         required: true
 *         schema:
 *           $ref: '#/definitions/Invoice'
 *     responses:
 *       201:
 *         description: Invoice created successfully
 */
// SAVE Invoice
router.post('/', async (req, resp, next) => {
    if (!Array.isArray(req.body.works) || !mongoose.Types.ObjectId.isValid(req.body.invoiceTo) ||
        req.body.works.some(id => !mongoose.Types.ObjectId.isValid(id))) {
        return resp.status(400).json({ message: 'Valid customer and work IDs are required.' });
    }

    try {
        const workIds = [...new Set(req.body.works.map(id => id.toString()))];
        const [customer, works] = await Promise.all([
            Customer.findOne({ _id: req.body.invoiceTo, business: req.auth.businessId }).select('_id').lean().exec(),
            Work.find({ _id: { $in: workIds }, business: req.auth.businessId }).select('_id').lean().exec()
        ]);
        if (!customer || works.length !== workIds.length) {
            return resp.status(404).json({ message: 'Customer or work not found.' });
        }
    } catch (error) {
        return next(error);
    }

    // console.log('REQUEST: ', req);
    if (req.body._id === null) {
        delete req.body._id;
    }
    const transaction = new mongoose.Types.ObjectId();
    // Since the invoice doesn't exist, then save the detail
    const _invoice = new Invoice({
        _id: new mongoose.Types.ObjectId(),
        ...req.body,
        transaction
    });

    // Save the invoice first and then map transaction ID with it
    _invoice.save().then(invoice => {
        console.log({invoice});

        // Since the invoice doesn't exist, then save the detail
        const _transaction = new Transaction({
            _id: transaction,
            source: 'INVOICE',
            sourceId: invoice._id,
            amount: invoice.invoicedAmount,
            business: invoice.business,
            category: 'INCOME',
            createdBy: invoice.createdBy,
            updatedBy: invoice.updatedBy,
            date: invoice.date || new Date(),
            status: 'SCHEDULED',
            mode: 'CHEQUE'
        });
        
        // Update the work with invoice Ids
        updateWorksWithInvoiceIds(invoice);

        _transaction.save().then(transaction => {
            console.log({transaction});
            return resp.status(201).json({
                message: "Invoice added successfully",
                result: {
                    ...invoice,
                    transaction
                }
            });
        }).catch(error => {
            console.log('error : ', error);
            // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
            return resp.status(500).json({
                error: error
            });
        });
    }).catch(error => {
        console.log('error : ', error);
        // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
        return resp.status(500).json({
            error: error
        });
    });
});

/**
* @swagger
* /invoice/{id}:
*   put:
*     tags:
*       - Invoice
*     description: Updates a single invoice
*     produces:
*       - application/json
*     parameters:
*       - name: id
*         in: path
*         description: Resource ID
*         required: true
*         type: string
*       - name: invoice
*         in: body
*         description: Fields for the Invoice resource
*         schema:
*           $ref: '#/definitions/Invoice'
*     responses:
*       200:
*         description: Successfully updated
*/
// UPDATE Invoice
router.put('/:id', auth, async (req, resp, next) => {
    try {
        const current = await Invoice.findOne({
            _id: req.params.id,
            business: req.auth.businessId
        }).select('invoiceTo works').lean().exec();
        if (!current) return resp.status(404).json({ message: 'Invoice not found.' });

        const customerId = req.body.invoiceTo || current.invoiceTo;
        const workIds = req.body.works || current.works;
        if (!mongoose.Types.ObjectId.isValid(customerId) ||
            !Array.isArray(workIds) ||
            workIds.some(id => !mongoose.Types.ObjectId.isValid(id))) {
            return resp.status(400).json({ message: 'Valid customer and work IDs are required.' });
        }

        const uniqueWorkIds = [...new Set(workIds.map(id => id.toString()))];
        const [customer, works] = await Promise.all([
            Customer.findOne({ _id: customerId, business: req.auth.businessId }).select('_id').lean().exec(),
            Work.find({ _id: { $in: uniqueWorkIds }, business: req.auth.businessId }).select('_id').lean().exec()
        ]);
        if (!customer || works.length !== uniqueWorkIds.length) {
            return resp.status(404).json({ message: 'Customer or work not found.' });
        }

        const updates = { ...req.body };
        delete updates._id;
        delete updates.business;
        delete updates.transaction;
        delete updates.createdBy;

        const invoice = await Invoice.findOneAndUpdate(
            { _id: req.params.id, business: req.auth.businessId },
            updates
        ).exec();
        return resp.status(200).json(invoice);
    } catch (error) {
        return next(error);
    }
});


/**
 * @swagger
 * /invoice/{id}:
 *   delete:
 *     tags:
 *       - Invoice
 *     description: Deletes a single invoice
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: id
 *         description: Invoice's id
 *         in: path
 *         required: true
 *         type: integer
 *     responses:
 *       200:
 *         description: Successfully deleted
 */
// DELETE Invoice (Hard delete. This will delete the entire invoice detail. Only application admin should be allowed to perform this action )
router.delete('/:id', auth, requireAdmin, (req, resp, next) => {
    Invoice.findOneAndDelete({ _id: req.params.id, business: req.auth.businessId }).exec().then(invoice => {
        return resp.status(200).json(invoice);
    }).catch(error => {
        console.log('error : ', error);
        // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
        return resp.status(500).json({
            error: error
        });
    });
});

function updateWorksWithInvoiceIds(invoice) {
    Work.updateMany(
        { _id: { $in: invoice.works }, business: invoice.business },
        { $set: { invoiceId: invoice._id, invoiceNumber: invoice.invoiceNumber } },
        { "multi": true }
    ).then((res) => {
        console.log('Work update response ', res);
    });
}

module.exports = router;
