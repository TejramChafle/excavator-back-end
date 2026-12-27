const express = require('express');
const mongoose = require('mongoose');
const auth = require('../auth');
const requireAdmin = require('../helper/require-admin');
const router = express.Router();
const Employee = require('../models/Employee');
const Attendance = require('../models/Attendance');

const getEmployeeId = value => value && typeof value === 'object' && value._id
    ? value._id
    : value;
/**
 * @swagger
 * /employee:
 *   get:
 *     tags:
 *       - Employee
 *     description: Returns all customers
 *     security:
 *       - bearerAuth: []
 *     produces:
 *       - application/json
 *     responses:
 *       200:
 *         description: An array of customers
 */
// GET customers WITH filter, sorting & pagination
router.get('/', auth, (req, resp) => {
    let filter = {};
    filter.business = req.query.businessId;
    filter.active = req.query.hasOwnProperty('isActive') ? req.query.isActive : true;
    // Search the name in both first & last name
    if (req.query.name) {
        filter.$or = [
            { firstName: { $regex: req.query.name, $options: "i" } },
            { lastName: { $regex: req.query.name, $options: "i" } }
        ]
    }
    console.log({filter});
    Employee.paginate(filter, {
        sort: { _id: req.query.sort_order },
        page: parseInt(req.query.page),
        limit: parseInt(req.query.limit),
        populate: [
            { path: 'createdBy', match: { business: req.auth.businessId } },
            { path: 'updatedBy', match: { business: req.auth.businessId } }
        ]
    }, (error, result) => {
        // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
        if (error) return resp.status(500).json({
            error: error
        });
        return resp.status(200).json(result);
    });
});


router.get('/attendance/:id', (req, resp, next) => {
    Attendance.findOne({ _id: req.params.id, business: req.auth.businessId }).exec().then(employee => {
        return resp.status(200).json(employee);
    }).catch(error => {
        console.log('error : ', error);
        // 204 : No content. There is no content to send for this request, but the headers may be useful.
        return resp.status(204).json({
            error: error
        });
    });
});

router.get('/attendance', (req, resp, next) => {
    let filter = {};
    filter.business = req.auth.businessId;
    if (req.query.employee) filter.employee = req.query.employee;
    if (req.query.startDate) filter.startDate = req.query.startDate;
    if (req.query.endDate) filter.endDate = req.query.endDate;
    console.log({filter});
    Attendance.paginate(filter, {
        sort: { _id: req.query.sort_order },
        page: parseInt(req.query.page),
        limit: parseInt(req.query.limit),
        populate: [
            { path: 'employee', match: { business: req.auth.businessId } }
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
 * /employee/{id}:
 *   get:
 *     tags:
 *       - Employee
 *     description: Returns a single employee
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: id
 *         description: Employee's id
 *         in: path
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: A single employee
 */

// GET SINGLE Employee BY ID
router.get('/:id', auth, (req, resp, next) => {
    Employee.findOne({ _id: req.params.id, business: req.auth.businessId }).exec().then(employee => {
        return resp.status(200).json(employee);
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
 * /employee:
 *   post:
 *     tags:
 *       - Employee
 *     description: Creates a new employee
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: employee
 *         description: Employee object
 *         in: body
 *         required: true
 *         schema:
 *           $ref: '#/definitions/Employee'
 *     responses:
 *       201:
 *         description: Employee created successfully
 */
// SAVE Employee
router.post('/', (req, resp, next) => {
    // First check if the employee with name already exists.
    Employee.findOne({
            firstName: req.body.firstName,
            lastName: req.body.lastName,
            phone: req.body.phone,
            business: req.auth.businessId,
            active: true
        })
        .exec()
        .then(employee => {
            // If the employee with name already exists, then return error
            if (employee) {
                // 409 : Conflict. The request could not be completed because of a conflict.
                return resp.status(409).json({
                    message: "The employee with name " + req.body.firstName + req.body.lastName + " already exist."
                });
            } else {
                // Since the employee doesn't exist, then save the detail
                const _customer = new Employee({
                    _id: new mongoose.Types.ObjectId(),
                    ...req.body
                });
                _customer.save()
                    .then(result => {
                        console.log(result);
                        return resp.status(201).json({
                            message: "Employee added successfully",
                            result: result
                        });
                    })
                    .catch(error => {
                        console.log('error : ', error);
                        // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
                        return resp.status(500).json({
                            error: error
                        });
                    });
            }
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
* /employee/{id}:
*   put:
*     tags:
*       - Employee
*     description: Updates a single employee
*     produces:
*       - application/json
*     parameters:
*       - name: id
*         in: path
*         description: Resource ID
*         required: true
*         type: string
*       - name: employee
*         in: body
*         description: Fields for the Employee resource
*         schema:
*           $ref: '#/definitions/Employee'
*     responses:
*       200:
*         description: Successfully updated
*/
// UPDATE Employee
router.put('/:id', auth, (req, resp, next) => {
    Employee.findOneAndUpdate({ _id: req.params.id, business: req.auth.businessId }, req.body).exec().then(employee => {
        return resp.status(200).json(employee);
    }).catch(error => {
        // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
        return resp.status(500).json({
            error: error
        });
    });
});

// Delete attendance for the provided ID
router.delete('/attendance/:id', auth, (req, resp, next) => {
    Attendance.findOneAndDelete({ _id: req.params.id, business: req.auth.businessId }).exec().then(attendance => {
        return resp.status(200).json(attendance);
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
 * /employee/{id}:
 *   delete:
 *     tags:
 *       - Employee
 *     description: Deletes a single employee
 *     produces:
 *       - application/json
 *     parameters:
 *       - name: id
 *         description: Employee's id
 *         in: path
 *         required: true
 *         type: integer
 *     responses:
 *       200:
 *         description: Successfully deleted
 */
// DELETE Employee (Hard delete. This will delete the entire employee detail. Only application admin should be allowed to perform this action )
router.delete('/:id', auth, requireAdmin, (req, resp, next) => {
    Employee.findOneAndDelete({ _id: req.params.id, business: req.auth.businessId }).exec().then(employee => {
        return resp.status(200).json(employee);
    }).catch(error => {
        console.log('error : ', error);
        // 500 : Internal Sever Error. The request was not completed. The server met an unexpected condition.
        return resp.status(500).json({
            error: error
        });
    });
});

router.post('/attendance', auth, async (req, resp, next) => {
    try {
        const employeeId = getEmployeeId(req.body.employee);
        if (!mongoose.Types.ObjectId.isValid(employeeId)) {
            return resp.status(400).json({ message: 'A valid employee is required.' });
        }

        const employee = await Employee.findOne({
            _id: employeeId,
            business: req.auth.businessId
        }).select('_id').lean().exec();
        if (!employee) {
            return resp.sendStatus(404);
        }

        const startDate = new Date(req.body.startDate);
        const endDate = new Date(req.body.endDate);
        startDate.setHours(0, 0, 0, 0);
        endDate.setHours(0, 0, 0, 0);

        const existingAttendance = await Attendance.find({
            business: req.auth.businessId,
            employee: employee._id,
            startDate: { $gte: startDate },
            endDate: { $lte: endDate }
        }).exec();
        if (existingAttendance.length) {
            const start = startDate.toDateString();
            const end = endDate.toDateString();
            const message = start === end
                ? 'The attendance have been already marked for ' + start
                : 'The attendance have been already marked for employee from ' + start + ' to the ' + end;
            return resp.status(409).json({ message });
        }

        const attendance = new Attendance({
            _id: new mongoose.Types.ObjectId(),
            employee: employee._id,
            startDate,
            endDate,
            startTime: req.body.startTime,
            endTime: req.body.endTime,
            allDay: req.body.allDay,
            location: req.body.location,
            notes: req.body.notes,
            business: req.auth.businessId,
            createdBy: req.auth.userId,
            updatedBy: req.auth.userId
        });
        const result = await attendance.save();
        return resp.status(201).json({
            message: 'Employee attendance added successfully',
            result
        });
    } catch (error) {
        return next(error);
    }
});

router.post('/attendance/multiple', auth, async (req, resp, next) => {
    try {
        const entries = req.body.attendance;
        if (!Array.isArray(entries) || !entries.length ||
            entries.some(entry => !entry || typeof entry !== 'object' || Array.isArray(entry))) {
            return resp.status(400).json({ message: 'Attendance entries are required.' });
        }

        const employeeIds = entries.map(entry => getEmployeeId(entry.employee));
        if (employeeIds.some(id => !mongoose.Types.ObjectId.isValid(id))) {
            return resp.status(400).json({ message: 'Each attendance entry requires a valid employee.' });
        }

        const uniqueEmployeeIds = Array.from(new Set(employeeIds.map(String)));
        const employees = await Employee.find({
            _id: { $in: uniqueEmployeeIds },
            business: req.auth.businessId
        }).select('_id').lean().exec();
        if (employees.length !== uniqueEmployeeIds.length) {
            return resp.sendStatus(404);
        }

        const employeeIdByString = new Map(
            employees.map(employee => [String(employee._id), employee._id])
        );
        const attendance = entries.map(entry => {
            const startDate = new Date(entry.startDate);
            const endDate = new Date(entry.endDate);
            startDate.setHours(0, 0, 0, 0);
            endDate.setHours(0, 0, 0, 0);

            return {
                _id: new mongoose.Types.ObjectId(),
                employee: employeeIdByString.get(String(getEmployeeId(entry.employee))),
                startDate,
                endDate,
                startTime: entry.startTime,
                endTime: entry.endTime,
                allDay: entry.allDay,
                location: entry.location,
                notes: entry.notes,
                business: req.auth.businessId,
                createdBy: req.auth.userId,
                updatedBy: req.auth.userId
            };
        });

        const result = await Attendance.insertMany(attendance);
        return resp.status(201).json({
            message: 'Employee attendance added successfully',
            result
        });
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
