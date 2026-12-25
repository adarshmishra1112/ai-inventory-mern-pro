import express from 'express';
import jwt from 'jsonwebtoken';
import {
  registerUser,
  loginUser,
  resetPassword,
  getAllUsers,
  updateUserRole,
  adminResetUserPassword,
  deleteUser,
} from '../controllers/authController.js';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'secretkey123';

// Security Middleware: Verify JWT + Admin Role Only
const verifyAdmin = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Unauthorized: Login required.' });
    }
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: 'Forbidden: Sirf Admin access kar sakta hai.' });
    }
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }
};

// Public Routes
router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/reset-password', resetPassword);

// Protected Admin-Only Routes
router.get('/users', verifyAdmin, getAllUsers);
router.put('/users/:id/role', verifyAdmin, updateUserRole);
router.put('/users/:id/password', verifyAdmin, adminResetUserPassword);
router.delete('/users/:id', verifyAdmin, deleteUser);

export default router;