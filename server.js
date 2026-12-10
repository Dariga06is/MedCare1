import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { AppModule } from './src/app.js';
import { redis, rateLimit } from './src/redis.js';
import { prisma } from './database/db.js';
import clinicsPostgresRoutes from "./routes/clinics-postgres.js";
import groqAIRoutes from "./routes/groq-ai.js";

import geminiAIRoutes from "./routes/gemini-ai.js";
import adminRoutes from "./routes/admin.js";
import db from "./database/db.js";

import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import OpenAI from "openai";

import patientAppointmentsRoutes from "./routes/patient-appointments.js";
import doctorAuthRoutes from "./routes/doctor-auth.js";
import doctorDataRoutes from "./routes/doctor-data.js";
import patientAuthRoutes from "./routes/patient-auth.js";

dotenv.config();

const app = express();
const root = dirname(fileURLToPath(import.meta.url));
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false, referrerPolicy: { policy: "strict-origin-when-cross-origin" } }));
const PORT = process.env.PORT || 3000;

// ========================================
// MIDDLEWARE
// ========================================

app.use(cors({
    origin: [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175"
    ],
    credentials: true
}));

app.use(express.json({ limit: '128kb' }));
app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
app.use('/api', rateLimit('api', 240, 60));
app.use(['/api/doctor/login', '/api/doctor/register', '/api/patient/login',
    '/api/patient/register', '/api/admin/login', '/api/doctor/handoff/redeem'],
    rateLimit('auth', 30, 60));
app.use(['/api/chat', '/api/gemini/chat', '/api/groq/chat', '/api/support/telegram'],
    rateLimit('external', 16, 60));
app.use(cookieParser());

// ========================================
// SECURITY
// ========================================

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error(
        "JWT_SECRET .env файлында дұрыс орнатылмаған"
    );
}

// ========================================
// ROUTES
// ========================================

app.use("/api/lab/clinics", clinicsPostgresRoutes);
app.use("/api/admin", adminRoutes);

app.use("/api/doctor", doctorAuthRoutes);
app.use("/api/doctor", doctorDataRoutes);

app.use("/api", patientAppointmentsRoutes);
app.use("/api/patient", patientAuthRoutes);

app.use("/api/gemini", geminiAIRoutes);
app.use("/api/groq", groqAIRoutes);

// ========================================
// STATIC FILES
// ========================================

for (const folder of ['css', 'js', 'specialties']) {
    app.use('/' + folder, express.static(join(root, folder), { dotfiles: 'deny' }));
}
for (const page of [
    'index', 'admin-panel', 'ai-assistant', 'appointment', 'appointments', 'booking',
    'clinic', 'doctor-profile', 'doctors', 'health', 'map', 'medicines', 'profile', 'support',
]) {
    app.get('/' + page + '.html', (_req, res) => res.sendFile(join(root, page + '.html')));
}
app.get('/ai-booking.js', (_req, res) => res.sendFile(join(root, 'ai-booking.js')));
app.get('/style.css', (_req, res) => res.sendFile(join(root, 'style.css')));
app.get('/medical-card', (_req, res) => res.redirect('/welcome/?medical=1'));
app.get(/^\/welcome$/, (_req, res) => res.redirect('/welcome/'));
app.get(/^\/doctor$/, (_req, res) => res.redirect('/doctor/'));
for (const [prefix, application] of [['/welcome', 'landing-app'], ['/doctor', 'react-app']]) {
    const dist = join(root, application, 'dist');
    app.use(prefix, express.static(dist, { dotfiles: 'deny' }));
    app.get(prefix + '/*route', (_req, res) => res.sendFile(join(dist, 'index.html')));
}
app.get('/api/map-config', (_req, res) => res.json({ key: process.env.MAPGL_KEY || '' }));

// ========================================
// TELEGRAM CONFIG
// ========================================

const telegramToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
const telegramChatId = process.env.TELEGRAM_CHAT_ID?.trim();

let lastUpdateId = 0;


let telegramPollingStarted = false;
let telegramPollingStopped = false;

if (telegramToken && telegramChatId) {
    console.log("✅ Telegram Support қосылды");
} else {
    console.log("⚠️ Telegram баптаулары толық емес");
}

// ========================================
// OPENAI CONFIG
// ========================================

let openai = null;

if (process.env.OPENAI_API_KEY) {
    openai = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY
    });

    console.log("✅ MEDCARE AI қосылды");
} else {
    console.log("⚠️ OPENAI_API_KEY табылмады");
    console.log("⚠️ MEDCARE AI әзірге өшірулі");
}

// ========================================
// HOME
// ========================================

app.get("/", async (req, res) => {
    res.sendFile(join(root, 'index.html'));
});

// ========================================
// OLD CLINICS API
// Бұрынғы функцияларды бұзбаймыз
// ========================================

app.get("/api/clinics", async (req, res) => {
    try {
        const clinics = await db.prepare(`
            SELECT
                id,
                name,
                address,
                type,
                phone
            FROM clinics
            ORDER BY name
        `).all();

        res.json(clinics);

    } catch (error) {
        console.error(
            "Клиникаларды жүктеу қатесі:",
            error
        );

        res.status(500).json({
            message: "Клиникаларды жүктеу мүмкін болмады"
        });
    }
});

// ========================================
// NEW PUBLIC CLINICS API
// Барлық мамандықтарға ортақ
// ========================================

app.get("/api/public/clinics", async (req, res) => {
    try {
        const specialty = String(
            req.query.specialty || ""
        ).trim().toLowerCase();

        const type = String(
            req.query.type || ""
        ).trim().toLowerCase();

        const clinics = await db.prepare(`
            SELECT
                c.id,
                c.name,
                c.address,
                c.type,
                c.phone,
                c.latitude,
                c.longitude,
                STRING_AGG(
                    cs.specialty, ', '
                ) AS specialties
            FROM clinics c
            LEFT JOIN clinic_specialties cs
                ON cs.clinic_id = c.id
            GROUP BY c.id
            ORDER BY c.id DESC
        `).all();

        const result = clinics
            .filter(clinic => {
                if (!specialty) return true;

                const specialties = (
                    clinic.specialties || ""
                )
                    .split(",")
                    .map(s => s.trim().toLowerCase());

                return specialties.includes(specialty);
            })
            .filter(clinic => {
                if (!type) return true;
                return clinic.type === type;
            })
            .map(clinic => ({
                ...clinic,
                specialties: clinic.specialties
                    ? clinic.specialties
                        .split(",")
                        .map(s => s.trim())
                    : []
            }));

        res.json({
            clinics: result
        });

    } catch (error) {
        console.error(
            "PUBLIC CLINICS ERROR:",
            error
        );

        res.status(500).json({
            error: "Емханаларды жүктеу мүмкін болмады"
        });
    }
});

// ========================================
// STATUS
// ========================================

app.get("/api/status", async (req, res) => {
    const [database, cache] = await Promise.allSettled([prisma.$queryRawUnsafe('SELECT 1'), redis.ping()]);
    const databaseReady = database.status === 'fulfilled';
    const redisReady = cache.status === 'fulfilled';
    res.status(databaseReady && redisReady ? 200 : 503).json({
        server: true,
        database: databaseReady,
        redis: redisReady,
        telegram: Boolean(
            telegramToken && telegramChatId
        ),
        telegramPolling: Boolean(
            telegramPollingStarted &&
            !telegramPollingStopped
        ),
        openai: Boolean(openai),
        twoWaySupport: true
    });
});

// ========================================
// TELEGRAM SUPPORT SEND
// ========================================

app.post("/api/support/telegram", async (req, res) => {
    try {
        const conversation = req.get('X-Support-Session');
        if (!validConversation(conversation)) return res.status(400).json({ error: 'Чат сессиясы жарамсыз' });
        const message = req.body?.message;

        if (
            typeof message !== "string" ||
            !message.trim() || message.length > 2000
        ) {
            return res.status(400).json({
                success: false,
                error: "Хабарлама бос болмауы керек"
            });
        }

        if (!telegramToken || !telegramChatId) {
            return res.status(503).json({
                success: false,
                error: "Telegram баптаулары толық емес"
            });
        }

        const time = new Date().toLocaleString(
            "kk-KZ",
            { timeZone: "Asia/Almaty" }
        );

        const telegramMessage =
            "🏥 MEDCARE SUPPORT\n\n" +
            "🔔 Жаңа хабарлама\n\n" +
            "💬 Хабарлама:\n" +
            message.trim() +
            "\n\n🕐 Уақыт: " +
            time +
            "\n\n↩️ Осы хабарламаға Reply жасап жауап беріңіз.";

        const response = await fetch(
            `https://api.telegram.org/bot${telegramToken}/sendMessage`,
            {
                method: "POST",
                signal: AbortSignal.timeout(15000),
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    chat_id: telegramChatId,
                    text: telegramMessage
                })
            }
        );

        const data = await response.json();

        if (!response.ok || !data.ok) {
            console.error(
                "❌ TELEGRAM SEND ERROR:",
                data
            );

            return res.status(502).json({
                success: false,
                error:
                    data.description ||
                    "Telegram-ға хабарлама жіберілмеді"
            });
        }

        await redis.set('medcare:support:message:' + data.result.message_id, conversation, { EX: 604800 });
        console.log(
            "📩 Message ID:",
            data.result.message_id
        );

        return res.json({
            success: true,
            message:
                "Хабарлама қолдау қызметіне жіберілді",
            telegramMessageId:
                data.result.message_id
        });

    } catch (error) {
        console.error(
            "❌ TELEGRAM SEND SERVER ERROR:",
            error.message
        );

        return res.status(500).json({
            success: false,
            error: "Telegram серверінде қате шықты"
        });
    }
});

// ========================================
// TELEGRAM REPLIES
// ========================================

async function checkTelegramReplies() {
    if (telegramPollingStarted) {
        console.log(
            "ℹ️ Telegram polling бұрын іске қосылған"
        );
        return;
    }

    if (!telegramToken || !telegramChatId) {
        console.log(
            "⚠️ Telegram polling іске қосылмады"
        );
        return;
    }

    telegramPollingStarted = true;
    telegramPollingStopped = false;

    console.log(
        "👂 Telegram жауаптарын күтіп тұр..."
    );

    while (!telegramPollingStopped) {
        try {
            const url =
                `https://api.telegram.org/bot${telegramToken}` +
                `/getUpdates?offset=${lastUpdateId + 1}&timeout=20`;

            const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
            const data = await response.json();

            if (!response.ok || !data.ok) {
                console.error(
                    "❌ Telegram getUpdates қатесі:",
                    data
                );

                if (data.error_code === 409) {
                    telegramPollingStopped = true;

                    console.error(
                        "🛑 Басқа Telegram polling процесі жұмыс істеп тұр"
                    );
                    break;
                }

                await sleep(5000);
                continue;
            }

            for (const update of data.result) {
                lastUpdateId = update.update_id;

                const telegramMessage = update.message;

                if (!telegramMessage) continue;

                if (
                    String(telegramMessage.chat?.id) !==
                    String(telegramChatId)
                ) {
                    continue;
                }

                const messageText =
                    telegramMessage.text?.trim();

                if (
                    !messageText ||
                    messageText.startsWith("/")
                ) {
                    continue;
                }

                const repliedMessage =
                    telegramMessage.reply_to_message;

                if (!repliedMessage) {
                    console.log(
                        "ℹ️ Telegram хабарламасы Reply емес:",
                        ""
                    );
                    continue;
                }

                if (!repliedMessage.from?.is_bot) {
                    console.log(
                        "ℹ️ Reply бот хабарламасына жасалмаған"
                    );
                    continue;
                }

                const conversation = await redis.get('medcare:support:message:' + repliedMessage.message_id);
                if (!conversation) continue;
                const key = 'medcare:support:replies:' + conversation;
                await redis.multi()
                    .rPush(key, JSON.stringify({ id: telegramMessage.message_id, text: messageText, time: Date.now() }))
                    .lTrim(key, -50, -1)
                    .expire(key, 604800)
                    .exec();
            }

        } catch (error) {
            if (telegramPollingStopped) break;

            console.error(
                "❌ Telegram polling қатесі:",
                error.message
            );

            await sleep(5000);
        }
    }

    console.log(
        "ℹ️ Telegram polling циклі аяқталды"
    );
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// ========================================
// GET SUPPORT REPLIES
// ========================================

const validConversation = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

app.get('/api/support/replies', async (req, res) => {
    const conversation = req.get('X-Support-Session');
    if (!validConversation(conversation)) return res.status(400).json({ error: 'Чат сессиясы жарамсыз' });
    const serverTime = Date.now();
    const after = Number(req.query.after || 0);
    const rows = await redis.lRange('medcare:support:replies:' + conversation, 0, -1);
    const replies = rows.map(row => JSON.parse(row))
        .filter(reply => reply.time > after && reply.time <= serverTime);
    res.json({ success: true, replies, serverTime });
});

// ========================================
// AI CHAT
// ========================================

app.post("/api/chat", async (req, res) => {
    try {
        const conversation = req.get('X-Support-Session');
        if (!validConversation(conversation)) return res.status(400).json({ error: 'Чат сессиясы жарамсыз' });
        const message = req.body?.message;

        if (
            typeof message !== "string" ||
            !message.trim()
        ) {
            return res.status(400).json({
                success: false,
                error: "Хабарлама бос болмауы керек"
            });
        }

        if (!openai) {
            return res.status(503).json({
                success: false,
                error: "MEDCARE AI әзірге қосылмаған"
            });
        }

        const response = await openai.responses.create({
            model: "gpt-5.6",
            instructions:
                "Сен MEDCARE медициналық платформасының көмекшісісің. " +
                "Пайдаланушы қай тілде жазса, сол тілде жауап бер. " +
                "Қысқа әрі түсінікті жауап бер. Диагноз қойма.",
            input: message.trim()
        });

        return res.json({
            success: true,
            reply: response.output_text
        });

    } catch (error) {
        console.error(
            "❌ AI ERROR:",
            error.message
        );

        return res.status(500).json({
            success: false,
            error: "AI жауап беру кезінде қате шықты"
        });
    }
});

await prisma.$connect();
await redis.connect();

const nest = await NestFactory.create(AppModule, new ExpressAdapter(app), { bodyParser: false });
const config = new DocumentBuilder().setTitle('MedCare API').setVersion('2.0').addBearerAuth().build();
const document = SwaggerModule.createDocument(nest, config);
document.paths['/api/appointments'] = {
    get: { summary: 'Пациенттің қабылдаулары', security: [{ bearer: [] }], responses: { 200: { description: 'Қабылдаулар' } } },
    post: {
        summary: 'Қабылдауға жазылу', security: [{ bearer: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: {
            type: 'object', required: ['doctorId', 'appointmentDate', 'appointmentTime'],
            properties: {
                doctorId: { type: 'integer' },
                appointmentDate: { type: 'string', format: 'date' },
                appointmentTime: { type: 'string', example: '10:00' },
            },
        } } } },
        responses: { 201: { description: 'Брондалды' }, 409: { description: 'Уақыт бос емес' } },
    },
};
SwaggerModule.setup('docs', nest, document);
app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = [400, 413].includes(error.status) ? error.status : 500;
    res.status(status).json({ error: status === 500 ? 'Сервер қатесі' : 'Сұрау жарамсыз' });
});
await nest.listen(Number(PORT), '0.0.0.0');
console.log(`MedCare: http://localhost:${PORT}`);
checkTelegramReplies();

let shuttingDown = false;
async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    telegramPollingStopped = true;
    await nest.close();
    await Promise.all([redis.quit(), prisma.$disconnect()]);
    process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
