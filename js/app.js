// Variables globales
let meds = JSON.parse(localStorage.getItem('medsMC2') || '{}');
let foto = '';
let alarmaOn = false;
let medsActuales = [];
let horaActual = '';
let intervalo = null;
let audioCtx = null;
let pestañaActual = 'dispositivo';
let medColors = {};
let editingTimeData = null;
let checkInterval = null;
let wakeLock = null;
const SILENCE_URL = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAARKwAARKwAAAEAAABkYXRhAgAAAAAA';

const $ = id => document.getElementById(id);
const upper = t => t ? t.toString().toUpperCase().trim() : '';
if (new URLSearchParams(window.location.search).get('sim') === '1') {
    document.body.classList.add('sim-mode');
}

const UI_SVG = {
    check: '<svg class="ui-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    alarm: '<svg class="ui-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/></svg>',
    timer: '<svg class="ui-ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M9 2h6"/></svg>',
    pin: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
    pill: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/></svg>',
    trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    calendar: '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    close: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    bell: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    heroSun: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="4.5" fill="rgba(251,191,36,0.22)"/><line x1="12" y1="2.5" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="21.5"/><line x1="2.5" y1="12" x2="5" y2="12"/><line x1="19.2" y1="12" x2="21.5" y2="12"/><line x1="5.3" y1="5.3" x2="7.1" y2="7.1"/><line x1="16.9" y1="16.9" x2="18.7" y2="18.7"/><line x1="18.7" y1="5.3" x2="16.9" y2="7.1"/><line x1="7.1" y1="16.9" x2="5.3" y2="18.7"/></svg>',
    heroPhone: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#34D399" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
    heroTimer: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#60A5FA" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/></svg>',
    heroFlashlight: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#FBBF24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12z"/><line x1="6" y1="6" x2="18" y2="6"/><circle cx="12" cy="14" r="1.3" fill="#FBBF24"/></svg>',
    heroSos: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#FCA5A5" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="rgba(239,68,68,0.2)"/><line x1="12" y1="8" x2="12" y2="12.5"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
};

function formatTime12hParts(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return { time: hhmm || '--:--', ampm: '', full: hhmm || '--:--' };
    const [hStr, mStr] = hhmm.split(':');
    const h24 = parseInt(hStr, 10);
    if (Number.isNaN(h24)) return { time: hhmm, ampm: '', full: hhmm };
    const ampm = h24 < 12 ? 'AM' : 'PM';
    const h12 = (h24 % 12) || 12;
    const time = `${h12}:${mStr}`;
    return { time, ampm, full: `${time} ${ampm}` };
}

function formatTime12h(hhmm) {
    return formatTime12hParts(hhmm).full;
}

function formatSpokenTime12h(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return hhmm || '';
    const [hStr, mStr] = hhmm.split(':');
    const h24 = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    if (Number.isNaN(h24) || Number.isNaN(m)) return hhmm;
    const h12 = (h24 % 12) || 12;
    const period = h24 === 0 ? 'de la madrugada' : h24 < 12 ? 'de la mañana' : h24 === 12 ? 'del mediodía' : h24 < 20 ? 'de la tarde' : 'de la noche';
    return m === 0 ? `${h12} en punto ${period}` : `${h12} y ${m} ${period}`;
}

// Definiciones explícitas de UI para evitar ReferenceErrors
const nombre = $('nombre'), paciente = $('paciente'), cant = $('cant'), hora = $('hora'), lista = $('lista'), empty = $('empty');
const detailModal = $('detailModal'), editTimeModal = $('editTimeModal'), calModal = $('calModal'), addTimeModal = $('addTimeModal');
const photoZone = $('photoZone'), photoPreview = $('photoPreview');

const isSoundEnabled = () => true;
const isVoiceEnabled = () => true;

// CORRECCIÓN 1: Sistema de alarmas mejorado
function initializeAlarmSystem() {
    console.log('🔔 Inicializando sistema de alarmas mejorado...');
    showToast('Sistema activo', 'Vigilando tus alarmas cada 10s', 'info');

    requestNotificationPermissions();
    setupBackgroundSync();

    checkAlarms();
    if (checkInterval) clearInterval(checkInterval);
    checkInterval = setInterval(checkAlarms, 10000); // Más frecuente: cada 10 segundos

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('click', handleUserInteraction);
}


function setupBackgroundSync() {
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
        navigator.serviceWorker.ready.then(registration => {
            registration.sync.register('alarm-check').then(() => {
                console.log('🔄 Background Sync registrado');
            }).catch(err => {
                console.log('❌ Background Sync no disponible:', err);
            });
        });
    }
}

function handleVisibilityChange() {
    if (!document.hidden) {
        // Cuando la app vuelve a ser visible, verificar alarmas inmediatamente
        checkAlarms();
    }
}

function handleUserInteraction() {
    // LLAVE MAESTRA: Desbloqueamos el audio del sistema con el primer toque del usuario
    try {
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
    } catch (e) {
        console.error('Error inicializando audio:', e);
    }

    const audio = $('audio');

    // Intento de pre-reproducción para ganar permisos en iOS
    if (audio) {
        audio.volume = 0.01;
        audio.play().then(() => { audio.pause(); }).catch(() => { });
    }

    if (medsActuales.length > 0 && alarmaOn && !intervalo && !('speechSynthesis' in window && speechSynthesis.speaking)) {
        playAlarmSound();
    }
}



function requestNotificationPermissions() {
    if ('Notification' in window) {
        if (Notification.permission === 'default') {
            Notification.requestPermission().then(permission => {
                console.log('🔔 Permiso de notificaciones:', permission);
            });
        }
    }

    // Solicitar permisos de audio también
    if ('mediaSession' in navigator) {
        navigator.mediaSession.setActionHandler('play', () => {
            playAlarmSound();
        });
    }
}

let confirmedTodaySet = new Set();

function getDeviceNowHHMM() {
    const now = new Date();
    if (activeDeviceTimezone) {
        try {
            const parts = new Intl.DateTimeFormat('en-GB', {
                timeZone: activeDeviceTimezone,
                hour: '2-digit', minute: '2-digit', hour12: false
            }).formatToParts(now);
            const getP = t => parts.find(p => p.type === t)?.value || '00';
            const hNum = parseInt(getP('hour'), 10) % 24;
            return `${String(hNum).padStart(2, '0')}:${getP('minute')}`;
        } catch { }
    }
    return now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
}

function checkAlarms() {
    const currentTime = getDeviceNowHHMM();

    // Log visible para depuración
    console.log("⏱️ Verificando:", currentTime);

    if (confirmedTodaySet.has(currentTime)) return;

    medsActuales = [];
    let alarmTriggered = false;

    Object.keys(meds).forEach(id => {
        const m = meds[id];
        if (!m || !m.horas) return;

        m.horas.forEach(h => {
            if (currentTime === h.h) {
                const yaAgregado = medsActuales.some(med => med.id === id);
                if (!yaAgregado) {
                    medsActuales.push({
                        id: id,
                        paciente: m.paciente,
                        nombre: m.nombre,
                        cantidad: h.cant,
                        foto: m.foto
                    });
                    alarmTriggered = true;
                }
            }
        });
    });

    if (alarmTriggered && medsActuales.length > 0) {
        // Evitar que suene varias veces en el mismo minuto
        const key = 'alarm_' + currentTime;
        if (sessionStorage.getItem(key)) return;

        sessionStorage.setItem(key, 'true');
        horaActual = currentTime;

        console.log("🚨 ACTIVANDO ALARMA:", currentTime);

        // Notificar al sistema
        showLockScreenNotification();

        // Mostrar directamente en la pantalla del dispositivo NENNO KIN
        showAlert();
    }
}


function getMinutesDifference(time1, time2) {
    const [h1, m1] = time1.split(':').map(Number);
    const [h2, m2] = time2.split(':').map(Number);
    return (h1 * 60 + m1) - (h2 * 60 + m2);
}

function showLockScreenNotification() {
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
        console.log('⚠️ SW no disponible para notificación de bloqueo');
        return;
    }

    try {
        const pacientes = [...new Set(medsActuales.map(m => m.paciente))];
        let title = 'Alarma';
        let body = `Hola. Es hora de tu aviso programado.`;

        if (pacientes.length === 1) {
            title = `Alarma para ${upper(pacientes[0])}`;
        }

        // Enviar mensaje al Service Worker para que él muestre la notificación
        navigator.serviceWorker.controller.postMessage({
            type: 'TRIGGER_ALARM',
            title: title,
            body: body,
            time: horaActual,
            meds: medsActuales
        });

        // Intentar sonido forzado local también
        if (isSoundEnabled()) {
            setTimeout(() => {
                playAlarmSoundForced();
            }, 1000);
        }
    } catch (error) {
        console.error('Error enviando notificación al SW:', error);
    }
}

function playAlarmSoundForced() {
    try {
        console.log('🔊 Forzando sonido de alarma...');

        // Crear audio en contexto de usuario
        const audio = new Audio();
        audio.src = 'https://assets.mixkit.co/sfx/preview/mixkit-alarm-digital-clock-beep-989.mp3';
        audio.volume = getConfiguredVolume();
        audio.loop = false;

        // Configurar para reproducción en segundo plano
        audio.setAttribute('data-alarm', 'true');

        // Intentar reproducir inmediatamente
        const playPromise = audio.play();
        if (playPromise !== undefined) {
            playPromise.catch(e => {
                console.log('⚠️ Error en reproducción forzada:', e);
            });
        }
    } catch (error) {
        console.error('❌ Error en sonido forzado:', error);
    }
}

// CORRECCIÓN 2: Sonido de alarma mejorado
function getConfiguredVolume() {
    return 0.9;
}

function playTrumpetNote(ctx, freq, startTime, duration, volume) {
    if (volume <= 0) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    // Brass-like blend: bright sawtooth + warm triangle slightly detuned
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, startTime);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 1.003, startTime);

    // Brass embouchure filter sweep
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.5, startTime);
    filter.frequency.setValueAtTime(550, startTime);
    filter.frequency.exponentialRampToValueAtTime(2400, startTime + 0.06);
    filter.frequency.exponentialRampToValueAtTime(1400, startTime + duration);

    // Smooth trumpet attack & sustain proportional to slider (0% -> 100%)
    const peak = Math.min(0.75, volume * 0.65);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.035);
    gain.gain.setValueAtTime(peak * 0.85, startTime + duration * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.03);
    osc2.stop(startTime + duration + 0.03);
}

async function ensureAudioReady() {
    if (!audioCtx || audioCtx.state === 'closed') {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        try {
            await audioCtx.resume();
        } catch (e) {
            console.warn('No se pudo reanudar AudioContext:', e);
        }
    }
    return audioCtx;
}

async function playTrumpetFanfare(volume) {
    const ctx = await ensureAudioReady();
    const now = ctx.currentTime + 0.02;
    // Fanfarria musical clara y cálida (Do5 - Mi5 - Sol5 - Do6)
    const notes = [
        { freq: 523.25, offset: 0.00, dur: 0.16 },
        { freq: 659.25, offset: 0.18, dur: 0.16 },
        { freq: 783.99, offset: 0.36, dur: 0.18 },
        { freq: 1046.50, offset: 0.56, dur: 0.52 }
    ];

    notes.forEach(n => playTrumpetNote(ctx, n.freq, now + n.offset, n.dur, volume));
}

function playAlarmSound() {
    if (!isSoundEnabled()) return;

    console.log('� DISPARANDO SIRENA DE ALTA PRIORIDAD');
    alarmaOn = true;

    try {
        const triggerFanfare = () => {
            if (!alarmaOn) return;
            playTrumpetFanfare(getConfiguredVolume());
            if ('vibrate' in navigator) navigator.vibrate([180, 90, 180]);
        };

        if (intervalo) clearInterval(intervalo);
        triggerFanfare();
        intervalo = setInterval(triggerFanfare, 2600);

        if ('mediaSession' in navigator) {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: 'Alarma programada',
                artist: 'NENNO KIN Activo'
            });
            navigator.mediaSession.playbackState = 'playing';
        }
    } catch (e) {
        console.error('Fallo en sonido de aviso:', e);
    }
}




function tryPlayAlternativeSound() {
    console.log('🔄 Intentando método alternativo de sonido...');

    // Crear múltiples elementos de audio para mayor compatibilidad
    const audioElements = [];

    for (let i = 0; i < 3; i++) {
        const audio = new Audio();
        audio.src = 'https://assets.mixkit.co/sfx/preview/mixkit-alarm-digital-clock-beep-989.mp3';
        audio.volume = getConfiguredVolume() * 0.5;
        audio.loop = false;
        audioElements.push(audio);

        // Intentar reproducir cada uno con un pequeño retraso
        setTimeout(() => {
            audio.play().catch(e => console.log('Audio alternativo falló'));
        }, i * 200);
    }

    alarmaOn = true;

    // Configurar intervalo para repetir
    if (intervalo) clearInterval(intervalo);
    intervalo = setInterval(() => {
        audioElements.forEach(audio => {
            audio.currentTime = 0;
            audio.play().catch(() => { });
        });
    }, 3000);
}

function stopAlarm() {
    alarmaOn = false;

    if (intervalo) {
        clearInterval(intervalo);
        intervalo = null;
    }

    const audio = $('audio');
    if (audio) {
        audio.pause();
        audio.currentTime = 0;
    }

    // Detener todos los elementos de audio alternativos
    document.querySelectorAll('audio[data-alarm]').forEach(a => {
        a.pause();
        a.currentTime = 0;
    });

    stopNenoSpeech();

    if ('speechSynthesis' in window) {
        speechSynthesis.cancel();
    }
}

function scoreSpanishVoice(v) {
    if (!v || !v.lang || !v.lang.toLowerCase().startsWith('es')) return -1000;
    const name = (v.name || '').toLowerCase();
    let score = 10;
    if (name.includes('natural') || name.includes('neural') || name.includes('online')) score += 100;
    if (name.includes('siri')) score += 80;
    if (name.includes('enhanced') || name.includes('premium') || name.includes('mejorada')) score += 70;
    if (name.includes('google')) score += 50;
    if (['paulina', 'mónica', 'monica', 'luciana', 'marisol', 'isabela', 'sofia', 'sofía', 'helena'].some(n => name.includes(n))) score += 25;
    if (!v.localService) score += 15;
    if (name.includes('compact') || name.includes('espeak')) score -= 40;
    return score;
}

function getSortedSpanishVoices() {
    if (!('speechSynthesis' in window) || !speechSynthesis.getVoices) return [];
    const sorted = speechSynthesis.getVoices()
        .filter(v => v.lang && v.lang.toLowerCase().startsWith('es'))
        .sort((a, b) => scoreSpanishVoice(b) - scoreSpanishVoice(a));

    const seen = new Set();
    return sorted.filter(v => {
        const key = (v.name || '').trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

function pickBestSpanishVoice() {
    const voices = getSortedSpanishVoices();
    return voices[0] || null;
}

function applyNaturalVoiceSettings(u) {
    const best = pickBestSpanishVoice();
    if (best) u.voice = best;
    u.lang = best ? best.lang : 'es-ES';
    u.rate = 0.96;
    u.pitch = 1.03;
    u.volume = getConfiguredVolume();
}

async function playVoiceReminder() {
    if (!isVoiceEnabled()) {
        if (isSoundEnabled() && alarmaOn) playAlarmSound();
        return;
    }

    stopNenoSpeech();

    const pacientes = [...new Set(medsActuales.map(m => m.paciente))];
    let msg = '';

    if (pacientes.length === 1) {
        const paciente = pacientes[0];
        const medicamentos = medsActuales.filter(m => m.paciente === paciente);
        msg = `Hola ${paciente}. Son las ${formatSpokenTime12h(horaActual)}. `;

        if (medicamentos.length === 1) {
            msg += `Es momento de tomar ${medicamentos[0].nombre}, ${medicamentos[0].cantidad} ${medicamentos[0].cantidad === 1 ? 'pastilla' : 'pastillas'}.`;
        } else {
            msg += `Es momento de tomar tus ${medicamentos.length} medicamentos: `;
            msg += medicamentos.map((med, index) => {
                const connector = index === medicamentos.length - 1 ? ' y ' :
                    index === 0 ? '' : ', ';
                return `${connector}${med.nombre}, ${med.cantidad} ${med.cantidad === 1 ? 'pastilla' : 'pastillas'}`;
            }).join('') + '.';
        }
    } else {
        msg = `Son las ${formatSpokenTime12h(horaActual)}. Es hora de medicación para `;
        msg += pacientes.map((paciente, index) => {
            const medicamentos = medsActuales.filter(m => m.paciente === paciente);
            const connector = index === pacientes.length - 1 ? ' y ' :
                index === 0 ? '' : ', ';

            if (medicamentos.length === 1) {
                return `${connector}${paciente}: ${medicamentos[0].nombre}, ${medicamentos[0].cantidad} ${medicamentos[0].cantidad === 1 ? 'pastilla' : 'pastillas'}`;
            } else {
                const medicamentosStr = medicamentos.map(med =>
                    `${med.nombre}, ${med.cantidad} ${med.cantidad === 1 ? 'pastilla' : 'pastillas'}`)
                    .join(' y ');
                return `${connector}${paciente}: ${medicamentosStr}`;
            }
        }).join('') + '.';
    }

    await speakWithNeno(msg, 'med');
    if (isSoundEnabled() && alarmaOn && !intervalo) {
        playAlarmSound();
    }
}

let deviceMedQueue = [];
let deviceMedIndex = 0;
let latestDeviceSummary = '';
let activeDeviceTimezone = localStorage.getItem('nenoDeviceTz') || '';

function renderDeviceMedPage() {
    const screen = $('deviceScreen');
    if (!screen || !deviceMedQueue.length) return;
    const item = deviceMedQueue[deviceMedIndex];
    if ($('deviceMedPager')) $('deviceMedPager').textContent = `${deviceMedIndex + 1} de ${deviceMedQueue.length}`;
    if ($('deviceMedTime')) $('deviceMedTime').textContent = formatTime12h(item.hora);
    if ($('deviceMedName')) $('deviceMedName').textContent = upper(item.nombre);
    const unidad = item.cant === 1 ? 'pastilla' : 'pastillas';
    if ($('deviceMedQty')) $('deviceMedQty').textContent = `${item.cant} ${unidad}`;
    if ($('deviceMedConfirmBtn')) {
        $('deviceMedConfirmBtn').innerHTML = deviceMedIndex < deviceMedQueue.length - 1
            ? `${UI_SVG.check}<span>Siguiente (${deviceMedIndex + 1}/${deviceMedQueue.length})</span>`
            : `${UI_SVG.check}<span>Ya la tomé</span>`;
    }
}

// Alerta visual directa en la pantalla de 1.83" de NENNO KIN (con trompeta + Voz de NENNO)
function showAlert() {
    if (!medsActuales.length) return;

    deviceMedQueue = medsActuales.map(med => ({
        hora: horaActual,
        nombre: med.nombre,
        cant: med.cantidad,
        paciente: med.paciente || 'MAMÁ'
    }));
    deviceMedIndex = 0;

    if (pestañaActual !== 'dispositivo') {
        cambiarPestaña('dispositivo');
    }

    const screen = $('deviceScreen');
    if (screen) {
        screen.classList.remove('showing-face', 'showing-msg', 'is-flashlight', 'is-msg-alert');
        screen.classList.add('showing-med');
        renderDeviceMedPage();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    activateAlarm();
}

async function activateAlarm() {
    console.log('🔔 Activando sistema de alerta dual...');
    alarmaOn = true;

    if (isSoundEnabled()) {
        await playTrumpetFanfare(getConfiguredVolume());
    }

    if (isVoiceEnabled()) {
        if (isSoundEnabled()) {
            setTimeout(() => {
                if (alarmaOn) playVoiceReminder();
            }, 1150);
        } else {
            playVoiceReminder();
        }
    } else if (isSoundEnabled()) {
        if (intervalo) clearInterval(intervalo);
        intervalo = setInterval(() => {
            if (alarmaOn) playTrumpetFanfare(getConfiguredVolume());
        }, 2800);
    }

    if ('vibrate' in navigator) {
        navigator.vibrate([500, 200, 500, 200, 500, 200, 1000]);
    }

    window.focus();
}


function setupTimeChipListeners(li, id, m) {
    li.querySelectorAll('.time-chip').forEach(chip => {
        chip.addEventListener('click', function (e) {
            e.stopPropagation();
            openEditTimeModal(id, this.dataset.h, this.dataset.cant);
        });
    });
}

function openEditTimeModal(medId, horaValue, cantidad) {
    const m = meds[medId];
    if (!m) return;

    editingTimeData = {
        medId: medId,
        oldHora: horaValue,
        oldCantidad: cantidad
    };

    $('editTimeMedName').textContent = upper(m.nombre);
    $('editHora').value = horaValue;
    $('editCant').value = cantidad;

    editTimeModal.classList.add('open');
}

function getMedColor(medName) {
    if (!medColors[medName]) {
        const colors = ['color-1', 'color-2', 'color-3', 'color-4', 'color-5', 'color-6'];
        const index = Object.keys(medColors).length % colors.length;
        medColors[medName] = colors[index];
    }
    return medColors[medName];
}

function render() {
    lista.innerHTML = '';
    const keys = Object.keys(meds);
    empty.style.display = keys.length ? 'none' : 'block';

    keys.forEach(id => {
        const m = meds[id];
        const colorClass = getMedColor(m.nombre);

        const li = document.createElement('li');
        li.className = `med-item ${colorClass}`;
        li.dataset.id = id;

        li.innerHTML = `
                    ${m.foto
                ? `<img class="med-avatar" src="${m.foto}" alt="${m.nombre}" onerror="this.onerror=null; this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 40 40%22><rect width=%2240%22 height=%2240%22 rx=%2210%22 fill=%22%23112A24%22/><circle cx=%2220%22 cy=%2220%22 r=%227%22 stroke=%22%23DFC69B%22 stroke-width=%222.2%22 fill=%22none%22/></svg>';">`
                : `<div class="med-placeholder ${colorClass}">${UI_SVG.pill}</div>`
            }
                    <div class="med-info">
                        <div class="med-name-row">
                            <div class="med-name" title="${upper(m.nombre)}">${upper(m.nombre)}</div>
                            <div class="med-patient">${upper(m.paciente)}</div>
                        </div>
                        <div class="med-times">
                            ${m.horas.map(h => `
                                <span class="time-chip ${colorClass}" data-h="${h.h}" data-cant="${h.cant}">
                                    ${formatTime12h(h.h)} · ${h.cant}u
                                </span>
                            `).join('')}
                            <button class="add-time-btn" data-id="${id}">+</button>
                        </div>
                    </div>
                    <div class="med-actions">
                        <button class="med-delete" data-id="${id}" aria-label="Eliminar">${UI_SVG.trash}</button>
                    </div>
                `;

        li.onclick = e => {
            if (e.target.closest('.med-delete') ||
                e.target.classList.contains('add-time-btn') ||
                e.target.classList.contains('time-chip')) return;
            showDetail(id);
        };

        li.querySelector('.med-delete').onclick = e => {
            e.stopPropagation();
            if (confirm('¿Eliminar este medicamento?')) {
                delete meds[id];
                save();
                render();
                showToast('Medicamento eliminado', 'Se ha borrado de tu lista', 'success');
            }
        };

        li.querySelector('.add-time-btn').onclick = e => {
            e.stopPropagation();
            currentMedForAddTime = id;
            $('addTimeMedName').textContent = upper(m.nombre);
            $('newHora').value = '';
            $('newCant').value = '1';
            addTimeModal.classList.add('open');
        };

        setupTimeChipListeners(li, id, m);
        lista.appendChild(li);
    });

    updateNextDoseCard();
}

function showDetail(id) {
    const m = meds[id];
    if (!m) return;

    $('detailPatient').textContent = upper(m.paciente);
    $('detailName').textContent = upper(m.nombre);
    $('detailMainImg').src = m.foto || 'https://cdn-icons-png.flaticon.com/512/1237/1237460.png';

    $('detailTimes').innerHTML = m.horas.map(h => `
                <div class="detail-time-item" data-h="${h.h}" data-cant="${h.cant}">
                    <span class="detail-time-hour">${formatTime12h(h.h)}</span>
                    <span class="detail-time-qty">${h.cant} ${h.cant === 1 ? 'unidad' : 'unidades'}</span>
                </div>
            `).join('');

    $('detailTimes').querySelectorAll('.detail-time-item').forEach(item => {
        item.addEventListener('click', function (e) {
            e.stopPropagation();
            openEditTimeModal(id, this.dataset.h, this.dataset.cant);
        });
    });

    detailModal.classList.add('open');
}

function cambiarPestaña(nombrePestaña) {
    pestañaActual = nombrePestaña;

    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });

    $(`tabContent${nombrePestaña.charAt(0).toUpperCase() + nombrePestaña.slice(1)}`).classList.add('active');

    const activeTab = nombrePestaña === 'nuevo' ? 'medicamentos' : nombrePestaña;
    document.querySelectorAll('.tab').forEach(tab => {
        tab.classList.remove('active');
        if (tab.dataset.tab === activeTab) {
            tab.classList.add('active');
        }
    });

    if (nombrePestaña === 'medicamentos') {
        render();
    }
}

const SYNC_API = 'https://161-153-197-23.sslip.io/neno';
const DEFAULT_TTS_API = 'https://161-153-197-23.sslip.io/neno';
let activeTtsAudio = null;

function getTtsApi() {
    const saved = (localStorage.getItem('nenoTtsUrl') || '').trim().replace(/\/+$/, '');
    return saved || DEFAULT_TTS_API;
}

function stopNenoSpeech() {
    if (activeTtsAudio) {
        try {
            activeTtsAudio.pause();
            activeTtsAudio.src = '';
        } catch { }
        activeTtsAudio = null;
    }
    if ('speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending)) {
        speechSynthesis.cancel();
    }
}

async function speakWithNeno(text, mode = 'auto') {
    if (!text) return false;
    stopNenoSpeech();

    const ttsApi = getTtsApi();
    if (ttsApi) {
        try {
            const res = await fetch(`${ttsApi}/tts`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text, mode })
            });
            if (res.ok) {
                const blob = await res.blob();
                const objUrl = URL.createObjectURL(blob);
                return await new Promise(resolve => {
                    const audio = new Audio(objUrl);
                    audio.volume = getConfiguredVolume();
                    activeTtsAudio = audio;
                    const cleanup = (ok) => {
                        URL.revokeObjectURL(objUrl);
                        if (activeTtsAudio === audio) activeTtsAudio = null;
                        resolve(ok);
                    };
                    audio.onended = () => cleanup(true);
                    audio.onerror = () => cleanup(false);
                    audio.play().catch(() => cleanup(false));
                });
            }
        } catch (err) {
            console.warn('Neno TTS servidor no disponible, usando respaldo local:', err);
        }
    }

    if (!('speechSynthesis' in window)) return false;
    return await new Promise(resolve => {
        const u = new SpeechSynthesisUtterance(text);
        applyNaturalVoiceSettings(u);
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(true); } };
        u.onend = finish;
        u.onerror = finish;
        try {
            speechSynthesis.speak(u);
            setTimeout(finish, 12000);
        } catch {
            finish();
        }
    });
}

function getSyncCode() {
    let code = localStorage.getItem('mcSyncCode');
    if (!code || /^mc-[a-z0-9]{6}$/.test(code)) {
        code = 'mama-2026';
        localStorage.setItem('mcSyncCode', code);
    }
    return code;
}

function getShortcutUrl() {
    return `${SYNC_API}/api/ahora/${encodeURIComponent(getSyncCode())}`;
}

function setSyncStatus(msg) {
    const el = $('syncStatus');
    if (el) el.textContent = msg;
}

async function syncToCloud() {
    const code = getSyncCode();
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid';
    const clean = {};
    Object.keys(meds).forEach(id => {
        const m = meds[id];
        if (!m) return;
        clean[id] = { nombre: m.nombre, paciente: m.paciente, horas: m.horas || [] };
    });
    const count = Object.keys(clean).length;
    try {
        const res = await fetch(`${SYNC_API}/api/sync/${encodeURIComponent(code)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ meds: clean, tz })
        });
        if (res.ok) {
            setSyncStatus(`En la nube (${count} ${count === 1 ? 'medicina' : 'medicinas'}) · Código: ${code}`);
            return true;
        }
        if (res.status === 403) {
            setSyncStatus('Código no registrado. Usa el código único de tu caja.');
            return false;
        }
        setSyncStatus(`No se pudo sincronizar (HTTP ${res.status})`);
        return false;
    } catch (e) {
        console.warn('Sync offline (se mantiene local):', e);
        setSyncStatus('Sin conexión a la nube (guardado solo en este navegador)');
        return false;
    }
}

async function pullFromCloud(codeOverride, replaceLocal = false) {
    const code = (codeOverride || getSyncCode()).trim().toLowerCase();
    if (!code) return false;
    try {
        const res = await fetch(`${SYNC_API}/api/sync/${encodeURIComponent(code)}`);
        if (res.status === 403) {
            setSyncStatus('Código no registrado. Usa el código único de tu caja.');
            return false;
        }
        if (!res.ok) return false;
        const data = await res.json();
        const cloudMeds = (data && data.meds && typeof data.meds === 'object') ? data.meds : {};
        const count = Object.keys(cloudMeds).length;
        if (replaceLocal || count > 0) {
            const merged = {};
            Object.keys(cloudMeds).forEach(id => {
                merged[id] = {
                    ...cloudMeds[id],
                    foto: (!replaceLocal && meds[id] && meds[id].foto) ? meds[id].foto : ''
                };
            });
            meds = merged;
            localStorage.setItem('medsMC2', JSON.stringify(meds));
            render();
        }
        setSyncStatus(`En la nube (${count} ${count === 1 ? 'medicina' : 'medicinas'}) · Código: ${code}`);
        return true;
    } catch (e) {
        console.warn('No se pudo cargar desde la nube:', e);
        return false;
    }
}

function save() {
    localStorage.setItem('medsMC2', JSON.stringify(meds));
    syncToCloud();
}

function saveConfig() {
    localStorage.setItem('mcConfig', JSON.stringify({
        sound: true,
        voice: true,
        vol: 0.9,
        voiceId: 'neno-es-sharvard-m'
    }));
}

function loadConfig() { }

function showToast(titulo, mensaje, tipo = 'info') {
    const toast = document.createElement('div');
    const variantClass = tipo === 'success' ? 'toast--success' : tipo === 'warning' ? 'toast--warning' : '';
    toast.className = `toast ${variantClass}`.trim();
    toast.innerHTML = `<strong>${titulo}</strong>${mensaje ? ` · ${mensaje}` : ''}`;
    toast.id = 'toast-' + Date.now();

    const existing = document.querySelector('[id^="toast-"]');
    if (existing) existing.remove();

    document.body.appendChild(toast);
    setTimeout(() => {
        const t = document.getElementById(toast.id);
        if (t) t.remove();
    }, 3000);
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

function setPushStatus(msg) {
    const el = $('pushStatus');
    if (el) el.textContent = msg;
}

const TERMS_VERSION = '2026-12';

function renderConsentStatus(consent) {
    const el = $('consentStatusText');
    if (!el) return;
    if (consent && consent.accepted && consent.acceptedAt) {
        const fecha = new Date(consent.acceptedAt).toLocaleDateString('es-ES', {
            day: '2-digit', month: 'short', year: 'numeric'
        });
        el.textContent = `Términos v.${consent.version || TERMS_VERSION} aceptados (${fecha})`;
    } else {
        el.textContent = 'Pendiente de aceptación';
    }
}

async function syncConsentToCloud(consent) {
    try {
        const code = getSyncCode();
        await fetch(`${SYNC_API}/api/consent/${encodeURIComponent(code)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(consent)
        });
    } catch { }
}

function initIosInstallAssistant() {
    const ua = navigator.userAgent || '';
    const isIos = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const forceGuide = new URLSearchParams(window.location.search).get('ios_guide') === '1';
    if (!forceGuide && (!isIos || isStandalone)) return;

    const isInApp = /(whatsapp|fban|fbav|instagram|line|wv)/i.test(ua);
    const banner = $('iosInstallBanner');
    const closeBtn = $('iosInstallCloseBtn');
    const guide = $('iosSettingsGuide');

    if (isInApp) {
        if ($('iosInstallTitle')) $('iosInstallTitle').textContent = 'Abre primero este enlace en Safari';
        if ($('iosInstallDesc')) $('iosInstallDesc').innerHTML = 'Estás viendo NENNO KIN dentro de otra app. Toca el <strong>icono de brújula (Safari)</strong> abajo a la derecha y luego elige <strong>Compartir → Añadir a pantalla de inicio</strong> para recibir avisos.';
        if ($('iosSettingsGuideText')) $('iosSettingsGuideText').innerHTML = 'Abre primero este enlace en <strong>Safari</strong> (toca la brújula abajo a la derecha) y luego pulsa <strong>Compartir → Añadir a pantalla de inicio</strong>.';
    }

    if (banner && !sessionStorage.getItem('nkIosBannerDismissed')) {
        banner.style.display = 'block';
    }
    if (closeBtn && banner) {
        closeBtn.onclick = () => {
            banner.style.display = 'none';
            try { sessionStorage.setItem('nkIosBannerDismissed', '1'); } catch { }
        };
    }
    if (guide) guide.style.display = 'block';
}

function initConsentModal() {
    const modal = $('consentModal');
    const checkbox = $('consentCheckbox');
    const acceptBtn = $('acceptConsentBtn');

    let saved = null;
    try {
        saved = JSON.parse(localStorage.getItem('mcConsentV1') || 'null');
    } catch { }

    if (saved && saved.accepted && saved.version === TERMS_VERSION) {
        renderConsentStatus(saved);
        return;
    }

    renderConsentStatus(null);
    if (!modal || !checkbox || !acceptBtn) return;

    modal.classList.add('open');
    checkbox.checked = false;
    acceptBtn.disabled = true;

    checkbox.onchange = () => {
        acceptBtn.disabled = !checkbox.checked;
    };

    acceptBtn.onclick = async () => {
        if (!checkbox.checked) return;
        const record = {
            accepted: true,
            version: TERMS_VERSION,
            acceptedAt: new Date().toISOString(),
            ua: (navigator.userAgent || '').slice(0, 160)
        };
        localStorage.setItem('mcConsentV1', JSON.stringify(record));
        renderConsentStatus(record);
        modal.classList.remove('open');
        await syncConsentToCloud(record);
        showToast('Términos aceptados', 'Registro guardado en tu cuenta familiar', 'success');
    };
}

async function checkPushStatus() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        setPushStatus('Este navegador no soporta Push. En iPhone ábrelo desde "Pantalla de inicio".');
        return;
    }
    try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub && Notification.permission === 'granted') {
            setPushStatus('Avisos Push activados en este celular');
            if ($('enablePushBtn')) $('enablePushBtn').innerHTML = `${UI_SVG.check}<span>Avisos activados (re-sincronizar)</span>`;
        } else {
            setPushStatus('');
        }
    } catch {
        setPushStatus('');
    }
}

async function enableWebPush() {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        showToast('En iPhone', 'Añade NENNO KIN a Pantalla de Inicio desde Safari primero', 'warning');
        return false;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
        setPushStatus('Permiso denegado. Actívalo en Ajustes del sistema → Notificaciones.');
        showToast('Permiso denegado', 'Permite las notificaciones para avisarte', 'warning');
        return false;
    }

    try {
        const reg = await navigator.serviceWorker.ready;
        const keyRes = await fetch(`${SYNC_API}/api/vapid-public-key`);
        const { publicKey } = await keyRes.json();
        const applicationServerKey = urlBase64ToUint8Array(publicKey);

        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
            sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey
            });
        }

        const code = getSyncCode();
        await syncToCloud();
        const subRes = await fetch(`${SYNC_API}/api/push/subscribe/${encodeURIComponent(code)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(sub.toJSON())
        });
        const subJson = subRes.ok ? await subRes.json() : {};
        if (!subRes.ok) throw new Error(subJson.error || 'Error guardando suscripción');

        const devCount = subJson.count || 1;
        const devLimit = subJson.limit || 2;
        setPushStatus(`Avisos activos · ${devCount}/${devLimit} móviles conectados · Código: ${code}`);
        if ($('enablePushBtn')) $('enablePushBtn').innerHTML = `${UI_SVG.check}<span>Avisos activados</span>`;
        showToast('Avisos activados', 'Ya llegarán aunque el celular esté bloqueado', 'success');
        return true;
    } catch (e) {
        console.error('Error activando Push:', e);
        setPushStatus('Error al activar Push. Asegúrate de abrir desde Pantalla de Inicio.');
        showToast('Error al activar', 'Abre NENNO KIN desde tu pantalla de inicio', 'warning');
        return false;
    }
}

async function testWebPush() {
    const ok = await enableWebPush();
    if (!ok) return;
    try {
        const code = getSyncCode();
        const res = await fetch(`${SYNC_API}/api/push/test/${encodeURIComponent(code)}`, {
            method: 'POST'
        });
        const data = await res.json();
        if (data.sent > 0) {
            showToast('Notificación enviada', 'Revisa la barra de notificaciones', 'success');
        } else {
            showToast('Sin respuesta Push', 'Verifica permisos de notificación en iOS', 'warning');
        }
    } catch (e) {
        console.error('Error en prueba Push:', e);
        showToast('Error enviando prueba', 'Revisa tu conexión', 'warning');
    }
}

function openAlarmFromPush(time, pushMeds) {
    if (!Array.isArray(pushMeds) || !pushMeds.length) return;
    medsActuales = pushMeds.map(pm => {
        const local = meds[pm.id] || Object.values(meds).find(m => upper(m.nombre) === upper(pm.nombre));
        return {
            id: pm.id || '',
            paciente: pm.paciente || (local && local.paciente) || 'MAMÁ',
            nombre: pm.nombre || (local && local.nombre) || 'Medicamento',
            cantidad: pm.cantidad || 1,
            foto: (local && local.foto) ? local.foto : ''
        };
    });
    const now = new Date();
    horaActual = time || `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    showAlert();
}

window.onload = function () {
    const params = new URLSearchParams(window.location.search);
    const urlSync = params.get('sync') ? params.get('sync').trim().toLowerCase() : '';
    const prevCode = getSyncCode();
    const urlTts = params.get('tts');
    if (urlTts && /^https?:\/\/.+/.test(urlTts)) {
        localStorage.setItem('nenoTtsUrl', urlTts.replace(/\/+$/, ''));
    }

    const syncInput = $('syncCodeInput');
    if (syncInput) {
        syncInput.value = getSyncCode();
        const applySyncCode = async (rawVal) => {
            const val = rawVal.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
            if (val.length < 4) {
                showToast('Código muy corto', 'Usa al menos 4 letras o números', 'warning');
                syncInput.value = getSyncCode();
                return;
            }
            const currentCode = getSyncCode();
            try {
                const checkRes = await fetch(`${SYNC_API}/api/device/${encodeURIComponent(val)}`);
                if (checkRes.status === 403) {
                    showToast('Código no válido', 'Verifica el código único incluido con tu NENNO KIN', 'warning');
                    setSyncStatus('Código no registrado. Verifica el código de tu caja.');
                    syncInput.value = currentCode;
                    return;
                }
            } catch { }
            const switching = val !== currentCode;
            localStorage.setItem('mcSyncCode', val);
            syncInput.value = val;
            if (switching) {
                lastShownFamilyMsgAt = null;
                confirmedTodaySet = new Set();
                await pullFromCloud(val, true);
            } else if (Object.keys(meds).length > 0) {
                await syncToCloud();
            } else {
                await pullFromCloud(val, false);
            }
            await loadEcosystemState();
            showToast('Sincronizado', `Conectado con tu NENNO KIN (${val})`, 'success');
        };
        syncInput.onchange = () => applySyncCode(syncInput.value);
        if ($('copyShortcutUrlBtn')) {
            $('copyShortcutUrlBtn').onclick = () => applySyncCode(syncInput.value);
        }
    }

    loadConfig();
    render();
    if (urlSync && /^[a-z0-9_-]{4,40}$/.test(urlSync)) {
        (async () => {
            try {
                const checkRes = await fetch(`${SYNC_API}/api/device/${encodeURIComponent(urlSync)}`);
                if (checkRes.status === 403) {
                    showToast('Código QR no válido', 'Verifica el código incluido con tu NENNO KIN', 'warning');
                    return;
                }
            } catch { }
            const switching = urlSync !== prevCode;
            localStorage.setItem('mcSyncCode', urlSync);
            if ($('syncCodeInput')) $('syncCodeInput').value = urlSync;
            if (switching) {
                lastShownFamilyMsgAt = null;
                confirmedTodaySet = new Set();
            }
            await pullFromCloud(urlSync, switching);
            await loadEcosystemState();
        })();
    } else if (Object.keys(meds).length > 0) {
        syncToCloud();
    }

    Object.values(meds).forEach(m => {
        getMedColor(m.nombre);
    });

    const today = new Date().toLocaleDateString('en-CA');
    const fired = JSON.parse(localStorage.getItem('alarmsToday') || '{}');
    const filtered = {};

    Object.keys(fired).forEach(k => {
        if (k.startsWith(today)) filtered[k] = true;
    });

    localStorage.setItem('alarmsToday', JSON.stringify(filtered));

    if ($('enablePushBtn')) {
        $('enablePushBtn').onclick = (e) => {
            if (e) e.stopPropagation();
            ensureAudioReady();
            enableWebPush();
        };
    }
    if ($('testPushBtn')) {
        $('testPushBtn').onclick = (e) => {
            if (e) e.stopPropagation();
            ensureAudioReady();
            testWebPush();
        };
    }

function previewDeviceMedAlarm() {
    const screen = $('deviceScreen');
    if (!screen) return;

    const allSlots = [];
    Object.values(meds).forEach(m => {
        (m.horas || []).forEach(s => {
            allSlots.push({ hora: s.h, nombre: m.nombre, cant: s.cant });
        });
    });

    if (!allSlots.length) {
        showToast('Sin alarmas', 'Agrega una alarma para ver el aviso en pantalla', 'warning');
        return;
    }

    allSlots.sort((a, b) => a.hora.localeCompare(b.hora));
    const targetHora = allSlots[0].hora;
    deviceMedQueue = allSlots.filter(s => s.hora === targetHora);
    deviceMedIndex = 0;

    screen.classList.remove('showing-face', 'showing-msg', 'is-flashlight');
    screen.classList.add('showing-med');
    renderDeviceMedPage();
}
const DEVICE_MOODS = ['happy', 'wink', 'normal', 'sleep'];
let deviceMoodIdx = 0;
let deviceFlashlight = false;
let faceTimeout = null;

let currentDeviceAccent = 'auto';

function applyDeviceAccent(accent) {
    currentDeviceAccent = accent || 'auto';
    const screen = $('deviceScreen');
    if (screen) {
        if (currentDeviceAccent === 'auto') {
            screen.style.removeProperty('color');
        } else {
            screen.style.color = currentDeviceAccent;
        }
    }
    document.querySelectorAll('#accentSwatches .swatch-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.accent === currentDeviceAccent);
    });
}

async function playMessageChime() {
    try {
        const ctx = await ensureAudioReady();
        const vol = Math.max(0.2, getConfiguredVolume());
        const now = ctx.currentTime + 0.02;
        [659.25, 880.0].forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.16);
            gain.gain.setValueAtTime(0.001, now + idx * 0.16);
            gain.gain.linearRampToValueAtTime(vol * 0.35, now + idx * 0.16 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.16);
            osc.stop(now + idx * 0.16 + 0.38);
        });
    } catch { }
}

function applyDeviceTheme(theme) {
    const screen = $('deviceScreen');
    if (!screen) return;

    const clean = theme === 'nocturno' ? 'nocturno' : 'dia';
    screen.classList.remove('theme-dia', 'theme-nocturno');
    screen.classList.add(`theme-${clean}`);
    if ($('deviceThemeSelect')) $('deviceThemeSelect').value = clean;
}

function applyDeviceVolumeUI(vol) {
    const clean = ['suave', 'medio', 'alto'].includes(vol) ? vol : 'medio';
    document.querySelectorAll('.volume-seg-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.volume === clean);
    });
}

function showTemporaryGesture(forcedMood) {
    const screen = $('deviceScreen');
    if (!screen || deviceFlashlight) return;

    const mood = forcedMood || DEVICE_MOODS[deviceMoodIdx];
    if (!forcedMood) deviceMoodIdx = (deviceMoodIdx + 1) % DEVICE_MOODS.length;

    screen.classList.remove('mood-happy', 'mood-wink', 'mood-sleep', 'mood-alert');
    if (mood !== 'normal') screen.classList.add(`mood-${mood}`);
    screen.classList.add('showing-face');

    // Blink once mid-gesture for natural feel
    setTimeout(() => {
        screen.classList.add('is-blinking');
        setTimeout(() => screen.classList.remove('is-blinking'), 150);
    }, 900);

    if (faceTimeout) clearTimeout(faceTimeout);
    faceTimeout = setTimeout(() => {
        screen.classList.remove('showing-face');
    }, 3200);
}

async function saveDeviceLocation(city, lat, lon, tz) {
    const code = getSyncCode();
    try {
        const res = await fetch(`${SYNC_API}/api/location/${encodeURIComponent(code)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ city, lat, lon, tz })
        });
        if (res.ok) {
            if (tz) {
                activeDeviceTimezone = tz;
                localStorage.setItem('nenoDeviceTz', tz);
            }
            if ($('locationStatus')) $('locationStatus').textContent = `Ciudad activa: ${city}`;
            if ($('cityResults')) $('cityResults').innerHTML = '';
            await loadEcosystemState();
            updateClockAndGreeting();
            showToast('Ciudad guardada', `${city} actualizada para clima y hora`, 'success');
        }
    } catch {
        showToast('Sin conexión', 'No se pudo guardar la ciudad', 'warning');
    }
}

async function searchCitiesOpenMeteo(query) {
    const listEl = $('cityResults');
    if (!listEl) return;
    if (!query || query.trim().length < 2) {
        showToast('Escribe tu ciudad', 'Ingresa al menos 2 letras para buscar', 'warning');
        return;
    }
    listEl.innerHTML = '<small class="switch-hint">Buscando ciudades...</small>';
    try {
        const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.trim())}&count=5&language=es&format=json`);
        const data = await res.json();
        const items = data.results || [];
        if (!items.length) {
            listEl.innerHTML = '<small class="switch-hint">No se encontraron ciudades con ese nombre.</small>';
            return;
        }
        listEl.innerHTML = '';
        items.forEach(item => {
            const label = [item.name, item.admin1, item.country].filter(Boolean).join(', ');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'city-result-btn btn-icon-row';
            btn.style.justifyContent = 'flex-start';
            btn.innerHTML = `${UI_SVG.pin}<span></span>`;
            btn.querySelector('span').textContent = label;
            btn.onclick = () => saveDeviceLocation(
                `${item.name}${item.country ? `, ${item.country}` : ''}`,
                item.latitude,
                item.longitude,
                item.timezone || 'Europe/Madrid'
            );
            listEl.appendChild(btn);
        });
    } catch {
        listEl.innerHTML = '<small class="switch-hint">No se pudo buscar ahora.</small>';
    }
}

function getWeatherSvg(code, clockMinutes) {
    const hour = Math.floor((clockMinutes ?? 720) / 60);
    const isNight = hour >= 20 || hour < 7;
    if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) {
        return `<svg class="weather-svg" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 14a4.5 4.5 0 0 0-.9-8.9A5.5 5.5 0 0 0 6 7.5a3.5 3.5 0 0 0 .5 6.5h11z" stroke="#94A3B8" stroke-width="2" fill="rgba(148,163,184,0.22)"/><line x1="8" y1="17" x2="7" y2="20" stroke="#38BDF8" stroke-width="2.2"/><line x1="12" y1="17" x2="11" y2="20" stroke="#38BDF8" stroke-width="2.2"/><line x1="16" y1="17" x2="15" y2="20" stroke="#38BDF8" stroke-width="2.2"/></svg>`;
    }
    if ([95, 96, 99].includes(code)) {
        return `<svg class="weather-svg" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 14a4.5 4.5 0 0 0-.9-8.9A5.5 5.5 0 0 0 6 7.5a3.5 3.5 0 0 0 .5 6.5h11z" stroke="#94A3B8" stroke-width="2" fill="rgba(148,163,184,0.22)"/><polyline points="13 13 10 17.5 13.5 17.5 11 22" stroke="#FBBF24" stroke-width="2.2"/></svg>`;
    }
    if ([71, 73, 75, 85, 86].includes(code)) {
        return `<svg class="weather-svg" viewBox="0 0 24 24" fill="none" stroke="#BAE6FD" stroke-width="2" stroke-linecap="round"><line x1="12" y1="3" x2="12" y2="21"/><line x1="4.2" y1="7.5" x2="19.8" y2="16.5"/><line x1="19.8" y1="7.5" x2="4.2" y2="16.5"/><circle cx="12" cy="12" r="2" fill="#BAE6FD"/></svg>`;
    }
    if ([45, 48].includes(code)) {
        return `<svg class="weather-svg" viewBox="0 0 24 24" fill="none" stroke-linecap="round"><path d="M6.5 12h11a3.5 3.5 0 0 0-.7-6.9A4.5 4.5 0 0 0 8 7.2 2.8 2.8 0 0 0 6.5 12z" stroke="#CBD5E1" stroke-width="2" fill="rgba(203,213,225,0.2)"/><line x1="4" y1="15.5" x2="20" y2="15.5" stroke="#94A3B8" stroke-width="2.2"/><line x1="6" y1="19" x2="18" y2="19" stroke="#64748B" stroke-width="2.2"/></svg>`;
    }
    if ([1, 2].includes(code)) {
        return `<svg class="weather-svg" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="8.5" cy="8.5" r="3.5" fill="#FBBF24" stroke="#F59E0B" stroke-width="1.5"/><path d="M18 18a3.8 3.8 0 0 0-.7-7.5 4.8 4.8 0 0 0-9.1 1.6A3 3 0 0 0 8.5 18H18z" stroke="#CBD5E1" stroke-width="2" fill="rgba(203,213,225,0.28)"/></svg>`;
    }
    if (code === 3) {
        return `<svg class="weather-svg" viewBox="0 0 24 24" fill="none" stroke-linecap="round"><path d="M18 17.5a4 4 0 0 0-.8-7.9A5.2 5.2 0 0 0 7 11.2a3.3 3.3 0 0 0 .5 6.3H18z" stroke="#CBD5E1" stroke-width="2" fill="rgba(203,213,225,0.24)"/></svg>`;
    }
    if (isNight) {
        return `<svg class="weather-svg" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="#FDE68A" stroke="#FBBF24" stroke-width="1.6"/></svg>`;
    }
    return `<svg class="weather-svg" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5" fill="#FBBF24"/><line x1="12" y1="2.5" x2="12" y2="4.8"/><line x1="12" y1="19.2" x2="12" y2="21.5"/><line x1="2.5" y1="12" x2="4.8" y2="12"/><line x1="19.2" y1="12" x2="21.5" y2="12"/><line x1="5.3" y1="5.3" x2="6.9" y2="6.9"/><line x1="17.1" y1="17.1" x2="18.7" y2="18.7"/><line x1="18.7" y1="5.3" x2="17.1" y2="6.9"/><line x1="6.9" y1="17.1" x2="5.3" y2="18.7"/></svg>`;
}

let lastShownFamilyMsgAt = null;

async function loadEcosystemState() {
    try {
        const res = await fetch(`${SYNC_API}/api/device/${encodeURIComponent(getSyncCode())}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.tz) {
            activeDeviceTimezone = data.tz;
            localStorage.setItem('nenoDeviceTz', data.tz);
            updateClockAndGreeting();
        }
        if (data.city) {
            const shortCity = data.city.split(',')[0].trim();
            if ($('deviceCityLabel')) $('deviceCityLabel').textContent = shortCity;
            if ($('locationStatus')) $('locationStatus').textContent = `Ciudad actual: ${data.city}`;
        }
        if (data.ownerName !== undefined && $('ownerNameInput') && document.activeElement !== $('ownerNameInput')) {
            $('ownerNameInput').value = data.ownerName;
        }
        if (data.clock && data.clock.hhmm12 && $('deviceBigTime')) {
            $('deviceBigTime').textContent = data.clock.hhmm12;
            if ($('deviceAmPm')) $('deviceAmPm').textContent = data.clock.ampm || '';
        }
        if (data.weather && $('deviceWeatherChip')) {
            const c = data.weather.code;
            const mins = data.clock ? data.clock.minutes : undefined;
            $('deviceWeatherChip').innerHTML = `${getWeatherSvg(c, mins)}<span>${data.weather.temp}°C</span>`;
        }
        if (data.verse && $('dailyVerseText')) {
            $('dailyVerseText').textContent = data.verse;
        }
        if (data.summary) {
            latestDeviceSummary = data.summary;
        }
        if (data.theme) {
            applyDeviceTheme(data.theme);
        }
        if (data.volume) {
            applyDeviceVolumeUI(data.volume);
        }
        if (data.nightDim !== undefined && $('nightDimToggle')) {
            $('nightDimToggle').checked = Boolean(data.nightDim);
        }
        if (data.accent) {
            applyDeviceAccent(data.accent);
        }
        if (data.inactivityHour !== undefined && $('inactivitySelect')) {
            $('inactivitySelect').value = String(data.inactivityHour);
        }
        if (data.homeCareEnabled !== undefined && $('homeCareToggle')) {
            $('homeCareToggle').checked = Boolean(data.homeCareEnabled);
        }
        if (data.homeCarePrompts) {
            homeCarePromptsData = data.homeCarePrompts;
        }
        if (Array.isArray(data.specialDates)) {
            renderSpecialDates(data.specialDates);
        }
        if (Array.isArray(data.confirmedTodayTimes)) {
            confirmedTodaySet = new Set(data.confirmedTodayTimes);
        }
        const screen = $('deviceScreen');
        if (screen) {
            if (data.message && data.message.text) {
                if (data.message.at && data.message.at !== lastShownFamilyMsgAt) {
                    lastShownFamilyMsgAt = data.message.at;
                    if ($('deviceMsgText')) $('deviceMsgText').textContent = data.message.text;
                    screen.classList.remove('showing-face', 'showing-menu', 'is-flashlight', 'is-msg-alert');
                    void screen.offsetWidth;
                    screen.classList.add('showing-msg', 'is-msg-alert');
                }
            } else {
                lastShownFamilyMsgAt = null;
                if (screen.classList.contains('showing-msg')) {
                    screen.classList.remove('showing-msg', 'is-msg-alert');
                    stopNenoSpeech();
                }
            }
            if (Array.isArray(data.confirmedTodayTimes) && screen.classList.contains('showing-med') && horaActual && data.confirmedTodayTimes.includes(horaActual)) {
                stopAlarm();
                screen.classList.remove('showing-med');
            }
        }
    } catch (e) {
        console.warn('No se pudo cargar estado del ecosistema:', e);
    }
}

const LOGO_GESTURES = ['is-logo-smile', 'is-logo-wink', 'is-logo-joy'];
let logoGestureIdx = 0;
let logoGestureTimer = null;

function triggerBrandLogoGesture(forced) {
    const mark = $('brandLogoMark');
    if (!mark) return;
    const mood = forced || LOGO_GESTURES[logoGestureIdx];
    if (!forced) logoGestureIdx = (logoGestureIdx + 1) % LOGO_GESTURES.length;

    mark.classList.remove('is-logo-smile', 'is-logo-wink', 'is-logo-joy');
    mark.classList.add('is-logo-gesture', mood);
    if (logoGestureTimer) clearTimeout(logoGestureTimer);
    logoGestureTimer = setTimeout(() => {
        mark.classList.remove('is-logo-gesture', 'is-logo-smile', 'is-logo-wink', 'is-logo-joy');
    }, 2600);
}

let deviceTimerSeconds = 0;
let deviceTimerInterval = null;
let deviceTimerDone = false;

function formatCountdownMMSS(totalSec) {
    const mins = Math.floor(Math.max(0, totalSec) / 60);
    const secs = Math.max(0, totalSec) % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function closeDeviceTimer() {
    if (deviceTimerInterval) {
        clearInterval(deviceTimerInterval);
        deviceTimerInterval = null;
    }
    deviceTimerSeconds = 0;
    deviceTimerDone = false;
    const screen = $('deviceScreen');
    const overlay = $('deviceTimerOverlay');
    if (screen) screen.classList.remove('showing-timer', 'is-timer-done');
    if (overlay) overlay.classList.remove('is-running');
    if ($('deviceTimerBadge')) $('deviceTimerBadge').innerHTML = `${UI_SVG.timer}<span>TEMPORIZADOR</span>`;
    if ($('deviceTimerActionBtn')) $('deviceTimerActionBtn').textContent = 'Cancelar';
    stopNenoSpeech();
}

let homeCarePromptsData = {
    midday: [
        'Al terminar de cocinar, confirma con calma que los fuegos y el horno estén bien apagados.',
        'Un vistazo rápido a la cocina: asegúrate de que hornillas y cafetera queden desconectadas.',
        'Cuida tu hogar con tranquilidad: revisa que no quede nada encendido en la cocina tras el almuerzo.'
    ],
    night: [
        'Antes de descansar, da un vistazo rápido para confirmar que la cocina y estufas estén apagadas.',
        'Hora de dormir tranquilo: verifica que hornillas, planchas y gas queden bien cerrados.',
        'Buenas noches. Antes de acostarte, revisa que no quede ningún artefacto encendido en casa.'
    ]
};
let homeCareMiddayIdx = 0;
let homeCareNightIdx = 0;

const DEVICE_CAROUSEL_SLIDES = [
    { key: 'summary', icon: UI_SVG.heroSun, title: 'Resumen del día', sub: 'O di «Hola NENNO»', btn: 'Escuchar ahora' },
    { key: 'callme', icon: UI_SVG.heroPhone, title: 'Llámame', sub: 'Aviso amable a tu familia', btn: 'Enviar aviso' },
    { key: 'timer', icon: UI_SVG.heroTimer, title: 'Temporizador', sub: '5, 15 o 30 minutos', btn: 'Abrir' },
    { key: 'flashlight', icon: UI_SVG.heroFlashlight, title: 'Linterna', sub: 'Luz suave o botón lateral', btn: 'Encender' },
    { key: 'sos', icon: UI_SVG.heroSos, title: 'Emergencia SOS', sub: 'Mantén pulsado 2 segundos', btn: '' }
];
let deviceCarouselIdx = 0;
let sosHoldRaf = null;
let sosHoldStart = 0;
let sosHoldTriggered = false;

function cancelSosHold() {
    if (sosHoldRaf) {
        cancelAnimationFrame(sosHoldRaf);
        sosHoldRaf = null;
    }
    sosHoldStart = 0;
    if ($('sosHoldFill')) $('sosHoldFill').style.width = '0%';
    if ($('sosHoldLabel')) $('sosHoldLabel').textContent = 'Mantén 2s para SOS';
}

function renderDeviceCarousel(animate = false) {
    const slide = DEVICE_CAROUSEL_SLIDES[deviceCarouselIdx];
    const screen = $('deviceScreen');
    const card = $('deviceCarouselCard');
    if (!slide || !screen) return;

    cancelSosHold();
    screen.classList.toggle('is-sos-slide', slide.key === 'sos');

    const applyContent = () => {
        if ($('carouselCardIcon')) $('carouselCardIcon').innerHTML = slide.icon;
        if ($('carouselCardTitle')) $('carouselCardTitle').textContent = slide.title;
        if ($('carouselCardSub')) $('carouselCardSub').textContent = slide.sub;
        if ($('carouselActionBtn')) $('carouselActionBtn').textContent = slide.btn;
        document.querySelectorAll('#deviceCarouselDots .carousel-dot').forEach((d, idx) => {
            d.classList.toggle('active', idx === deviceCarouselIdx);
        });
        if (card) card.classList.remove('is-switching');
    };

    if (animate && card) {
        card.classList.add('is-switching');
        setTimeout(applyContent, 110);
    } else {
        applyContent();
    }
}

function stepDeviceCarousel(delta) {
    deviceCarouselIdx = (deviceCarouselIdx + delta + DEVICE_CAROUSEL_SLIDES.length) % DEVICE_CAROUSEL_SLIDES.length;
    renderDeviceCarousel(true);
}

function closeDeviceMenu() {
    cancelSosHold();
    const screen = $('deviceScreen');
    if (screen) screen.classList.remove('showing-menu', 'is-sos-slide');
}

function toggleDeviceMenu() {
    const screen = $('deviceScreen');
    if (!screen) return;
    if (deviceFlashlight) {
        deviceFlashlight = false;
        screen.classList.remove('is-flashlight');
        return;
    }
    screen.classList.remove('showing-face', 'showing-msg', 'showing-med', 'showing-timer');
    const willOpen = !screen.classList.contains('showing-menu');
    if (willOpen) {
        deviceCarouselIdx = 0;
        renderDeviceCarousel(false);
        screen.classList.add('showing-menu');
    } else {
        closeDeviceMenu();
    }
}

function openDeviceTimerPanel() {
    const screen = $('deviceScreen');
    const overlay = $('deviceTimerOverlay');
    if (!screen || !overlay) return;
    screen.classList.remove('showing-face', 'showing-msg', 'showing-med', 'showing-menu', 'is-flashlight');
    screen.classList.add('showing-timer');
    if (deviceTimerInterval || deviceTimerDone) {
        overlay.classList.add('is-running');
    } else {
        overlay.classList.remove('is-running');
    }
}

function startDeviceTimer(minutes) {
    if (deviceTimerInterval) clearInterval(deviceTimerInterval);
    deviceTimerDone = false;
    deviceTimerSeconds = Math.max(1, Math.round(minutes * 60));
    const screen = $('deviceScreen');
    const overlay = $('deviceTimerOverlay');
    if (!screen || !overlay) return;

    screen.classList.remove('is-timer-done', 'showing-face', 'showing-msg', 'showing-med', 'is-flashlight');
    screen.classList.add('showing-timer');
    overlay.classList.add('is-running');
    if ($('deviceTimerBadge')) $('deviceTimerBadge').innerHTML = `${UI_SVG.timer}<span>EN MARCHA</span>`;
    if ($('deviceTimerActionBtn')) $('deviceTimerActionBtn').textContent = 'Cancelar';
    if ($('deviceTimerCountdown')) $('deviceTimerCountdown').textContent = formatCountdownMMSS(deviceTimerSeconds);

    deviceTimerInterval = setInterval(() => {
        deviceTimerSeconds--;
        if ($('deviceTimerCountdown')) {
            $('deviceTimerCountdown').textContent = formatCountdownMMSS(deviceTimerSeconds);
        }
        if (deviceTimerSeconds <= 0) {
            clearInterval(deviceTimerInterval);
            deviceTimerInterval = null;
            deviceTimerDone = true;
            screen.classList.add('is-timer-done');
            if ($('deviceTimerBadge')) $('deviceTimerBadge').innerHTML = `${UI_SVG.timer}<span>TIEMPO CUMPLIDO</span>`;
            if ($('deviceTimerActionBtn')) $('deviceTimerActionBtn').innerHTML = `${UI_SVG.check}<span>Listo</span>`;
            playMessageChime();
            speakWithNeno('¡Atención! El temporizador de NENNO KIN ha terminado.', 'timer');
        }
    }, 1000);
    showToast('Temporizador iniciado', `${minutes} minutos en la pantalla del reloj`, 'success');
}

const MONTH_ABBR_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function formatMmddLabel(mmdd) {
    if (!mmdd || !mmdd.includes('-')) return mmdd || '';
    const [m, d] = mmdd.split('-');
    const mIdx = parseInt(m, 10) - 1;
    const dayNum = parseInt(d, 10);
    return `${dayNum} ${MONTH_ABBR_ES[mIdx] || m}`;
}

function renderSpecialDates(list) {
    const container = $('specialDatesList');
    if (!container) return;
    if (!list || !list.length) {
        container.innerHTML = '<small class="switch-hint">Añade cumpleaños familiares para que NENNO KIN los felicite en tu Resumen.</small>';
        return;
    }
    container.innerHTML = '';
    list.forEach(item => {
        const row = document.createElement('div');
        row.className = 'special-date-item';

        const meta = document.createElement('div');
        meta.className = 'special-date-meta';
        const badge = document.createElement('span');
        badge.className = 'special-date-badge';
        badge.textContent = formatMmddLabel(item.mmdd);
        const title = document.createElement('span');
        title.className = 'special-date-title';
        title.textContent = item.title;
        meta.appendChild(badge);
        meta.appendChild(title);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'special-date-del';
        delBtn.title = 'Eliminar fecha';
        delBtn.setAttribute('aria-label', 'Eliminar fecha');
        delBtn.innerHTML = UI_SVG.close;
        delBtn.onclick = async () => {
            try {
                const res = await fetch(`${SYNC_API}/api/dates/${encodeURIComponent(getSyncCode())}/${encodeURIComponent(item.id)}`, {
                    method: 'DELETE'
                });
                if (res.ok) {
                    await loadEcosystemState();
                    showToast('Fecha eliminada', item.title, 'info');
                }
            } catch {
                showToast('Sin conexión', 'No se pudo eliminar', 'warning');
            }
        };

        row.appendChild(meta);
        row.appendChild(delBtn);
        container.appendChild(row);
    });
}

function speakFamilyMessage(msgText) {
    if (!msgText) return;
    speakWithNeno(`Tienes un mensaje nuevo de tu familia: ${msgText}`, 'message');
}

    if ($('brandLogoMark')) {
        $('brandLogoMark').onclick = () => triggerBrandLogoGesture();
        $('brandLogoMark').onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                triggerBrandLogoGesture();
            }
        };
        setTimeout(() => triggerBrandLogoGesture('is-logo-wink'), 2800);
        setInterval(() => triggerBrandLogoGesture(), 16000);
    }

    if ($('dateDaySelect')) {
        const daySel = $('dateDaySelect');
        if (!daySel.options.length) {
            for (let d = 1; d <= 31; d++) {
                const opt = document.createElement('option');
                opt.value = String(d).padStart(2, '0');
                opt.textContent = String(d);
                daySel.appendChild(opt);
            }
        }
        const now = new Date();
        if ($('dateMonthSelect')) $('dateMonthSelect').value = String(now.getMonth() + 1).padStart(2, '0');
        daySel.value = String(now.getDate()).padStart(2, '0');
    }

    if ($('saveDateBtn')) {
        $('saveDateBtn').onclick = async () => {
            const titleEl = $('dateTitleInput');
            const monthEl = $('dateMonthSelect');
            const dayEl = $('dateDaySelect');
            const title = titleEl ? titleEl.value.trim() : '';
            if (!title) {
                showToast('Falta el motivo', 'Escribe por ejemplo: Cumpleaños de Mamá', 'warning');
                return;
            }
            const mmdd = `${monthEl ? monthEl.value : '01'}-${dayEl ? dayEl.value : '01'}`;
            try {
                const res = await fetch(`${SYNC_API}/api/dates/${encodeURIComponent(getSyncCode())}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title, mmdd })
                });
                if (res.ok) {
                    if (titleEl) titleEl.value = '';
                    await loadEcosystemState();
                    showToast('Fecha guardada', `${title} (${formatMmddLabel(mmdd)})`, 'success');
                }
            } catch {
                showToast('Sin conexión', 'No se pudo guardar la fecha', 'warning');
            }
        };
    }

    if ($('timerBtn')) {
        $('timerBtn').onclick = () => openDeviceTimerPanel();
    }
    document.querySelectorAll('.device-timer-preset').forEach(btn => {
        btn.onclick = (e) => {
            e.stopPropagation();
            const mins = parseInt(btn.dataset.mins, 10) || 15;
            startDeviceTimer(mins);
        };
    });
    if ($('deviceTimerCloseBtn')) {
        $('deviceTimerCloseBtn').onclick = (e) => {
            e.stopPropagation();
            closeDeviceTimer();
        };
    }
    if ($('deviceTimerActionBtn')) {
        $('deviceTimerActionBtn').onclick = (e) => {
            e.stopPropagation();
            closeDeviceTimer();
        };
    }

    if ($('deviceScreen')) {
        $('deviceScreen').onclick = (e) => {
            if (e.target && (e.target.id === 'deviceMsgOkBtn' || e.target.id === 'deviceMsgSpeakBtn' || e.target.id === 'deviceMedConfirmBtn' || e.target.closest('#deviceTimerOverlay') || e.target.closest('#deviceMenuOverlay') || e.target.closest('#deviceFooterBar'))) return;
            const screen = $('deviceScreen');
            if (screen && (screen.classList.contains('showing-med') || screen.classList.contains('showing-msg') || screen.classList.contains('showing-timer'))) return;
            toggleDeviceMenu();
        };
        // Automatic ambient gesture every 30 minutes over the clock, then fades back to clock
        setInterval(() => {
            showTemporaryGesture();
        }, 30 * 60 * 1000);
    }
    if ($('deviceMenuBackBtn')) {
        $('deviceMenuBackBtn').onclick = (e) => {
            e.stopPropagation();
            closeDeviceMenu();
        };
    }
    if ($('carouselPrevBtn')) {
        $('carouselPrevBtn').onclick = (e) => {
            e.stopPropagation();
            stepDeviceCarousel(-1);
        };
    }
    if ($('carouselNextBtn')) {
        $('carouselNextBtn').onclick = (e) => {
            e.stopPropagation();
            stepDeviceCarousel(1);
        };
    }
    if ($('deviceCarouselDots')) {
        document.querySelectorAll('#deviceCarouselDots .carousel-dot').forEach((dot, idx) => {
            dot.onclick = (e) => {
                e.stopPropagation();
                deviceCarouselIdx = idx;
                renderDeviceCarousel(true);
            };
        });
    }
    if ($('deviceMenuOverlay')) {
        let touchStartX = null;
        $('deviceMenuOverlay').addEventListener('touchstart', (e) => {
            if (e.touches && e.touches[0]) touchStartX = e.touches[0].clientX;
        }, { passive: true });
        $('deviceMenuOverlay').addEventListener('touchend', (e) => {
            if (touchStartX === null || !e.changedTouches || !e.changedTouches[0]) return;
            const dx = e.changedTouches[0].clientX - touchStartX;
            touchStartX = null;
            if (Math.abs(dx) > 36) stepDeviceCarousel(dx < 0 ? 1 : -1);
        }, { passive: true });
    }
    if ($('carouselActionBtn')) {
        $('carouselActionBtn').onclick = (e) => {
            e.stopPropagation();
            const slide = DEVICE_CAROUSEL_SLIDES[deviceCarouselIdx];
            if (!slide) return;
            closeDeviceMenu();
            if (slide.key === 'summary' && $('summaryBtn')) $('summaryBtn').click();
            if (slide.key === 'callme' && $('callMeBtn')) $('callMeBtn').click();
            if (slide.key === 'timer' && $('timerBtn')) $('timerBtn').click();
            if (slide.key === 'flashlight' && $('flashlightBtn')) $('flashlightBtn').click();
        };
    }
    if ($('deviceSosHoldBtn')) {
        const startSosHold = (e) => {
            e.stopPropagation();
            if (sosHoldRaf) return;
            sosHoldTriggered = false;
            sosHoldStart = performance.now();
            const HOLD_MS = 2000;
            const tick = (now) => {
                const elapsed = now - sosHoldStart;
                const pct = Math.min(100, (elapsed / HOLD_MS) * 100);
                if ($('sosHoldFill')) $('sosHoldFill').style.width = `${pct}%`;
                if ($('sosHoldLabel')) {
                    const rem = Math.max(0.1, (HOLD_MS - elapsed) / 1000).toFixed(1);
                    $('sosHoldLabel').textContent = elapsed >= HOLD_MS ? 'Enviando SOS...' : `Mantén ${rem}s...`;
                }
                if (elapsed >= HOLD_MS) {
                    sosHoldTriggered = true;
                    sosHoldRaf = null;
                    if (navigator.vibrate) navigator.vibrate([180, 80, 180]);
                    closeDeviceMenu();
                    if ($('sosTestBtn')) $('sosTestBtn').click();
                    return;
                }
                sosHoldRaf = requestAnimationFrame(tick);
            };
            sosHoldRaf = requestAnimationFrame(tick);
        };
        const releaseSosHold = (e) => {
            if (e) e.stopPropagation();
            if (!sosHoldTriggered && sosHoldStart) {
                cancelSosHold();
                showToast('Protección SOS', 'Mantén pulsado 2 segundos seguidos para evitar envíos por error', 'info');
            }
        };
        $('deviceSosHoldBtn').addEventListener('pointerdown', startSosHold);
        $('deviceSosHoldBtn').addEventListener('pointerup', releaseSosHold);
        $('deviceSosHoldBtn').addEventListener('pointerleave', () => { if (!sosHoldTriggered && sosHoldStart) cancelSosHold(); });
        $('deviceSosHoldBtn').addEventListener('pointercancel', () => cancelSosHold());
    }
    if ($('deviceFooterBar')) {
        $('deviceFooterBar').onclick = (e) => {
            e.stopPropagation();
            previewDeviceMedAlarm();
        };
    }
    if ($('deviceMedConfirmBtn')) {
        $('deviceMedConfirmBtn').onclick = (e) => {
            e.stopPropagation();
            const currentSlot = deviceMedQueue[deviceMedIndex];
            if (currentSlot) {
                const hist = JSON.parse(localStorage.getItem('tomasMC') || '[]');
                hist.push({
                    fecha: new Date().toISOString(),
                    paciente: currentSlot.paciente || 'MAMÁ',
                    pastilla: currentSlot.nombre,
                    cantidad: currentSlot.cant,
                    hora: currentSlot.hora
                });
                localStorage.setItem('tomasMC', JSON.stringify(hist));
            }
            if (deviceMedIndex < deviceMedQueue.length - 1) {
                deviceMedIndex++;
                renderDeviceMedPage();
            } else {
                stopAlarm();
                const screen = $('deviceScreen');
                if (screen) screen.classList.remove('showing-med');
                showTemporaryGesture('happy');
                if (currentSlot) {
                    confirmedTodaySet.add(currentSlot.hora);
                    fetch(`${SYNC_API}/api/device/${encodeURIComponent(getSyncCode())}/confirm`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            time: currentSlot.hora,
                            tz: activeDeviceTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid'
                        })
                    }).then(() => loadEcosystemState()).catch(() => { });
                }
                showToast('Alarma confirmada', 'Celebración en pantalla y registro guardado', 'success');
            }
        };
    }
    if ($('deviceMsgSpeakBtn')) {
        $('deviceMsgSpeakBtn').onclick = (e) => {
            e.stopPropagation();
            const txt = $('deviceMsgText') ? $('deviceMsgText').textContent : '';
            speakFamilyMessage(txt);
        };
    }
    if ($('deviceMsgOkBtn')) {
        $('deviceMsgOkBtn').onclick = async (e) => {
            e.stopPropagation();
            const screen = $('deviceScreen');
            if (screen) screen.classList.remove('showing-msg', 'is-msg-alert');
            stopNenoSpeech();
            lastShownFamilyMsgAt = null;
            try {
                await fetch(`${SYNC_API}/api/message/${encodeURIComponent(getSyncCode())}/read`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}'
                });
                showToast('Mensaje leído', 'Se limpió en todos tus dispositivos', 'success');
            } catch { }
        };
    }
    if ($('summaryBtn')) {
        $('summaryBtn').onclick = async () => {
            await loadEcosystemState();
            if (!latestDeviceSummary) return;
            showToast('Resumen del día', latestDeviceSummary.slice(0, 75) + '...', 'info');
            speakWithNeno(latestDeviceSummary, 'summary');
        };
    }
    if ($('flashlightBtn')) {
        $('flashlightBtn').onclick = () => {
            const screen = $('deviceScreen');
            if (!screen) return;
            deviceFlashlight = !deviceFlashlight;
            if (deviceFlashlight) screen.classList.remove('showing-face');
            screen.classList.toggle('is-flashlight', deviceFlashlight);
            showToast(deviceFlashlight ? 'Linterna encendida' : 'Linterna apagada', '', 'info');
        };
    }
    if ($('callMeBtn')) {
        $('callMeBtn').onclick = async () => {
            showTemporaryGesture('happy');
            try {
                const res = await fetch(`${SYNC_API}/api/device/${encodeURIComponent(getSyncCode())}/callme`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}'
                });
                const resData = res.ok ? await res.json() : {};
                const sent = resData.sent || 0;
                showToast(
                    'Aviso "Llámame" enviado',
                    sent > 0
                        ? `Notificación enviada a ${sent} dispositivo(s)`
                        : 'Enviado a Oracle (0 móviles suscritos aún — activa Push en Ajustes)',
                    sent > 0 ? 'success' : 'info'
                );
            } catch {
                showToast('Aviso "Llámame"', 'Sin conexión para enviar Push', 'warning');
            }
        };
    }
    if ($('saveOwnerNameBtn') && $('ownerNameInput')) {
        const saveOwner = async () => {
            const ownerName = $('ownerNameInput').value.trim();
            try {
                const res = await fetch(`${SYNC_API}/api/safety/${encodeURIComponent(getSyncCode())}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ownerName })
                });
                if (res.ok) {
                    await loadEcosystemState();
                    showToast(
                        'Nombre guardado',
                        ownerName ? `Los avisos dirán "${ownerName}"` : 'Se usará "Tu familiar"',
                        'success'
                    );
                }
            } catch {
                showToast('Sin conexión', 'No se pudo guardar el nombre', 'warning');
            }
        };
        $('saveOwnerNameBtn').onclick = saveOwner;
        $('ownerNameInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                saveOwner();
            }
        });
    }
    if ($('inactivitySelect')) {
        $('inactivitySelect').onchange = async () => {
            const inactivityHour = parseInt($('inactivitySelect').value, 10);
            try {
                await fetch(`${SYNC_API}/api/safety/${encodeURIComponent(getSyncCode())}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ inactivityHour })
                });
                showToast('Aviso matinal guardado', inactivityHour ? `Aviso si no hay actividad antes de las ${inactivityHour === 12 ? '12:00 PM' : `${inactivityHour}:00 AM`}` : 'Alerta matinal desactivada', 'success');
            } catch { }
        };
    }
    if ($('homeCareToggle')) {
        $('homeCareToggle').onchange = async () => {
            const homeCareEnabled = $('homeCareToggle').checked;
            try {
                await fetch(`${SYNC_API}/api/safety/${encodeURIComponent(getSyncCode())}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ homeCareEnabled })
                });
                showToast(
                    homeCareEnabled ? 'Aviso de cuidado activado' : 'Aviso de cuidado desactivado',
                    homeCareEnabled ? 'Recordatorio amable diario a las 12:30 PM y 10:00 PM' : 'No se enviará el recordatorio diario',
                    homeCareEnabled ? 'success' : 'info'
                );
            } catch { }
        };
    }
    document.querySelectorAll('.volume-seg-btn').forEach(btn => {
        btn.onclick = async () => {
            const volume = btn.dataset.volume || 'medio';
            applyDeviceVolumeUI(volume);
            try {
                const res = await fetch(`${SYNC_API}/api/safety/${encodeURIComponent(getSyncCode())}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ volume })
                });
                if (res.ok) {
                    const labels = { suave: 'Suave', medio: 'Medio', alto: 'Alto' };
                    showToast('Volumen actualizado', `El reloj usará nivel ${labels[volume] || 'Medio'}`, 'success');
                }
            } catch {
                showToast('Sin conexión', 'No se pudo guardar el volumen', 'warning');
            }
        };
    });
    if ($('nightDimToggle')) {
        $('nightDimToggle').onchange = async () => {
            const nightDim = $('nightDimToggle').checked;
            try {
                await fetch(`${SYNC_API}/api/safety/${encodeURIComponent(getSyncCode())}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ nightDim })
                });
                showToast(
                    nightDim ? 'Atenuación nocturna activada' : 'Atenuación nocturna desactivada',
                    nightDim ? 'La pantalla bajará su brillo entre las 10:30 PM y las 7:00 AM' : 'Mantendrá brillo estándar de noche',
                    nightDim ? 'success' : 'info'
                );
            } catch { }
        };
    }
    if ($('testHomeCareMiddayBtn')) {
        $('testHomeCareMiddayBtn').onclick = () => {
            const list = (homeCarePromptsData && homeCarePromptsData.midday && homeCarePromptsData.midday.length) ? homeCarePromptsData.midday : [];
            if (!list.length) return;
            const msg = list[homeCareMiddayIdx % list.length];
            homeCareMiddayIdx++;
            speakWithNeno(msg, 'homecare');
            showToast('Ejemplo 12:30 PM', msg, 'info');
        };
    }
    if ($('testHomeCareNightBtn')) {
        $('testHomeCareNightBtn').onclick = () => {
            const list = (homeCarePromptsData && homeCarePromptsData.night && homeCarePromptsData.night.length) ? homeCarePromptsData.night : [];
            if (!list.length) return;
            const msg = list[homeCareNightIdx % list.length];
            homeCareNightIdx++;
            speakWithNeno(msg, 'homecare');
            showToast('Ejemplo 10:00 PM', msg, 'info');
        };
    }
    if ($('sosTestBtn')) {
        $('sosTestBtn').onclick = async () => {
            showTemporaryGesture('alert');
            try {
                const res = await fetch(`${SYNC_API}/api/device/${encodeURIComponent(getSyncCode())}/sos`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}'
                });
                const resData = res.ok ? await res.json() : {};
                const sent = resData.sent || 0;
                showToast(
                    'Alerta SOS enviada',
                    sent > 0
                        ? `Notificación enviada a ${sent} dispositivo(s) vinculados`
                        : 'Enviado a Oracle (0 móviles suscritos aún — activa Push en Ajustes)',
                    'warning'
                );
            } catch {
                showToast('SOS (modo local)', 'Sin conexión para enviar Push', 'warning');
            }
        };
    }
    if ($('readVerseBtn')) {
        $('readVerseBtn').onclick = () => {
            const text = $('dailyVerseText') ? $('dailyVerseText').textContent : '';
            if (!text) return;
            speakWithNeno(`El versículo del día es: ${text}`, 'verse');
        };
    }
    if ($('citySearchBtn') && $('citySearchInput')) {
        $('citySearchBtn').onclick = () => searchCitiesOpenMeteo($('citySearchInput').value);
        $('citySearchInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                searchCitiesOpenMeteo($('citySearchInput').value);
            }
        });
    }
    if ($('detectLocationBtn')) {
        $('detectLocationBtn').onclick = () => {
            if (!('geolocation' in navigator)) {
                showToast('No disponible', 'Usa el buscador de ciudad arriba', 'warning');
                return;
            }
            if ($('locationStatus')) $('locationStatus').textContent = 'Obteniendo ubicación exacta...';
            navigator.geolocation.getCurrentPosition(async (pos) => {
                const { latitude, longitude } = pos.coords;
                let cityLabel = `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`;
                try {
                    const geo = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=es`);
                    if (geo.ok) {
                        const gd = await geo.json();
                        const city = gd.city || gd.locality || gd.principalSubdivision || '';
                        const country = gd.countryName || '';
                        if (city) cityLabel = country ? `${city}, ${country}` : city;
                    }
                } catch { }
                const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid';
                await saveDeviceLocation(cityLabel, latitude, longitude, tz);
            }, () => {
                if ($('locationStatus')) $('locationStatus').textContent = 'Permiso denegado. Busca tu ciudad manualmente arriba.';
                showToast('Ubicación bloqueada', 'Escribe tu ciudad en el buscador', 'warning');
            }, { timeout: 8000 });
        };
    }

    loadEcosystemState();

    if ($('familyMsgInput') && $('msgCharCount')) {
        $('familyMsgInput').addEventListener('input', () => {
            $('msgCharCount').textContent = `${$('familyMsgInput').value.length} / 40`;
        });
    }
    document.querySelectorAll('#accentSwatches .swatch-btn').forEach(btn => {
        btn.onclick = async () => {
            const accent = btn.dataset.accent || 'auto';
            applyDeviceAccent(accent);
            try {
                await fetch(`${SYNC_API}/api/theme/${encodeURIComponent(getSyncCode())}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        theme: $('deviceThemeSelect') ? $('deviceThemeSelect').value : 'dia',
                        accent
                    })
                });
                showToast('Color actualizado', 'Aplicado al reloj, clima, fecha y pastillas', 'success');
            } catch {
                showToast('Sin conexión', 'Color aplicado localmente', 'warning');
            }
        };
    });
    if ($('deviceThemeSelect')) {
        $('deviceThemeSelect').onchange = async () => {
            const theme = $('deviceThemeSelect').value;
            applyDeviceTheme(theme);
            try {
                await fetch(`${SYNC_API}/api/theme/${encodeURIComponent(getSyncCode())}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ theme, accent: currentDeviceAccent })
                });
                showToast('Carátula actualizada', `El reloj usará el estilo "${theme}"`, 'success');
            } catch {
                showToast('Sin conexión', 'No se pudo actualizar la carátula', 'warning');
            }
        };
    }
    if ($('sendFamilyMsgBtn')) {
        $('sendFamilyMsgBtn').onclick = async () => {
            const input = $('familyMsgInput');
            const text = input ? input.value.trim() : '';
            if (!text) {
                showToast('Escribe un mensaje', 'Ingresa un saludo para enviar al reloj', 'warning');
                return;
            }
            try {
                const res = await fetch(`${SYNC_API}/api/message/${encodeURIComponent(getSyncCode())}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text })
                });
                if (res.ok) {
                    const msgJson = await res.json().catch(() => ({}));
                    lastShownFamilyMsgAt = (msgJson.message && msgJson.message.at) ? msgJson.message.at : null;
                    input.value = '';
                    if ($('msgCharCount')) $('msgCharCount').textContent = '0 / 40';
                    playMessageChime();
                    const screen = $('deviceScreen');
                    if (screen && $('deviceMsgText')) {
                        $('deviceMsgText').textContent = text;
                        screen.classList.remove('showing-face', 'showing-menu', 'is-flashlight', 'is-msg-alert');
                        void screen.offsetWidth;
                        screen.classList.add('showing-msg', 'is-msg-alert');
                    }
                    setTimeout(() => speakFamilyMessage(text), 650);
                    showToast('Mensaje enviado', 'Sonó alerta, se lee en voz alta y destella hasta leerlo', 'success');
                }
            } catch {
                showToast('Sin conexión', 'No se pudo enviar el mensaje', 'warning');
            }
        };
    }
    checkPushStatus();

    const alarmParam = params.get('alarm');
    if (alarmParam) {
        try {
            const parsed = JSON.parse(alarmParam);
            if (parsed && parsed.meds && parsed.meds.length) {
                setTimeout(() => openAlarmFromPush(parsed.time, parsed.meds), 300);
            }
        } catch { }
    }

    initIosInstallAssistant();
    initConsentModal();
    initializeAlarmSystem();
    updateClockAndGreeting();
    setInterval(updateClockAndGreeting, 15000);
    setInterval(() => {
        if (!document.hidden) loadEcosystemState();
    }, 12000);

    console.log('✅ NENNO KIN iniciado - Sistema activo');
};

if ($('tabNuevo')) $('tabNuevo').onclick = () => cambiarPestaña('nuevo');
if ($('backToMediclockBtn')) $('backToMediclockBtn').onclick = () => cambiarPestaña('medicamentos');
$('tabMedicamentos').onclick = () => cambiarPestaña('medicamentos');
if ($('tabDispositivo')) $('tabDispositivo').onclick = () => cambiarPestaña('dispositivo');
if ($('openMediclockCard')) $('openMediclockCard').onclick = () => cambiarPestaña('medicamentos');
if ($('tabAjustes')) $('tabAjustes').onclick = () => cambiarPestaña('ajustes');
if ($('quickAddLink')) $('quickAddLink').onclick = () => cambiarPestaña('nuevo');
if ($('emptyAddBtn')) $('emptyAddBtn').onclick = () => cambiarPestaña('nuevo');

nombre.oninput = function () { this.value = upper(this.value); };
paciente.oninput = function () { this.value = upper(this.value); };

$('menos').onclick = () => {
    cant.value = Math.max(0.25, parseFloat(cant.value) - 0.25).toFixed(2);
};

$('mas').onclick = () => {
    cant.value = (parseFloat(cant.value) + 0.25).toFixed(2);
};

$('newMenos').onclick = () => {
    $('newCant').value = Math.max(0.25, parseFloat($('newCant').value) - 0.25).toFixed(2);
};

$('newMas').onclick = () => {
    $('newCant').value = (parseFloat($('newCant').value) + 0.25).toFixed(2);
};

photoZone.onclick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';

    input.onchange = e => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = ev => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const scale = 600 / img.width;
                canvas.width = 600;
                canvas.height = img.height * scale;
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);

                foto = canvas.toDataURL('image/jpeg', 0.6);
                photoPreview.src = foto;
                photoPreview.classList.add('active');
                photoZone.style.display = 'none';
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    };
    input.click();
};

$('addBtn').onclick = () => {
    const n = upper(nombre.value);
    const p = upper(paciente.value);

    if (!n || !cant.value || !hora.value || !p) {
        alert('Completa todos los campos');
        return;
    }

    const id = Date.now().toString();
    meds[id] = {
        nombre: n,
        paciente: p,
        foto: foto,
        horas: [{ h: hora.value, cant: parseFloat(cant.value) }]
    };

    save();

    nombre.value = '';
    paciente.value = '';
    cant.value = '1';
    hora.value = '';
    foto = '';
    photoPreview.classList.remove('active');
    photoZone.style.display = 'block';

    showToast('Medicamento agregado', `${upper(n)} agregado para ${upper(p)}`, 'success');
    setTimeout(() => {
        cambiarPestaña('medicamentos');
        render();
    }, 800);
};

$('detailClose').onclick = () => detailModal.classList.remove('open');

$('calBtn').onclick = () => {
    const tomas = JSON.parse(localStorage.getItem('tomasMC') || '[]');
    const body = $('calBody');

    if (!tomas.length) {
        body.innerHTML = `
                    <div class="empty">
                        <div class="empty-icon">${UI_SVG.calendar}</div>
                        <p class="empty-text">Sin registros aún</p>
                    </div>
                `;
    } else {
        tomas.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
        body.innerHTML = tomas.map(t => {
            const fecha = new Date(t.fecha).toLocaleDateString('es-ES', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
                hour12: true
            });
            return `
                        <div class="cal-item">
                            <div class="cal-item-header">
                                <span class="cal-item-name">${upper(t.pastilla)}</span>
                                <span class="cal-item-date">${fecha}</span>
                            </div>
                            <div class="cal-item-detail">${upper(t.paciente)} · ${t.cantidad}u a las ${formatTime12h(t.hora)}</div>
                        </div>
                    `;
        }).join('');
    }

    calModal.classList.add('open');
};

$('calClose').onclick = () => calModal.classList.remove('open');

$('testBtn').onclick = (e) => {
    if (e) e.stopPropagation();
    ensureAudioReady();
    const keys = Object.keys(meds);
    if (!keys.length) {
        showToast('Agrega un medicamento', 'Registra uno primero para probar el aviso', 'warning');
        return;
    }

    const testMedicamentos = [];

    for (let i = 0; i < Math.min(keys.length, 3); i++) {
        const m = meds[keys[i]];
        if (m.horas && m.horas.length) {
            testMedicamentos.push({
                paciente: m.paciente || 'PACIENTE',
                nombre: m.nombre,
                cantidad: m.horas[0].cant,
                foto: m.foto
            });
        }
    }

    if (testMedicamentos.length === 0) {
        showToast('Sin horario', 'El medicamento necesita un horario configurado', 'warning');
        return;
    }

    medsActuales = testMedicamentos;
    const now = new Date();
    horaActual = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    console.log('🧪 Probando alarma con:', testMedicamentos);
    showAlert();
};

$('cancelAddTime').onclick = () => {
    addTimeModal.classList.remove('open');
    currentMedForAddTime = null;
};

$('saveAddTime').onclick = () => {
    const horaValue = $('newHora').value;
    const cantidad = $('newCant').value;

    if (!horaValue) {
        showToast('Hora requerida', 'Selecciona una hora', 'warning');
        return;
    }

    if (!cantidad || parseFloat(cantidad) <= 0) {
        showToast('Cantidad inválida', 'Ingresa una cantidad válida', 'warning');
        return;
    }

    if (currentMedForAddTime) {
        const m = meds[currentMedForAddTime];
        if (m.horas.some(x => x.h === horaValue)) {
            showToast('Hora duplicada', 'Esta hora ya existe', 'warning');
            return;
        }

        m.horas.push({ h: horaValue, cant: parseFloat(cantidad) });
        m.horas.sort((a, b) => a.h.localeCompare(b.h));

        save();
        render();
        addTimeModal.classList.remove('open');
        currentMedForAddTime = null;

        showToast('Hora agregada', `${horaValue} · ${cantidad}u`, 'success');
    }
};

$('editMenos').onclick = () => {
    $('editCant').value = Math.max(0.25, parseFloat($('editCant').value) - 0.25).toFixed(2);
};

$('editMas').onclick = () => {
    $('editCant').value = (parseFloat($('editCant').value) + 0.25).toFixed(2);
};

$('saveEditTime').onclick = () => {
    if (!editingTimeData) return;

    const newHora = $('editHora').value;
    const newCant = $('editCant').value;
    const m = meds[editingTimeData.medId];

    if (!newHora || !newCant) {
        showToast('Campos requeridos', 'Completa hora y cantidad', 'warning');
        return;
    }

    const idx = m.horas.findIndex(x => x.h === editingTimeData.oldHora);
    if (idx === -1) return;

    if (newHora !== editingTimeData.oldHora && m.horas.some(x => x.h === newHora)) {
        showToast('Hora duplicada', 'Esta hora ya existe', 'warning');
        return;
    }

    m.horas[idx].h = newHora;
    m.horas[idx].cant = parseFloat(newCant);
    m.horas.sort((a, b) => a.h.localeCompare(b.h));

    const oldHora = editingTimeData.oldHora;
    save();
    render();
    editTimeModal.classList.remove('open');
    editingTimeData = null;

    showToast('Horario actualizado', `${oldHora} → ${newHora}`, 'success');
};

$('deleteTime').onclick = () => {
    if (!editingTimeData) return;

    if (confirm(`¿Eliminar el horario ${editingTimeData.oldHora}?`)) {
        const m = meds[editingTimeData.medId];
        const idx = m.horas.findIndex(x => x.h === editingTimeData.oldHora);

        if (idx !== -1) {
            const oldHora = editingTimeData.oldHora;
            m.horas.splice(idx, 1);
            save();
            render();
            editTimeModal.classList.remove('open');
            editingTimeData = null;

            showToast('Horario eliminado', `Hora ${oldHora} eliminada`, 'success');
        }
    }
};

$('cancelEditTime').onclick = () => {
    editTimeModal.classList.remove('open');
    editingTimeData = null;
};

[detailModal, editTimeModal, calModal, addTimeModal].forEach(modal => {
    modal.onclick = e => {
        if (e.target === modal) {
            modal.classList.remove('open');
            if (modal === editTimeModal) editingTimeData = null;
            if (modal === addTimeModal) currentMedForAddTime = null;
        }
    };
});

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
        console.log('✉️ Mensaje del SW:', event.data.type);
        if (event.data && event.data.type === 'OPEN_ALARM_FROM_PUSH') {
            openAlarmFromPush(event.data.time, event.data.meds);
        } else if (event.data && event.data.type === 'CHECK_ALARMS') {
            checkAlarms();
        }
    });
}

if ('wakeLock' in navigator) {
    try {
        navigator.wakeLock.request('screen').then(wakeLock => {
            console.log('🔋 Wake Lock activado');
        }).catch(err => {
            console.log('Wake Lock no disponible:', err);
        });
    } catch (err) {
        console.log('Wake Lock no soportado:', err);
    }
}

window.onbeforeunload = () => {
    if (checkInterval) clearInterval(checkInterval);
    stopAlarm();
};

function updateClockAndGreeting() {
    const now = new Date();
    let hh24 = now.getHours().toString().padStart(2, '0');
    let mm = now.getMinutes().toString().padStart(2, '0');
    let hNum = now.getHours();
    let dateObj = now;

    if (activeDeviceTimezone) {
        try {
            const parts = new Intl.DateTimeFormat('en-GB', {
                timeZone: activeDeviceTimezone,
                hour: '2-digit', minute: '2-digit', hour12: false
            }).formatToParts(now);
            const getP = t => parts.find(p => p.type === t)?.value || '00';
            hNum = parseInt(getP('hour'), 10) % 24;
            hh24 = String(hNum).padStart(2, '0');
            mm = getP('minute');
        } catch { }
    }

    const p12 = formatTime12hParts(`${hh24}:${mm}`);
    const clockEl = $('liveClock');
    if (clockEl) clockEl.textContent = p12.full;
    if ($('deviceBigTime')) $('deviceBigTime').textContent = p12.time;
    if ($('deviceAmPm')) $('deviceAmPm').textContent = p12.ampm;
    if ($('deviceDateSub')) {
        $('deviceDateSub').textContent = dateObj.toLocaleDateString('es-ES', {
            timeZone: activeDeviceTimezone || undefined,
            weekday: 'short',
            day: 'numeric',
            month: 'short'
        }).replace('.', '');
    }

    const dateEl = $('headerDate');
    if (dateEl) {
        const saludo = hNum < 12 ? 'Buenos días' : hNum < 20 ? 'Buenas tardes' : 'Buenas noches';
        const fecha = dateObj.toLocaleDateString('es-ES', {
            weekday: 'long',
            day: 'numeric',
            month: 'long'
        });
        dateEl.textContent = `${saludo} · ${fecha}`;
    }
}

function updateNextDoseCard() {
    const timeEl = $('nextDoseTime');
    const nameEl = $('nextDoseName');
    const subEl = $('nextDoseSub');
    if (!timeEl || !nameEl || !subEl) return;

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const allDoses = [];

    Object.values(meds).forEach(med => {
        (med.horas || []).forEach(slot => {
            const [sh, sm] = slot.h.split(':').map(Number);
            const slotMinutes = sh * 60 + sm;
            allDoses.push({
                hora: slot.h,
                cant: slot.cant,
                nombre: med.nombre,
                paciente: med.paciente,
                diff: slotMinutes >= nowMinutes ? slotMinutes - nowMinutes : (1440 - nowMinutes) + slotMinutes,
                isTomorrow: slotMinutes < nowMinutes
            });
        });
    });

    const nextMedEl = $('deviceNextMed');
    const ecoSummaryEl = $('ecoNextDoseSummary');

    if (!allDoses.length) {
        timeEl.textContent = '--:--';
        nameEl.textContent = 'Sin tomas programadas';
        subEl.textContent = 'Toca "Agregar" abajo para registrar tu primera medicina';
        if (nextMedEl) nextMedEl.textContent = 'Sin tomas';
        if (ecoSummaryEl) ecoSummaryEl.textContent = 'Alarmas · Sin avisos pendientes';
        return;
    }

    allDoses.sort((a, b) => a.diff - b.diff);
    const next = allDoses[0];
    const sameTimeCount = allDoses.filter(d => d.hora === next.hora).length;
    const nextTime12 = formatTime12h(next.hora);
    timeEl.textContent = nextTime12;
    nameEl.textContent = upper(next.nombre);
    const unidad = next.cant === 1 ? 'pastilla' : 'pastillas';
    subEl.textContent = `${upper(next.paciente)} · ${next.cant} ${unidad}${next.isTomorrow ? ' (mañana)' : ''}`;
    if (nextMedEl) {
        nextMedEl.innerHTML = sameTimeCount > 1
            ? `${UI_SVG.alarm}<span>${nextTime12} · ${sameTimeCount} alarmas</span>`
            : `${UI_SVG.alarm}<span>${nextTime12} · </span>`;
        if (sameTimeCount <= 1) {
            const nameSpan = document.createElement('span');
            nameSpan.textContent = next.nombre;
            nextMedEl.querySelector('span').appendChild(nameSpan);
        }
    }
    if (ecoSummaryEl) ecoSummaryEl.textContent = `Alarmas · Próxima: ${nextTime12} (${next.nombre})`;
}

const shareShortcutBtn = document.getElementById('shareShortcutBtn');
if (shareShortcutBtn) {
    shareShortcutBtn.addEventListener('click', () => {
        syncToCloud();
        const code = getSyncCode();
        const appLink = `${window.location.origin}${window.location.pathname}?sync=${encodeURIComponent(code)}`;
        const currentMeds = JSON.parse(localStorage.getItem('medsMC2') || '{}');
        const entries = Object.values(currentMeds);
        let lines = [];
        lines.push('*NENNO KIN — Tus alarmas programadas*');
        lines.push('');
        lines.push('1. *Instala NENNO KIN en tu iPhone:*');
        lines.push('Abre este enlace en Safari, toca *Compartir* (cuadrado con flecha) y elige *"Añadir a pantalla de inicio"*:');
        lines.push(appLink);
        lines.push('');

        if (entries.length > 0) {
            lines.push('2. *Tus horarios programados:*');
            entries.forEach(med => {
                (med.horas || []).forEach(slot => {
                    const cant = slot.cant || 1;
                    lines.push(`• *${formatTime12h(slot.h)}* — ${med.nombre} (${cant} ${cant == 1 ? 'pastilla' : 'pastillas'})`);
                });
            });
        }

        const waUrl = `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
        window.open(waUrl, '_blank');
    });
}
