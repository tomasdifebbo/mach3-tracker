const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { DOMAIN, EXTRA_CORS_ORIGINS } = require('./config/constants');
const { securityHeaders, isOriginAllowed } = require('./middleware/security');

const routersRoutes = require('./routes/routersRoutes');
const authRoutes = require('./routes/authRoutes');
const jobsRoutes = require('./routes/jobsRoutes');
const paymentsRoutes = require('./routes/paymentsRoutes');
const kanbanRoutes = require('./routes/kanbanRoutes');
const operationsRoutes = require('./routes/operationsRoutes');
const pipelineRoutes = require('./routes/pipelineRoutes');

function createApp() {
    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', 1);

    app.use(securityHeaders);

    // Strict allowlist CORS (production domain + explicitly configured origins + local dev)
    const allowedOrigins = Array.from(new Set([
        DOMAIN,
        'https://mach3-tracker.onrender.com',
        'https://mach3tracker.up.railway.app',
        'http://localhost:3000',
        'http://localhost:5173',
        'http://localhost:4173',
        ...EXTRA_CORS_ORIGINS
    ].filter(Boolean)));

    app.use(cors({
        origin: function (origin, callback) {
            if (isOriginAllowed(origin, allowedOrigins)) {
                return callback(null, true);
            }
            return callback(null, false);
        },
        credentials: true
    }));

    app.use(express.json({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true }));

    // Lightweight gzip compression for large JSON payloads (e.g. /api/jobs, /api/arquivos-producao)
    app.use((req, res, next) => {
        const acceptEnc = String(req.headers['accept-encoding'] || '').toLowerCase();
        if (!acceptEnc.includes('gzip')) return next();

        const originalJson = res.json.bind(res);
        res.json = (body) => {
            if (res.headersSent) return res;
            let jsonStr;
            try {
                jsonStr = JSON.stringify(body);
            } catch {
                return originalJson(body);
            }
            if (!jsonStr || jsonStr.length < 4096) {
                return originalJson(body);
            }
            zlib.gzip(Buffer.from(jsonStr, 'utf8'), (err, gz) => {
                if (err || res.headersSent) return originalJson(body);
                res.setHeader('Content-Encoding', 'gzip');
                res.setHeader('Vary', 'Accept-Encoding');
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.send(gz);
            });
            return res;
        };
        next();
    });

    // Fast healthcheck endpoint
    app.get('/health', (req, res) => res.status(200).send('OK'));

    // Download oficial do instalador Windows (.exe) do App Desktop SaaS
    app.get('/api/desktop/download', (req, res) => {
        const externalUrl = (process.env.DESKTOP_INSTALLER_URL || '').trim();
        if (externalUrl && /^https?:\/\//i.test(externalUrl)) {
            return res.redirect(302, externalUrl);
        }
        const distDir = path.join(__dirname, '..', 'desktop', 'dist');
        if (fs.existsSync(distDir)) {
            const installer = fs.readdirSync(distDir)
                .filter((f) => f.toLowerCase().endsWith('.exe') && f.toLowerCase().includes('setup'))
                .sort()
                .pop();
            if (installer) {
                return res.download(path.join(distDir, installer), installer);
            }
        }
        return res.status(404).json({
            error: 'Instalador Windows ainda não publicado neste servidor. Configure DESKTOP_INSTALLER_URL no Railway.'
        });
    });

    const publicDir = fs.existsSync(path.join(__dirname, 'public', 'index.html'))
        ? path.join(__dirname, 'public')
        : (fs.existsSync(path.join(__dirname, '../dashboard-v2/dist', 'index.html'))
            ? path.join(__dirname, '../dashboard-v2/dist')
            : path.join(__dirname, 'public'));

    // Specific Service Worker route to ensure proper MIME type, scope and caching
    app.get('/sw.js', (req, res) => {
        res.setHeader('Content-Type', 'application/javascript');
        res.setHeader('Service-Worker-Allowed', '/');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        const swPath = path.join(publicDir, 'sw.js');
        if (fs.existsSync(swPath)) {
            res.sendFile(swPath);
        } else {
            res.status(404).send('Service Worker not found');
        }
    });

    app.use(express.static(publicDir, {
        etag: false,
        maxAge: 0,
        setHeaders: (res) => {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
        }
    }));

    // Modular API Routers
    app.use(routersRoutes);
    app.use(authRoutes);
    app.use(jobsRoutes);
    app.use(paymentsRoutes);
    app.use(kanbanRoutes);
    app.use(operationsRoutes);
    app.use(pipelineRoutes);

    // Catch-all: Route all other non-API requests to the React SPA
    app.get('*', (req, res) => {
        const indexPath = fs.existsSync(path.join(__dirname, 'public', 'index.html'))
            ? path.join(__dirname, 'public', 'index.html')
            : path.join(__dirname, '../dashboard-v2/dist', 'index.html');
        res.sendFile(indexPath);
    });

    return app;
}

module.exports = { createApp };
