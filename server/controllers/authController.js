import User from '../models/UserTemp.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dns from 'dns/promises';

const JWT_SECRET = process.env.JWT_SECRET || 'secretkey123';

// Helper: Strict Email Format & DNS MX Check
const isValidRealEmail = async (email) => {
  if (!email || typeof email !== 'string') return { ok: false, message: 'Email required hai.' };
  const cleanEmail = email.trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return { ok: false, message: 'Invalid email format!' };
  }

  const domain = cleanEmail.split('@')[1];
  const blockedDomains = [
    'tempmail.com',
    'mailinator.com',
    '10minutemail.com',
    'yopmail.com',
    'fake.com',
    'test.com',
  ];
  if (blockedDomains.includes(domain)) {
    return { ok: false, message: 'Disposable or fake email domains allowed nahi hain!' };
  }

  try {
    const mxRecords = await dns.resolveMx(domain);
    if (!mxRecords || mxRecords.length === 0) {
      return { ok: false, message: 'Email domain exist nahi karta!' };
    }
  } catch {
    return { ok: false, message: 'Invalid email domain! Real email enter karein.' };
  }

  return { ok: true, email: cleanEmail };
};

// 1. User Registration (with DNS MX check & Role safety)
export const registerUser = async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email aur password required hain.' });
    }

    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ message: 'Password kam se kam 6 characters ka hona chahiye.' });
    }

    const emailCheck = await isValidRealEmail(email);
    if (!emailCheck.ok) {
      return res.status(400).json({ message: emailCheck.message });
    }

    const userExists = await User.findOne({ email: emailCheck.email });
    if (userExists) {
      return res.status(400).json({ message: 'User already exists!' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    // Allow only valid roles
    const safeRole = role === 'Admin' ? 'Admin' : 'Staff';

    const user = await User.create({
      name: name.trim(),
      email: emailCheck.email,
      password: hashedPassword,
      role: safeRole,
    });

    res.status(201).json({ message: 'User registered successfully!' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// 2. User Login (updates lastLogin)
export const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ message: 'Email aur password required hain.' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials!' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials!' });
    }

    // Track lastLogin timestamp
    user.lastLogin = new Date();
    await user.save();

    const token = jwt.sign(
      { id: user._id, role: user.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );

    res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        lastLogin: user.lastLogin,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// 3. Self-Service Forgot / Reset Password (Email + Registered Full Name check)
export const resetPassword = async (req, res) => {
  try {
    const { email, name, newPassword } = req.body;

    if (!email || !name || !newPassword) {
      return res.status(400).json({ message: 'Email, registered name aur naya password required hain.' });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ message: 'Naya password kam se kam 6 characters ka hona chahiye.' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user || user.name.trim().toLowerCase() !== name.trim().toLowerCase()) {
      return res.status(400).json({ message: 'Email ya registered name match nahi hua!' });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    res.json({ message: 'Password successfully reset! Ab naye password se login karein.' });
  } catch (error) {
    res.status(500).json({ message: 'Password reset failed: ' + error.message });
  }
};

// 4. Admin Only: Get All Users (Zero password exposure)
export const getAllUsers = async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch users' });
  }
};

// 5. Admin Only: Update User Role (Admin / Staff)
export const updateUserRole = async (req, res) => {
  try {
    const { role } = req.body;
    if (!['Admin', 'Staff'].includes(role)) {
      return res.status(400).json({ message: 'Invalid role!' });
    }

    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { role },
      { new: true }
    ).select('-password');

    if (!updated) return res.status(404).json({ message: 'User not found' });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: 'Role update failed' });
  }
};

// 6. Admin Only: Force Reset Any User's Password
export const adminResetUserPassword = async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ message: 'Password kam se kam 6 characters ka hona chahiye.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { password: hashedPassword },
      { new: true }
    ).select('-password');

    if (!updated) return res.status(404).json({ message: 'User not found' });
    res.json({ message: `${updated.name} ka password reset ho gaya!` });
  } catch (error) {
    res.status(500).json({ message: 'Admin password reset failed' });
  }
};

// 7. Admin Only: Delete User
export const deleteUser = async (req, res) => {
  try {
    if (req.user && req.user.id === req.params.id) {
      return res.status(400).json({ message: 'Aap apna khud ka Admin account delete nahi kar sakte.' });
    }

    const deleted = await User.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'User not found' });
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Delete failed' });
  }
};