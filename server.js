const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Store connected users
const connectedUsers = new Map();
const userSockets = new Map();

// Generate random user ID
function generateUserId() {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

io.on('connection', (socket) => {
  console.log('New client connected');
  
  // Handle user joining
  socket.on('join', (userData) => {
    const userId = userData.userId || generateUserId();
    const username = userData.username || `User_${userId.substring(0, 6)}`;
    
    // Store user info
    connectedUsers.set(userId, {
      id: userId,
      username: username,
      socketId: socket.id,
      online: true,
      lastSeen: new Date()
    });
    
    userSockets.set(socket.id, userId);
    
    // Join user to their own room
    socket.join(userId);
    
    // Send user their ID and update user list
    socket.emit('user_joined', {
      userId: userId,
      username: username
    });
    
    // Broadcast updated user list to all clients
    io.emit('users_update', Array.from(connectedUsers.values()));
    
    console.log(`User ${username} (${userId}) joined`);
  });
  
  // Handle private messages
  socket.on('private_message', (data) => {
    const senderId = userSockets.get(socket.id);
    const sender = connectedUsers.get(senderId);
    const recipient = connectedUsers.get(data.recipientId);
    
    if (sender && recipient) {
      const message = {
        id: Math.random().toString(36).substring(2, 15),
        senderId: senderId,
        senderName: sender.username,
        recipientId: data.recipientId,
        content: data.message,
        timestamp: new Date(),
        type: 'private'
      };
      
      // Send to recipient
      io.to(data.recipientId).emit('private_message', message);
      
      // Send back to sender for confirmation
      socket.emit('message_sent', message);
      
      // Send notification to recipient if they're online
      if (recipient.online) {
        io.to(data.recipientId).emit('notification', {
          type: 'message',
          title: 'New Message',
          body: `${sender.username}: ${data.message.substring(0, 50)}...`,
          senderId: senderId,
          timestamp: new Date()
        });
      }
      
      console.log(`Private message from ${sender.username} to ${recipient.username}`);
    }
  });
  
  // Handle typing indicators
  socket.on('typing', (data) => {
    const senderId = userSockets.get(socket.id);
    const sender = connectedUsers.get(senderId);
    
    if (sender) {
      io.to(data.recipientId).emit('user_typing', {
        userId: senderId,
        username: sender.username,
        isTyping: data.isTyping
      });
    }
  });
  
  // Handle user disconnection
  socket.on('disconnect', () => {
    const userId = userSockets.get(socket.id);
    
    if (userId && connectedUsers.has(userId)) {
      const user = connectedUsers.get(userId);
      user.online = false;
      user.lastSeen = new Date();
      
      // Update user list
      io.emit('users_update', Array.from(connectedUsers.values()));
      
      console.log(`User ${user.username} disconnected`);
    }
    
    userSockets.delete(socket.id);
  });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Socket.IO server ready for connections`);
});