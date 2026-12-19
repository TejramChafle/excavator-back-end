const createError = require('http-errors');
const express = require('express');
const path = require('path');
// const router = require('./routes/router');
const swaggerSpec = require('./swagger');
const auth = require('./auth');
const scopeResource = require('./helper/tenant-scope');

const _router = (app) => {
    app.get('/', (req, res) => {
        res.send('Excavator APIs working..!');
    });
    app.use('/auth', require('./routes/auth'));
    app.use('/contact', auth, scopeResource(require('./models/Contact')), require('./routes/contact'));
    app.use('/user', auth, scopeResource(require('./models/User')), require('./routes/user'));
    app.use('/business', (req, res, next) => {
        if (req.method === 'POST' && req.path === '/register') return next();
        return auth(req, res, next);
    }, scopeResource(require('./models/Business'), { businessDocument: true }), require('./routes/business'));
    app.use('/service', auth, scopeResource(require('./models/Service')), require('./routes/service'));
    app.use('/tag', auth, scopeResource(require('./models/Tag')), require('./routes/tag'));
    app.use('/vehicle', auth, scopeResource(require('./models/Vehicle')), require('./routes/vehicle'));
    app.use('/petrol-pump', auth, scopeResource(require('./models/PetrolPump')), require('./routes/petrol-pump'));
    app.use('/customer', auth, scopeResource(require('./models/Customer')), require('./routes/customer'));
    app.use('/employee', auth, scopeResource(require('./models/Employee'), {
        resolveModel: req => req.path.startsWith('/attendance/') ? require('./models/Attendance') : require('./models/Employee')
    }), require('./routes/employee'));
    app.use('/work', auth, scopeResource(require('./models/Work')), require('./routes/work'));
    app.use('/invoice', auth, scopeResource(require('./models/Invoice')), require('./routes/invoice'));
    app.use('/transaction', auth, scopeResource(require('./models/Transaction')), require('./routes/transaction'));
    app.use('/expenditure', auth, scopeResource(require('./models/Expenditure')), require('./routes/expenditure'));
    app.use('/borrowing', auth, scopeResource(require('./models/Borrowing')), require('./routes/borrowing'));
    app.use('/revenue', auth, scopeResource(require('./models/Revenue')), require('./routes/revenue'));
    app.use('/fuel', auth, scopeResource(require('./models/FuelLog')), require('./routes/fuel'));
    app.use('/payment', auth, scopeResource(require('./models/Salary'), {
        resolveModel: req => req.path.startsWith('/calculate/') ? require('./models/Employee') : require('./models/Salary')
    }), require('./routes/salary'));

    // serve swagger
    app.get('/swagger.json', function (req, res) {
        res.setHeader('Content-Type', 'application/json');
        res.send(swaggerSpec);
    });
    app.use('/swagger', express.static(path.join(__dirname, 'swagger')));

    // catch 404 and forward to error handler
    app.use((req, res, next) => {
        next(createError(404));
    });

    // error handler
    app.use((err, req, res, next) => {
        // set locals, only providing error in development
        res.locals.message = err.message;
        res.locals.error = req.app.get('env') === 'development' ? err : {};

        // render the error page
        res.status(err.status || 500);
        // res.send(err.status); // deprecated
        res.sendStatus(err.status);
    });
}

module.exports = _router;