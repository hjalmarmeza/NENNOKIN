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

// Definiciones explícitas de UI para evitar ReferenceErrors
const nombre = $('nombre'), paciente = $('paciente'), cant = $('cant'), hora = $('hora'), lista = $('lista'), empty = $('empty');
const sonidoOn = $('sonidoOn'), vozOn = $('vozOn'), volSlider = $('volSlider'), volValue = $('volValue');
const alertModal = $('alertModal'), detailModal = $('detailModal'), editTimeModal = $('editTimeModal'), calModal = $('calModal'), addTimeModal = $('addTimeModal');
const photoZone = $('photoZone'), photoPreview = $('photoPreview');

// CORRECCIÓN 1: Sistema de alarmas mejorado
function initializeAlarmSystem() {
    console.log('🔔 Inicializando sistema de alarmas mejorado...');
    showToast('🚀 Sistema Activo', 'Vigilando tus medicamentos cada 10s', 'info');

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

function checkAlarms() {
    const now = new Date();
    const currentTime = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');

    // Log visible para depuración
    console.log("⏱️ Verificando:", currentTime);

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

        // Mostrar visualmente
        if (alertModal) {
            alertModal.classList.add('open');
            showAlert();
        }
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
        let title = '⏰ MediClock - Hora de medicación';
        let body = `Hola. Es hora de tomar tu medicación.`;

        if (pacientes.length === 1) {
            title = `⏰ Alarma para ${upper(pacientes[0])}`;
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
        if (sonidoOn.checked) {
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
        audio.volume = parseFloat(volSlider.value);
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
    const raw = parseFloat(volSlider.value);
    return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.7;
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
    if (!sonidoOn.checked) return;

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
                title: 'Hora de tu medicación',
                artist: 'MediClock Activo'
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
        audio.volume = parseFloat(volSlider.value) * 0.5;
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
    if (!vozOn.checked || !('speechSynthesis' in window)) {
        if (sonidoOn.checked && alarmaOn) playAlarmSound();
        return;
    }

    if (speechSynthesis.speaking || speechSynthesis.pending) {
        speechSynthesis.cancel();
    }

    const pacientes = [...new Set(medsActuales.map(m => m.paciente))];
    let msg = '';

    if (pacientes.length === 1) {
        const paciente = pacientes[0];
        const medicamentos = medsActuales.filter(m => m.paciente === paciente);
        msg = `Hola ${paciente}. Son las ${horaActual}. `;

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
        msg = `Son las ${horaActual}. Es hora de medicación para `;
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
    if (sonidoOn.checked && alarmaOn && !intervalo) {
        playAlarmSound();
    }
}

// CORRECCIÓN 4: Ventana de alerta con foto grande y datos claros
function showAlert() {
    if (!medsActuales.length) return;

    const pacientes = [...new Set(medsActuales.map(m => m.paciente))];

    if (pacientes.length === 1) {
        $('alertGreeting').textContent = `Hola ${upper(pacientes[0])}`;
    } else {
        $('alertGreeting').textContent = 'Hola a todos';
    }

    $('alertTimeDisplay').textContent = horaActual;

    const alertMedicationsList = $('alertMedicationsList');
    alertMedicationsList.innerHTML = '';

    medsActuales.forEach(med => {
        const medElement = document.createElement('div');
        medElement.className = 'alert-medication-container';
        const imgHtml = med.foto
            ? `<img class="alert-medication-img" src="${med.foto}" alt="${med.nombre}">`
            : `<div class="alert-medication-placeholder">💊</div>`;
        medElement.innerHTML = `
                    ${imgHtml}
                    <div class="alert-medication-footer">
                        <div class="alert-medication-header">
                            <div class="alert-medication-name" title="${upper(med.nombre)}">${upper(med.nombre)}</div>
                            <div class="alert-medication-patient">${upper(med.paciente)}</div>
                        </div>
                        <div class="alert-medication-qty">${med.cantidad} ${med.cantidad === 1 ? 'pastilla' : 'pastillas'}</div>
                    </div>
                `;
        alertMedicationsList.appendChild(medElement);
    });

    const total = medsActuales.reduce((s, m) => s + m.cantidad, 0);
    $('alertTotal').textContent = `Total: ${medsActuales.length} medicamento${medsActuales.length > 1 ? 's' : ''} (${total} unidades)`;

    alertModal.classList.add('open');
    activateAlarm();
}

async function activateAlarm() {
    console.log('🔔 Activando sistema de alerta dual...');
    alarmaOn = true;

    if (sonidoOn.checked) {
        await playTrumpetFanfare(getConfiguredVolume());
    }

    if (vozOn.checked) {
        if (sonidoOn.checked) {
            setTimeout(() => {
                if (alarmaOn) playVoiceReminder();
            }, 1150);
        } else {
            playVoiceReminder();
        }
    } else if (sonidoOn.checked) {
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
                ? `<img class="med-avatar" src="${m.foto}" alt="${m.nombre}" onerror="this.onerror=null; this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect width=%22100%22 height=%22100%22 fill=%22%23000%22/><text x=%2250%22 y=%2255%22 font-size=%2224%22 text-anchor=%22middle%22 fill=%22%23fff%22>💊</text></svg>';">`
                : `<div class="med-placeholder ${colorClass}">💊</div>`
            }
                    <div class="med-info">
                        <div class="med-name-row">
                            <div class="med-name" title="${upper(m.nombre)}">${upper(m.nombre)}</div>
                            <div class="med-patient">${upper(m.paciente)}</div>
                        </div>
                        <div class="med-times">
                            ${m.horas.map(h => `
                                <span class="time-chip ${colorClass}" data-h="${h.h}" data-cant="${h.cant}">
                                    ${h.h} · ${h.cant}u
                                </span>
                            `).join('')}
                            <button class="add-time-btn" data-id="${id}">+</button>
                        </div>
                    </div>
                    <div class="med-actions">
                        <button class="med-delete" data-id="${id}">🗑️</button>
                    </div>
                `;

        li.onclick = e => {
            if (e.target.classList.contains('med-delete') ||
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
                showToast('✅ Medicamento eliminado', 'El medicamento ha sido eliminado', 'success');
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
                    <span class="detail-time-hour">${h.h}</span>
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
            setSyncStatus(`✓ En la nube (${count} ${count === 1 ? 'medicina' : 'medicinas'}) · Código: ${code}`);
        } else {
            setSyncStatus(`⚠️ No se pudo sincronizar (HTTP ${res.status})`);
        }
    } catch (e) {
        console.warn('Sync offline (se mantiene local):', e);
        setSyncStatus('⚠️ Sin conexión a la nube (guardado solo en este navegador)');
    }
}

async function pullFromCloud(codeOverride) {
    const code = (codeOverride || getSyncCode()).trim();
    if (!code) return;
    try {
        const res = await fetch(`${SYNC_API}/api/sync/${encodeURIComponent(code)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.meds && Object.keys(data.meds).length > 0) {
            const merged = {};
            Object.keys(data.meds).forEach(id => {
                merged[id] = {
                    ...data.meds[id],
                    foto: (meds[id] && meds[id].foto) ? meds[id].foto : ''
                };
            });
            meds = merged;
            localStorage.setItem('medsMC2', JSON.stringify(meds));
            render();
        }
    } catch (e) {
        console.warn('No se pudo cargar desde la nube:', e);
    }
}

function save() {
    localStorage.setItem('medsMC2', JSON.stringify(meds));
    syncToCloud();
}

function saveConfig() {
    localStorage.setItem('mcConfig', JSON.stringify({
        sound: sonidoOn.checked,
        voice: vozOn.checked,
        vol: parseFloat(volSlider.value),
        voiceId: 'neno-es-sharvard-m'
    }));
}

function loadConfig() {
    const c = JSON.parse(localStorage.getItem('mcConfig') || '{}');
    if (c.sound !== undefined) sonidoOn.checked = c.sound;
    if (c.voice !== undefined) vozOn.checked = c.voice;
    if (c.vol !== undefined) {
        volSlider.value = c.vol;
        volValue.textContent = Math.round(c.vol * 100) + '%';
    }
}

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
        el.textContent = `✓ Términos v.${consent.version || TERMS_VERSION} aceptados (${fecha})`;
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
        setPushStatus('⚠️ Este navegador no soporta Push. En iPhone ábrelo desde "Pantalla de inicio".');
        return;
    }
    try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub && Notification.permission === 'granted') {
            setPushStatus('✓ Avisos Push activados en este celular');
            if ($('enablePushBtn')) $('enablePushBtn').textContent = '✓ Avisos activados (re-sincronizar)';
        } else {
            setPushStatus('');
        }
    } catch {
        setPushStatus('');
    }
}

async function enableWebPush() {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        showToast('En iPhone', 'Añade MediClock a Pantalla de Inicio desde Safari primero', 'warning');
        return false;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
        setPushStatus('⚠️ Permiso denegado. Actívalo en Ajustes → Notificaciones.');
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
        if (!subRes.ok) throw new Error('Error guardando suscripción');

        setPushStatus(`✓ Avisos Push activados · Código: ${code}`);
        if ($('enablePushBtn')) $('enablePushBtn').textContent = '✓ Avisos activados';
        showToast('🔔 Avisos activados', 'Ya llegarán aunque el celular esté bloqueado', 'success');
        return true;
    } catch (e) {
        console.error('Error activando Push:', e);
        setPushStatus('⚠️ Error al activar Push. Asegúrate de abrir desde Pantalla de Inicio.');
        showToast('Error al activar', 'Abre MediClock desde tu pantalla de inicio', 'warning');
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
            showToast('📨 Notificación enviada', 'Revisa la barra de notificaciones', 'success');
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
    const urlSync = params.get('sync');
    if (urlSync && /^[a-zA-Z0-9_-]{4,40}$/.test(urlSync)) {
        localStorage.setItem('mcSyncCode', urlSync);
    }
    const urlTts = params.get('tts');
    if (urlTts && /^https?:\/\/.+/.test(urlTts)) {
        localStorage.setItem('nenoTtsUrl', urlTts.replace(/\/+$/, ''));
    }

    const syncInput = $('syncCodeInput');
    if (syncInput) {
        syncInput.value = getSyncCode();
        syncInput.onchange = async () => {
            const val = syncInput.value.trim().replace(/[^a-zA-Z0-9_-]/g, '');
            if (val.length < 4) {
                showToast('Código muy corto', 'Usa al menos 4 letras o números', 'warning');
                syncInput.value = getSyncCode();
                return;
            }
            localStorage.setItem('mcSyncCode', val);
            syncInput.value = val;
            if (Object.keys(meds).length > 0) {
                await syncToCloud();
                showToast('Código actualizado', 'Horarios sincronizados en la nube', 'success');
            } else {
                await pullFromCloud(val);
                showToast('Sincronizado', 'Horarios cargados', 'success');
            }
        };
    }

    if ($('copyShortcutUrlBtn')) {
        $('copyShortcutUrlBtn').onclick = async () => {
            if (syncInput && syncInput.value.trim().length >= 4) {
                const val = syncInput.value.trim().replace(/[^a-zA-Z0-9_-]/g, '');
                localStorage.setItem('mcSyncCode', val);
                syncInput.value = val;
            }
            await syncToCloud();
            const url = getShortcutUrl();
            try {
                await navigator.clipboard.writeText(url);
                showToast('Sincronizado ✓', 'Nube actualizada y URL copiada', 'success');
            } catch {
                showToast('Sincronizado ✓', 'Horarios subidos a la nube', 'success');
            }
        };
    }

    loadConfig();
    render();
    if (urlSync) {
        pullFromCloud(urlSync);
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
let deviceMedQueue = [];
let deviceMedIndex = 0;

function renderDeviceMedPage() {
    const screen = $('deviceScreen');
    if (!screen || !deviceMedQueue.length) return;
    const item = deviceMedQueue[deviceMedIndex];
    if ($('deviceMedPager')) $('deviceMedPager').textContent = `${deviceMedIndex + 1} de ${deviceMedQueue.length}`;
    if ($('deviceMedTime')) $('deviceMedTime').textContent = item.hora;
    if ($('deviceMedName')) $('deviceMedName').textContent = upper(item.nombre);
    const unidad = item.cant === 1 ? 'pastilla' : 'pastillas';
    if ($('deviceMedQty')) $('deviceMedQty').textContent = `${item.cant} ${unidad}`;
    if ($('deviceMedConfirmBtn')) {
        $('deviceMedConfirmBtn').textContent = deviceMedIndex < deviceMedQueue.length - 1
            ? `✓ Siguiente (${deviceMedIndex + 1}/${deviceMedQueue.length})`
            : '✓ Ya la tomé';
    }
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
        showToast('Sin medicinas', 'Agrega una medicina en MediClock para ver el aviso', 'warning');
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

let latestDeviceSummary = '';

async function loadEcosystemState() {
    try {
        const res = await fetch(`${SYNC_API}/api/device/${encodeURIComponent(getSyncCode())}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.weather && $('deviceWeatherChip')) {
            $('deviceWeatherChip').textContent = `🌤️ ${data.weather.temp}°C`;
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
        if (data.accent) {
            applyDeviceAccent(data.accent);
        }
    } catch (e) {
        console.warn('No se pudo cargar estado del ecosistema:', e);
    }
}

function speakFamilyMessage(msgText) {
    if (!msgText) return;
    speakWithNeno(`Tienes un mensaje nuevo de tu familia: ${msgText}`, 'message');
}

    if ($('deviceScreen')) {
        $('deviceScreen').onclick = (e) => {
            if (e.target && (e.target.id === 'deviceMsgOkBtn' || e.target.id === 'deviceMsgSpeakBtn' || e.target.id === 'deviceMedConfirmBtn' || e.target.closest('#deviceFooterBar'))) return;
            const screen = $('deviceScreen');
            if (screen && (screen.classList.contains('showing-med') || screen.classList.contains('showing-msg'))) return;
            showTemporaryGesture();
        };
        // Automatic ambient gesture every 30 minutes over the clock, then fades back to clock
        setInterval(() => {
            showTemporaryGesture();
        }, 30 * 60 * 1000);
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
            if (deviceMedIndex < deviceMedQueue.length - 1) {
                deviceMedIndex++;
                renderDeviceMedPage();
            } else {
                const takenSlot = deviceMedQueue[deviceMedIndex];
                const screen = $('deviceScreen');
                if (screen) screen.classList.remove('showing-med');
                showTemporaryGesture('happy');
                if (takenSlot) {
                    fetch(`${SYNC_API}/api/device/${encodeURIComponent(getSyncCode())}/confirm`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            time: takenSlot.hora,
                            tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid'
                        })
                    }).then(() => loadEcosystemState()).catch(() => { });
                }
                showToast('✓ Toma confirmada', 'Celebración en pantalla del reloj', 'success');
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
        $('deviceMsgOkBtn').onclick = (e) => {
            e.stopPropagation();
            const screen = $('deviceScreen');
            if (screen) screen.classList.remove('showing-msg', 'is-msg-alert');
            stopNenoSpeech();
        };
    }
    if ($('summaryBtn')) {
        $('summaryBtn').onclick = async () => {
            await loadEcosystemState();
            if (!latestDeviceSummary) return;
            showToast('☀️ Resumen del día', latestDeviceSummary.slice(0, 75) + '...', 'info');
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
            showToast(deviceFlashlight ? '🔦 Linterna encendida' : 'Linterna apagada', '', 'info');
        };
    }
    if ($('sosTestBtn')) {
        $('sosTestBtn').onclick = async () => {
            showTemporaryGesture('alert');
            try {
                await fetch(`${SYNC_API}/api/device/${encodeURIComponent(getSyncCode())}/sos`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}'
                });
                showToast('🚨 Alerta SOS enviada', 'Notificación enviada a los dispositivos vinculados', 'warning');
            } catch {
                showToast('🚨 SOS (modo local)', 'Sin conexión para enviar Push', 'warning');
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
                    input.value = '';
                    if ($('msgCharCount')) $('msgCharCount').textContent = '0 / 40';
                    playMessageChime();
                    const screen = $('deviceScreen');
                    if (screen && $('deviceMsgText')) {
                        $('deviceMsgText').textContent = text;
                        screen.classList.remove('showing-face', 'is-flashlight', 'is-msg-alert');
                        void screen.offsetWidth;
                        screen.classList.add('showing-msg', 'is-msg-alert');
                    }
                    setTimeout(() => speakFamilyMessage(text), 650);
                    showToast('💌 Mensaje enviado', 'Sonó alerta, se lee en voz alta y destella hasta leerlo', 'success');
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

    initConsentModal();
    initializeAlarmSystem();
    updateClockAndGreeting();
    setInterval(updateClockAndGreeting, 15000);

    console.log('✅ NENNO KIN + MediClock iniciado - Sistema activo');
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

$('settingsToggle').onclick = () => {
    const panel = $('settingsPanel');
    const arrow = $('settingsArrow');
    panel.classList.toggle('open');
    arrow.classList.toggle('open');
};

volSlider.oninput = function () {
    volValue.textContent = Math.round(this.value * 100) + '%';
    saveConfig();
};

sonidoOn.onchange = saveConfig;
vozOn.onchange = saveConfig;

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

    showToast('✅ Medicamento agregado', `${upper(n)} agregado para ${upper(p)}`, 'success');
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
                        <div class="empty-icon">📅</div>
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
                hour: '2-digit',
                minute: '2-digit'
            });
            return `
                        <div class="cal-item">
                            <div class="cal-item-header">
                                <span class="cal-item-name">${upper(t.pastilla)}</span>
                                <span class="cal-item-date">${fecha}</span>
                            </div>
                            <div class="cal-item-detail">${upper(t.paciente)} · ${t.cantidad}u a las ${t.hora}</div>
                        </div>
                    `;
        }).join('');
    }

    calModal.classList.add('open');
};

$('calClose').onclick = () => calModal.classList.remove('open');

$('alertClose').onclick = () => {
    alertModal.classList.remove('open');
    stopAlarm();
};

$('alertTake').onclick = () => {
    medsActuales.forEach(med => {
        const hist = JSON.parse(localStorage.getItem('tomasMC') || '[]');
        hist.push({
            fecha: new Date().toISOString(),
            paciente: med.paciente,
            pastilla: med.nombre,
            cantidad: med.cantidad,
            hora: horaActual
        });
        localStorage.setItem('tomasMC', JSON.stringify(hist));
    });

    alertModal.classList.remove('open');
    stopAlarm();

    showToast('✓ Registrado en historial', 'La toma ha sido registrada correctamente', 'success');
};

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

$('testSound').onclick = async (e) => {
    if (e) e.stopPropagation();
    if (!sonidoOn.checked) {
        showToast('Sonido apagado', 'Activa "Sonido de alarma" primero', 'warning');
        return;
    }

    console.log('🎺 Probando fanfarria de trompeta...');
    try {
        await playTrumpetFanfare(getConfiguredVolume());
    } catch (err) {
        console.error('Error probando sonido:', err);
    }
};

$('cancelAddTime').onclick = () => {
    addTimeModal.classList.remove('open');
    currentMedForAddTime = null;
};

$('saveAddTime').onclick = () => {
    const horaValue = $('newHora').value;
    const cantidad = $('newCant').value;

    if (!horaValue) {
        showToast('⏰ Hora requerida', 'Selecciona una hora', 'warning');
        return;
    }

    if (!cantidad || parseFloat(cantidad) <= 0) {
        showToast('⚠️ Cantidad inválida', 'Ingresa una cantidad válida', 'warning');
        return;
    }

    if (currentMedForAddTime) {
        const m = meds[currentMedForAddTime];
        if (m.horas.some(x => x.h === horaValue)) {
            showToast('⚠️ Hora duplicada', 'Esta hora ya existe', 'warning');
            return;
        }

        m.horas.push({ h: horaValue, cant: parseFloat(cantidad) });
        m.horas.sort((a, b) => a.h.localeCompare(b.h));

        save();
        render();
        addTimeModal.classList.remove('open');
        currentMedForAddTime = null;

        showToast('✅ Hora agregada', `${horaValue} · ${cantidad}u`, 'success');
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
        showToast('⚠️ Campos requeridos', 'Completa hora y cantidad', 'warning');
        return;
    }

    const idx = m.horas.findIndex(x => x.h === editingTimeData.oldHora);
    if (idx === -1) return;

    if (newHora !== editingTimeData.oldHora && m.horas.some(x => x.h === newHora)) {
        showToast('⚠️ Hora duplicada', 'Esta hora ya existe', 'warning');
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

    showToast('✅ Horario actualizado', `${oldHora} → ${newHora}`, 'success');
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

            showToast('✅ Horario eliminado', `Hora ${oldHora} eliminada`, 'success');
        }
    }
};

$('cancelEditTime').onclick = () => {
    editTimeModal.classList.remove('open');
    editingTimeData = null;
};

[alertModal, detailModal, editTimeModal, calModal, addTimeModal].forEach(modal => {
    modal.onclick = e => {
        if (e.target === modal) {
            modal.classList.remove('open');
            if (modal === alertModal) stopAlarm();
            if (modal === editTimeModal) editingTimeData = null;
            if (modal === addTimeModal) currentMedForAddTime = null;
        }
    };
});

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
        console.log('✉️ Mensaje del SW:', event.data.type);
        if (event.data && event.data.type === 'NOTIFICATION_CLICK') {
            if (event.data.action === 'take') {
                medsActuales.forEach(med => {
                    const hist = JSON.parse(localStorage.getItem('tomasMC') || '[]');
                    hist.push({
                        fecha: new Date().toISOString(),
                        paciente: med.paciente,
                        pastilla: med.nombre,
                        cantidad: med.cantidad,
                        hora: horaActual
                    });
                    localStorage.setItem('tomasMC', JSON.stringify(hist));
                });
                stopAlarm();
                showToast('✓ Toma registrada', 'Desde notificación', 'success');
            }
        } else if (event.data && event.data.type === 'OPEN_ALARM_FROM_PUSH') {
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
    const h = now.getHours();
    const m = now.getMinutes().toString().padStart(2, '0');
    const hh = h.toString().padStart(2, '0');

    const clockEl = $('liveClock');
    if (clockEl) clockEl.textContent = `${hh}:${m}`;
    if ($('deviceBigTime')) $('deviceBigTime').textContent = `${hh}:${m}`;
    if ($('deviceDateSub')) {
        $('deviceDateSub').textContent = now.toLocaleDateString('es-ES', {
            weekday: 'short',
            day: 'numeric',
            month: 'short'
        }).replace('.', '');
    }

    const dateEl = $('headerDate');
    if (dateEl) {
        const saludo = h < 12 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
        const fecha = now.toLocaleDateString('es-ES', {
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
        if (ecoSummaryEl) ecoSummaryEl.textContent = 'MediClock · Sin tomas pendientes';
        return;
    }

    allDoses.sort((a, b) => a.diff - b.diff);
    const next = allDoses[0];
    const sameTimeCount = allDoses.filter(d => d.hora === next.hora).length;
    timeEl.textContent = next.hora;
    nameEl.textContent = upper(next.nombre);
    const unidad = next.cant === 1 ? 'pastilla' : 'pastillas';
    subEl.textContent = `${upper(next.paciente)} · ${next.cant} ${unidad}${next.isTomorrow ? ' (mañana)' : ''}`;
    if (nextMedEl) {
        nextMedEl.textContent = sameTimeCount > 1
            ? `💊 ${next.hora} · ${sameTimeCount} medicinas`
            : `💊 ${next.hora} · ${next.nombre}`;
    }
    if (ecoSummaryEl) ecoSummaryEl.textContent = `MediClock · Próxima: ${next.hora} (${next.nombre})`;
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
        lines.push('💊 *MediClock — Tus horarios de medicación*');
        lines.push('');
        lines.push('1️⃣ *Instala MediClock en tu iPhone:*');
        lines.push('Abre este enlace en Safari, toca *Compartir* (cuadrado con flecha) y elige *"Añadir a pantalla de inicio"*:');
        lines.push(appLink);
        lines.push('');

        if (entries.length > 0) {
            lines.push('2️⃣ *Tus horarios programados:*');
            entries.forEach(med => {
                (med.horas || []).forEach(slot => {
                    const cant = slot.cant || 1;
                    lines.push(`⏰ *${slot.h}* — ${med.nombre} (${cant} ${cant == 1 ? 'pastilla' : 'pastillas'})`);
                });
            });
        }

        const waUrl = `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
        window.open(waUrl, '_blank');
    });
}
