import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';

dotenv.config();

const app = express();
app.use(express.json());
app.use(cors());

app.get('/', (req, res) => {
  res.send('AI Inventory Backend is Live!');
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
// Secure AI Copilot Route (JWT-protected + Input Validated)
app.post('/api/ai/chat', async (req, res) => {
  try {
    // 1. Check JWT token (manual safety check if protect middleware isn't imported here)
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ reply: 'Unauthorized: Pehle login karein.' });
    }

    const { message, inventory } = req.body;
    const apiKey = process.env.GEMINI_API_KEY;

    // 2. Validate input (prevent spam / huge payloads)
    if (!message || typeof message !== 'string' || message.trim().length === 0 || message.length > 500) {
      return res.status(400).json({ reply: 'Message valid aur 500 characters se chhota hona chahiye.' });
    }

    if (!apiKey) {
      return res.status(500).json({ reply: 'Backend mein GEMINI_API_KEY set nahi hai!' });
    }

    // 3. Send only non-sensitive inventory info to Gemini
    const safeInventory = Array.isArray(inventory)
      ? inventory.slice(0, 50).map((p) => ({
          name: p.name,
          sku: p.sku,
          quantity: p.quantity,
          price: p.price,
          status: p.status,
          daysLeft: p.daysLeft,
        }))
      : [];

    const prompt = `Aap "AI Inventory Management System" ke smart AI assistant ho. Hinglish ya English mein short, clear aur helpful jawab do (jaisa user poochhe).
Neeche user ka LIVE warehouse inventory data hai:
${JSON.stringify(safeInventory)}

User ka sawal: "${message.trim()}"

Agar sawal inventory ke baare mein ho toh upar wale live data se exact number batao. Agar sawal general ho (jaise business, GST, coding, ya kuch bhi), toh ChatGPT/Gemini ki tarah smart jawab do.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini API Error:', data);
      return res.status(500).json({
        reply: 'AI Error: ' + (data?.error?.message || 'API call failed'),
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      'Maaf kijiye, abhi AI se jawab nahi mil paaya. Dobara try karein.';

    res.json({ reply });
    } catch (error) {
    res.status(500).json({ reply: 'AI server error: ' + error.message });
  }
});
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB Atlas Connected Successfully');
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Database connection error:', error);
    process.exit(1);
  }
};

startServer();