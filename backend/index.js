const express = require('express')
require("dotenv").config()
const cors = require('cors')
const app = express()
const http = require('http')
const { Server} = require('socket.io')
const server = http.createServer(app)
const session = require('express-session')
const passport = require('passport')
require('./config/passport')

const allowedOrigins = [
    'http://localhost:5173',
    ...(process.env.CLIENT_URL ? [process.env.CLIENT_URL.replace(/\/$/, '')] : [])
]

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        credentials: true
    }
})

const connectDB = require("./config/db")
const socketHandler = require('./socket/socketHandler')


app.use(express.json())
app.use(cors({
    origin: allowedOrigins,
    credentials: true
}))


const authRouter = require("./routes/authRoutes")
const noteRouter = require("./routes/noteRoutes")



app.use(session({
  secret: 'secret',
  resave: false,
  saveUninitialized: true
}))

app.use(passport.initialize())
app.use(passport.session())

app.use("/api/auth", authRouter)
app.use("/api/notes", noteRouter)



socketHandler(io)
connectDB()
app.get("/",(req,res) => {
    res.send("Backend server is running now")
})

const PORT = process.env.PORT || 3000
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`)
})