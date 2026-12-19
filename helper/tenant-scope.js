const mongoose = require('mongoose');

module.exports = (Model, options = {}) => async (req, res, next) => {
    const match = req.path.match(/\/([^/]+)\/?$/);
    if (!match || !mongoose.Types.ObjectId.isValid(match[1])) {
        return next();
    }

    if (!req.auth) {
        return res.status(401).json({ message: 'Authentication required.' });
    }

    const id = match[1];
    const Resource = options.resolveModel ? options.resolveModel(req) : Model;

    try {
        const filter = options.businessDocument
            ? { _id: req.auth.businessId }
            : { _id: id, business: req.auth.businessId };
        if (options.businessDocument && String(id) !== req.auth.businessId) {
            return res.sendStatus(404);
        }

        const resource = await Resource.findOne(filter).select('_id').lean().exec();
        if (!resource) {
            return res.sendStatus(404);
        }

        return next();
    } catch (error) {
        return next(error);
    }
};
