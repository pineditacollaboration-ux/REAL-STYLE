const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const TranscriptSchema = new mongoose.Schema({ _id: String }, { strict: false });
const Transcript = mongoose.models.Transcript || mongoose.model('Transcript', TranscriptSchema);
const PlayerSchema = new mongoose.Schema({ _id: String }, { strict: false });
const Player = mongoose.models.Player || mongoose.model('Player', PlayerSchema);
const MatchHistorySchema = new mongoose.Schema({}, { strict: false });
const MatchHistory = mongoose.models.MatchHistory || mongoose.model('MatchHistory', MatchHistorySchema);

let cached = global._mongooseConn;
async function connectDB() {
  if (cached) return cached;
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI no configurada');
  cached = await mongoose.connect(process.env.MONGODB_URI);
  global._mongooseConn = cached;
  return cached;
}

function escapeHtml(unsafe) {
    if (!unsafe) return '';
    return unsafe
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatDiscordContent(rawText, rolesMap = {}, usersMap = {}) {
    if (!rawText) return '';
    let text = escapeHtml(rawText);

    // Emojis animados y estáticos de Discord: <a:nombre:id> o <:nombre:id>
    text = text.replace(/&lt;(a?):([a-zA-Z0-9_~]+):(\d+)&gt;/g, (match, anim, name, id) => {
        const ext = anim ? 'gif' : 'png';
        return `<img class="d-emoji" src="https://cdn.discordapp.com/emojis/${id}.${ext}" alt=":${name}:" title=":${name}:" loading="lazy">`;
    });

    // Menciones de Roles: <@&id>
    text = text.replace(/&lt;@&amp;(\d+)&gt;/g, (match, roleId) => {
        const role = rolesMap[roleId];
        const roleName = role ? escapeHtml(role.name) : 'rol-desconocido';
        const roleColor = (role && role.color && role.color !== '#000000') ? role.color : '#5865F2';
        return `<span class="mention role-mention" style="--role-color: ${roleColor};">@${roleName}</span>`;
    });

    // Menciones de Canales: <#id>
    text = text.replace(/&lt;#(\d+)&gt;/g, (match, channelId) => {
        return `<span class="mention channel-mention">#canal</span>`;
    });

    // Menciones de Usuarios: <@id> o <@!id> (Estilo chip idéntico a Discord con avatar miniatura)
    text = text.replace(/&lt;@!?(\d+)&gt;/g, (match, userId) => {
        const user = usersMap[userId];
        const userName = user ? escapeHtml(user.name) : userId;
        const userAvatar = user?.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png';
        const userColor = user?.color || '#5ad4fc';
        return `<span class="mention user-mention" style="--user-color: ${userColor};"><img class="mention-avatar" src="${escapeHtml(userAvatar)}" alt="" onerror="this.style.display='none';">@${userName}</span>`;
    });

    // Negrita **texto**
    text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // Cursiva *texto*
    text = text.replace(/\*(.+?)\*/g, '<em>$1</em>');
    // Código en bloque ```codigo```
    text = text.replace(/```(?:[a-z]*\n)?([\s\S]*?)```/g, '<pre class="code-block"><code>$1</code></pre>');
    // Código en línea `codigo`
    text = text.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');
    // Salto de línea
    text = text.replace(/\n/g, '<br>');

    return text;
}

function renderEmbed(embed, rolesMap, usersMap, defaultBanner = '') {
    if (!embed) return '';
    
    // Color de la barra izquierda (default #5865F2)
    let colorHex = '#5865F2';
    if (embed.color) {
        colorHex = '#' + embed.color.toString(16).padStart(6, '0');
    }

    let fieldsHtml = '';
    if (embed.fields && embed.fields.length > 0) {
        fieldsHtml = '<div class="embed-fields">';
        embed.fields.forEach(field => {
            const inlineClass = field.inline ? 'inline' : 'full';
            fieldsHtml += `
                <div class="embed-field ${inlineClass}">
                    <div class="field-name">${formatDiscordContent(field.name, rolesMap, usersMap)}</div>
                    <div class="field-value">${formatDiscordContent(field.value, rolesMap, usersMap)}</div>
                </div>
            `;
        });
        fieldsHtml += '</div>';
    }

    let imageHtml = '';
    const imgUrl = (embed.image && embed.image.url) ? embed.image.url : null;
    if (imgUrl) {
        // Fallback dinámico si la URL de Discord CDN expiró
        const fallbackAttr = defaultBanner ? `onerror="if(this.src!=='${escapeHtml(defaultBanner)}'){this.src='${escapeHtml(defaultBanner)}';}else{this.parentElement.style.display='none';}"` : `onerror="this.parentElement.style.display='none';"`;
        imageHtml = `<div class="embed-image"><img src="${escapeHtml(imgUrl)}" alt="Banner" loading="lazy" ${fallbackAttr}></div>`;
    }

    let thumbnailHtml = '';
    if (embed.thumbnail && embed.thumbnail.url) {
        thumbnailHtml = `<img class="embed-thumbnail" src="${escapeHtml(embed.thumbnail.url)}" alt="Thumbnail" loading="lazy" onerror="this.style.display='none';">`;
    }

    let authorHtml = '';
    if (embed.author && embed.author.name) {
        const icon = embed.author.icon_url ? `<img class="embed-author-icon" src="${escapeHtml(embed.author.icon_url)}" onerror="this.style.display='none';">` : '';
        authorHtml = `<div class="embed-author">${icon}<span>${escapeHtml(embed.author.name)}</span></div>`;
    }

    let footerHtml = '';
    if (embed.footer && embed.footer.text) {
        const icon = embed.footer.icon_url ? `<img class="embed-footer-icon" src="${escapeHtml(embed.footer.icon_url)}" onerror="this.style.display='none';">` : '';
        footerHtml = `<div class="embed-footer">${icon}<span>${escapeHtml(embed.footer.text)}</span></div>`;
    }

    return `
    <div class="discord-embed" style="--embed-color: ${colorHex};">
        <div class="embed-content-wrapper">
            <div class="embed-main">
                ${authorHtml}
                ${embed.title ? `<div class="embed-title">${formatDiscordContent(embed.title, rolesMap, usersMap)}</div>` : ''}
                ${embed.description ? `<div class="embed-description">${formatDiscordContent(embed.description, rolesMap, usersMap)}</div>` : ''}
                ${fieldsHtml}
            </div>
            ${thumbnailHtml}
        </div>
        ${imageHtml}
        ${footerHtml}
    </div>
    `;
}

module.exports = async (req, res) => {
  try {
    await connectDB();
  } catch (e) {
    res.statusCode = 500;
    return res.end('Error de conexión a MongoDB: ' + e.message);
  }
        const matchId = (req.query && req.query.id) || (req.url && req.url.startsWith('/partida/') ? req.url.split('/partida/')[1].split('?')[0] : '');
        if (matchId) {
            if (!matchId) return res.writeHead(400).end('Bad Request');
            
            const cleanId = matchId.replace(/[^a-zA-Z0-9-:_]/g, '');
            let matchData = null;

            // 1. Intentar cargar desde la base de datos en la nube (MongoDB Atlas)
            try {
                
                if (Transcript) {
                    // Primero buscar por ID exacto de transcripción
                    let doc = await Transcript.findOne({
                        $or: [
                            { _id: cleanId },
                            { _id: cleanId.replace(/:/g, '_') },
                            { _id: cleanId.replace(/_/g, ':') }
                        ]
                    }).lean();

                    // Si no se encontró por ID exacto, buscar por número de partida ordenando por la más reciente
                    if (!doc) {
                        const matchNum = Number(cleanId.split(/[:_]/).pop());
                        if (!isNaN(matchNum)) {
                            doc = await Transcript.findOne({ matchNumber: matchNum }).sort({ timestamp: -1, _id: -1 }).lean();
                        }
                    }

                    if (doc) {
                        matchData = doc;
                    }
                }
            } catch (dbErr) {
                console.warn('[Transcript Server] Error buscando en MongoDB:', dbErr.message);
            }

            // 2. Fallback de respaldo en disco local si no estuviese en MongoDB
            if (!matchData) {
                const transcriptsDir = path.join(__dirname, '../../logs/transcripts');
                const possibleFiles = [
                    path.join(transcriptsDir, `${cleanId}.json`),
                    path.join(transcriptsDir, `${cleanId.replace(/:/g, '_')}.json`),
                    path.join(transcriptsDir, `${cleanId.split(/[:_]/).pop()}.json`)
                ];
                const filePath = possibleFiles.find(p => fs.existsSync(p));
                if (filePath) {
                    try {
                        matchData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
                    } catch (_) {}
                }
            }

            if (!matchData) {
                res.writeHead(404, {'Content-Type': 'text/html; charset=utf-8'});
                return res.end(`
                    <!DOCTYPE html>
                    <html lang="es">
                    <head>
                        <meta charset="UTF-8">
                        <title>Partida no encontrada</title>
                        <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
                        <style>
                            body { background: #0f1015; color: #fff; font-family: 'Plus Jakarta Sans', sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; text-align: center; }
                            .card { background: #181920; border: 1px solid rgba(255,255,255,0.08); padding: 50px 40px; border-radius: 20px; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
                            h1 { color: #f23f43; margin-bottom: 10px; font-size: 28px; }
                            p { color: #8e9297; font-size: 15px; }
                            /* SCOREBOARD BANNER ESPORTS */
                            .match-scoreboard {
                                max-width: 1320px;
                                margin: 20px auto 0;
                                padding: 0 16px;
                            }
                            .scoreboard-card {
                                background: linear-gradient(135deg, rgba(17, 20, 29, 0.95) 0%, rgba(12, 14, 21, 0.98) 100%);
                                border: 1px solid rgba(255, 255, 255, 0.08);
                                border-radius: 14px;
                                padding: 16px 24px;
                                display: grid;
                                grid-template-columns: 1fr auto 1fr;
                                align-items: center;
                                gap: 16px;
                                box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
                            }
                            .sb-team {
                                display: flex;
                                align-items: center;
                                gap: 12px;
                            }
                            .sb-team.right {
                                justify-content: flex-end;
                                text-align: right;
                            }
                            .sb-team-badge {
                                font-family: 'Chakra Petch', sans-serif;
                                font-size: 15px;
                                font-weight: 700;
                                letter-spacing: 0.05em;
                                text-transform: uppercase;
                                padding: 6px 14px;
                                border-radius: 8px;
                            }
                            .sb-team1 {
                                background: rgba(0, 176, 244, 0.12);
                                color: #38bdf8;
                                border: 1px solid rgba(0, 176, 244, 0.35);
                            }
                            .sb-team2 {
                                background: rgba(239, 68, 68, 0.12);
                                color: #f87171;
                                border: 1px solid rgba(239, 68, 68, 0.35);
                            }
                            .sb-count {
                                font-size: 12px;
                                color: var(--text-muted);
                                font-weight: 600;
                            }
                            .sb-vs {
                                font-family: 'Chakra Petch', sans-serif;
                                font-size: 13px;
                                font-weight: 700;
                                color: #fff;
                                background: rgba(255, 255, 255, 0.06);
                                border: 1px solid rgba(255, 255, 255, 0.12);
                                padding: 6px 14px;
                                border-radius: 9999px;
                                letter-spacing: 0.08em;
                            }
                            .sb-winner-tag {
                                display: inline-flex;
                                align-items: center;
                                gap: 5px;
                                font-size: 11px;
                                font-weight: 700;
                                text-transform: uppercase;
                                letter-spacing: 0.04em;
                                padding: 4px 10px;
                                border-radius: 9999px;
                                background: rgba(16, 185, 129, 0.16);
                                color: #6ee7b7;
                                border: 1px solid rgba(16, 185, 129, 0.45);
                                box-shadow: 0 0 12px rgba(16, 185, 129, 0.2);
                            }
                            @media (max-width: 640px) {
                                .scoreboard-card {
                                    grid-template-columns: 1fr;
                                    text-align: center;
                                    gap: 10px;
                                }
                                .sb-team, .sb-team.right {
                                    justify-content: center;
                                    text-align: center;
                                }
                            }
                            /* ANIMACIONES PREMIUM */
                            @keyframes fadeSlideUp {
                                from { opacity: 0; transform: translateY(12px); }
                                to { opacity: 1; transform: translateY(0); }
                            }
                            @keyframes winnerGlow {
                                0%, 100% { box-shadow: 0 0 12px rgba(16, 185, 129, 0.22); }
                                50% { box-shadow: 0 0 22px rgba(16, 185, 129, 0.45); }
                            }
                            .roster-sidebar, .chat-wrapper {
                                animation: fadeSlideUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) both;
                            }
                            .chat-wrapper {
                                animation-delay: 0.08s;
                            }
                            .pill-winner, .sb-winner-tag {
                                animation: winnerGlow 2.8s ease-in-out infinite;
                            }
                            .pill-badge {
                                transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
                            }
                            .pill-badge:hover {
                                transform: translateY(-1px);
                            }
                            .discord-embed {
                                transition: border-color 0.2s ease, box-shadow 0.2s ease;
                            }
                            .discord-embed:hover {
                                border-top-color: rgba(255, 255, 255, 0.12);
                                border-right-color: rgba(255, 255, 255, 0.12);
                                border-bottom-color: rgba(255, 255, 255, 0.12);
                                box-shadow: 0 10px 28px rgba(0, 0, 0, 0.48);
                            }
                            .attachment-image-wrap img {
                                cursor: zoom-in;
                                transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s ease;
                            }
                            .attachment-image-wrap img:hover {
                                transform: scale(1.015);
                                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
                            }
                            @keyframes logoPulse {
                                0%, 100% { box-shadow: 0 0 18px rgba(0, 176, 244, 0.4); }
                                50% { box-shadow: 0 0 28px rgba(0, 176, 244, 0.75); }
                            }
                            @keyframes msgFadeIn {
                                from { opacity: 0; transform: translateY(6px); }
                                to { opacity: 1; transform: translateY(0); }
                            }
                            @keyframes zoomIn {
                                from { opacity: 0; transform: scale(0.94); }
                                to { opacity: 1; transform: scale(1); }
                            }
                            .hero-logo {
                                animation: logoPulse 3.2s ease-in-out infinite;
                            }
                            .message-group {
                                animation: msgFadeIn 0.28s ease-out both;
                                transition: background 0.15s ease, box-shadow 0.15s ease;
                            }
                            .message-group:hover {
                                box-shadow: inset 3px 0 0 rgba(0, 176, 244, 0.65);
                            }
                            .lightbox-modal.active .lightbox-img {
                                animation: zoomIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) both;
                            }
                            .roster-sidebar, .chat-wrapper {
                                backdrop-filter: blur(12px);
                            }
                            .roster-sidebar:hover, .chat-wrapper:hover {
                                border-color: rgba(0, 176, 244, 0.32);
                                transition: border-color 0.3s ease;
                            }
                            #scroll-progress {
                                position: fixed;
                                top: 0;
                                left: 0;
                                height: 3px;
                                width: 0%;
                                background: linear-gradient(90deg, #00b0f4, #38bdf8, #6ee7b7);
                                box-shadow: 0 0 10px rgba(0, 176, 244, 0.8);
                                z-index: 9999;
                                transition: width 0.1s ease-out;
                            }
                            .msg-avatar {
                                border: 1.5px solid rgba(0, 176, 244, 0.35);
                                transition: transform 0.2s ease, border-color 0.2s ease;
                            }
                            .msg-avatar:hover {
                                transform: scale(1.06);
                                border-color: rgba(0, 176, 244, 0.75);
                            }
                            .bot-tag {
                                box-shadow: 0 0 10px rgba(0, 176, 244, 0.35);
                            }
                            .user-mention, .role-mention {
                                transition: filter 0.15s ease, transform 0.15s ease;
                            }
                            .user-mention:hover, .role-mention:hover {
                                filter: brightness(1.18);
                            }
                            .embed-image img {
                                transition: transform 0.25s ease, box-shadow 0.25s ease;
                            }
                            .embed-image img:hover {
                                transform: scale(1.01);
                                box-shadow: 0 8px 24px rgba(0, 176, 244, 0.18);
                            }
                            .scroll-btn:focus-visible {
                                outline: 2px solid #00b0f4;
                                outline-offset: 2px;
                            }
                            .pill-mode:hover {
                                box-shadow: 0 0 16px rgba(0, 176, 244, 0.35);
                                border-color: rgba(0, 176, 244, 0.65);
                            }
                            .roster-team + .roster-team {
                                padding-top: 14px;
                                border-top: 1px solid rgba(0, 176, 244, 0.14);
                            }
                            .chat-channel-name {
                                font-family: 'Chakra Petch', 'Plus Jakarta Sans', sans-serif;
                                letter-spacing: 0.03em;
                            }
                            .embed-title {
                                font-family: 'Chakra Petch', 'Plus Jakarta Sans', sans-serif;
                                letter-spacing: 0.02em;
                            }
                            .roster-player-item:active {
                                transform: scale(0.98);
                            }
                            .filter-chip:active {
                                transform: scale(0.97);
                            }
                            ::selection {
                                background: rgba(0, 176, 244, 0.35);
                                color: #fff;
                            }
                            .hero-logo {
                                transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
                            }
                            .hero-logo:hover {
                                transform: scale(1.06) rotate(-2deg);
                            }
                            .lightbox-close {
                                transition: transform 0.25s ease, background 0.2s ease;
                            }
                            .lightbox-close:hover {
                                transform: rotate(90deg) scale(1.08);
                                background: rgba(0, 176, 244, 0.25);
                            }
                            .inline-code, .code-block {
                                background: #061121;
                                border: 1px solid rgba(0, 176, 244, 0.22);
                            }
                            /* HUD GRID & PREMIUM SHIMMER PACK */
                            body::before {
                                content: '';
                                position: fixed;
                                inset: 0;
                                background-image:
                                    linear-gradient(rgba(0, 176, 244, 0.035) 1px, transparent 1px),
                                    linear-gradient(90deg, rgba(0, 176, 244, 0.035) 1px, transparent 1px);
                                background-size: 42px 42px;
                                pointer-events: none;
                                z-index: -1;
                            }
                            @keyframes shimmerSweep {
                                0% { transform: translateX(-100%); }
                                100% { transform: translateX(200%); }
                            }
                            .pill-winner {
                                position: relative;
                                overflow: hidden;
                            }
                            .pill-winner::after {
                                content: '';
                                position: absolute;
                                top: 0;
                                left: 0;
                                width: 50%;
                                height: 100%;
                                background: linear-gradient(90deg, transparent, rgba(110, 231, 183, 0.22), transparent);
                                animation: shimmerSweep 3.4s ease-in-out infinite;
                                pointer-events: none;
                            }
                            .roster-player-item:focus-visible,
                            .filter-chip:focus-visible,
                            .pill-badge:focus-visible {
                                outline: 2px solid #00b0f4;
                                outline-offset: 2px;
                            }
                            .embed-field {
                                background: rgba(0, 176, 244, 0.035);
                                border: 1px solid rgba(0, 176, 244, 0.1);
                                border-radius: 6px;
                                padding: 8px 10px;
                                transition: border-color 0.2s ease, background 0.2s ease;
                            }
                            .embed-field:hover {
                                background: rgba(0, 176, 244, 0.065);
                                border-color: rgba(0, 176, 244, 0.25);
                            }
                            .badge-mvp {
                                box-shadow: 0 0 10px rgba(245, 158, 11, 0.35);
                            }
                            .badge-creator {
                                box-shadow: 0 0 10px rgba(59, 130, 246, 0.35);
                            }
                            .replied-message {
                                transition: color 0.15s ease, opacity 0.15s ease;
                                opacity: 0.88;
                            }
                            .replied-message:hover {
                                opacity: 1;
                            }
                            .hero-title h1 {
                                filter: drop-shadow(0 0 12px rgba(0, 176, 244, 0.28));
                            }
                            video {
                                border-radius: 8px;
                                border: 1px solid rgba(0, 176, 244, 0.25);
                                box-shadow: 0 8px 24px rgba(0, 10, 25, 0.5);
                            }
                            /* AURORA & DETAIL POLISH PACK */
                            @keyframes auroraFloat {
                                0%, 100% { opacity: 0.55; transform: translateY(0px); }
                                50% { opacity: 0.9; transform: translateY(4px); }
                            }
                            .hero-header::before {
                                content: '';
                                position: absolute;
                                inset: 0;
                                background: radial-gradient(ellipse 60% 100% at 50% 0%, rgba(0, 176, 244, 0.14), transparent);
                                pointer-events: none;
                                animation: auroraFloat 6s ease-in-out infinite;
                            }
                            .d-emoji {
                                transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
                            }
                            .d-emoji:hover {
                                transform: scale(1.22);
                            }
                            .embed-footer {
                                padding-top: 10px;
                                border-top: 1px solid rgba(0, 176, 244, 0.12);
                            }
                            .embed-author {
                                padding-bottom: 6px;
                                border-bottom: 1px solid rgba(0, 176, 244, 0.1);
                            }
                            .status-badge.badge-edited {
                                background: rgba(0, 176, 244, 0.08);
                                border: 1px solid rgba(0, 176, 244, 0.22);
                                color: #7dd3fc;
                                padding: 1px 6px;
                                border-radius: 9999px;
                            }
                            .status-badge.badge-deleted {
                                box-shadow: 0 0 10px rgba(239, 68, 68, 0.2);
                            }
                            .msg-author-name {
                                transition: filter 0.15s ease;
                            }
                            .msg-author-name:hover {
                                filter: brightness(1.2);
                            }
                            /* ESPORTS HUD CORNERS & INTERACTION PACK */
                            .roster-sidebar, .chat-wrapper {
                                position: relative;
                                box-shadow:
                                    0 16px 40px rgba(0, 8, 22, 0.65),
                                    inset 0 1px 0 rgba(0, 176, 244, 0.18);
                            }
                            .roster-player-item {
                                position: relative;
                                overflow: hidden;
                            }
                            .roster-player-item::before {
                                content: '';
                                position: absolute;
                                left: 0;
                                top: 20%;
                                bottom: 20%;
                                width: 3px;
                                border-radius: 0 4px 4px 0;
                                background: #00b0f4;
                                opacity: 0;
                                transition: opacity 0.2s ease, top 0.2s ease, bottom 0.2s ease;
                            }
                            .roster-player-item:hover::before,
                            .roster-player-item.active::before {
                                opacity: 1;
                                top: 10%;
                                bottom: 10%;
                            }
                            .roster-player-item.active {
                                box-shadow: 0 0 18px rgba(0, 176, 244, 0.22);
                            }
                            .channel-mention {
                                background: rgba(0, 176, 244, 0.14);
                                color: #38bdf8;
                                border: 1px solid rgba(0, 176, 244, 0.3);
                                padding: 1px 6px;
                                border-radius: 5px;
                                font-weight: 600;
                            }
                            .scroll-nav {
                                animation: fadeSlideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) 0.2s both;
                            }
                            .empty-state {
                                padding: 48px 20px;
                                text-align: center;
                                color: var(--text-muted);
                                font-size: 14px;
                                border: 1px dashed rgba(0, 176, 244, 0.22);
                                border-radius: 12px;
                                margin: 20px;
                                background: rgba(0, 176, 244, 0.03);
                            }
                            .hero-title .sub {
                                display: inline-flex;
                                align-items: center;
                                gap: 6px;
                            }
                            .hero-title .sub::before {
                                content: '';
                                width: 6px;
                                height: 6px;
                                border-radius: 50%;
                                background: #00b0f4;
                                box-shadow: 0 0 8px rgba(0, 176, 244, 0.85);
                                display: inline-block;
                            }
                            /* PRO ESPORTS VISUAL & ANIMATION PACK */
                            @keyframes cyanBorderPulse {
                                0%, 100% { border-color: rgba(0, 176, 244, 0.22); }
                                50% { border-color: rgba(0, 176, 244, 0.45); }
                            }
                            @keyframes floatSlow {
                                0%, 100% { transform: translateY(0px); }
                                50% { transform: translateY(-4px); }
                            }
                            .hero-logo {
                                position: relative;
                            }
                            .hero-logo::after {
                                content: '';
                                position: absolute;
                                inset: -2px;
                                border-radius: 14px;
                                border: 1px solid rgba(0, 176, 244, 0.45);
                                pointer-events: none;
                                animation: cyanBorderPulse 3s ease-in-out infinite;
                            }
                            .msg-timestamp {
                                font-size: 11px;
                                color: rgba(147, 197, 253, 0.65);
                                transition: color 0.15s ease;
                            }
                            .message-group:hover .msg-timestamp {
                                color: rgba(147, 197, 253, 0.95);
                            }
                            .msg-compact-time {
                                font-family: 'JetBrains Mono', monospace;
                                font-size: 10.5px;
                                color: rgba(147, 197, 253, 0.45);
                            }
                            .message-row:hover .msg-compact-time {
                                color: #38bdf8;
                            }
                            .team1-tag {
                                box-shadow: inset 0 0 18px rgba(0, 176, 244, 0.08);
                            }
                            .team2-tag {
                                box-shadow: inset 0 0 18px rgba(239, 68, 68, 0.08);
                            }
                            .roster-team-title {
                                transition: transform 0.2s ease, box-shadow 0.2s ease;
                            }
                            .roster-team:hover .roster-team-title {
                                transform: translateX(2px);
                            }
                            .search-box-wrap input::placeholder {
                                color: rgba(147, 197, 253, 0.55);
                            }
                            .filter-chip svg {
                                transition: transform 0.2s ease;
                            }
                            .filter-chip:hover svg {
                                transform: scale(1.15);
                            }
                            .scroll-btn svg {
                                transition: transform 0.2s ease;
                            }
                            .scroll-btn:hover svg {
                                transform: scale(1.15);
                            }
                            .discord-embed {
                                position: relative;
                                overflow: hidden;
                            }
                            .discord-embed::before {
                                content: '';
                                position: absolute;
                                top: 0;
                                left: 0;
                                right: 0;
                                height: 1px;
                                background: linear-gradient(90deg, var(--embed-color, #00b0f4), transparent 70%);
                                opacity: 0.6;
                                pointer-events: none;
                            }
                            .embed-description {
                                color: #e2e8f0;
                                line-height: 1.55;
                            }
                            .embed-footer {
                                color: rgba(147, 197, 253, 0.75);
                            }
                            .mention-avatar {
                                border: 1px solid rgba(0, 176, 244, 0.4);
                            }
                            .roster-name {
                                letter-spacing: 0.01em;
                            }
                            .pill-msgs {
                                background: rgba(0, 176, 244, 0.08);
                                color: #bae6fd;
                                border: 1px solid rgba(0, 176, 244, 0.22);
                            }
                            @media (max-width: 900px) {
                                .layout-container {
                                    flex-direction: column;
                                }
                                .roster-sidebar {
                                    width: 100%;
                                    position: static;
                                    max-height: none;
                                }
                            }
                            @media (prefers-reduced-motion: reduce) {
                                *, *::before, *::after {
                                    animation-duration: 0.01ms !important;
                                    transition-duration: 0.01ms !important;
                                }
                            }
                        </style>
                    </head>
                    <body>
                        <div id="scroll-progress"></div>
                        <div class="card">
                            <h1>404 • Partida No Encontrada</h1>
                            <p>El registro de esta partida no existe en el sistema.</p>
                        </div>
                    </body>
                    </html>
                `);
            }
            
            try {
                const rolesMap = matchData.roles || {};
                const usersMap = {};

                // 1. Mapear usuarios presentes en los mensajes y del mapa guardado
                if (matchData.users && typeof matchData.users === 'object') {
                    Object.assign(usersMap, matchData.users);
                }

                (matchData.messages || []).forEach(m => {
                    if (m.author && m.author.id) {
                        usersMap[m.author.id] = {
                            ...(usersMap[m.author.id] || {}),
                            ...m.author
                        };
                    }
                });

                let matchHistDoc = null;

                // 2. Resolver usuarios ausentes o no mapeados desde MongoDB (Player & MatchHistory) y Discord API
                try {
                    // Models Player & MatchHistory definidos arriba
                    const matchNum = matchData.matchNumber || Number(cleanId.split(/[:_]/).pop());
                    
                    // Extraer todos los IDs de menciones en el contenido de mensajes y embeds
                    const allText = JSON.stringify(matchData.messages || []);
                    const mentionMatches = allText.match(/<@!?(\d+)>/g) || [];
                    const idsToQuery = new Set();
                    
                    mentionMatches.forEach(m => {
                        const id = m.replace(/[^0-9]/g, '');
                        if (id) idsToQuery.add(id);
                    });

                    // Si hay MatchHistory, traer creador, mvp y miembros de equipos
                    if (MatchHistory && !isNaN(matchNum)) {
                        matchHistDoc = await MatchHistory.findOne({ matchNumber: matchNum }).sort({ date: -1, _id: -1 }).lean();
                        if (matchHistDoc) {
                            (matchHistDoc.team1 || []).forEach(id => { if (id) idsToQuery.add(id); });
                            (matchHistDoc.team2 || []).forEach(id => { if (id) idsToQuery.add(id); });
                            if (matchHistDoc.creator) idsToQuery.add(matchHistDoc.creator);
                            if (matchHistDoc.mvp) idsToQuery.add(matchHistDoc.mvp);
                        }
                    }

                    // Resolver desde base de datos de Player
                    if (Player && idsToQuery.size > 0) {
                        const playerDocs = await Player.find({ _id: { $in: Array.from(idsToQuery) } }).lean();
                        playerDocs.forEach(p => {
                            const existing = usersMap[p._id] || {};
                            const rankText = p.lastKnownRank ? `RANK ${p.lastKnownRank} | ` : '';
                            const cleanNick = (p.customName || p.username || '').replace(/RANK\s*\d+\s*\|\s*/i, '').trim();
                            const displayName = p.customName ? p.customName : (cleanNick ? `${rankText}${cleanNick}` : (p.username || p._id));
                            usersMap[p._id] = {
                                id: p._id,
                                name: existing.name && !existing.name.startsWith('Usuario') && existing.name !== p._id ? existing.name : displayName,
                                username: p.username || existing.username || p._id,
                                avatar: (existing.avatar && !existing.avatar.includes('/embed/avatars/')) ? existing.avatar : (p.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png'),
                                color: (p.profileColor && p.profileColor !== '#000000') ? p.profileColor : (existing.color || '#5ad4fc')
                            };
                        });
                    }

                    // Resolver directamente desde la API REST de Discord para los que falten o muestren solo ID numérico
                    const configPath = path.join(process.cwd(), 'config.json');
                    let botToken = null;
                    let targetGuildId = matchData.guildId || '1484375565908705414';
                    if (fs.existsSync(configPath)) {
                        try {
                            const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
                            botToken = cfg.token;
                            if (cfg.guildId) targetGuildId = cfg.guildId;
                        } catch (_) {}
                    }

                    if (botToken) {
                        const https = require('https');
                        const fetchDiscordMember = (guildId, userId) => {
                            return new Promise((resolve) => {
                                const req = https.request({
                                    hostname: 'discord.com',
                                    path: `/api/v10/guilds/${guildId}/members/${userId}`,
                                    method: 'GET',
                                    headers: {
                                        'Authorization': `Bot ${botToken}`,
                                        'User-Agent': 'DiscordBot (https://discord.com, v10)'
                                    }
                                }, res => {
                                    let data = '';
                                    res.on('data', chunk => data += chunk);
                                    res.on('end', () => {
                                        try { resolve(JSON.parse(data)); } catch (e) { resolve(null); }
                                    });
                                });
                                req.on('error', () => resolve(null));
                                req.setTimeout(2500, () => { req.destroy(); resolve(null); });
                                req.end();
                            });
                        };

                        const pendingIds = Array.from(idsToQuery).filter(id => {
                            const u = usersMap[id];
                            return !u || !u.name || u.name === id || u.name.startsWith('Usuario') || !u.avatar || u.avatar.includes('/embed/avatars/');
                        });

                        await Promise.all(pendingIds.slice(0, 15).map(async (id) => {
                            try {
                                const member = await fetchDiscordMember(targetGuildId, id);
                                if (member && member.user) {
                                    const userObj = member.user;
                                    const displayName = member.nick || userObj.global_name || userObj.username;
                                    const avatarHash = member.avatar || userObj.avatar;
                                    const avatarUrl = avatarHash 
                                        ? `https://cdn.discordapp.com/avatars/${id}/${avatarHash}.${avatarHash.startsWith('a_') ? 'gif' : 'png'}?size=128`
                                        : 'https://cdn.discordapp.com/embed/avatars/0.png';
                                    usersMap[id] = {
                                        ...(usersMap[id] || {}),
                                        id,
                                        name: displayName,
                                        username: userObj.username,
                                        avatar: avatarUrl,
                                        color: usersMap[id]?.color || '#5ad4fc'
                                    };
                                }
                            } catch (_) {}
                        }));
                    }
                } catch (userResolveErr) {
                    console.warn('[Transcript Server] Error resolviendo nombres de jugadores:', userResolveErr.message);
                }

                let winnerText = null;
                let modeText = 'SALAS COMPETITIVAS';
                let totalMessages = (matchData.messages || []).length;

                // Equipos para la tarjeta lateral de participantes (Roster)
                let rosterTeam1 = [];
                let rosterTeam2 = [];
                let rosterMvp = null;
                let rosterCreator = null;

                if (matchHistDoc) {
                    rosterTeam1 = (matchHistDoc.team1 || []).map(id => String(id));
                    rosterTeam2 = (matchHistDoc.team2 || []).map(id => String(id));
                    rosterMvp = matchHistDoc.mvp ? String(matchHistDoc.mvp) : null;
                    rosterCreator = matchHistDoc.creator ? String(matchHistDoc.creator) : null;
                    if (matchHistDoc.mode) modeText = `MODO ${matchHistDoc.mode.toUpperCase()}`;
                    if (matchHistDoc.winner) {
                        winnerText = matchHistDoc.winner === 'team1' ? 'Equipo 1' : (matchHistDoc.winner === 'team2' ? 'Equipo 2' : (matchHistDoc.winner === 'annulled' ? 'Anulada' : matchHistDoc.winner));
                    }
                }

                // Calcular info de cabecera (jugadores, ganador, etc.)
                let matchTitle = `Partida #${matchData.matchNumber || cleanId.split(':')[1]}`;
                let dateStr = new Date(matchData.timestamp || Date.now()).toLocaleString('es-CO', {
                    timeZone: 'America/Bogota',
                    hour12: true,
                    dateStyle: 'full', 
                    timeStyle: 'medium' 
                });

                // Priorizar el avatar real del bot presente en la transcripción
                    let brandLogoUrl = null;
                    for (const m of (matchData.messages || [])) {
                        if (m.author?.bot && m.author?.avatar) {
                            brandLogoUrl = m.author.avatar;
                            break;
                        }
                    }

                    // Fallback a EMBED_DEFAULTS.thumbnail si no se encontró en los mensajes
                    if (!brandLogoUrl) {
                        try {
                            const configPath = path.join(process.cwd(), 'config.json');
                            // Imagen fija de avatar de bot de respaldo
                            brandLogoUrl = "https://cdn.discordapp.com/embed/avatars/0.png";
                        } catch (_) {}
                    }

                    // Determinar el banner por defecto de la comunidad REAL STYLE
                    const defaultBanner = "https://cdn.discordapp.com/attachments/1548203429762170880/1557604976216252436/BANNER_REAL_STYLE_HALLOWEEN_V2.gif";

                    for (const m of (matchData.messages || [])) {
                        if (m.embeds && m.embeds.length > 0) {
                            m.embeds.forEach(e => {
                                if (e.title && e.title.includes('1V1')) modeText = 'MODO 1V1';
                                if (e.title && e.title.includes('2V2')) modeText = 'MODO 2V2';
                                if (e.title && e.title.includes('4V4')) modeText = 'MODO 4V4';
                                (e.fields || []).forEach(f => {
                                    if (f.name && f.name.includes('Equipo Ganador') && !winnerText) winnerText = f.value;
                                    // Detectar equipos en embeds si no vinieron de MatchHistory
                                    if (rosterTeam1.length === 0 && f.name && f.name.toLowerCase().includes('equipo 1')) {
                                        const ids = (f.value || '').match(/<@!?(\d+)>/g) || [];
                                        rosterTeam1 = ids.map(x => x.replace(/[^0-9]/g, ''));
                                    }
                                    if (rosterTeam2.length === 0 && f.name && f.name.toLowerCase().includes('equipo 2')) {
                                        const ids = (f.value || '').match(/<@!?(\d+)>/g) || [];
                                        rosterTeam2 = ids.map(x => x.replace(/[^0-9]/g, ''));
                                    }
                                });
                            });
                        }
                    }

                    let messagesHtml = '';
                    let lastAuthorId = null;
                    let lastTimestamp = 0;

                    // Mapa de mensajes para buscar referencias a respuestas
                    const msgLookup = new Map();
                    (matchData.messages || []).forEach(m => {
                        if (m && m.id) msgLookup.set(m.id, m);
                    });

                    (matchData.messages || []).forEach(msg => {
                        const isSameAuthor = lastAuthorId === msg.author?.id && (msg.timestamp - lastTimestamp) < 180000 && !msg.reference;
                        lastAuthorId = msg.author?.id;
                        lastTimestamp = msg.timestamp;

                        const date = new Date(msg.timestamp).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour12: true, hour: '2-digit', minute: '2-digit' });
                        const fullDate = new Date(msg.timestamp).toLocaleString('es-CO', { timeZone: 'America/Bogota', hour12: true });
                        
                        let contentHtml = msg.content ? `<div class="message-text">${formatDiscordContent(msg.content, rolesMap, usersMap)}</div>` : '';
                        
                        // Renderizar Reply / Referencia idéntica a Discord
                        let replyHtml = '';
                        if (msg.reference && msg.reference.messageId) {
                            const refMsg = msgLookup.get(msg.reference.messageId);
                            if (refMsg) {
                                const refUser = refMsg.author || {};
                                const refName = escapeHtml(refUser.name || 'Usuario');
                                const refColor = (refUser.color && refUser.color !== '#000000') ? refUser.color : '#00b0f4';
                                const refAvatar = refUser.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png';
                                const refSnippet = refMsg.content ? escapeHtml(refMsg.content.substring(0, 75) + (refMsg.content.length > 75 ? '...' : '')) : (refMsg.embeds?.length ? '*(Embed)*' : (refMsg.attachments?.length ? '*(Archivo)*' : '...'));
                                replyHtml = `
                                <div class="replied-message" onclick="jumpToMessage('${escapeHtml(refMsg.id)}')">
                                    <div class="reply-spine"></div>
                                    <img class="reply-avatar" src="${escapeHtml(refAvatar)}" alt="">
                                    <span class="reply-author" style="color: ${refColor};">@${refName}</span>
                                    <span class="reply-content">${refSnippet}</span>
                                </div>
                                `;
                            } else {
                                replyHtml = `
                                <div class="replied-message">
                                    <div class="reply-spine"></div>
                                    <span class="reply-content muted"><i>Mensaje original no disponible</i></span>
                                </div>
                                `;
                            }
                        }

                        // Adjuntos con Lightbox
                        if (msg.attachments && msg.attachments.length > 0) {
                            contentHtml += `<div class="message-attachments">`;
                            msg.attachments.forEach(att => {
                                const url = att.url || '';
                                const name = (att.name || '').toLowerCase();
                                const contentType = (att.contentType || '').toLowerCase();
                                const isVideo = contentType.startsWith('video/') || 
                                                name.endsWith('.mov') || 
                                                name.endsWith('.mp4') || 
                                                name.endsWith('.webm') || 
                                                name.endsWith('.m4v');

                                if (contentType.startsWith('image/') || (!isVideo && (name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.webp') || name.endsWith('.gif')))) {
                                    contentHtml += `<div class="attachment-image-wrap"><img src="${escapeHtml(att.url)}" alt="Adjunto" loading="lazy" onclick="openLightbox('${escapeHtml(att.url)}')" onerror="this.onerror=null;this.parentElement.innerHTML='<div style=\\'padding:12px 16px;background:rgba(255,255,255,0.03);border:1px dashed rgba(255,255,255,0.15);border-radius:8px;color:#94a3b8;font-size:12.5px;display:flex;align-items:center;gap:8px;\\'><span>Imagen no disponible (enlace de Discord expirado)</span></div>';"></div>`;
                                } else if (isVideo) {
                                    contentHtml += `
                                    <div class="attachment-video-wrap">
                                        <video controls playsinline preload="metadata">
                                            <source src="${escapeHtml(att.url)}" type="${att.contentType || 'video/mp4'}">
                                            Tu navegador no soporta reproducción directa de video. <a href="${escapeHtml(att.url)}" target="_blank">Descargar video</a>
                                        </video>
                                    </div>`;
                                } else {
                                    contentHtml += `<div class="attachment-file"><a href="${escapeHtml(att.url)}" target="_blank">📎 ${escapeHtml(att.name || 'Descargar Archivo')}</a></div>`;
                                }
                            });
                            contentHtml += `</div>`;
                        }

                        // Embeds
                        if (msg.embeds && msg.embeds.length > 0) {
                            contentHtml += `<div class="embeds-container">`;
                            msg.embeds.forEach(e => {
                                contentHtml += renderEmbed(e, rolesMap, usersMap, defaultBanner);
                            });
                            contentHtml += `</div>`;
                        }

                        // Manejo de Mensajes Editados y Eliminados (pueden ser ambos simultáneamente)
                        let statusBadge = '';
                        let messageExtraClass = '';

                        if (msg.isDeleted) {
                            messageExtraClass += ' message-deleted';
                            statusBadge += `<span class="status-badge badge-deleted"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>Eliminado</span>`;
                        }

                        if (msg.isEdited) {
                            statusBadge += `<span class="status-badge badge-edited"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>(editado)</span>`;
                            if (msg.previousContent && msg.previousContent !== msg.content) {
                                contentHtml += `
                                <div class="edited-diff-box">
                                    <span class="diff-label">Versión anterior:</span>
                                    <span class="diff-old-text">${formatDiscordContent(msg.previousContent, rolesMap, usersMap)}</span>
                                </div>
                                `;
                            }
                        }

                        const avatarUrl = msg.author?.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png';
                        const nameColor = (msg.author?.color && msg.author?.color !== '#000000') ? msg.author.color : '#e0e2e5';
                        const isBot = msg.author?.bot;
                        const authorId = msg.author?.id || '0';
                        const msgId = msg.id || `msg-${Math.random().toString(36).substr(2, 9)}`;

                        const dataFlags = `data-msg-id="${escapeHtml(msgId)}" data-author-id="${escapeHtml(authorId)}" data-is-bot="${isBot ? '1' : '0'}" data-is-deleted="${msg.isDeleted ? '1' : '0'}" data-is-edited="${msg.isEdited ? '1' : '0'}" data-has-media="${(msg.attachments?.length || 0) > 0 ? '1' : '0'}"`;

                        if (isSameAuthor && !msg.embeds?.length && !msg.attachments?.length && !msg.isDeleted) {
                            // Mensaje consecutivo compacto
                            messagesHtml += `
                            <div class="message-row compact ${messageExtraClass}" id="${escapeHtml(msgId)}" ${dataFlags}>
                                <div class="time-col" title="${fullDate}">${date}</div>
                                <div class="content-col">
                                    ${replyHtml}
                                    ${contentHtml}
                                    ${statusBadge}
                                </div>
                            </div>
                            `;
                        } else {
                            // Mensaje principal completo
                            messagesHtml += `
                            <div class="message-row ${messageExtraClass}" id="${escapeHtml(msgId)}" ${dataFlags}>
                                ${replyHtml}
                                <div class="msg-main-wrapper">
                                    <img class="avatar" src="${avatarUrl}" alt="Avatar" loading="lazy" onclick="filterByPlayer('${escapeHtml(authorId)}')">
                                    <div class="content-col">
                                        <div class="author-header">
                                            <span class="author-name" style="color: ${nameColor};" onclick="filterByPlayer('${escapeHtml(authorId)}')">${escapeHtml(msg.author?.name || 'Usuario')}</span>
                                            ${isBot ? '<span class="bot-badge"><svg width="14" height="14" viewBox="0 0 16 15" fill="currentColor"><path d="m11.52 4.19-.66-.45c-.15-.1-.34-.14-.52-.1l-1.04.2c-.37.08-.7.33-.87.67L8 5.4l-.43-.89c-.17-.34-.5-.59-.87-.67l-1.04-.2c-.18-.04-.37 0-.52.1l-.66.45C4.2 4.38 4.04 4.7 4 5.04v.42c0 .4.24.76.61.92l.9.4.15.82c.07.38.3.71.64.91l.86.52-.07.97c-.02.4.18.78.53.98l.84.48.84-.48c.35-.2.55-.58.53-.98l-.07-.97.86-.52c.34-.2.57-.53.64-.91l.15-.82.9-.4c.37-.16.61-.52.61-.92v-.42c-.04-.34-.2-.66-.48-.85Z"/></svg> APP</span>' : ''}
                                            <span class="timestamp" title="${fullDate}">${fullDate}</span>
                                            ${statusBadge}
                                        </div>
                                        ${contentHtml}
                                    </div>
                                </div>
                            </div>
                            `;
                        }
                    });

                    let finalHtml = `
                    <!DOCTYPE html>
                    <html lang="es">
                    <head>
                        <meta charset="UTF-8">
                        <meta name="viewport" content="width=device-width, initial-scale=1.0">
                        <title>REAL STYLE • ${matchTitle}</title>
                        <link rel="icon" type="image/png" href="${escapeHtml(brandLogoUrl)}">
                        <link rel="preconnect" href="https://fonts.googleapis.com">
                        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
                        <link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
                        <style>
                            :root {
                                --bg-body: #040b16;
                                --bg-channel: #081426;
                                --bg-header: #061020;
                                --bg-surface: #0c1d36;
                                --bg-message-hover: rgba(0, 176, 244, 0.05);
                                --accent-cyan: #00b0f4;
                                --accent-cyan-glow: rgba(0, 176, 244, 0.45);
                                --accent-blue: #0088cc;
                                --text-primary: #f0f9ff;
                                --text-muted: #93c5fd;
                                --border-subtle: rgba(0, 176, 244, 0.22);
                            }

                            html { scroll-behavior: smooth; }
                            * { box-sizing: border-box; margin: 0; padding: 0; }
                            body {
                                background-color: var(--bg-body);
                                background-image: radial-gradient(circle at 50% 0%, rgba(0, 176, 244, 0.16) 0%, transparent 60%);
                                color: var(--text-primary);
                                font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                                line-height: 1.5;
                                -webkit-font-smoothing: antialiased;
                            }
                            ::-webkit-scrollbar { width: 8px; height: 8px; }
                            ::-webkit-scrollbar-track { background: #040b16; }
                            ::-webkit-scrollbar-thumb { background: rgba(0, 176, 244, 0.28); border-radius: 9999px; }
                            ::-webkit-scrollbar-thumb:hover { background: rgba(0, 176, 244, 0.5); }

                            /* BARRA SUPERIOR HERO */
                            .hero-header {
                                background: linear-gradient(180deg, rgba(8, 22, 42, 0.96) 0%, rgba(5, 13, 26, 0.98) 100%);
                                border-bottom: 1px solid rgba(0, 176, 244, 0.35);
                                position: sticky;
                                top: 0;
                                z-index: 100;
                                backdrop-filter: blur(18px);
                                box-shadow: 0 10px 35px rgba(0, 10, 25, 0.8), 0 1px 0 rgba(0, 176, 244, 0.2);
                            }
                            .hero-inner {
                                max-width: 1320px;
                                margin: 0 auto;
                                padding: 14px 20px;
                                display: flex;
                                justify-content: space-between;
                                align-items: center;
                                flex-wrap: wrap;
                                gap: 14px;
                            }
                            .hero-brand {
                                display: flex;
                                align-items: center;
                                gap: 14px;
                            }
                            .hero-logo {
                                width: 46px;
                                height: 46px;
                                border-radius: 12px;
                                border: 2px solid #00b0f4;
                                box-shadow: 0 0 20px rgba(0, 176, 244, 0.45);
                                overflow: hidden;
                                display: flex;
                                align-items: center;
                                justify-content: center;
                                flex-shrink: 0;
                            }
                            .hero-logo img {
                                width: 100%;
                                height: 100%;
                                object-fit: cover;
                                display: block;
                            }
                            .hero-title h1 {
                                font-family: 'Chakra Petch', 'Plus Jakarta Sans', sans-serif;
                                font-size: 21px;
                                font-weight: 700;
                                letter-spacing: 0.02em;
                                text-transform: uppercase;
                                background: linear-gradient(to right, #ffffff, #67d4fc);
                                -webkit-background-clip: text;
                                -webkit-text-fill-color: transparent;
                            }
                            .hero-title .sub {
                                font-size: 13px;
                                color: var(--text-muted);
                                font-weight: 500;
                            }
                            .hero-badges {
                                display: flex;
                                align-items: center;
                                gap: 10px;
                                flex-wrap: wrap;
                            }
                            .pill-badge {
                                display: inline-flex;
                                align-items: center;
                                gap: 6px;
                                padding: 6px 14px;
                                border-radius: 9999px;
                                font-size: 12px;
                                font-weight: 700;
                                letter-spacing: 0.03em;
                                text-transform: uppercase;
                            }
                            .pill-mode {
                                background: rgba(0, 176, 244, 0.12);
                                color: #00b0f4;
                                border: 1px solid rgba(0, 176, 244, 0.35);
                            }
                            .pill-winner {
                                background: linear-gradient(135deg, rgba(16, 185, 129, 0.18), rgba(16, 185, 129, 0.08));
                                color: #6ee7b7;
                                border: 1px solid rgba(16, 185, 129, 0.4);
                                box-shadow: 0 0 16px rgba(16, 185, 129, 0.18);
                            }
                            .pill-msgs {
                                background: rgba(255, 255, 255, 0.05);
                                color: #a1a7b4;
                                border: 1px solid rgba(255, 255, 255, 0.06);
                            }

                            /* CONTENEDOR PRINCIPAL DOS COLUMNAS */
                            .layout-container {
                                max-width: 1320px;
                                margin: 20px auto 40px;
                                padding: 0 16px;
                                display: flex;
                                gap: 20px;
                                align-items: flex-start;
                            }

                            /* BARRA LATERAL (ROSTER DE PARTICIPANTES) */
                            .roster-sidebar {
                                width: 300px;
                                background: var(--bg-channel);
                                border: 1px solid rgba(255, 255, 255, 0.07);
                                border-radius: 14px;
                                padding: 18px;
                                position: sticky;
                                top: 88px;
                                max-height: calc(100vh - 110px);
                                overflow-y: auto;
                                flex-shrink: 0;
                                box-shadow: 0 10px 30px rgba(0,0,0,0.4);
                            }
                            .roster-header {
                                font-size: 13px;
                                font-weight: 800;
                                color: #fff;
                                text-transform: uppercase;
                                letter-spacing: 0.05em;
                                margin-bottom: 14px;
                                display: flex;
                                align-items: center;
                                justify-content: space-between;
                                gap: 10px;
                                border-bottom: 1px solid rgba(255,255,255,0.08);
                                padding-bottom: 10px;
                            }
                            .roster-header span:last-child {
                                font-size: 10px;
                                font-weight: 600;
                                color: var(--text-muted);
                                background: rgba(255, 255, 255, 0.05);
                                padding: 2px 8px;
                                border-radius: 9999px;
                                letter-spacing: 0.03em;
                                white-space: nowrap;
                            }
                            .team-dot {
                                width: 8px;
                                height: 8px;
                                border-radius: 50%;
                                display: inline-block;
                                flex-shrink: 0;
                            }
                            .team-dot-blue { background: #00b0f4; box-shadow: 0 0 8px rgba(0, 176, 244, 0.8); }
                            .team-dot-red { background: #ef4444; box-shadow: 0 0 8px rgba(239, 68, 68, 0.8); }
                            .roster-team {
                                margin-bottom: 16px;
                            }
                            .roster-team-title {
                                font-family: 'Chakra Petch', 'Plus Jakarta Sans', sans-serif;
                                font-size: 12px;
                                font-weight: 700;
                                text-transform: uppercase;
                                letter-spacing: 0.04em;
                                padding: 5px 10px;
                                border-radius: 6px;
                                margin-bottom: 8px;
                                display: flex;
                                align-items: center;
                                gap: 6px;
                            }
                            .team1-tag {
                                background: rgba(0, 176, 244, 0.15);
                                color: #00b0f4;
                                border: 1px solid rgba(0, 176, 244, 0.3);
                            }
                            .team2-tag {
                                background: rgba(239, 68, 68, 0.15);
                                color: #f87171;
                                border: 1px solid rgba(239, 68, 68, 0.3);
                            }
                            .roster-players-list {
                                display: flex;
                                flex-direction: column;
                                gap: 6px;
                            }
                            .roster-player-item {
                                display: flex;
                                align-items: center;
                                gap: 10px;
                                padding: 6px 10px;
                                border-radius: 8px;
                                background: rgba(255,255,255,0.02);
                                border: 1px solid rgba(255,255,255,0.03);
                                cursor: pointer;
                                transition: all 0.2s ease;
                            }
                            .roster-player-item:hover, .roster-player-item.active {
                                background: rgba(0, 176, 244, 0.12);
                                border-color: rgba(0, 176, 244, 0.4);
                                transform: translateX(3px);
                            }
                            .roster-avatar {
                                width: 28px;
                                height: 28px;
                                border-radius: 50%;
                                object-fit: cover;
                                border: 1.5px solid rgba(0, 176, 244, 0.45);
                            }
                            .roster-info {
                                flex: 1;
                                min-width: 0;
                            }
                            .roster-name {
                                font-size: 13px;
                                font-weight: 700;
                                color: #e2e8f0;
                                white-space: nowrap;
                                overflow: hidden;
                                text-overflow: ellipsis;
                            }
                            .roster-badges-chip {
                                display: flex;
                                gap: 4px;
                                margin-top: 2px;
                            }
                            .badge-mvp {
                                display: inline-flex;
                                align-items: center;
                                gap: 3px;
                                font-size: 10px;
                                font-weight: 800;
                                background: linear-gradient(135deg, #f59e0b, #d97706);
                                color: #000;
                                padding: 2px 6px;
                                border-radius: 5px;
                            }
                            .badge-creator {
                                display: inline-flex;
                                align-items: center;
                                gap: 3px;
                                font-size: 10px;
                                font-weight: 800;
                                background: linear-gradient(135deg, #3b82f6, #2563eb);
                                color: #fff;
                                padding: 2px 6px;
                                border-radius: 5px;
                            }

                            /* CONTENEDOR CHAT ESTILO DISCORD */
                            .chat-wrapper {
                                flex: 1;
                                min-width: 0;
                                background: var(--bg-channel);
                                border-radius: 14px;
                                border: 1px solid rgba(255, 255, 255, 0.07);
                                overflow: hidden;
                                box-shadow: 0 15px 40px rgba(0, 0, 0, 0.5);
                            }

                            /* BARRA DE HERRAMIENTAS / BÚSQUEDA Y FILTROS */
                            .chat-toolbar {
                                background: #061121;
                                padding: 14px 20px;
                                border-bottom: 1px solid rgba(0, 176, 244, 0.18);
                                display: flex;
                                flex-direction: column;
                                gap: 12px;
                            }
                            .toolbar-top {
                                display: flex;
                                align-items: center;
                                justify-content: space-between;
                                gap: 14px;
                                flex-wrap: wrap;
                            }
                            .chat-channel-name {
                                font-size: 15px;
                                font-weight: 700;
                                color: #ffffff;
                                display: flex;
                                align-items: center;
                                gap: 8px;
                            }
                            .search-box-wrap {
                                position: relative;
                                flex: 1;
                                max-width: 320px;
                            }
                            .search-box-wrap input {
                                width: 100%;
                                background: #0b1c33;
                                border: 1px solid rgba(0, 176, 244, 0.25);
                                padding: 8px 14px 8px 36px;
                                border-radius: 10px;
                                font-size: 13px;
                                color: #fff;
                                outline: none;
                                transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
                            }
                            .search-box-wrap input:focus {
                                border-color: #00b0f4;
                                background: #1a1e2b;
                                box-shadow: 0 0 0 3px rgba(0, 176, 244, 0.18);
                            }
                            .search-icon {
                                position: absolute;
                                left: 10px;
                                top: 50%;
                                transform: translateY(-50%);
                                color: #8e94a0;
                                pointer-events: none;
                            }
                            .filter-chips {
                                display: flex;
                                align-items: center;
                                gap: 8px;
                                flex-wrap: wrap;
                            }
                            .filter-chip {
                                display: inline-flex;
                                align-items: center;
                                gap: 6px;
                                padding: 6px 12px;
                                border-radius: 8px;
                                font-size: 12px;
                                font-weight: 600;
                                background: rgba(255, 255, 255, 0.04);
                                color: var(--text-muted);
                                border: 1px solid rgba(255, 255, 255, 0.08);
                                cursor: pointer;
                                transition: all 0.18s cubic-bezier(0.4, 0, 0.2, 1);
                            }
                            .filter-chip:hover {
                                background: rgba(255, 255, 255, 0.08);
                                color: #fff;
                                border-color: rgba(255, 255, 255, 0.16);
                            }
                            .filter-chip.active {
                                background: rgba(0, 176, 244, 0.16);
                                color: #38bdf8;
                                border-color: rgba(0, 176, 244, 0.45);
                                box-shadow: 0 0 14px rgba(0, 176, 244, 0.2);
                            }
                                background: rgba(255, 255, 255, 0.04);
                                border: 1px solid rgba(255, 255, 255, 0.07);
                                color: #a1a7b4;
                                font-size: 12px;
                                font-weight: 600;
                                padding: 4px 10px;
                                border-radius: 6px;
                                cursor: pointer;
                                user-select: none;
                                transition: all 0.15s ease;
                            }
                            .filter-chip:hover {
                                background: rgba(255, 255, 255, 0.09);
                                color: #fff;
                            }
                            .filter-chip.active {
                                background: #00b0f4;
                                color: #000;
                                font-weight: 700;
                                border-color: #00b0f4;
                            }

                            .messages-feed {
                                padding: 16px 0;
                                min-height: 400px;
                            }

                            /* DISCORD REPLIES / RESPUESTAS CITADAS */
                            .replied-message {
                                display: flex;
                                align-items: center;
                                flex: 0 0 100%;
                                width: 100%;
                                gap: 6px;
                                margin-left: 56px;
                                margin-bottom: 6px;
                                font-size: 12.5px;
                                color: #b5bac1;
                                cursor: pointer;
                                user-select: none;
                                position: relative;
                            }
                            .replied-message:hover .reply-content {
                                color: #fff;
                                text-decoration: underline;
                            }
                            .reply-spine {
                                position: absolute;
                                left: -24px;
                                top: 8px;
                                width: 18px;
                                height: 10px;
                                border-left: 2px solid #4e5058;
                                border-top: 2px solid #4e5058;
                                border-top-left-radius: 6px;
                            }
                            .reply-avatar {
                                width: 16px;
                                height: 16px;
                                border-radius: 50%;
                                object-fit: cover;
                            }
                            .reply-author {
                                font-weight: 700;
                                font-size: 12px;
                            }
                            .reply-content {
                                white-space: nowrap;
                                overflow: hidden;
                                text-overflow: ellipsis;
                                max-width: 480px;
                            }
                            .reply-content.muted {
                                color: #72767d;
                            }

                            /* FILAS DE MENSAJES */
                            .message-row {
                                padding: 8px 24px;
                                transition: background-color 0.15s ease;
                                position: relative;
                            }
                            .msg-main-wrapper {
                                display: flex;
                                gap: 16px;
                            }
                            .message-row:hover {
                                background-color: var(--bg-message-hover);
                            }
                            .message-row.compact {
                                display: flex;
                                padding: 3px 24px;
                                gap: 16px;
                            }
                            .message-row.highlighted {
                                background-color: rgba(0, 176, 244, 0.15) !important;
                                transition: background-color 0.8s ease;
                            }
                            .message-row.message-deleted {
                                background-color: rgba(239, 68, 68, 0.08);
                                border-left: 3px solid #ef4444;
                            }
                            .message-row.message-deleted:hover {
                                background-color: rgba(239, 68, 68, 0.12);
                            }

                            .avatar {
                                width: 44px;
                                height: 44px;
                                border-radius: 50%;
                                object-fit: cover;
                                flex-shrink: 0;
                                box-shadow: 0 4px 10px rgba(0,0,0,0.3);
                            }
                            .time-col {
                                width: 44px;
                                font-size: 11px;
                                color: #4e5058;
                                text-align: right;
                                line-height: 22px;
                                user-select: none;
                                flex-shrink: 0;
                                font-family: 'JetBrains Mono', monospace;
                            }
                            .content-col {
                                flex: 1;
                                min-width: 0;
                            }
                            .author-header {
                                display: flex;
                                align-items: baseline;
                                gap: 8px;
                                margin-bottom: 4px;
                                flex-wrap: wrap;
                            }
                            .author-name {
                                font-weight: 700;
                                font-size: 15px;
                                cursor: default;
                            }
                            .bot-badge {
                                background: #00b0f4;
                                color: #ffffff;
                                font-size: 10px;
                                font-weight: 700;
                                padding: 1px 5px;
                                border-radius: 4px;
                                text-transform: uppercase;
                                display: inline-flex;
                                align-items: center;
                                gap: 3px;
                                vertical-align: middle;
                                line-height: 14px;
                            }
                            .timestamp {
                                color: #949ba4;
                                font-size: 12px;
                                font-weight: 500;
                            }
                            .status-badge {
                                font-size: 11px;
                                font-weight: 600;
                                padding: 2px 7px;
                                border-radius: 4px;
                                display: inline-flex;
                                align-items: center;
                                gap: 4px;
                            }
                            .badge-deleted {
                                background: rgba(239, 68, 68, 0.2);
                                color: #f87171;
                                border: 1px solid rgba(239, 68, 68, 0.4);
                            }
                            .badge-edited {
                                color: #8e94a0;
                                font-style: italic;
                            }
                            .edited-diff-box {
                                margin-top: 6px;
                                padding: 6px 10px;
                                background: rgba(0,0,0,0.3);
                                border-left: 2px solid #6b7280;
                                border-radius: 4px;
                                font-size: 13px;
                            }
                            .diff-label {
                                font-weight: 700;
                                color: #9ca3af;
                                margin-right: 6px;
                            }
                            .diff-old-text {
                                color: #9ca3af;
                                text-decoration: line-through;
                            }

                            .message-text {
                                font-size: 14.5px;
                                color: #dbdee1;
                                word-break: break-word;
                                line-height: 1.45;
                            }

                            /* MENCIONES DISCORD IDÉNTICAS */
                            .mention {
                                border-radius: 4px;
                                padding: 2px 6px;
                                font-weight: 600;
                                font-size: 13.5px;
                                display: inline-flex;
                                align-items: center;
                                gap: 6px;
                                text-decoration: none;
                                vertical-align: middle;
                                line-height: 1.2;
                                margin: 1px 0;
                            }
                            .user-mention {
                                background: rgba(88, 101, 242, 0.22);
                                color: #c9cdfb;
                                border: 1px solid rgba(88, 101, 242, 0.35);
                            }
                            .user-mention:hover {
                                background: #5865F2;
                                color: #ffffff;
                            }
                            .mention-avatar {
                                width: 16px;
                                height: 16px;
                                border-radius: 50%;
                                object-fit: cover;
                                flex-shrink: 0;
                            }
                            .role-mention {
                                background: color-mix(in srgb, var(--role-color, #5865F2) 20%, transparent);
                                color: var(--role-color, #5865F2);
                            }
                            .channel-mention {
                                background: rgba(0, 176, 244, 0.18);
                                color: #5ad4fc;
                            }

                            /* EMOJIS DISCORD (ANIMADOS Y ESTÁTICOS) */
                            .d-emoji {
                                width: 22px;
                                height: 22px;
                                vertical-align: -5px;
                                object-fit: contain;
                                display: inline-block;
                                margin: 0 1px;
                            }

                            /* CÓDIGOS */
                            .inline-code {
                                font-family: 'JetBrains Mono', monospace;
                                background: #0b0c10;
                                padding: 2px 6px;
                                border-radius: 4px;
                                font-size: 12.5px;
                                color: #f2f3f5;
                                border: 1px solid rgba(255,255,255,0.06);
                            }
                            .code-block {
                                background: #0b0c10;
                                border: 1px solid rgba(255,255,255,0.06);
                                border-radius: 8px;
                                padding: 12px;
                                font-family: 'JetBrains Mono', monospace;
                                font-size: 13px;
                                margin-top: 8px;
                                overflow-x: auto;
                            }

                            /* ADJUNTOS */
                            .message-attachments {
                                margin-top: 8px;
                                display: flex;
                                flex-direction: column;
                                gap: 8px;
                            }
                            .attachment-image-wrap img {
                                max-width: 500px;
                                max-height: 400px;
                                border-radius: 10px;
                                border: 1px solid rgba(255,255,255,0.1);
                                display: block;
                            }
                            .attachment-video-wrap video {
                                max-width: 520px;
                                max-height: 380px;
                                border-radius: 10px;
                                background: #000;
                                border: 1px solid rgba(255,255,255,0.1);
                                display: block;
                                outline: none;
                            }
                            .attachment-file a {
                                display: inline-flex;
                                align-items: center;
                                gap: 6px;
                                background: #181920;
                                border: 1px solid rgba(255,255,255,0.08);
                                padding: 8px 14px;
                                border-radius: 8px;
                                color: #00b0f4;
                                text-decoration: none;
                                font-size: 13.5px;
                                font-weight: 600;
                            }
                            .attachment-file a:hover {
                                background: #20222a;
                                border-color: #00b0f4;
                            }

                            /* DISCORD EMBED AUTÉNTICO */
                            .embeds-container {
                                margin-top: 8px;
                                display: flex;
                                flex-direction: column;
                                gap: 10px;
                            }
                            .discord-embed {
                                background: #0b1a30;
                                border-left: 4px solid var(--embed-color, #00b0f4);
                                border-radius: 8px;
                                padding: 16px 20px;
                                max-width: 620px;
                                border-top: 1px solid rgba(0, 176, 244, 0.16);
                                border-right: 1px solid rgba(0, 176, 244, 0.16);
                                border-bottom: 1px solid rgba(0, 176, 244, 0.16);
                                box-shadow: 0 8px 24px rgba(0, 10, 25, 0.45);
                            }
                            .embed-content-wrapper {
                                display: flex;
                                justify-content: space-between;
                                gap: 16px;
                            }
                            .embed-main {
                                flex: 1;
                            }
                            .embed-author {
                                display: flex;
                                align-items: center;
                                gap: 8px;
                                font-size: 13px;
                                font-weight: 700;
                                color: #f2f3f5;
                                margin-bottom: 6px;
                            }
                            .embed-author-icon {
                                width: 22px;
                                height: 22px;
                                border-radius: 50%;
                            }
                            .embed-title {
                                font-size: 16px;
                                font-weight: 700;
                                color: #ffffff;
                                margin-bottom: 8px;
                            }
                            .embed-description {
                                font-size: 14px;
                                color: #dbdee1;
                                margin-bottom: 14px;
                                line-height: 1.4;
                            }
                            .embed-thumbnail {
                                width: 80px;
                                height: 80px;
                                border-radius: 8px;
                                object-fit: cover;
                                flex-shrink: 0;
                            }
                            .embed-fields {
                                display: grid;
                                grid-template-columns: repeat(12, 1fr);
                                gap: 12px;
                                margin-top: 10px;
                            }
                            .embed-field.inline {
                                grid-column: span 6;
                            }
                            .embed-field.full {
                                grid-column: span 12;
                            }
                            .field-name {
                                font-size: 13px;
                                font-weight: 700;
                                color: #949ba4;
                                margin-bottom: 4px;
                                text-transform: uppercase;
                                letter-spacing: 0.02em;
                            }
                            .field-value {
                                font-size: 14px;
                                color: #dbdee1;
                                line-height: 1.4;
                            }
                            .embed-image {
                                margin-top: 14px;
                            }
                            .embed-image img {
                                max-width: 100%;
                                max-height: 420px;
                                object-fit: contain;
                                border-radius: 8px;
                                display: block;
                                background: rgba(0, 0, 0, 0.25);
                                border: 1px solid rgba(255, 255, 255, 0.06);
                            }
                            .embed-footer {
                                display: flex;
                                align-items: center;
                                gap: 8px;
                                font-size: 11.5px;
                                color: #949ba4;
                                font-weight: 500;
                                margin-top: 12px;
                            }
                            .embed-footer-icon {
                                width: 18px;
                                height: 18px;
                                border-radius: 50%;
                            }

                            /* BOTONES FLOTANTES DE DESPLAZAMIENTO */
                            .scroll-nav {
                                position: fixed;
                                right: 24px;
                                bottom: 24px;
                                display: flex;
                                flex-direction: column;
                                gap: 10px;
                                z-index: 1000;
                            }
                            .scroll-btn {
                                width: 42px;
                                height: 42px;
                                border-radius: 12px;
                                background: rgba(22, 25, 35, 0.85);
                                backdrop-filter: blur(12px);
                                border: 1px solid rgba(255, 255, 255, 0.12);
                                color: #94a3b8;
                                display: flex;
                                align-items: center;
                                justify-content: center;
                                cursor: pointer;
                                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
                                transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
                            }
                            .scroll-btn:hover {
                                background: rgba(0, 176, 244, 0.18);
                                border-color: rgba(0, 176, 244, 0.55);
                                color: #38bdf8;
                                transform: translateY(-2px);
                                box-shadow: 0 8px 24px rgba(0, 176, 244, 0.25);
                            }

                            /* LIGHTBOX MODAL PARA IMÁGENES */
                            .lightbox-modal {
                                display: none;
                                position: fixed;
                                top: 0;
                                left: 0;
                                width: 100%;
                                height: 100%;
                                background: rgba(0, 0, 0, 0.88);
                                backdrop-filter: blur(8px);
                                z-index: 2000;
                                align-items: center;
                                justify-content: center;
                                cursor: zoom-out;
                            }
                            .lightbox-modal.active {
                                display: flex;
                            }
                            .lightbox-img {
                                max-width: 90vw;
                                max-height: 90vh;
                                border-radius: 8px;
                                box-shadow: 0 10px 40px rgba(0,0,0,0.8);
                                border: 1px solid rgba(255,255,255,0.1);
                                cursor: default;
                            }
                            .lightbox-close {
                                position: absolute;
                                top: 20px;
                                right: 24px;
                                color: #fff;
                                font-size: 32px;
                                cursor: pointer;
                                background: rgba(255,255,255,0.1);
                                width: 44px;
                                height: 44px;
                                border-radius: 50%;
                                display: flex;
                                align-items: center;
                                justify-content: center;
                                transition: background 0.2s;
                            }
                            .lightbox-close:hover {
                                background: rgba(239, 68, 68, 0.8);
                            }

                            /* PIE DE PÁGINA */
                            .page-footer {
                                text-align: center;
                                padding: 36px 20px;
                                color: #626978;
                                font-size: 14px;
                                font-weight: 700;
                                letter-spacing: 0.05em;
                                text-transform: uppercase;
                            }

                            /* RESPONSIVE & MOBILE DESIGN */
                            @media (max-width: 992px) {
                                .layout-container {
                                    flex-direction: column;
                                }
                                .roster-sidebar {
                                    width: 100%;
                                    position: static;
                                    max-height: none;
                                }
                                .toolbar-top {
                                    flex-direction: column;
                                    align-items: stretch;
                                }
                                .search-box-wrap {
                                    max-width: 100%;
                                }
                            }
                            @media (max-width: 600px) {
                                .hero-inner {
                                    padding: 12px 14px;
                                }
                                .hero-title h1 {
                                    font-size: 17px;
                                }
                                .message-row {
                                    padding: 8px 14px;
                                }
                                .replied-message {
                                    margin-left: 36px;
                                }
                                .embed-field.inline {
                                    grid-column: span 12;
                                }
                            }
                            /* SCOREBOARD BANNER ESPORTS */
                            .match-scoreboard {
                                max-width: 1320px;
                                margin: 20px auto 0;
                                padding: 0 16px;
                            }
                            .scoreboard-card {
                                background: linear-gradient(135deg, rgba(17, 20, 29, 0.95) 0%, rgba(12, 14, 21, 0.98) 100%);
                                border: 1px solid rgba(255, 255, 255, 0.08);
                                border-radius: 14px;
                                padding: 16px 24px;
                                display: grid;
                                grid-template-columns: 1fr auto 1fr;
                                align-items: center;
                                gap: 16px;
                                box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
                            }
                            .sb-team {
                                display: flex;
                                align-items: center;
                                gap: 12px;
                            }
                            .sb-team.right {
                                justify-content: flex-end;
                                text-align: right;
                            }
                            .sb-team-badge {
                                font-family: 'Chakra Petch', sans-serif;
                                font-size: 15px;
                                font-weight: 700;
                                letter-spacing: 0.05em;
                                text-transform: uppercase;
                                padding: 6px 14px;
                                border-radius: 8px;
                            }
                            .sb-team1 {
                                background: rgba(0, 176, 244, 0.12);
                                color: #38bdf8;
                                border: 1px solid rgba(0, 176, 244, 0.35);
                            }
                            .sb-team2 {
                                background: rgba(239, 68, 68, 0.12);
                                color: #f87171;
                                border: 1px solid rgba(239, 68, 68, 0.35);
                            }
                            .sb-count {
                                font-size: 12px;
                                color: var(--text-muted);
                                font-weight: 600;
                            }
                            .sb-vs {
                                font-family: 'Chakra Petch', sans-serif;
                                font-size: 13px;
                                font-weight: 700;
                                color: #fff;
                                background: rgba(255, 255, 255, 0.06);
                                border: 1px solid rgba(255, 255, 255, 0.12);
                                padding: 6px 14px;
                                border-radius: 9999px;
                                letter-spacing: 0.08em;
                            }
                            .sb-winner-tag {
                                display: inline-flex;
                                align-items: center;
                                gap: 5px;
                                font-size: 11px;
                                font-weight: 700;
                                text-transform: uppercase;
                                letter-spacing: 0.04em;
                                padding: 4px 10px;
                                border-radius: 9999px;
                                background: rgba(16, 185, 129, 0.16);
                                color: #6ee7b7;
                                border: 1px solid rgba(16, 185, 129, 0.45);
                                box-shadow: 0 0 12px rgba(16, 185, 129, 0.2);
                            }
                            @media (max-width: 640px) {
                                .scoreboard-card {
                                    grid-template-columns: 1fr;
                                    text-align: center;
                                    gap: 10px;
                                }
                                .sb-team, .sb-team.right {
                                    justify-content: center;
                                    text-align: center;
                                }
                            }
                            /* ANIMACIONES PREMIUM */
                            @keyframes fadeSlideUp {
                                from { opacity: 0; transform: translateY(12px); }
                                to { opacity: 1; transform: translateY(0); }
                            }
                            @keyframes winnerGlow {
                                0%, 100% { box-shadow: 0 0 12px rgba(16, 185, 129, 0.22); }
                                50% { box-shadow: 0 0 22px rgba(16, 185, 129, 0.45); }
                            }
                            .roster-sidebar, .chat-wrapper {
                                animation: fadeSlideUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) both;
                            }
                            .chat-wrapper {
                                animation-delay: 0.08s;
                            }
                            .pill-winner, .sb-winner-tag {
                                animation: winnerGlow 2.8s ease-in-out infinite;
                            }
                            .pill-badge {
                                transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
                            }
                            .pill-badge:hover {
                                transform: translateY(-1px);
                            }
                            .discord-embed {
                                transition: border-color 0.2s ease, box-shadow 0.2s ease;
                            }
                            .discord-embed:hover {
                                border-top-color: rgba(255, 255, 255, 0.12);
                                border-right-color: rgba(255, 255, 255, 0.12);
                                border-bottom-color: rgba(255, 255, 255, 0.12);
                                box-shadow: 0 10px 28px rgba(0, 0, 0, 0.48);
                            }
                            .attachment-image-wrap img {
                                cursor: zoom-in;
                                transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s ease;
                            }
                            .attachment-image-wrap img:hover {
                                transform: scale(1.015);
                                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
                            }
                            @keyframes logoPulse {
                                0%, 100% { box-shadow: 0 0 18px rgba(0, 176, 244, 0.4); }
                                50% { box-shadow: 0 0 28px rgba(0, 176, 244, 0.75); }
                            }
                            @keyframes msgFadeIn {
                                from { opacity: 0; transform: translateY(6px); }
                                to { opacity: 1; transform: translateY(0); }
                            }
                            @keyframes zoomIn {
                                from { opacity: 0; transform: scale(0.94); }
                                to { opacity: 1; transform: scale(1); }
                            }
                            .hero-logo {
                                animation: logoPulse 3.2s ease-in-out infinite;
                            }
                            .message-group {
                                animation: msgFadeIn 0.28s ease-out both;
                                transition: background 0.15s ease, box-shadow 0.15s ease;
                            }
                            .message-group:hover {
                                box-shadow: inset 3px 0 0 rgba(0, 176, 244, 0.65);
                            }
                            .lightbox-modal.active .lightbox-img {
                                animation: zoomIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) both;
                            }
                            .roster-sidebar, .chat-wrapper {
                                backdrop-filter: blur(12px);
                            }
                            .roster-sidebar:hover, .chat-wrapper:hover {
                                border-color: rgba(0, 176, 244, 0.32);
                                transition: border-color 0.3s ease;
                            }
                            #scroll-progress {
                                position: fixed;
                                top: 0;
                                left: 0;
                                height: 3px;
                                width: 0%;
                                background: linear-gradient(90deg, #00b0f4, #38bdf8, #6ee7b7);
                                box-shadow: 0 0 10px rgba(0, 176, 244, 0.8);
                                z-index: 9999;
                                transition: width 0.1s ease-out;
                            }
                            .msg-avatar {
                                border: 1.5px solid rgba(0, 176, 244, 0.35);
                                transition: transform 0.2s ease, border-color 0.2s ease;
                            }
                            .msg-avatar:hover {
                                transform: scale(1.06);
                                border-color: rgba(0, 176, 244, 0.75);
                            }
                            .bot-tag {
                                box-shadow: 0 0 10px rgba(0, 176, 244, 0.35);
                            }
                            .user-mention, .role-mention {
                                transition: filter 0.15s ease, transform 0.15s ease;
                            }
                            .user-mention:hover, .role-mention:hover {
                                filter: brightness(1.18);
                            }
                            .embed-image img {
                                transition: transform 0.25s ease, box-shadow 0.25s ease;
                            }
                            .embed-image img:hover {
                                transform: scale(1.01);
                                box-shadow: 0 8px 24px rgba(0, 176, 244, 0.18);
                            }
                            .scroll-btn:focus-visible {
                                outline: 2px solid #00b0f4;
                                outline-offset: 2px;
                            }
                            .pill-mode:hover {
                                box-shadow: 0 0 16px rgba(0, 176, 244, 0.35);
                                border-color: rgba(0, 176, 244, 0.65);
                            }
                            .roster-team + .roster-team {
                                padding-top: 14px;
                                border-top: 1px solid rgba(0, 176, 244, 0.14);
                            }
                            .chat-channel-name {
                                font-family: 'Chakra Petch', 'Plus Jakarta Sans', sans-serif;
                                letter-spacing: 0.03em;
                            }
                            .embed-title {
                                font-family: 'Chakra Petch', 'Plus Jakarta Sans', sans-serif;
                                letter-spacing: 0.02em;
                            }
                            .roster-player-item:active {
                                transform: scale(0.98);
                            }
                            .filter-chip:active {
                                transform: scale(0.97);
                            }
                            ::selection {
                                background: rgba(0, 176, 244, 0.35);
                                color: #fff;
                            }
                            .hero-logo {
                                transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
                            }
                            .hero-logo:hover {
                                transform: scale(1.06) rotate(-2deg);
                            }
                            .lightbox-close {
                                transition: transform 0.25s ease, background 0.2s ease;
                            }
                            .lightbox-close:hover {
                                transform: rotate(90deg) scale(1.08);
                                background: rgba(0, 176, 244, 0.25);
                            }
                            .inline-code, .code-block {
                                background: #061121;
                                border: 1px solid rgba(0, 176, 244, 0.22);
                            }
                            /* HUD GRID & PREMIUM SHIMMER PACK */
                            body::before {
                                content: '';
                                position: fixed;
                                inset: 0;
                                background-image:
                                    linear-gradient(rgba(0, 176, 244, 0.035) 1px, transparent 1px),
                                    linear-gradient(90deg, rgba(0, 176, 244, 0.035) 1px, transparent 1px);
                                background-size: 42px 42px;
                                pointer-events: none;
                                z-index: -1;
                            }
                            @keyframes shimmerSweep {
                                0% { transform: translateX(-100%); }
                                100% { transform: translateX(200%); }
                            }
                            .pill-winner {
                                position: relative;
                                overflow: hidden;
                            }
                            .pill-winner::after {
                                content: '';
                                position: absolute;
                                top: 0;
                                left: 0;
                                width: 50%;
                                height: 100%;
                                background: linear-gradient(90deg, transparent, rgba(110, 231, 183, 0.22), transparent);
                                animation: shimmerSweep 3.4s ease-in-out infinite;
                                pointer-events: none;
                            }
                            .roster-player-item:focus-visible,
                            .filter-chip:focus-visible,
                            .pill-badge:focus-visible {
                                outline: 2px solid #00b0f4;
                                outline-offset: 2px;
                            }
                            .embed-field {
                                background: rgba(0, 176, 244, 0.035);
                                border: 1px solid rgba(0, 176, 244, 0.1);
                                border-radius: 6px;
                                padding: 8px 10px;
                                transition: border-color 0.2s ease, background 0.2s ease;
                            }
                            .embed-field:hover {
                                background: rgba(0, 176, 244, 0.065);
                                border-color: rgba(0, 176, 244, 0.25);
                            }
                            .badge-mvp {
                                box-shadow: 0 0 10px rgba(245, 158, 11, 0.35);
                            }
                            .badge-creator {
                                box-shadow: 0 0 10px rgba(59, 130, 246, 0.35);
                            }
                            .replied-message {
                                transition: color 0.15s ease, opacity 0.15s ease;
                                opacity: 0.88;
                            }
                            .replied-message:hover {
                                opacity: 1;
                            }
                            .hero-title h1 {
                                filter: drop-shadow(0 0 12px rgba(0, 176, 244, 0.28));
                            }
                            video {
                                border-radius: 8px;
                                border: 1px solid rgba(0, 176, 244, 0.25);
                                box-shadow: 0 8px 24px rgba(0, 10, 25, 0.5);
                            }
                            /* AURORA & DETAIL POLISH PACK */
                            @keyframes auroraFloat {
                                0%, 100% { opacity: 0.55; transform: translateY(0px); }
                                50% { opacity: 0.9; transform: translateY(4px); }
                            }
                            .hero-header::before {
                                content: '';
                                position: absolute;
                                inset: 0;
                                background: radial-gradient(ellipse 60% 100% at 50% 0%, rgba(0, 176, 244, 0.14), transparent);
                                pointer-events: none;
                                animation: auroraFloat 6s ease-in-out infinite;
                            }
                            .d-emoji {
                                transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
                            }
                            .d-emoji:hover {
                                transform: scale(1.22);
                            }
                            .embed-footer {
                                padding-top: 10px;
                                border-top: 1px solid rgba(0, 176, 244, 0.12);
                            }
                            .embed-author {
                                padding-bottom: 6px;
                                border-bottom: 1px solid rgba(0, 176, 244, 0.1);
                            }
                            .status-badge.badge-edited {
                                background: rgba(0, 176, 244, 0.08);
                                border: 1px solid rgba(0, 176, 244, 0.22);
                                color: #7dd3fc;
                                padding: 1px 6px;
                                border-radius: 9999px;
                            }
                            .status-badge.badge-deleted {
                                box-shadow: 0 0 10px rgba(239, 68, 68, 0.2);
                            }
                            .msg-author-name {
                                transition: filter 0.15s ease;
                            }
                            .msg-author-name:hover {
                                filter: brightness(1.2);
                            }
                            /* ESPORTS HUD CORNERS & INTERACTION PACK */
                            .roster-sidebar, .chat-wrapper {
                                position: relative;
                                box-shadow:
                                    0 16px 40px rgba(0, 8, 22, 0.65),
                                    inset 0 1px 0 rgba(0, 176, 244, 0.18);
                            }
                            .roster-player-item {
                                position: relative;
                                overflow: hidden;
                            }
                            .roster-player-item::before {
                                content: '';
                                position: absolute;
                                left: 0;
                                top: 20%;
                                bottom: 20%;
                                width: 3px;
                                border-radius: 0 4px 4px 0;
                                background: #00b0f4;
                                opacity: 0;
                                transition: opacity 0.2s ease, top 0.2s ease, bottom 0.2s ease;
                            }
                            .roster-player-item:hover::before,
                            .roster-player-item.active::before {
                                opacity: 1;
                                top: 10%;
                                bottom: 10%;
                            }
                            .roster-player-item.active {
                                box-shadow: 0 0 18px rgba(0, 176, 244, 0.22);
                            }
                            .channel-mention {
                                background: rgba(0, 176, 244, 0.14);
                                color: #38bdf8;
                                border: 1px solid rgba(0, 176, 244, 0.3);
                                padding: 1px 6px;
                                border-radius: 5px;
                                font-weight: 600;
                            }
                            .scroll-nav {
                                animation: fadeSlideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) 0.2s both;
                            }
                            .empty-state {
                                padding: 48px 20px;
                                text-align: center;
                                color: var(--text-muted);
                                font-size: 14px;
                                border: 1px dashed rgba(0, 176, 244, 0.22);
                                border-radius: 12px;
                                margin: 20px;
                                background: rgba(0, 176, 244, 0.03);
                            }
                            .hero-title .sub {
                                display: inline-flex;
                                align-items: center;
                                gap: 6px;
                            }
                            .hero-title .sub::before {
                                content: '';
                                width: 6px;
                                height: 6px;
                                border-radius: 50%;
                                background: #00b0f4;
                                box-shadow: 0 0 8px rgba(0, 176, 244, 0.85);
                                display: inline-block;
                            }
                            /* PRO ESPORTS VISUAL & ANIMATION PACK */
                            @keyframes cyanBorderPulse {
                                0%, 100% { border-color: rgba(0, 176, 244, 0.22); }
                                50% { border-color: rgba(0, 176, 244, 0.45); }
                            }
                            @keyframes floatSlow {
                                0%, 100% { transform: translateY(0px); }
                                50% { transform: translateY(-4px); }
                            }
                            .hero-logo {
                                position: relative;
                            }
                            .hero-logo::after {
                                content: '';
                                position: absolute;
                                inset: -2px;
                                border-radius: 14px;
                                border: 1px solid rgba(0, 176, 244, 0.45);
                                pointer-events: none;
                                animation: cyanBorderPulse 3s ease-in-out infinite;
                            }
                            .msg-timestamp {
                                font-size: 11px;
                                color: rgba(147, 197, 253, 0.65);
                                transition: color 0.15s ease;
                            }
                            .message-group:hover .msg-timestamp {
                                color: rgba(147, 197, 253, 0.95);
                            }
                            .msg-compact-time {
                                font-family: 'JetBrains Mono', monospace;
                                font-size: 10.5px;
                                color: rgba(147, 197, 253, 0.45);
                            }
                            .message-row:hover .msg-compact-time {
                                color: #38bdf8;
                            }
                            .team1-tag {
                                box-shadow: inset 0 0 18px rgba(0, 176, 244, 0.08);
                            }
                            .team2-tag {
                                box-shadow: inset 0 0 18px rgba(239, 68, 68, 0.08);
                            }
                            .roster-team-title {
                                transition: transform 0.2s ease, box-shadow 0.2s ease;
                            }
                            .roster-team:hover .roster-team-title {
                                transform: translateX(2px);
                            }
                            .search-box-wrap input::placeholder {
                                color: rgba(147, 197, 253, 0.55);
                            }
                            .filter-chip svg {
                                transition: transform 0.2s ease;
                            }
                            .filter-chip:hover svg {
                                transform: scale(1.15);
                            }
                            .scroll-btn svg {
                                transition: transform 0.2s ease;
                            }
                            .scroll-btn:hover svg {
                                transform: scale(1.15);
                            }
                            .discord-embed {
                                position: relative;
                                overflow: hidden;
                            }
                            .discord-embed::before {
                                content: '';
                                position: absolute;
                                top: 0;
                                left: 0;
                                right: 0;
                                height: 1px;
                                background: linear-gradient(90deg, var(--embed-color, #00b0f4), transparent 70%);
                                opacity: 0.6;
                                pointer-events: none;
                            }
                            .embed-description {
                                color: #e2e8f0;
                                line-height: 1.55;
                            }
                            .embed-footer {
                                color: rgba(147, 197, 253, 0.75);
                            }
                            .mention-avatar {
                                border: 1px solid rgba(0, 176, 244, 0.4);
                            }
                            .roster-name {
                                letter-spacing: 0.01em;
                            }
                            .pill-msgs {
                                background: rgba(0, 176, 244, 0.08);
                                color: #bae6fd;
                                border: 1px solid rgba(0, 176, 244, 0.22);
                            }
                            @media (max-width: 900px) {
                                .layout-container {
                                    flex-direction: column;
                                }
                                .roster-sidebar {
                                    width: 100%;
                                    position: static;
                                    max-height: none;
                                }
                            }
                            @media (prefers-reduced-motion: reduce) {
                                *, *::before, *::after {
                                    animation-duration: 0.01ms !important;
                                    transition-duration: 0.01ms !important;
                                }
                            }
                        </style>
                    </head>
                    <body>
                        <div id="scroll-progress"></div>
                        <!-- BARRA SUPERIOR HERO -->
                        <header class="hero-header">
                            <div class="hero-inner">
                                <div class="hero-brand">
                                    <div class="hero-logo">
                                        <img src="${escapeHtml(brandLogoUrl)}" alt="Logo" loading="eager">
                                    </div>
                                    <div class="hero-title">
                                        <h1>REAL STYLE • ${matchTitle}</h1>
                                        <div class="sub">Fecha de partida: ${dateStr}</div>
                                    </div>
                                </div>
                                <div class="hero-badges">
                                    <span class="pill-badge pill-mode"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg> ${modeText}</span>
                                    ${winnerText ? `<span class="pill-badge pill-winner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg> Ganador: ${escapeHtml(winnerText)}</span>` : ''}
                                    <span class="pill-badge pill-msgs"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg> ${totalMessages} mensajes</span>
                                    <button type="button" class="pill-badge pill-mode" id="copy-link-btn" onclick="copyMatchLink()" style="cursor:pointer;font-family:inherit;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg> Copiar enlace</button>
                                </div>
                            </div>
                        </header>

                        <!-- CONTENEDOR PRINCIPAL: ROSTER + CHAT -->
                        <div class="layout-container">
                            <!-- BARRA LATERAL (ROSTER DE PARTICIPANTES) -->
                            <aside class="roster-sidebar">
                                <div class="roster-header">
                                    <span style="display:inline-flex;align-items:center;gap:6px;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#00b0f4" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg> Participantes</span>
                                    <span>Click para filtrar</span>
                                </div>

                                <!-- EQUIPO 1 -->
                                <div class="roster-team">
                                    <div class="roster-team-title team1-tag"><span class="team-dot team-dot-blue"></span> Equipo 1 (${rosterTeam1.length}) ${/equipo\s*1/i.test(winnerText || '') ? '<span style="margin-left:auto;color:#fbbf24;font-size:10.5px;font-weight:700;display:inline-flex;align-items:center;gap:4px;"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg> Ganador</span>' : ''}</div>
                                    <div class="roster-players-list">
                                        ${rosterTeam1.map(id => {
                                            const u = usersMap[id] || { name: `Usuario ${id}`, avatar: 'https://cdn.discordapp.com/embed/avatars/0.png' };
                                            const isMvp = rosterMvp === id;
                                            const isCreator = rosterCreator === id;
                                            return `
                                            <div class="roster-player-item" data-player-id="${escapeHtml(id)}" onclick="filterByPlayer('${escapeHtml(id)}')">
                                                <img class="roster-avatar" src="${escapeHtml(u.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png')}" alt="">
                                                <div class="roster-info">
                                                    <div class="roster-name">${escapeHtml(u.name || id)}</div>
                                                    <div class="roster-badges-chip">
                                                        ${isMvp ? '<span class="badge-mvp"><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> MVP</span>' : ''}
                                                        ${isCreator ? '<span class="badge-creator"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg> Creador</span>' : ''}
                                                    </div>
                                                </div>
                                            </div>
                                            `;
                                        }).join('') || '<div style="font-size: 12px; color: #72767d; padding: 4px;">No registrado</div>'}
                                    </div>
                                </div>

                                <!-- EQUIPO 2 -->
                                <div class="roster-team">
                                    <div class="roster-team-title team2-tag"><span class="team-dot team-dot-red"></span> Equipo 2 (${rosterTeam2.length}) ${/equipo\s*2/i.test(winnerText || '') ? '<span style="margin-left:auto;color:#fbbf24;font-size:10.5px;font-weight:700;display:inline-flex;align-items:center;gap:4px;"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg> Ganador</span>' : ''}</div>
                                    <div class="roster-players-list">
                                        ${rosterTeam2.map(id => {
                                            const u = usersMap[id] || { name: `Usuario ${id}`, avatar: 'https://cdn.discordapp.com/embed/avatars/0.png' };
                                            const isMvp = rosterMvp === id;
                                            const isCreator = rosterCreator === id;
                                            return `
                                            <div class="roster-player-item" data-player-id="${escapeHtml(id)}" onclick="filterByPlayer('${escapeHtml(id)}')">
                                                <img class="roster-avatar" src="${escapeHtml(u.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png')}" alt="">
                                                <div class="roster-info">
                                                    <div class="roster-name">${escapeHtml(u.name || id)}</div>
                                                    <div class="roster-badges-chip">
                                                        ${isMvp ? '<span class="badge-mvp"><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> MVP</span>' : ''}
                                                        ${isCreator ? '<span class="badge-creator"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg> Creador</span>' : ''}
                                                    </div>
                                                </div>
                                            </div>
                                            `;
                                        }).join('') || '<div style="font-size: 12px; color: #72767d; padding: 4px;">No registrado</div>'}
                                    </div>
                                </div>
                            </aside>

                            <!-- FEED DE CHAT TIPO DISCORD -->
                            <main class="chat-wrapper">
                                <div class="chat-toolbar">
                                    <div class="toolbar-top">
                                        <div class="chat-channel-name">
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#00b0f4" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="9" x2="20" y2="9"></line><line x1="4" y1="15" x2="20" y2="15"></line><line x1="10" y1="3" x2="8" y2="21"></line><line x1="16" y1="3" x2="14" y2="21"></line></svg>
                                            hilo-de-partida
                                        </div>
                                        <div class="search-box-wrap">
                                            <span class="search-icon" style="display:inline-flex;color:#38bdf8;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg></span>
                                            <input type="text" id="searchInput" placeholder="Buscar mensajes..." oninput="handleSearch(this.value)">
                                        </div>
                                    </div>

                                    <div class="filter-chips">
                                        <span class="filter-chip active" id="chip-all" onclick="setFilter('all')">Todos</span>
                                        <span class="filter-chip" id="chip-deleted" onclick="setFilter('deleted')"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg> Solo Eliminados</span>
                                        <span class="filter-chip" id="chip-edited" onclick="setFilter('edited')"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg> Solo Editados</span>
                                        <span class="filter-chip" id="chip-media" onclick="setFilter('media')"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg> Fotos/Videos</span>
                                        <span class="filter-chip" id="chip-bot" onclick="toggleBotFilter()"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg> Ocultar Bot</span>
                                        <span id="activePlayerNotice" style="font-size: 12px; color: #00b0f4; font-weight: 700; margin-left: auto; display: none;">
                                            Filtrado por jugador <a href="javascript:void(0)" onclick="clearPlayerFilter()" style="color: #f87171; text-decoration: none; margin-left: 4px;">✕ Quitar</a>
                                        </span>
                                    </div>
                                </div>

                                <div class="messages-feed" id="messagesFeed">
                                    ${messagesHtml}
                                </div>
                            </main>
                        </div>

                        <!-- BOTONES FLOTANTES DE DESPLAZAMIENTO -->
                        <div class="scroll-nav">
                            <button class="scroll-btn" onclick="scrollToTop()" title="Ir al primer mensaje" aria-label="Ir al primer mensaje"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg></button>
                            <button class="scroll-btn" onclick="scrollToBottom()" title="Ir al último mensaje" aria-label="Ir al último mensaje"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>
                        </div>

                        <!-- LIGHTBOX MODAL PARA FOTOS/VIDEOS -->
                        <div class="lightbox-modal" id="lightboxModal" onclick="closeLightbox(event)">
                            <div class="lightbox-close" onclick="closeLightbox(event)">✕</div>
                            <img class="lightbox-img" id="lightboxImg" src="" alt="Vista previa">
                        </div>

                        <footer class="page-footer">
                            REAL STYLE COMMUNITY • DESARROLLADO POR PINEDA
                        </footer>

                        <!-- SCRIPTS INTERACTIVOS CLIENT-SIDE -->
                        <script>
                            let currentFilter = 'all';
                            let hideBot = false;
                            let activePlayerId = null;
                            let searchKeyword = '';

                            function applyAllFilters() {
                                const rows = document.querySelectorAll('.message-row');
                                const q = searchKeyword.toLowerCase().trim();

                                rows.forEach(row => {
                                    const text = (row.innerText || '').toLowerCase();
                                    const authorId = row.getAttribute('data-author-id') || '';
                                    const isBot = row.getAttribute('data-is-bot') === '1';
                                    const isDeleted = row.getAttribute('data-is-deleted') === '1';
                                    const isEdited = row.getAttribute('data-is-edited') === '1';
                                    const hasMedia = row.getAttribute('data-has-media') === '1';

                                    let visible = true;

                                    if (hideBot && isBot) visible = false;
                                    if (activePlayerId && authorId !== activePlayerId) visible = false;

                                    if (currentFilter === 'deleted' && !isDeleted) visible = false;
                                    if (currentFilter === 'edited' && !isEdited) visible = false;
                                    if (currentFilter === 'media' && !hasMedia) visible = false;

                                    if (q && !text.includes(q)) visible = false;

                                    row.style.display = visible ? 'flex' : 'none';
                                });
                            }

                            function setFilter(filterType) {
                                currentFilter = filterType;
                                document.querySelectorAll('.filter-chip').forEach(c => {
                                    if (c.id !== 'chip-bot') c.classList.remove('active');
                                });
                                const activeChip = document.getElementById('chip-' + filterType);
                                if (activeChip) activeChip.classList.add('active');
                                applyAllFilters();
                            }

                            function toggleBotFilter() {
                                hideBot = !hideBot;
                                const chip = document.getElementById('chip-bot');
                                if (chip) {
                                    if (hideBot) {
                                        chip.classList.add('active');
                                        chip.innerText = '🤖 Bot Oculto';
                                    } else {
                                        chip.classList.remove('active');
                                        chip.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg> Ocultar Bot';
                                    }
                                }
                                applyAllFilters();
                            }

                            function filterByPlayer(playerId) {
                                if (activePlayerId === playerId) {
                                    clearPlayerFilter();
                                    return;
                                }
                                activePlayerId = playerId;
                                document.querySelectorAll('.roster-player-item').forEach(el => {
                                    el.classList.toggle('active', el.getAttribute('data-player-id') === playerId);
                                });
                                const notice = document.getElementById('activePlayerNotice');
                                if (notice) notice.style.display = 'inline';
                                applyAllFilters();
                            }

                            function clearPlayerFilter() {
                                activePlayerId = null;
                                document.querySelectorAll('.roster-player-item').forEach(el => el.classList.remove('active'));
                                const notice = document.getElementById('activePlayerNotice');
                                if (notice) notice.style.display = 'none';
                                applyAllFilters();
                            }

                            function handleSearch(val) {
                                searchKeyword = val;
                                applyAllFilters();
                            }

                            function copyMatchLink() {
                                if (navigator.clipboard) {
                                    navigator.clipboard.writeText(window.location.href).then(() => {
                                        const btn = document.getElementById('copy-link-btn');
                                        if (btn) {
                                            const orig = btn.innerHTML;
                                            btn.innerHTML = '¡Enlace copiado!';
                                            setTimeout(() => { btn.innerHTML = orig; }, 1800);
                                        }
                                    });
                                }
                            }
                            window.addEventListener('scroll', () => {
                                const h = document.documentElement;
                                const pct = (h.scrollTop / (h.scrollHeight - h.clientHeight || 1)) * 100;
                                const bar = document.getElementById('scroll-progress');
                                if (bar) bar.style.width = Math.min(100, Math.max(0, pct)) + '%';
                            }, { passive: true });
                            document.addEventListener('keydown', (e) => {
                                if (e.key === 'Escape') closeLightbox();
                                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                                    e.preventDefault();
                                    const inp = document.querySelector('.search-box-wrap input');
                                    if (inp) inp.focus();
                                }
                            });
                            function scrollToTop() {
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }

                            function scrollToBottom() {
                                window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
                            }

                            function jumpToMessage(msgId) {
                                const target = document.getElementById(msgId);
                                if (target) {
                                    target.style.display = 'flex';
                                    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                    target.classList.add('highlighted');
                                    setTimeout(() => target.classList.remove('highlighted'), 2000);
                                }
                            }

                            // LIGHTBOX
                            function openLightbox(url) {
                                const modal = document.getElementById('lightboxModal');
                                const img = document.getElementById('lightboxImg');
                                if (modal && img) {
                                    img.src = url;
                                    modal.classList.add('active');
                                }
                            }

                            function closeLightbox(e) {
                                if (e.target.id === 'lightboxModal' || e.target.classList.contains('lightbox-close')) {
                                    const modal = document.getElementById('lightboxModal');
                                    if (modal) modal.classList.remove('active');
                                }
                            }

                            document.addEventListener('keydown', (e) => {
                                if (e.key === 'Escape') {
                                    const modal = document.getElementById('lightboxModal');
                                    if (modal) modal.classList.remove('active');
                                }
                            });
                        </script>
                    </body>
                    </html>
                    `;

                    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
                    res.end(finalHtml);
                } catch (parseErr) {
                    console.error('[Transcript Server] Error parseando JSON:', parseErr);
                    res.writeHead(500, {'Content-Type': 'text/html; charset=utf-8'});
                    res.end('<body style="background:#0f1015;color:#fff;text-align:center;padding:50px;"><h1>Error interno</h1><p>El archivo de la partida está dañado.</p></body>');
                }
        } else {
            res.writeHead(404).end('Not found');
        }
};
