const User = require('../models/User')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')

const register = async (req, res) => {
    try {
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : ''
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
        const password = typeof req.body.password === 'string' ? req.body.password : ''

        if (!name || !email || !password) {
            return res.status(400).json({ message: 'Name, email and password are required' })
        }

        const existingUser = await User.findOne({ email })
        if (existingUser) {
            return res.status(400).json({ message: 'Email already exists' })
        }

        const hashedPassword = await bcrypt.hash(password, 10)
        const user = await User.create({ name, email, password: hashedPassword })

        const token = jwt.sign(
            { id: user._id },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        )

        return res.status(201).json({
            token,
            user: { id: user._id, name: user.name, email: user.email }
        })
    } catch (error) {
        console.error('Email Register error', error)
        return res.status(500).json({ message: 'Unable to Register' })
    }
}

const login = async (req, res) => {
    try {
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
        const password = typeof req.body.password === 'string' ? req.body.password : ''

        if (!email || !password) {
            return res.status(400).json({ message: 'Email and password are required' })
        }

        const user = await User.findOne({ email })
        if (!user || !user.password) {
            return res.status(400).json({ message: 'Invalid Credentials' })
        }

        const isMatch = await bcrypt.compare(password, user.password)
        if (!isMatch) {
            return res.status(400).json({ message: 'Invalid Credentials' })
        }

        const token = jwt.sign(
            { id: user._id },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        )

        return res.status(200).json({
            token,
            user: { id: user._id, email: user.email, name: user.name }
        })
    } catch (error) {
        console.error('Email Login Error', error)
        return res.status(500).json({ message: 'Unable to Login' })
    }
}

const me = async (req, res) => {
    try {
        const user = await User.findById(req.user?.id).select('name email')
        if (!user) {
            return res.status(404).json({ message: 'User not found' })
        }
        return res.status(200).json({
            user: { id: user._id, name: user.name, email: user.email }
        })
    } catch (error) {
        console.error('Fetch current user error', error)
        return res.status(500).json({ message: 'Unable to fetch user profile' })
    }
}

module.exports = { register, login, me }
