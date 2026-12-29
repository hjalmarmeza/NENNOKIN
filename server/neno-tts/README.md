# NENNO KIN Backend Unificado (Oracle Ampere A1 · ARM64)

Backend completo **100% Oracle + GitHub** (cero dependencia de Cloudflare) para **NENNO KIN** y **MediClock**:
- Base de datos SQLite en `/opt/neno-kin/data/neno.db` (medicinas, temas, mensajes, consentimientos legales y suscripciones Push).
- 365 versículos RVC (`verses_365_rvc.json`) + festivos dinámicos (Año Nuevo, Semana Santa, Acción de Gracias, Navidad).
- Planificador automático de Web Push VAPID ES256 cada 25 segundos.
- Síntesis de **Voz de NENNO** (`es_ES-sharvard-medium`, `speaker_id=0`) con respiros naturales y caché MP3 LRU.

## Despliegue aislado en Oracle (`161.153.197.23`)

1. Copiar `server/neno-tts` al servidor en `~/neno-kin-src` y ejecutar `install_oracle.sh`.
2. Añadir el bloque proxy `/neno/` en `/etc/nginx/azuracast.conf.d/neno.conf` del contenedor Nginx y ejecutar `nginx -t && nginx -s reload` (zero-downtime, sin reiniciar Docker ni afectar otros proyectos).
3. Verificación pública HTTPS: `https://161-153-197-23.sslip.io/neno/health`.
