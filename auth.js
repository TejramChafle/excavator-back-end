const jwt = require('jsonwebtoken');
const User = require('./models/User');

module.exports = async (req, resp, next) => {
    if (req.auth) return next();

    const authorization = req.get('authorization');
    const [scheme, token] = authorization ? authorization.split(/\s+/, 2) : [];
    if (scheme !== 'Bearer' || !token) {
        return resp.status(401).json({ message: 'Authentication required.' });
    }

    let payload;
    try {
        payload = jwt.verify(token, process.env.JWT_ACCESS_KEY, {
            algorithms: ['HS256']
        });
    } catch (error) {
        return resp.status(401).json({ message: 'Invalid authentication token.' });
    }

    if (!payload || typeof payload !== 'object' || !payload.id) {
        return resp.status(401).json({ message: 'Invalid authentication token.' });
    }

    let user;
    try {
        user = await User.findOne({
            _id: payload.id,
            isActive: true
        }).select('_id business role email').populate({
            path: 'business',
            select: 'isActive'
        }).exec();
    } catch (error) {
        return next(error);
    }

    if (!user || !user.business || !user.business.isActive) {
        return resp.status(401).json({ message: 'Invalid authentication token.' });
    }

    req.auth = {
        userId: user._id.toString(),
        businessId: user.business._id.toString(),
        role: user.role
    };
    req.query.businessId = req.auth.businessId;

    if (Array.isArray(req.body)) {
        req.body = req.body.map(item => {
            const data = {
                ...item,
                business: req.auth.businessId,
                updatedBy: req.auth.userId
            };
            if (req.method === 'POST') {
                data.createdBy = req.auth.userId;
            } else {
                delete data.createdBy;
            }
            return data;
        });
    } else if (req.body && typeof req.body === 'object') {
        req.body.business = req.auth.businessId;
        if (req.method === 'POST') {
            req.body.createdBy = req.auth.userId;
        } else {
            delete req.body.createdBy;
        }
        req.body.updatedBy = req.auth.userId;
    }

    return next();
};
