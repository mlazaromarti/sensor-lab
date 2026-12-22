const $ = s => document.querySelector(s), go = $('#go'), msg = $('#msg'), tag = $('#tag'), dur = $('select'), stats = $('#stats'), stateEl = $('#state'), canvas = $('canvas'), ctx = canvas.getContext('2d'), video = $('video'), closeCam = $('#closeCam'), tabs = [...document.querySelectorAll('nav button')];
const camera = $('#camera');
let mode = 0, busy = false, start, rows = [], stream, rec, frame, timeout, ac, an, data, label, session = 0, lastPaint = 0;

function grid() {
    ctx.clearRect(0, 0, 900, 260);
    ctx.strokeStyle = '#29405b';
    ctx.beginPath();
    for (let x = 0; x <= 900; x += 75) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 260);
    }
    for (let y = 10; y <= 250; y += 40) {
        ctx.moveTo(0, y);
        ctx.lineTo(900, y);
    }
    ctx.stroke();
}

function selectMode(i) {
    mode = i;
    tabs.forEach((b, j) => b.className = i === j ? 'on' : '');
    $('#duration').hidden = i === 2;
    $('#cameraField').hidden = i !== 2;
    go.textContent = i === 2 ? 'Obre la càmera' : 'Inicia la captura';
    stateEl.textContent = 'A punt';
    $('#time').textContent = '';
    grid();
    stats.innerHTML = ['<span style="color:#67efcd">X</span> · <span style="color:#ffb564">Y</span> · <span style="color:#96acff">Z</span> &nbsp; m/s² amb gravetat', 'Forma d’ona · àudio', 'Previsualització'][i];
    msg.textContent = ['Mantén la pantalla encesa durant la captura.', 'Enregistra només sons que tinguis permís per captar.', 'Prem el botó per veure la imatge abans de fer la foto.'][i];
}
tabs.forEach((b, i) => b.onclick = () => selectMode(i));
selectMode(0);

function add(blob, ext, info, name) {
    if (!blob?.size)
        return;
    const item = document.createElement('article'), title = document.createElement('div'), link = document.createElement('a'), del = document.createElement('button'), url = URL.createObjectURL(blob);
    title.textContent = name;
    title.append(document.createElement('br'));
    let sub = document.createElement('small');
    sub.textContent = info;
    title.append(sub);
    link.href = url;
    link.download = name.replace(/[^\p{L}\d_-]/gu, '_') + '_' + Date.now() + '.' + ext;
    link.textContent = 'Desa ' + ext.toUpperCase();
    del.textContent = '×';
    del.setAttribute('aria-label', 'Elimina la captura');
    del.onclick = () => {
        if (confirm('Vols eliminar aquesta captura?')) {
            item.remove();
            URL.revokeObjectURL(url);
            countItems();
        }
    };
    item.append(title, link, del);
    if (ext !== 'csv') {
        let preview = document.createElement(ext === 'jpg' ? 'img' : 'audio');
        preview.controls = true;
        preview.src = url;
        item.append(preview);
    }
    $('#list').prepend(item);
    countItems();
}

function countItems() {
    $('#count').textContent = $('#list').childElementCount;
}

function motion(e) {
    let a = e.accelerationIncludingGravity;
    if (!a || ![a.x, a.y, a.z].every(Number.isFinite))
        return;
    rows.push([performance.now() - start, a.x, a.y, a.z]);
}

function report() {
    let n = rows.length;
    if (n < 2)
        return 'Esperant dades…';
    let gap = 0;
    for (let i = 1; i < n; i++)
        gap = Math.max(gap, rows[i][0] - rows[i - 1][0]);
    return ((n - 1) * 1000 / (rows[n - 1][0] - rows[0][0])).toFixed(1) + ' Hz · ' + n + ' lectures · pausa màx. ' + Math.round(gap) + ' ms';
}

function line(color, points) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let [x, y] of points)
        ctx.lineTo(x, y);
    ctx.stroke();
}

function paint(t) {
    if (!busy)
        return;
    frame = requestAnimationFrame(paint);
    if (t - lastPaint < 65)
        return;
    lastPaint = t;
    let ms = performance.now() - start;
    $('#time').textContent = (ms / 1000).toFixed(1) + ' s';
    grid();
    if (!mode) {
        let part = rows.filter(r => r[0] >= ms - 4000);
        ['#67efcd', '#ffb564', '#96acff'].forEach((c, i) => line(c, part.map(r => [900 + (r[0] - ms) * .225, 130 - r[i + 1] * 5])));
        stats.textContent = report();
    }
    else if (an) {
        an.getByteTimeDomainData(data);
        line('#67efcd', Array.from(data, (v, i) => [900 * i / data.length, 130 + (v - 128) * 2]));
    }
}

function lock(val) {
    busy = val;
    [...tabs, tag, dur, camera].forEach(b => b.disabled = val);
}

function stop(reason = '') {
    if (!busy)
        return;
    session++;
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    window.removeEventListener('devicemotion', motion);
    if (!mode && rows.length > 1) {
        let csv = 'timestamp_ms,acc_x,acc_y,acc_z,label,sample_id\n' + rows.map(r => r.map(v => v.toFixed(5)).join(',') + ',' + label + ',' + startID).join('\n');
        stats.textContent = report();
        add(new Blob([csv], { type: 'text/csv' }), 'csv', report(), label);
    }
    else if (!mode && !reason)
        reason = 'Sense prou lectures. Comprova els permisos de moviment i prova-ho en un mòbil.';
    if (rec?.state === 'recording')
        rec.stop();
    rec = null;
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    ac?.close();
    ac = an = null;
    if (mode === 2)
        stats.textContent = 'Previsualització';
    video.srcObject = null;
    video.hidden = closeCam.hidden = true;
    canvas.hidden = false;
    lock(false);
    go.disabled = false;
    go.className = '';
    go.textContent = mode === 2 ? 'Obre la càmera' : 'Inicia la captura';
    stateEl.textContent = reason ? 'Aturat' : 'A punt';
    msg.textContent = reason || 'Pots revisar la captura a sota.';
}
let startID;
closeCam.onclick = () => stop('Càmera tancada.');
go.onclick = async () => {
    if (busy) {
        if (mode !== 2)
            return stop();
        let c = document.createElement('canvas');
        c.width = video.videoWidth;
        c.height = video.videoHeight;
        if (!c.width)
            return;
        let name = label;
        c.getContext('2d').drawImage(video, 0, 0);
        c.toBlob(b => add(b, 'jpg', c.width + ' × ' + c.height, name), 'image/jpeg', .94);
        return stop();
    }
    label = tag.value.trim();
    if (!/^[\p{L}\d][\p{L}\d _-]*$/u.test(label)) {
        msg.textContent = 'Escriu una etiqueta amb lletres, números, espais o guions.';
        tag.focus();
        return;
    }
    let id = ++session;
    startID = Date.now();
    rows = [];
    lock(true);
    go.disabled = true;
    stateEl.textContent = 'Demanant permís…';
    msg.textContent = '';
    $('#time').textContent = '';
    try {
        if (!isSecureContext)
            throw Error('Obre la web amb HTTPS.');
        if (!mode) {
            if (!window.DeviceMotionEvent)
                throw Error('Aquest navegador no ofereix dades de moviment.');
            if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted')
                throw Error('Cal donar permís per al moviment.');
            if (session !== id)
                return;
            window.addEventListener('devicemotion', motion);
        }
        else {
            if (mode === 1 && window.AudioContext) {
                ac = new AudioContext();
                ac.resume().catch(() => {
                });
            }
            let s = await navigator.mediaDevices.getUserMedia(mode === 1 ? { audio: true } : { video: { facingMode: { exact: camera.value } } });
            if (session !== id) {
                s.getTracks().forEach(t => t.stop());
                return;
            }
            stream = s;
            if (mode === 2) {
                video.hidden = false;
                canvas.hidden = true;
                closeCam.hidden = false;
                video.srcObject = s;
                await video.play();
                if (session !== id)
                    return;
                stats.textContent = 'Tanca la previsualització per canviar de càmera.';
                go.disabled = false;
                go.textContent = 'Fes la foto';
                stateEl.textContent = 'En directe';
                return;
            }
            let chunks = [], name = label, r = new MediaRecorder(s);
            rec = r;
            r.ondataavailable = e => chunks.push(e.data);
            r.onstop = () => {
                let type = chunks[0]?.type || r.mimeType;
                add(new Blob(chunks, { type }), type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm', 'Àudio', name);
            };
            r.start();
            if (ac) {
                an = ac.createAnalyser();
                ac.createMediaStreamSource(s).connect(an);
                data = new Uint8Array(an.fftSize);
            }
        }
        start = performance.now();
        stateEl.textContent = 'Enregistrant';
        go.disabled = false;
        go.textContent = 'Atura la captura';
        go.className = 'stop';
        timeout = setTimeout(() => stop(), Number(dur.value) * 1000);
        frame = requestAnimationFrame(paint);
    }
    catch (e) {
        if (id === session)
            stop(mode === 2 && ['OverconstrainedError', 'NotFoundError'].includes(e.name) ? 'Aquesta càmera no està disponible. Tria l’altra càmera.' : e.name === 'NotAllowedError' ? 'Permís denegat. Revisa els permisos del lloc al navegador.' : e.message);
    }
};
document.addEventListener('visibilitychange', () => {
    if (document.hidden && busy)
        stop('Captura interrompuda en sortir de la pestanya.');
});
