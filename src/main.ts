// لعبة ميكروباص المحلة - الواجهة والرسم والصوت.
import { QR_ROWS } from './qr';
import { BASE_FARE, capacityOf, changeLane, createGame, goalInfo, honk, DAY, depart, LINES, lineOf, rating, repairCost, result, startShift, step, upgradeEffect, UPGRADE_COST, UPGRADE_LABEL, UPGRADE_MAX } from './game';
import type { Game, Obstacle, Upgrades } from './game';

const VW = 360;
const VH = 270;
const YOFF = 150;
const VH_VIEW = VH + YOFF;
const BUSX = 288;
const BUS_W = 106;
const BUS_H = 56;
const BUS_BOTTOM = 248;
const WALK_Y = 178;
const ROAD_TOP = 190;
const LANE_UP = 16;
const SAVE_KEY = 'mahalla_microbus_v1';
const SAVE_BAK = 'mahalla_microbus_v1_bak';

const C = {
    ink: '#251f21',
    ink2: '#585254',
    teal: '#73a89a',
    tealDark: '#3f7f72',
    red: '#d8382f',
    amber: '#e0a12c',
    line: '#f3ead8',
    road: '#5b5551',
    skin: ['#c98f68', '#a9683f', '#e3b892', '#8a5a3b'],
};

/* ---------- حفظ التقدم ---------- */

type Save = { best: number; wallet: number; peak: number; upgrades: Upgrades; muted: boolean; vibe: boolean; vol: number; pending: number; shifts: number; condition: number };
const emptySave: Save = { best: 0, wallet: 0, peak: 0, upgrades: { engine: 0, brakes: 0, capacity: 0, horn: 0, door: 0 }, muted: false, vibe: true, vol: 1, pending: 0, shifts: 0, condition: 100 };

function normalizeSave(parsed: Save): Save {
    return {
            best: Number(parsed.best) || 0,
            wallet: Number(parsed.wallet) || 0,
            peak: Math.max(Number(parsed.peak) || 0, Number(parsed.wallet) || 0),
            upgrades: { ...emptySave.upgrades, ...(parsed.upgrades || {}) },
            muted: parsed.muted === true,
        vibe: parsed.vibe !== false,
        vol: [1, 0.6, 0.3].includes(Number(parsed.vol)) ? Number(parsed.vol) : 1,
            pending: Number(parsed.pending) || 0,
            shifts: Number(parsed.shifts) || 0,
        condition: parsed.condition === undefined ? 100 : Math.max(0, Math.min(100, Number(parsed.condition) || 0)),
    };
}

function readKey(key: string): Save | null {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        return normalizeSave(JSON.parse(raw) as Save);
    } catch {
        return null;
    }
}

function worth(s: Save): number {
    return (s.wallet || 0) + (s.best || 0) * 2 + (s.peak || 0);
}

function loadSave(): Save {
    const main = readKey(SAVE_KEY);
    const bak = readKey(SAVE_BAK);
    if (!main && !bak) return { ...emptySave, upgrades: { ...emptySave.upgrades } };
    if (!main && bak) {
        // النسخة الأصلية راحت لأي سبب: نرجّعها من النسخة الاحتياطية
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(bak));
        } catch {
            /* مفيش تخزين */
        }
        return bak;
    }
    if (main && bak && worth(bak) > worth(main)) {
        const merged: Save = {
            best: Math.max(main.best, bak.best),
            wallet: Math.max(main.wallet, bak.wallet),
            peak: Math.max(main.peak, bak.peak),
            shifts: Math.max(main.shifts, bak.shifts),
            pending: Math.max(main.pending, bak.pending),
            muted: main.muted,
            vibe: main.vibe,
            vol: main.vol,
            condition: main.condition,
            upgrades: {
                engine: Math.max(main.upgrades.engine, bak.upgrades.engine),
                brakes: Math.max(main.upgrades.brakes, bak.upgrades.brakes),
                capacity: Math.max(main.upgrades.capacity, bak.upgrades.capacity),
                horn: Math.max(main.upgrades.horn, bak.upgrades.horn),
                door: Math.max(main.upgrades.door, bak.upgrades.door),
            },
        };
        return merged;
    }
    return main as Save;
}

function writeSave(s: Save) {
    try {
        // ما نكتبش حفظ فاضي فوق تقدم موجود
        if (s.wallet === 0 && s.best === 0 && s.shifts === 0) {
            const prev = readKey(SAVE_KEY) || readKey(SAVE_BAK);
            if (prev && worth(prev) > 0) {
                s.wallet = prev.wallet;
                s.best = prev.best;
                s.peak = Math.max(prev.peak, s.peak);
                s.shifts = prev.shifts;
                s.upgrades = {
                    engine: Math.max(prev.upgrades.engine, s.upgrades.engine),
                    brakes: Math.max(prev.upgrades.brakes, s.upgrades.brakes),
                    capacity: Math.max(prev.upgrades.capacity, s.upgrades.capacity),
                    horn: Math.max(prev.upgrades.horn, s.upgrades.horn),
                    door: Math.max(prev.upgrades.door, s.upgrades.door),
                };
            }
        }
        const body = JSON.stringify(s);
        localStorage.setItem(SAVE_KEY, body);
        localStorage.setItem(SAVE_BAK, body);
    } catch {
        /* التخزين مش متاح */
    }
}

let save = loadSave();
function bumpPeak() {
    if (save.wallet > (save.peak || 0)) save.peak = save.wallet;
}
function heldMoney(): number {
    return Math.max(save.wallet, save.peak || 0);
}
let interruptedShift = 0;
if (save.pending > 0) {
    interruptedShift = save.pending;
    save.pending = 0;
    writeSave(save);
}

/* ---------- الصور ---------- */

const VOICES = ((window as unknown as { __VOICES?: Record<string, string> }).__VOICES || {}) as Record<string, string>;
const ART = ((window as unknown as { __ART?: Record<string, string> }).__ART || {}) as Record<string, string>;
const IMG: Record<string, HTMLImageElement> = {};
for (const key of Object.keys(ART)) {
    const im = new Image();
    im.decoding = 'async';
    im.src = ART[key];
    IMG[key] = im;
}
function ready(key: string): boolean {
    const im = IMG[key];
    return !!im && im.complete && im.naturalWidth > 0;
}
function sprite(ctx: CanvasRenderingContext2D, key: string, cx: number, bottom: number, h: number, flip = false) {
    const im = IMG[key];
    const w = Math.round((h * im.naturalWidth) / im.naturalHeight);
    if (flip) {
        ctx.save();
        ctx.translate(cx, bottom - h);
        ctx.scale(-1, 1);
        ctx.drawImage(im, 0, 0, w, h);
        ctx.restore();
    } else {
        ctx.drawImage(im, cx - w / 2, bottom - h, w, h);
    }
    return w;
}

/* ---------- الصوت ---------- */

type Kit = { ctx: AudioContext; master: GainNode; engine: GainNode; osc: OscillatorNode; buffers: Record<string, AudioBuffer>; echo: DelayNode; muted: boolean };
let kit: Kit | null = null;
let ambienceOn = false;

function audioCtx(): AudioContext | null {
    try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        return Ctx ? new Ctx() : null;
    } catch {
        return null;
    }
}

function base64ToBuffer(uri: string): ArrayBuffer | null {
    try {
        const comma = uri.indexOf(',');
        const bin = atob(uri.slice(comma + 1));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes.buffer;
    } catch {
        return null;
    }
}

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
}

function initAudio() {
    if (kit) return;
    const ctx = audioCtx();
    if (!ctx) return;
    try {
        void ctx.resume();
        const master = ctx.createGain();
        master.gain.value = save.muted === true ? 0 : 0.42 * (save.vol || 1);
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.knee.value = 14;
        comp.ratio.value = 4;
        comp.attack.value = 0.004;
        comp.release.value = 0.22;
        master.connect(comp);
        comp.connect(ctx.destination);

        const echo = ctx.createDelay(0.5);
        echo.delayTime.value = 0.12;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.22;
        const wet = ctx.createGain();
        wet.gain.value = 0.26;
        const echoLp = ctx.createBiquadFilter();
        echoLp.type = 'lowpass';
        echoLp.frequency.value = 1800;
        echo.connect(feedback);
        feedback.connect(echo);
        echo.connect(echoLp);
        echoLp.connect(wet);
        wet.connect(master);

        const engine = ctx.createGain();
        engine.gain.value = 0;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = 58;
        const engLp = ctx.createBiquadFilter();
        engLp.type = 'lowpass';
        engLp.frequency.value = 360;
        osc.connect(engLp);
        engLp.connect(engine);
        engine.connect(master);
        osc.start();

        kit = { ctx, master, engine, osc, buffers: {}, echo, muted: save.muted === true };
        setMuted(save.muted === true);
        let readyCount = 0;
        for (const key of Object.keys(VOICES)) {
            const buf = base64ToBuffer(VOICES[key]);
            if (!buf) continue;
            ctx.decodeAudioData(
                buf,
                (decoded) => {
                    if (!kit) return;
                    kit.buffers[key] = decoded;
                    readyCount++;
                    (window as unknown as { __audioReady?: number }).__audioReady = readyCount;
                },
                () => undefined
            );
        }
    } catch {
        kit = null;
    }
}

function startAmbience() {
    if (!kit || ambienceOn) return;
    try {
        const ctx = kit.ctx;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer(ctx, 3);
        src.loop = true;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 520;
        const g = ctx.createGain();
        g.gain.value = 0.05;
        src.connect(lp);
        lp.connect(g);
        g.connect(kit.master);
        src.start();
        ambienceOn = true;
    } catch {
        /* مش مشكلة */
    }
}

let radioGain: GainNode | null = null;
let crowdGain: GainNode | null = null;

function startBed() {
    if (!kit || radioGain) return;
    try {
        const ctx = kit.ctx;
        const rg = ctx.createGain();
        rg.gain.value = 0;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1400;
        const o1 = ctx.createOscillator();
        o1.type = 'triangle';
        o1.frequency.value = 196;
        const o2 = ctx.createOscillator();
        o2.type = 'sine';
        o2.frequency.value = 294;
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.11;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = 26;
        lfo.connect(lfoGain);
        lfoGain.connect(o1.frequency);
        o1.connect(lp);
        o2.connect(lp);
        lp.connect(rg);
        rg.connect(kit.master);
        o1.start();
        o2.start();
        lfo.start();
        radioGain = rg;

        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer(ctx, 2.5);
        src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 700;
        bp.Q.value = 0.8;
        const cg = ctx.createGain();
        cg.gain.value = 0;
        src.connect(bp);
        bp.connect(cg);
        cg.connect(kit.master);
        src.start();
        crowdGain = cg;
    } catch {
        /* مش مشكلة */
    }
}

function bedUpdate(frac: number, playing: boolean) {
    if (!kit || !radioGain || !crowdGain) return;
    try {
        const t = kit.ctx.currentTime;
        const f = Math.max(0, Math.min(1, frac));
        radioGain.gain.setTargetAtTime(playing ? 0.008 + f * 0.012 : 0, t, 0.6);
        crowdGain.gain.setTargetAtTime(playing ? 0.006 + f * 0.028 : 0, t, 0.8);
    } catch {
        /* مش مشكلة */
    }
}

function engineUpdate(speed: number, running: boolean) {
    if (!kit) return;
    const target = running ? 0.05 + (speed / 185) * 0.06 : 0;
    try {
        kit.osc.frequency.setTargetAtTime(50 + speed * 0.5, kit.ctx.currentTime, 0.1);
        kit.engine.gain.setTargetAtTime(target, kit.ctx.currentTime, 0.15);
    } catch {
        /* مش مشكلة */
    }
}

const POOLS: Record<string, string[]> = {
    stopCall: ['v01', 'v07', 'v11', 'a01', 'a02'],
    getOff: ['v02', 'v05', 'v06', 'a03'],
    board: ['v03', 'v04', 'v08', 'v12', 'a04'],
    runner: ['v09'],
    driver: ['v08', 'a05'],
    complain: ['v10'],
    bye: ['a06'],
};
const lastPick: Record<string, string> = {};
let nextVoiceAt = 0;

function pick(pool: string): string | null {
    if (!kit) return null;
    const list = (POOLS[pool] || []).filter((k) => !!kit && !!kit.buffers[k]);
    if (!list.length) return null;
    const options = list.length > 1 ? list.filter((k) => k !== lastPick[pool]) : list;
    const key = options[Math.floor(Math.random() * options.length)];
    lastPick[pool] = key;
    return key;
}

function say(key: string, kind: 'manadi' | 'rider' | 'driver' = 'manadi', delay = 0) {
    if (!kit) return;
    const buffer = kit.buffers[key];
    if (!buffer) return;
    try {
        const ctx = kit.ctx;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = kind === 'manadi' ? 0.34 : kind === 'rider' ? 0.42 : 0.4;
        src.connect(gain);
        if (kind === 'manadi') {
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 2400;
            gain.connect(lp);
            lp.connect(kit.master);
            const send = ctx.createGain();
            send.gain.value = 0.45;
            lp.connect(send);
            send.connect(kit.echo);
        } else {
            gain.connect(kit.master);
        }
        src.start(ctx.currentTime + Math.max(0, delay));
    } catch {
        /* مش مشكلة */
    }
}

/* صوت من مجموعة: كل مجموعة ليها بوابتها، وبنتظار بدل الإسقاط، ومدة الفاصل على طول المقطع */
const poolUntil: Record<string, number> = {};
let voiceFloor = 0;
function sayPool(pool: string, kind: 'manadi' | 'rider' | 'driver' = 'manadi', gap = 0.25) {
    if (!kit) return;
    const key = pick(pool);
    if (!key) return;
    const buffer = kit.buffers[key];
    if (!buffer) return;
    const now = kit.ctx.currentTime;
    const dur = buffer.duration || 1.5;
    const gate = poolUntil[pool] || 0;
    if (gate - now > dur + 1.4) return;
    const start = Math.max(now + 0.03 + Math.random() * 0.12, gate, voiceFloor);
    poolUntil[pool] = start + dur + gap;
    voiceFloor = start + 0.4;
    // نوطّي الموتور والشارع شوية عشان الصوت يتسمع
    if (!muted && !paused) {
        try {
            const t0 = kit.ctx.currentTime + Math.max(0, start - now) + 0.02;
            kit.master.gain.setTargetAtTime(baseGain() * 0.68, t0, 0.06);
            kit.master.gain.setTargetAtTime(baseGain(), t0 + Math.min(0.5, dur * 0.6), 0.12);
        } catch {
            /* مفيش صوت */
        }
    }
    say(key, kind, start - now);
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number) {
    if (!kit) return;
    try {
        const ctx = kit.ctx;
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + dur);
        g.connect(kit.master);
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(freq, ctx.currentTime);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
        o.connect(g);
        o.start();
        o.stop(ctx.currentTime + dur + 0.02);
    } catch {
        /* مش مشكلة */
    }
}

function noiseSweep(dur: number, from: number, to: number, vol: number) {
    if (!kit) return;
    try {
        const ctx = kit.ctx;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer(ctx, dur);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(from, ctx.currentTime);
        bp.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur);
        bp.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(vol, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + dur);
        src.connect(bp);
        bp.connect(g);
        g.connect(kit.master);
        src.start();
    } catch {
        /* مش مشكلة */
    }
}

const sfx = {
    door: () => noiseSweep(0.32, 900, 260, 0.09),
    coin: () => {
        tone(1320, 0.1, 'triangle', 0.17);
        setTimeout(() => tone(1760, 0.14, 'triangle', 0.15), 70);
    },
    buy: () => {
        tone(520, 0.1, 'triangle', 0.14);
        setTimeout(() => tone(660, 0.1, 'triangle', 0.14), 90);
        setTimeout(() => tone(880, 0.18, 'triangle', 0.15), 180);
    },
    unlock: () => {
        tone(392, 0.16, 'sine', 0.16);
        setTimeout(() => tone(523, 0.16, 'sine', 0.16), 140);
        setTimeout(() => tone(784, 0.28, 'sine', 0.17), 290);
    },
    newbest: () => {
        tone(659, 0.12, 'triangle', 0.16);
        setTimeout(() => tone(784, 0.12, 'triangle', 0.16), 120);
        setTimeout(() => tone(988, 0.14, 'triangle', 0.17), 240);
        setTimeout(() => tone(1319, 0.3, 'triangle', 0.17), 370);
    },
    endcard: () => {
        tone(523, 0.18, 'sine', 0.14);
        setTimeout(() => tone(440, 0.2, 'sine', 0.13), 160);
        setTimeout(() => tone(349, 0.26, 'sine', 0.13), 330);
        setTimeout(() => tone(523, 0.34, 'sine', 0.12), 520);
    },
    brake: () => tone(1150, 0.3, 'sawtooth', 0.035, 620),
    tip: () => {
        tone(988, 0.1, 'triangle', 0.12);
        setTimeout(() => tone(1319, 0.16, 'triangle', 0.12), 95);
    },
    pauseOpen: () => tone(520, 0.09, 'sine', 0.09, 380),
    pauseClose: () => tone(380, 0.1, 'sine', 0.09, 560),
    click: () => tone(700, 0.06, 'square', 0.05, 820),
    murmur: () => noiseSweep(0.22, 400, 240, 0.05),
    farHorn: () => {
        tone(300, 0.18, 'square', 0.018);
        setTimeout(() => tone(360, 0.14, 'square', 0.015), 150);
    },
    horn: (level = 0) => {
        tone(392, 0.3 + level * 0.06, 'square', 0.1);
        tone(494, 0.3 + level * 0.06, 'square', 0.08);
        if (level > 0) tone(587, 0.24 + level * 0.05, 'square', 0.05 + level * 0.015);
    },
    warn: () => {
        tone(780, 0.12, 'square', 0.05);
        setTimeout(() => tone(590, 0.18, 'square', 0.05), 140);
    },
    streak: () => {
        tone(880, 0.09, 'triangle', 0.13);
        setTimeout(() => tone(1180, 0.1, 'triangle', 0.13), 80);
        setTimeout(() => tone(1480, 0.16, 'triangle', 0.14), 175);
    },
    thud: () => {
        noiseSweep(0.16, 260, 90, 0.11);
        tone(72, 0.16, 'sawtooth', 0.07, 44);
    },
    crash: () => {
        noiseSweep(0.24, 700, 120, 0.16);
        tone(90, 0.22, 'sawtooth', 0.1, 45);
    },
};

function baseGain(): number {
    return 0.42 * (save.vol || 1);
}

function setMuted(muted: boolean) {
    if (!kit) return;
    kit.muted = muted;
    try {
        kit.master.gain.setTargetAtTime(muted ? 0 : baseGain(), kit.ctx.currentTime, 0.05);
        if (muted) void kit.ctx.suspend();
        else void kit.ctx.resume();
    } catch {
        /* مش مشكلة */
    }
}

/* ---------- الرسم ---------- */

const BG_H = 190;
let BG_W = 500;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
}

// ===== لافتات المحلات =====
// اللافتات بترسم بالكود فوق الصورة، مش من الصورة نفسها: صورة الشارع لما اتعملت
// كانت كلماتها مركبة من الشمال لليمين، فالقارئ العربي كان بيقراها مقلوبة
// (الأمل / للأدوات الكهربائية كانت بتتقرا "للأدوات الكهربائية الأمل").
// هنا الاسم بيتكتب الأول وبيتحط على اليمين، والوصف على الشمال، والحروف سليمة.
type ShopSign = {
    x0: number; x1: number; y0: number; y1: number;
    name: string; desc: string;
    bg: string; bg2: string; fg: string; fg2: string;
};

const SIGN_ART_W = 1400, SIGN_ART_Y0 = 310, SIGN_ART_H = 206;

const SHOP_SIGNS: ShopSign[] = [
    { x0: 15,   x1: 345,  y0: 327, y1: 400, name: 'الأمل',        desc: 'للأدوات الكهربائية', bg: '#2e241d', bg2: '#1d1610', fg: '#d9a94b', fg2: '#e7e0d3' },
    { x0: 381,  x1: 531,  y0: 366, y1: 425, name: 'مكتبة النور',  desc: 'قرطاسية وأدوات مدرسية', bg: '#bcb0a0', bg2: '#9d9082', fg: '#9d2a2f', fg2: '#3a3128' },
    { x0: 889,  x1: 1056, y0: 369, y1: 440, name: 'خيرات البلد',  desc: 'مواد غذائية',       bg: '#2a221c', bg2: '#1b1613', fg: '#efe8dc', fg2: '#dcb34c' },
    { x0: 1102, x1: 1305, y0: 379, y1: 436, name: 'صيدلية الشفاء', desc: 'أدوية ومستلزمات',   bg: '#b8ada1', bg2: '#9a8f84', fg: '#22386b', fg2: '#3b342c' },
];

function drawShopSigns(ctx: CanvasRenderingContext2D, base: number, oy: number, sy: number) {
    const sx = BG_W / SIGN_ART_W;
    ctx.save();
    for (const s of SHOP_SIGNS) {
        const X = base + s.x0 * sx;
        const Wd = (s.x1 - s.x0) * sx;
        if (X > VW + 6 || X + Wd < -6) continue;
        const Y = oy + (s.y0 - SIGN_ART_Y0) * sy;
        const Ht = (s.y1 - s.y0) * sy;
        const grd = ctx.createLinearGradient(0, Y, 0, Y + Ht);
        grd.addColorStop(0, s.bg);
        grd.addColorStop(1, s.bg2);
        ctx.fillStyle = grd;
        ctx.fillRect(X, Y, Wd, Ht);
        ctx.fillStyle = 'rgba(18,14,10,0.30)';
        ctx.fillRect(X, Y + Ht, Wd, 1.4);
        ctx.fillStyle = 'rgba(255,255,255,0.09)';
        ctx.fillRect(X, Y, Wd, 0.7);
        const pad = 3.2;
        const innerW = Wd - pad * 2;
        const ns0 = Ht * 0.50;
        const ds0 = Ht * 0.30;
        ctx.textBaseline = 'alphabetic';
        ctx.font = '700 ' + ns0.toFixed(1) + 'px Cairo, Tahoma, sans-serif';
        const nw = ctx.measureText(s.name).width;
        ctx.font = '600 ' + ds0.toFixed(1) + 'px Cairo, Tahoma, sans-serif';
        const dw = ctx.measureText(s.desc).width;
        if (nw + dw + 5 <= innerW) {
            // سطر واحد: الاسم يمين، والوصف شمال
            ctx.textAlign = 'right';
            ctx.font = '700 ' + ns0.toFixed(1) + 'px Cairo, Tahoma, sans-serif';
            ctx.fillStyle = s.fg;
            ctx.fillText(s.name, X + Wd - pad, Y + Ht * 0.67);
            ctx.textAlign = 'left';
            ctx.font = '600 ' + ds0.toFixed(1) + 'px Cairo, Tahoma, sans-serif';
            ctx.fillStyle = s.fg2;
            ctx.fillText(s.desc, X + pad, Y + Ht * 0.67);
        } else {
            // سطرين: الاسم فوق على اليمين، والوصف تحت على الشمال
            const ns = nw > innerW ? ns0 * (innerW / nw) : ns0;
            const ds = dw > innerW ? ds0 * (innerW / dw) : ds0;
            ctx.textAlign = 'right';
            ctx.font = '700 ' + ns.toFixed(1) + 'px Cairo, Tahoma, sans-serif';
            ctx.fillStyle = s.fg;
            ctx.fillText(s.name, X + Wd - pad, Y + Ht * 0.47);
            ctx.textAlign = 'left';
            ctx.font = '600 ' + ds.toFixed(1) + 'px Cairo, Tahoma, sans-serif';
            ctx.fillStyle = s.fg2;
            ctx.fillText(s.desc, X + pad, Y + Ht * 0.86);
        }
    }
    ctx.restore();
}

// قد إيه من أول الكانفس مستخبي تحت شريط الحساب (بالبكسل، وبعدها بالوحدات).
// ده اللي بيحدد الشريط الظاهر من السما.
let hiddenTop = -1;
function hiddenTopUnits(): number {
    if (hiddenTop >= 0) return hiddenTop;
    try {
        const cv = document.getElementById('c') as HTMLCanvasElement;
        const hd = document.getElementById('hud') as HTMLElement;
        const cr = cv.getBoundingClientRect();
        const hr = hd.getBoundingClientRect();
        const px = Math.max(0, hr.bottom - cr.top);
        hiddenTop = cr.height > 0 ? px * (VW / cr.width) : 0;
    } catch {
        hiddenTop = 0;
    }
    return hiddenTop;
}

function drawStreet(ctx: CanvasRenderingContext2D, d: number) {
    const img = IMG.street;
    if (!ready('street')) return;
    BG_W = Math.round((BG_H * img.naturalWidth) / img.naturalHeight);
    const off = (((d * 0.22) % BG_W) + BG_W) % BG_W;
    // الجزء العلوي (وشوش العمار والبلكونات) بيتعكس، وأماكن اللافتات بتفضل مقروءة
    const srcH = img.naturalHeight;
    const srcW = img.naturalWidth;
    const splitY = Math.round(srcH * 0.60);
    // الصورة بقت كاملة من فوق (من غير قص): السما بقت صورة حقيقية فوقها،
    // فمش محتاجين نقص صفوف منها. كده شريط السما بيطلع أقصر والشارع بياخد
    // مساحته.
    const srcTop = 0;
    const scale = BG_W / srcW;
    const stripH = (srcH - srcTop) * scale;
    const stripTop = ROAD_TOP - stripH;
    const upH = (splitY - srcTop) * scale;
    const lowH = (srcH - splitY) * scale;
    // ===== السما الحقيقية فوق الصورة =====
    // صورة مولّدة (سما فجر، تلات مآذن، نخل، والبلد البعيد في ضباب) بتترسم بعرض
    // الشاشة وبنسبها الطبيعية: تغطية كاملة من غير أي شد في أي اتجاه، وقص من
    // الجناب بس. حافتها السفلية على حافة الصورة، والوصلة بتتدوب بضباب في الكود
    // مش بخط، فالصورة مش بتبان مقصوصة.
    const skyImg = IMG.sky;
    if (ready('sky')) {
        // شريط السما: بناخد من الصورة الجزء اللي فيه المآذن والسطوح البعيدة
        // (من تحت، مش من فوق - الأزرق الفاضي اللي فوق هو اللي بنخسره)، وبنحطه
        // بعرض الشاشة وبنسبته الطبيعية: قص، مش شد.
        const bandH = stripTop + YOFF;
        const visTop = hiddenTopUnits();
        const visH = Math.max(46, bandH - visTop);
        const sw = skyImg.naturalWidth, sh = skyImg.naturalHeight;
        const srcH = Math.min(sh, Math.round((sw * visH) / VW));
        const srcY = Math.max(0, Math.min(sh - srcH, 200));
        ctx.drawImage(skyImg, 0, srcY, sw, srcH, 0, stripTop - visH, VW, visH);
        // اللي فوق الشريط (مستخبي تحت شريط الحساب): امتداد لون السما من أول
        // صفين، مش شد لصورة.
        if (stripTop - visH > -YOFF) {
            ctx.drawImage(skyImg, 0, srcY, sw, 2, 0, -YOFF, VW, stripTop - visH + YOFF);
        }
        const hzUp = ctx.createLinearGradient(0, stripTop - 18, 0, stripTop);
        hzUp.addColorStop(0, 'rgba(244,233,214,0)');
        hzUp.addColorStop(0.6, 'rgba(244,233,214,0.30)');
        hzUp.addColorStop(1, 'rgba(244,233,214,0.78)');
        ctx.fillStyle = hzUp;
        ctx.fillRect(0, stripTop - 18, VW, 18);
        const hzDown = ctx.createLinearGradient(0, stripTop, 0, stripTop + 34);
        hzDown.addColorStop(0, 'rgba(244,233,214,0.78)');
        hzDown.addColorStop(0.30, 'rgba(244,233,214,0.52)');
        hzDown.addColorStop(0.65, 'rgba(244,233,214,0.24)');
        hzDown.addColorStop(1, 'rgba(244,233,214,0)');
        ctx.fillStyle = hzDown;
        ctx.fillRect(0, stripTop, VW, 34);
    }
    // التكرار بيغطي الشاشة كلها: وشوش العمار بتتعكس بالتبادل، والمحلات بتفضل مقروءة
    const k1 = Math.ceil((VW + off) / BG_W) + 1;
    for (let k = -1; k < k1; k++) {
        const base = k * BG_W - off;
        const mirror = ((k % 2) + 2) % 2 === 1;
        ctx.save();
        ctx.translate(mirror ? base + BG_W : base, stripTop);
        if (mirror) ctx.scale(-1, 1);
        ctx.drawImage(img, 0, srcTop, srcW, splitY - srcTop, 0, 0, BG_W, upH);
        ctx.restore();
        ctx.drawImage(img, 0, splitY, srcW, srcH - splitY, base, stripTop + upH, BG_W, lowH);
        drawShopSigns(ctx, base, stripTop + upH, scale);
    }
    const dust = ctx.createLinearGradient(0, ROAD_TOP - 60, 0, ROAD_TOP);
    dust.addColorStop(0, 'rgba(226,208,180,0)');
    dust.addColorStop(1, 'rgba(226,208,180,0.32)');
    ctx.fillStyle = dust;
    ctx.fillRect(0, ROAD_TOP - 60, VW, 60);
}

function drawPerson(ctx: CanvasRenderingContext2D, x: number, feetY: number, i: number, h = 26) {
    const key = 'p' + ((i % 4) + 1);
    ctx.fillStyle = 'rgba(37,31,33,0.20)';
    ctx.beginPath();
    ctx.ellipse(x, feetY + 0.5, h * 0.30, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (ready(key)) {
        sprite(ctx, key, x, feetY, h);
        return;
    }
    ctx.fillStyle = C.skin[i % C.skin.length];
    ctx.beginPath();
    ctx.arc(x, feetY - h + 4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i % 2 === 0 ? '#4f6b8a' : '#7a6a58';
    rr(ctx, x - 4, feetY - h + 8, 8, h - 8, 3);
    ctx.fill();
}


type Landmark = { label: string; kind: 'bridge' | 'canal' | 'factory' | 'mosque' | 'square' | 'shops' };

// معالم المحلة: كل وقفة ليها علامة باينة على الأفق
const LANDMARKS: Landmark[] = [
    { label: 'كوبري الشون', kind: 'bridge' },
    { label: 'الترعة', kind: 'canal' },
    { label: 'الورش', kind: 'shops' },
    { label: 'مصانع الغزل', kind: 'factory' },
    { label: 'الجامع', kind: 'mosque' },
    { label: 'ميدان المشحمة', kind: 'square' },
];

function drawLandmark(ctx: CanvasRenderingContext2D, sx: number, i: number, t: number) {
    const lm = LANDMARKS[i % LANDMARKS.length];
    // الجامع اتشال: كان بيبان بقعة على الأفق، ومأذنة الصورة نفسها كفاية
    if (lm.kind === 'mosque') return;
    const base = WALK_Y - 7;
    const ink = 'rgba(32,27,24,0.55)';
    ctx.save();
    ctx.translate(sx, base);
    // هالة خفيفة تفصل المبنى عن الشارع المرسوم
    const halo = ctx.createRadialGradient(0, -18, 4, 0, -18, 34);
    halo.addColorStop(0, 'rgba(250,244,232,0.30)');
    halo.addColorStop(1, 'rgba(250,244,232,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -18, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = ink;

    if (lm.kind === 'factory') {
        // صالة بسقف مشرشر: وش مضيء ووش في الضل
        ctx.fillStyle = '#7b7365';
        ctx.fillRect(-30, -18, 60, 18);
        for (let k = 0; k < 3; k++) {
            const x0 = -30 + k * 20;
            ctx.fillStyle = '#a39a86';
            ctx.beginPath();
            ctx.moveTo(x0, -18);
            ctx.lineTo(x0 + 12, -29);
            ctx.lineTo(x0 + 12, -18);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#57503f';
            ctx.beginPath();
            ctx.moveTo(x0 + 12, -29);
            ctx.lineTo(x0 + 20, -18);
            ctx.lineTo(x0 + 12, -18);
            ctx.closePath();
            ctx.fill();
        }
        // مدخنة ودخان
        ctx.fillStyle = '#6a6255';
        ctx.fillRect(-24, -46, 7, 20);
        ctx.fillStyle = '#3f3a31';
        ctx.fillRect(-25, -47, 9, 4);
        for (let k = 0; k < 3; k++) {
            const age = (t * 0.32 + k * 0.33) % 1;
            ctx.globalAlpha = 0.38 * (1 - age);
            ctx.fillStyle = '#efe9dc';
            ctx.beginPath();
            ctx.arc(-20.5 + age * 9, -50 - age * 16, 2.4 + age * 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
        // شبابيك
        ctx.fillStyle = 'rgba(34,28,25,0.72)';
        for (let k = 0; k < 5; k++) ctx.fillRect(-26 + k * 11, -13, 6, 5);
        ctx.strokeStyle = ink;
        ctx.strokeRect(-30, -18, 60, 18);
        ctx.fillStyle = 'rgba(30,26,23,0.35)';
        ctx.fillRect(-30, -2, 60, 2);
    } else if (lm.kind === 'bridge') {
        ctx.fillStyle = '#8b8271';
        ctx.beginPath();
        ctx.moveTo(-28, 0);
        ctx.lineTo(-28, -12);
        ctx.quadraticCurveTo(0, -34, 28, -12);
        ctx.lineTo(28, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.stroke();
        // فتحة القوس: غامقة عشان تبان فتحة كوبري
        ctx.fillStyle = 'rgba(38,33,29,0.62)';
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.quadraticCurveTo(0, -18, 12, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(236,228,212,0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.quadraticCurveTo(0, -18, 12, 0);
        ctx.stroke();
        ctx.lineWidth = 1;
        // درابزين
        ctx.fillStyle = '#6b6255';
        ctx.fillRect(-30, -17, 60, 3);
        for (let k = -28; k <= 28; k += 8) ctx.fillRect(k, -17, 2, 5);
        ctx.fillStyle = 'rgba(30,26,23,0.3)';
        ctx.fillRect(-30, -2, 60, 2);
    } else if (lm.kind === 'canal') {
        // الترعة: ضفة بعيدة وضفة قريبة وميه طينية في النص
        const wTop = -27, wBot = -2;
        // الضفة البعيدة (نجيلة)
        ctx.fillStyle = '#5c7444';
        ctx.fillRect(-32, -33, 64, 7);
        ctx.fillStyle = '#718a53';
        ctx.fillRect(-32, -33, 64, 2);
        // الميه: طينية غامقة، مش تركواز
        const water = ctx.createLinearGradient(0, wTop, 0, wBot);
        water.addColorStop(0, '#4f6d5f');
        water.addColorStop(0.30, '#3b5b55');
        water.addColorStop(1, '#22403f');
        ctx.fillStyle = water;
        ctx.fillRect(-32, wTop, 64, wBot - wTop);
        // انعكاس الضفة على أول الميه
        ctx.fillStyle = 'rgba(120,140,96,0.35)';
        ctx.fillRect(-32, wTop, 64, 2.5);
        // لمعة السما
        ctx.fillStyle = 'rgba(226,238,232,0.22)';
        ctx.fillRect(-32, wTop + 3, 64, 1.2);
        // تمويج
        for (let k = 0; k < 4; k++) {
            const yy = wTop + 5.5 + k * 4.4;
            ctx.fillStyle = 'rgba(255,255,255,' + (0.20 - k * 0.035).toFixed(2) + ')';
            for (let x = -31; x < 30; x += 8) {
                const dx = Math.sin(t * 1.2 + k * 1.7 + x * 0.42) * 2.6;
                ctx.fillRect(x + dx, yy + Math.sin(t * 1.1 + x * 0.7) * 0.7, 4.2, 0.8);
            }
        }
        // الحرف القريب: حجر غامق
        ctx.fillStyle = '#6b6355';
        ctx.fillRect(-32, wBot, 64, 2.5);
        ctx.fillStyle = 'rgba(30,26,23,0.4)';
        ctx.fillRect(-32, wBot + 1.6, 64, 1);
        // قصبة على الحرف القريب
        ctx.strokeStyle = '#3f5d35';
        ctx.lineWidth = 1.2;
        for (let k = 0; k < 5; k++) {
            const bx = -29 + k * 2.4;
            const bh = 8 + (k % 3) * 3.5;
            ctx.beginPath();
            ctx.moveTo(bx, wBot);
            ctx.quadraticCurveTo(bx - 1.8, wBot - bh * 0.65, bx - 0.6 + Math.sin(t + k) * 1.4, wBot - bh);
            ctx.stroke();
        }
        // نخلة على الضفة البعيدة
        ctx.strokeStyle = '#6a5a44';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(22, -33);
        ctx.lineTo(25, -54);
        ctx.stroke();
        ctx.fillStyle = '#436b3e';
        for (let k = 0; k < 5; k++) {
            const a2 = -1.05 + k * 0.42;
            ctx.beginPath();
            ctx.moveTo(25, -54);
            ctx.lineTo(25 + Math.cos(a2) * 12, -54 + Math.sin(a2) * 5.5);
            ctx.lineTo(25 + Math.cos(a2) * 8, -50.5 + Math.sin(a2) * 4);
            ctx.closePath();
            ctx.fill();
        }
    } else if (lm.kind === 'mosque') {
        ctx.scale(1.45, 1.45);
        ctx.fillStyle = '#8b8271';
        ctx.fillRect(-26, -14, 52, 14);
        ctx.fillStyle = 'rgba(30,26,23,0.28)';
        ctx.fillRect(-26, -2, 52, 2);
        // طبلة القبة
        ctx.fillStyle = '#7d7566';
        ctx.fillRect(-13, -17, 26, 3);
        // القبة: لون واحد بلمعة، مش نصين
        ctx.fillStyle = '#4f7f76';
        ctx.beginPath();
        ctx.arc(0, -17, 13, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(186,216,206,0.40)';
        ctx.beginPath();
        ctx.arc(0, -17, 12, Math.PI * 1.06, Math.PI * 1.40);
        ctx.lineTo(0, -17);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(242,181,60,0.7)';
        ctx.fillRect(-13, -18, 26, 1.3);
        // علامة القبة
        ctx.strokeStyle = '#e8c46a';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, -30);
        ctx.lineTo(0, -34);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0.6, -35.2, 1.5, Math.PI * 0.15, Math.PI * 1.25);
        ctx.stroke();
        // مأذنة
        ctx.fillStyle = '#9a9080';
        ctx.beginPath();
        ctx.moveTo(21, -14);
        ctx.lineTo(22.6, -42);
        ctx.lineTo(26.4, -42);
        ctx.lineTo(28, -14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(30,26,23,0.25)';
        ctx.fillRect(26.4, -42, 1.6, 28);
        ctx.fillStyle = '#a99f8d';
        ctx.fillRect(20, -31, 10, 2.5);
        ctx.fillStyle = '#4f7f76';
        ctx.beginPath();
        ctx.arc(24.5, -42, 3.6, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = '#f2b53c';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(24.5, -47, 1.9, 0, Math.PI * 2);
        ctx.stroke();
        // بيبان
        ctx.fillStyle = 'rgba(30,25,22,0.75)';
        ctx.fillRect(-14, -9, 6, 9);
        ctx.fillRect(4, -9, 6, 9);
        ctx.beginPath();
        ctx.arc(-11, -9, 3, Math.PI, 0);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(7, -9, 3, Math.PI, 0);
        ctx.fill();
    } else if (lm.kind === 'square') {
        ctx.fillStyle = '#8b8271';
        ctx.fillRect(-30, -5, 60, 5);
        ctx.fillStyle = '#6b6255';
        ctx.fillRect(-6, -30, 12, 25);
        ctx.fillStyle = '#a39a86';
        ctx.beginPath();
        ctx.arc(0, -33, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.fillStyle = '#4f7a4a';
        ctx.beginPath();
        ctx.arc(-20, -10, 7, 0, Math.PI * 2);
        ctx.arc(20, -10, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(30,26,23,0.3)';
        ctx.fillRect(-30, -2, 60, 2);
    } else {
        // ورش بجمالونات ملونة
        ctx.fillStyle = '#8b8271';
        ctx.fillRect(-30, -16, 60, 16);
        for (let k = 0; k < 3; k++) {
            const x0 = -30 + k * 20;
            ctx.fillStyle = k % 2 ? '#c8a259' : '#4f7f76';
            ctx.beginPath();
            ctx.moveTo(x0, -16);
            ctx.lineTo(x0 + 10, -24);
            ctx.lineTo(x0 + 20, -16);
            ctx.closePath();
            ctx.fill();
        }
        ctx.fillStyle = 'rgba(36,30,26,0.65)';
        for (let k = 0; k < 3; k++) ctx.fillRect(-25 + k * 20, -11, 11, 11);
        ctx.fillStyle = 'rgba(30,26,23,0.3)';
        ctx.fillRect(-30, -2, 60, 2);
    }
    ctx.restore();
    streetLabel(ctx, lm.label, sx - 44, base - 44, '#f8f1e4');
}

function drawStop(ctx: CanvasRenderingContext2D, sx: number, name: string, queue: number, isNext: boolean) {
    ctx.strokeStyle = '#8a8078';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, WALK_Y + 4);
    ctx.lineTo(sx, 128);
    ctx.stroke();
    // لافتة الوقفة بتخف لو قربت من حد الشاشة، عشان ما تتقطعش نصها
    const edge = Math.min(sx, VW - sx);
    const a = Math.max(0, Math.min(1, edge / 44));
    if (a <= 0.01) return;
    ctx.save();
    ctx.globalAlpha *= a;
    const w = 66;
    rr(ctx, sx - w / 2, 110, w, 19, 5);
    ctx.fillStyle = isNext ? C.tealDark : '#fbf8f2';
    ctx.fill();
    ctx.strokeStyle = isNext ? C.tealDark : '#b9ada0';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = isNext ? '#ffffff' : C.ink;
    ctx.font = '600 9px "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillText(name, sx, 123);
    for (let i = 0; i < queue; i++) drawPerson(ctx, sx - 14 + i * 11, WALK_Y + 8, i + sx, 27);
    ctx.restore();
}

function drawObstacle(ctx: CanvasRenderingContext2D, sx: number, o: Obstacle, t: number) {
    if (o.lane !== 1) {
        drawObstacleAt(ctx, sx, o, t);
        return;
    }
    const bottom = BUS_BOTTOM - 2 - LANE_UP;
    ctx.save();
    ctx.translate(sx, bottom);
    ctx.scale(0.86, 0.86);
    ctx.translate(-sx, -bottom);
    drawObstacleAt(ctx, sx, o, t);
}

function drawObstacleAt(ctx: CanvasRenderingContext2D, sx: number, o: Obstacle, t: number) {
    const bottom = BUS_BOTTOM - 2 - (o.lane === 1 ? LANE_UP : 0);
    if (o.kind === 'toktok' && ready('tuktuk')) {
        const h = 38;
        ctx.fillStyle = 'rgba(37,31,33,0.18)';
        ctx.beginPath();
        ctx.ellipse(sx, bottom, 18, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        sprite(ctx, 'tuktuk', sx, bottom, h);
        return;
    }
    if (o.kind === 'zaffa') {
        ctx.fillStyle = 'rgba(37,31,33,0.16)';
        ctx.beginPath();
        ctx.ellipse(sx, bottom, 60, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        if (ready('car')) sprite(ctx, 'car', sx + 34, bottom, 40);
        drawPerson(ctx, sx - 40, bottom, 1, 30);
        drawPerson(ctx, sx - 18, bottom - 2, 3, 30);
        drawPerson(ctx, sx + 2, bottom, 2, 30);
        streetLabel(ctx, 'زفة', sx, bottom - 40, '#ff8f7a');
        return;
    }
    if (o.kind === 'pedestrian') {
        drawPerson(ctx, sx, bottom, 2, 32);
        ctx.fillStyle = 'rgba(37,31,33,0.75)';
        ctx.font = '700 11px "Cairo", Tahoma, sans-serif';
        ctx.textAlign = 'center';
        ctx.direction = 'rtl';
        ctx.fillText('ست في نص الشارع', sx, bottom - 36);
        return;
    }
    if (o.kind === 'oncoming') {
        if (ready('car')) sprite(ctx, 'car', sx, bottom, 42, true);
        ctx.fillStyle = 'rgba(255,240,190,0.35)';
        ctx.beginPath();
        ctx.moveTo(sx - 20, bottom - 14);
        ctx.lineTo(sx - 70, bottom - 20);
        ctx.lineTo(sx - 70, bottom - 6);
        ctx.closePath();
        ctx.fill();
        return;
    }
    if (o.kind === 'lorry') {
        ctx.fillStyle = 'rgba(37,31,33,0.2)';
        ctx.beginPath();
        ctx.ellipse(sx, bottom, 34, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d9c9a8';
        rr(ctx, sx - 40, bottom - 58, 56, 40, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(37,31,33,0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(37,31,33,0.10)';
        for (let i = 0; i < 3; i++) ctx.fillRect(sx - 36, bottom - 52 + i * 12, 48, 6);
        if (ready('car')) sprite(ctx, 'car', sx + 30, bottom, 40);
        ctx.fillStyle = '#3a3330';
        ctx.beginPath();
        ctx.arc(sx - 28, bottom, 5, 0, Math.PI * 2);
        ctx.arc(sx + 2, bottom, 5, 0, Math.PI * 2);
        ctx.fill();
        return;
    }
    if (o.kind === 'car' && ready('car')) {
        const h = 42;
        ctx.fillStyle = 'rgba(37,31,33,0.18)';
        ctx.beginPath();
        ctx.ellipse(sx, bottom, 26, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        sprite(ctx, 'car', sx, bottom, h);
        return;
    }
    const y = bottom - 34;
    ctx.fillStyle = 'rgba(37,31,33,0.16)';
    ctx.beginPath();
    ctx.ellipse(sx, bottom, 28, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a9855c';
    rr(ctx, sx - 22, y + 10, 44, 12, 3);
    ctx.fill();
    ctx.fillStyle = '#c9b070';
    rr(ctx, sx - 20, y, 34, 12, 5);
    ctx.fill();
    ctx.fillStyle = '#2a2523';
    ctx.beginPath();
    ctx.arc(sx - 14, bottom - 4, 7, 0, Math.PI * 2);
    ctx.arc(sx + 14, bottom - 4, 7, 0, Math.PI * 2);
    ctx.fill();
}

const MUTE_ON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 9.5h3.2L12 5.4v13.2L7.2 14.5H4z" fill="currentColor"/><path d="M15 8.6a4.6 4.6 0 0 1 0 6.8M17.6 6a8 8 0 0 1 0 12" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round"/></svg>';
const MUTE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 9.5h3.2L12 5.4v13.2L7.2 14.5H4z" fill="currentColor"/><path d="M15.4 9.6l4.8 4.8M20.2 9.6l-4.8 4.8" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round"/></svg>';
let busPitch = 0;
let lastJolt = 0;


const CANVAS_BUS = true;

function drawBusBody(ctx: CanvasRenderingContext2D, g: Game, x: number, y: number, w: number, h: number) {
    const ink = 'rgba(37,31,33,0.92)';
    const top = y + h * 0.10;
    const bot = y + h * 0.93;
    // الهيكل: سقف مستوي ووش مايل قصير زي الميكروباص
    ctx.beginPath();
    ctx.moveTo(x + w * 0.115, top);
    ctx.lineTo(x + w * 0.95, top);
    ctx.quadraticCurveTo(x + w, top, x + w, top + h * 0.10);
    ctx.lineTo(x + w, bot - h * 0.08);
    ctx.quadraticCurveTo(x + w, bot, x + w * 0.93, bot);
    ctx.lineTo(x + w * 0.13, bot);
    ctx.quadraticCurveTo(x + w * 0.025, bot, x + w * 0.025, bot - h * 0.14);
    ctx.lineTo(x + w * 0.025, top + h * 0.26);
    ctx.quadraticCurveTo(x + w * 0.03, top + h * 0.02, x + w * 0.115, top);
    ctx.closePath();
    const body = ctx.createLinearGradient(0, top, 0, bot);
    body.addColorStop(0, '#fdfcf8');
    body.addColorStop(0.30, '#f4f1e8');
    body.addColorStop(0.66, '#e7e1d5');
    body.addColorStop(1, '#c6bfb1');
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1, h * 0.022);
    ctx.stroke();
    // خط السقف
    ctx.strokeStyle = 'rgba(37,31,33,0.45)';
    ctx.lineWidth = Math.max(0.8, h * 0.014);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.13, top + h * 0.035);
    ctx.lineTo(x + w * 0.94, top + h * 0.035);
    ctx.stroke();
    // الشبابيك
    const gTop = top + h * 0.075;
    const gBot = top + h * 0.235;
    const glass = ctx.createLinearGradient(0, gTop, 0, gBot);
    glass.addColorStop(0, '#a7c8c5');
    glass.addColorStop(0.4, '#63918d');
    glass.addColorStop(1, '#3b5f5c');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.055, gTop + h * 0.02);
    ctx.lineTo(x + w * 0.145, gTop);
    ctx.lineTo(x + w * 0.145, gBot);
    ctx.lineTo(x + w * 0.055, gBot + h * 0.02);
    ctx.closePath();
    ctx.fill();
    const paneW = (w * 0.78) / 4;
    for (let i = 0; i < 4; i++) {
        const px = x + w * 0.165 + i * paneW;
        rr(ctx, px, gTop, paneW - w * 0.014, gBot - gTop, h * 0.04);
        ctx.fill();
    }
    // انعكاس في القزاز
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(0.9, h * 0.018);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.19, gBot - h * 0.01);
    ctx.lineTo(x + w * 0.31, gTop + h * 0.01);
    ctx.moveTo(x + w * 0.62, gBot - h * 0.01);
    ctx.lineTo(x + w * 0.72, gTop + h * 0.01);
    ctx.stroke();
    // خط تحت الشبابيك
    ctx.strokeStyle = 'rgba(37,31,33,0.35)';
    ctx.lineWidth = Math.max(0.7, h * 0.012);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.05, gBot + h * 0.035);
    ctx.lineTo(x + w * 0.95, gBot + h * 0.035);
    ctx.stroke();
    // الشريط بتاع المحلة
    ctx.fillStyle = '#f2b53c';
    ctx.fillRect(x + w * 0.04, top + h * 0.31, w * 0.94, h * 0.035);
    ctx.fillStyle = '#1f8071';
    ctx.fillRect(x + w * 0.04, top + h * 0.355, w * 0.94, h * 0.085);
    // ستيكر الأجرة على جسم العربية
    ctx.fillStyle = '#fdfbf7';
    rr(ctx, x + w * 0.58, top + h * 0.40, w * 0.20, h * 0.17, h * 0.03);
    ctx.fill();
    ctx.strokeStyle = 'rgba(31,128,113,0.85)';
    ctx.lineWidth = Math.max(0.8, h * 0.014);
    ctx.stroke();
    ctx.fillStyle = '#1f8071';
    ctx.font = '800 ' + (h * 0.115).toFixed(1) + 'px Tahoma, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('6.5', x + w * 0.68, top + h * 0.487);
    ctx.textBaseline = 'alphabetic';
    // فانوس أمامي وشبكة
    ctx.fillStyle = '#ffe9a8';
    rr(ctx, x + w * 0.035, top + h * 0.40, w * 0.055, h * 0.075, h * 0.025);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#3a3532';
    rr(ctx, x + w * 0.03, bot - h * 0.10, w * 0.10, h * 0.075, h * 0.02);
    ctx.fill();
    // فانوس خلفي
    ctx.fillStyle = '#c0392b';
    rr(ctx, x + w * 0.955, top + h * 0.36, w * 0.032, h * 0.10, h * 0.02);
    ctx.fill();
    // مراية
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(0.9, h * 0.016);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.06, top + h * 0.26);
    ctx.lineTo(x - w * 0.012, top + h * 0.21);
    ctx.stroke();
    ctx.fillStyle = '#2f2a28';
    rr(ctx, x - w * 0.03, top + h * 0.16, w * 0.02, h * 0.09, h * 0.02);
    ctx.fill();
    // العجل: بيتلف مع المشوار
    const wr = h * 0.135;
    const wy = y + h - wr * 0.92;
    for (const cx of [x + w * 0.17, x + w * 0.83]) {
        ctx.fillStyle = 'rgba(24,20,20,0.35)';
        ctx.beginPath();
        ctx.arc(cx, wy - wr * 0.15, wr * 1.35, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#26221f';
        ctx.beginPath();
        ctx.arc(cx, wy, wr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5a544c';
        ctx.beginPath();
        ctx.arc(cx, wy, wr * 0.58, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#cfc8bb';
        ctx.lineWidth = Math.max(0.9, h * 0.016);
        const spin = g.d * 0.06;
        for (let k = 0; k < 4; k++) {
            const a = spin + (k * Math.PI) / 2;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(a) * wr * 0.18, wy + Math.sin(a) * wr * 0.18);
            ctx.lineTo(cx + Math.cos(a) * wr * 0.50, wy + Math.sin(a) * wr * 0.50);
            ctx.stroke();
        }
        ctx.fillStyle = '#e6dfd2';
        ctx.beginPath();
        ctx.arc(cx, wy, wr * 0.16, 0, Math.PI * 2);
        ctx.fill();
    }
}

let prevCrashes = 0;
let crashAt = -99;
let lastT = 0;
let fxFreeze: number | null = null;


function drawCrashFx(ctx: CanvasRenderingContext2D, g: Game, t: number) {
    const since = fxFreeze !== null ? fxFreeze : t - crashAt;
    if (since < 0.12) {
        ctx.fillStyle = 'rgba(255,248,232,' + (0.55 * (1 - since / 0.12)).toFixed(3) + ')';
        ctx.fillRect(0, -YOFF, VW, VH + YOFF);
    }
    if (since >= 0 && since < 0.5) {
        const k = since / 0.5;
        const bx = BUSX - BUS_W * 0.42, by = BUS_BOTTOM - 26;
        for (let i = 0; i < 16; i++) {
            const a = -1.9 + (i / 16) * 2.6;
            const sp = 26 + (i % 5) * 11;
            const px = bx + Math.cos(a) * sp * since * 2.1;
            const py = by + Math.sin(a) * sp * since * 2.1 + 120 * since * since;
            ctx.globalAlpha = Math.max(0, 1 - k);
            ctx.fillStyle = i % 3 === 0 ? '#ffd873' : i % 3 === 1 ? '#ff9d3d' : '#fff6dc';
            ctx.beginPath();
            ctx.arc(px, py, 2.1 - k, 0, Math.PI * 2);
            ctx.fill();
            if (i % 4 === 0) {
                ctx.strokeStyle = 'rgba(255,190,90,' + (0.6 * (1 - k)).toFixed(3) + ')';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px + Math.cos(a) * 7, py + Math.sin(a) * 7);
                ctx.stroke();
            }
        }
        ctx.globalAlpha = 1;
    }
    if (g.damage > 70) {
        for (let i = 0; i < 4; i++) {
            const ph = ((t * 0.55 + i * 0.27) % 1);
            const sx2 = BUSX - BUS_W * 0.36 + Math.sin(t * 1.7 + i) * 5;
            const sy2 = BUS_BOTTOM - 36 - ph * 56;
            const a2 = (1 - ph) * 0.5;
            const rr2 = 4 + ph * 13;
            const gx = sx2 + ph * 11, gy = sy2;
            const puff = ctx.createRadialGradient(gx, gy, 0, gx, gy, rr2);
            puff.addColorStop(0, 'rgba(52,46,41,' + (a2 * 0.95).toFixed(3) + ')');
            puff.addColorStop(0.55, 'rgba(66,59,53,' + (a2 * 0.6).toFixed(3) + ')');
            puff.addColorStop(1, 'rgba(84,75,69,0)');
            ctx.fillStyle = puff;
            ctx.beginPath();
            ctx.arc(gx, gy, rr2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
}

function drawBus(ctx: CanvasRenderingContext2D, g: Game, t: number) {
    lastT = t;
    if (g.crashes > prevCrashes) { prevCrashes = g.crashes; crashAt = t; }
    const since = fxFreeze !== null ? fxFreeze : t - crashAt;
    const shake = (g.jolt > 0 ? Math.sin(t * 60) * g.jolt * 1.9 : 0) + (since < 0.12 ? Math.sin(t * 90) * (1 - since / 0.12) * 3.4 : 0);
    const bob = Math.sin(t * 9) * Math.min(1.3, g.speed / 130);
    const want = g.phase === 'road' ? (input.brake && g.speed > 8 ? -0.075 : input.gas ? 0.05 : 0) : 0;
    busPitch += (want - busPitch) * 0.16;
    if (ready('bus')) {
        const h = 58;
        const w = Math.round((h * IMG.bus.naturalWidth) / IMG.bus.naturalHeight);
        const y = BUS_BOTTOM - h + bob;
        ctx.save();
        ctx.translate(BUSX + shake, BUS_BOTTOM);
        ctx.rotate(busPitch);
        ctx.translate(-(BUSX + shake), -BUS_BOTTOM);
        const stretch = 1 + Math.min(0.35, g.speed / 420);
        // ظل ناعم تحت العربية + ظل أغمق تحتها مباشرة
        ctx.fillStyle = 'rgba(30,25,24,' + (0.16 + Math.min(0.08, g.speed / 1600)).toFixed(3) + ')';
        ctx.beginPath();
        ctx.ellipse(BUSX + 4, BUS_BOTTOM + 2.5, w * 0.53 * stretch, 7.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(24,20,20,' + (0.30 + Math.min(0.10, g.speed / 1400)).toFixed(3) + ')';
        ctx.beginPath();
        ctx.ellipse(BUSX + 4, BUS_BOTTOM + 1, w * 0.42 * stretch, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        // انعكاس خفيف على الأسفلت
        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.translate(BUSX + shake, BUS_BOTTOM + 2);
        ctx.scale(1, -0.28);
        ctx.drawImage(IMG.bus, -w / 2, -h, w, h);
        ctx.restore();
        if (CANVAS_BUS) drawBusBody(ctx, g, BUSX - w / 2 + shake, y, w, h);
        else ctx.drawImage(IMG.bus, BUSX - w / 2 + shake, y, w, h);
        // ظل تحت العجل
        ctx.fillStyle = 'rgba(24,20,20,0.30)';
        ctx.beginPath();
        ctx.ellipse(BUSX - w * 0.30 + shake, BUS_BOTTOM - 0.5, 9, 2.4, 0, 0, Math.PI * 2);
        ctx.ellipse(BUSX + w * 0.27 + shake, BUS_BOTTOM - 0.5, 9, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
        // الباب بيتفتح وينزلق
        if (g.door > 0.02) {
            // الباب في آخر العربية (اليمين): فتحة بحرف مدوّر ودرجة وحرف عتبة
            const dx = BUSX + w * 0.20;
            const dy = y + 13, dw = 19, dh = 27;
            const open = ctx.createLinearGradient(0, dy, 0, dy + dh);
            open.addColorStop(0, 'rgba(18,15,14,0.96)');
            open.addColorStop(0.55, 'rgba(38,32,30,0.92)');
            open.addColorStop(1, 'rgba(58,50,44,0.90)');
            rr(ctx, dx - dw / 2, dy, dw, dh, 4);
            ctx.fillStyle = open;
            ctx.fill();
            ctx.strokeStyle = 'rgba(37,31,33,0.55)';
            ctx.lineWidth = 1;
            ctx.stroke();
            // العتبة
            ctx.fillStyle = 'rgba(240,235,225,0.75)';
            rr(ctx, dx - dw / 2 - 1, dy + dh - 2.5, dw + 2, 2.6, 1.2);
            ctx.fill();
            // الضلفة اللي بتتزحلق
            const slide = g.door * 12;
            const panel = ctx.createLinearGradient(0, dy, 0, dy + dh);
            panel.addColorStop(0, '#fdfbf7');
            panel.addColorStop(1, '#ded7c9');
            rr(ctx, dx - dw / 2 + 2 + slide, dy + 1.5, dw - 4, dh - 4, 3.5);
            ctx.fillStyle = panel;
            ctx.fill();
            ctx.strokeStyle = 'rgba(37,31,33,0.35)';
            ctx.lineWidth = 0.9;
            ctx.stroke();
            const glass2 = ctx.createLinearGradient(0, dy + 4, 0, dy + 15);
            glass2.addColorStop(0, '#a7c8c5');
            glass2.addColorStop(1, '#4e7a76');
            rr(ctx, dx - dw / 2 + 4.5 + slide, dy + 4, dw - 9, 11, 2.5);
            ctx.fillStyle = glass2;
            ctx.fill();
            // أكرة الباب
            ctx.fillStyle = 'rgba(37,31,33,0.65)';
            ctx.beginPath();
            ctx.arc(dx + dw / 2 - 5 + slide, dy + 19.5, 1.2, 0, Math.PI * 2);
            ctx.fill();
        }
        // ركاب باينين من شبابيك الميكروباص
        const seats = [0.26, 0.46, 0.65, 0.85];
        const heads = Math.min(seats.length, g.riders.length);
        // الركاب بيتقصوا عند حرف الشباك، فكتفهم ما ينزلش على جسم العربية
        ctx.save();
        ctx.beginPath();
        ctx.rect(BUSX - w / 2 + w * 0.12, y + h * 0.15, w * 0.80, h * 0.20);
        ctx.clip();
        for (let i = 0; i < heads; i++) {
            const cx = BUSX - w / 2 + w * seats[i] + shake;
            const cy = y + h * 0.255 + Math.sin(t * 3.1 + i * 1.7) * 0.5;
            ctx.fillStyle = ['#4f6b8a', '#7a6a58', '#6b4f5a', '#3f5a4a'][i % 4];
            // كتفين + رقبة
            rr(ctx, cx - h * 0.074, cy + h * 0.030, h * 0.148, h * 0.115, h * 0.030);
            ctx.fill();
            ctx.fillStyle = 'rgba(38,32,32,0.35)';
            rr(ctx, cx - h * 0.020, cy + h * 0.020, h * 0.040, h * 0.030, h * 0.012);
            ctx.fill();
            // راس بلون جلد، عشان تبان على القزاز الغامق
            ctx.fillStyle = C.skin[i % C.skin.length];
            ctx.beginPath();
            ctx.arc(cx, cy, h * 0.066, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(38,32,32,0.45)';
            ctx.beginPath();
            ctx.arc(cx, cy - h * 0.024, h * 0.062, Math.PI * 1.05, Math.PI * 1.95);
            ctx.fill();
            // لمعة على الكتف
            ctx.fillStyle = 'rgba(255,255,255,0.14)';
            rr(ctx, cx - h * 0.062, cy + h * 0.042, h * 0.124, h * 0.026, h * 0.012);
            ctx.fill();
        }
        ctx.restore();
        // السواق
        if (g.phase === 'road' || g.phase === 'stand') {
            ctx.fillStyle = 'rgba(38,32,32,0.9)';
            ctx.beginPath();
            ctx.arc(BUSX - w / 2 + w * 0.10 + shake, y + h * 0.25, h * 0.045, 0, Math.PI * 2);
            ctx.fill();
        }
        // خبطات باقية على جسم العربية
        if (g.damage > 25) {
            const d1x = BUSX - w * 0.34 + shake, d1y = y + h * 0.52;
            ctx.fillStyle = 'rgba(40,34,30,0.55)';
            ctx.beginPath();
            ctx.moveTo(d1x - 7, d1y - 5); ctx.lineTo(d1x + 6, d1y - 2); ctx.lineTo(d1x + 8, d1y + 5); ctx.lineTo(d1x - 5, d1y + 4);
            ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.9;
            ctx.beginPath(); ctx.moveTo(d1x - 6, d1y - 4); ctx.lineTo(d1x + 5, d1y - 1); ctx.stroke();
        }
        if (g.damage > 55) {
            const d2x = BUSX + w * 0.10 + shake, d2y = y + h * 0.60;
            ctx.fillStyle = 'rgba(40,34,30,0.5)';
            ctx.beginPath();
            ctx.ellipse(d2x, d2y, 8, 5, 0.22, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.ellipse(d2x - 1, d2y - 1.5, 6, 3.4, 0.22, Math.PI * 1.05, Math.PI * 1.9); ctx.stroke();
        }
        // لمعة الشمس على الشبابيك
        const gl = ctx.createLinearGradient(BUSX - w / 2, y, BUSX + w / 2, y + h);
        gl.addColorStop(0, 'rgba(255,255,255,0)');
        gl.addColorStop(0.42, 'rgba(255,255,255,0.26)');
        gl.addColorStop(0.52, 'rgba(255,255,255,0.05)');
        gl.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gl;
        rr(ctx, BUSX - w / 2 + 6, y + 8, w - 12, 26, 5);
        ctx.fill();
        if (g.damage > 30) {
            ctx.strokeStyle = 'rgba(37,31,33,0.35)';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(BUSX + 18, y + 12);
            ctx.lineTo(BUSX + 26, y + 22);
            ctx.lineTo(BUSX + 20, y + 30);
            ctx.stroke();
        }
        ctx.restore();
        return;
    }
    const x = BUSX - BUS_W / 2;
    const y = BUS_BOTTOM - BUS_H + bob;
    ctx.fillStyle = '#fdfbf7';
    rr(ctx, x + shake, y, BUS_W, BUS_H, 9);
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#8fb3ab';
    rr(ctx, x + 28 + shake, y + 8, BUS_W - 36, 21, 4);
    ctx.fill();
    ctx.fillStyle = C.tealDark;
    ctx.fillRect(x + 2 + shake, y + 33, BUS_W - 4, 6);
}

function bubble(ctx: CanvasRenderingContext2D, cx: number, cy: number, text: string, tone: 'ink' | 'teal' | 'red') {
    ctx.font = '700 10px "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    const w = Math.min(VW - 24, ctx.measureText(text).width + 22);
    const x = Math.max(8, Math.min(VW - w - 8, cx - w / 2));
    rr(ctx, x, cy, w, 22, 11);
    ctx.fillStyle = tone === 'ink' ? 'rgba(37,31,33,0.92)' : tone === 'red' ? 'rgba(216,56,47,0.95)' : 'rgba(63,127,114,0.95)';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(text, x + w / 2, cy + 15);
}

function drawHud(ctx: CanvasRenderingContext2D, g: Game) {
    rr(ctx, 8, 8, VW - 16, 44, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(37,31,33,0.10)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = C.ink2;
    ctx.font = '600 8.5px "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.fillText('أجرة الشيفت', VW - 40, 22);
    ctx.fillText('الركاب', VW / 2, 22);
    ctx.fillText('الوقت', 34, 22);

    ctx.fillStyle = C.tealDark;
    ctx.font = '800 15px "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.fillText(String(g.money), VW - 34, 42);
    ctx.fillStyle = C.ink;
    ctx.fillText(g.riders.length + '/' + capacityOf(g), VW / 2, 42);
    ctx.fillStyle = g.left < 15 ? C.red : C.ink;
    const secs = Math.max(0, Math.ceil(g.left));
    ctx.fillText(Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0'), 34, 42);

    rr(ctx, 8, 57, VW - 16, 20, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.fill();

    const wantsOff = g.riders.filter((r) => r.dest === g.nextIdx && !r.missed).length;
    const name = g.phase === 'stand' ? 'الموقف' : lineOf(g).stops[g.nextIdx].short;
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = C.ink;
    ctx.font = '700 9.5px "Segoe UI", Tahoma, Arial, sans-serif';
    const label = g.phase === 'stand' ? 'الموقف: ' + lineOf(g).stops[0].name : 'الوقف الجاي: ' + name;
    ctx.fillText(label, VW - 18, 70.5);
    if (wantsOff > 0) {
        const w = ctx.measureText(label).width;
        ctx.fillStyle = C.red;
        ctx.fillText(wantsOff + ' نازل', VW - 26 - w, 70.5);
    }
    const barX = 20;
    const barW = 44;
    ctx.fillStyle = 'rgba(37,31,33,0.12)';
    rr(ctx, barX, 64, barW, 6, 3);
    ctx.fill();
    ctx.fillStyle = g.damage > 60 ? C.red : g.damage > 30 ? C.amber : C.teal;
    rr(ctx, barX, 64, Math.max(2, (barW * g.damage) / 100), 6, 3);
    ctx.fill();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.font = '600 7px "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.fillStyle = C.ink2;
    ctx.fillText('سمكرة', barX + barW + 3, 70);

    if (g.phase === 'road') {
        const left = VW - 18 - ctx.measureText(label).width - (wantsOff > 0 ? 46 : 0);
        const progW = Math.max(20, left - (barX + barW + 28));
        const frac = Math.max(0, Math.min(1, 1 - (g.nextPos - g.d) / 700));
        ctx.fillStyle = 'rgba(37,31,33,0.12)';
        rr(ctx, barX + barW + 28, 64, progW, 6, 3);
        ctx.fill();
        ctx.fillStyle = C.teal;
        rr(ctx, barX + barW + 28, 64, Math.max(3, progW * frac), 6, 3);
        ctx.fill();
    }
}

const LIGHT_STOPS = [
    { p: 0.00, c: [255, 206, 150], a: 0.20, n: 0.00 },
    { p: 0.20, c: [255, 226, 182], a: 0.11, n: 0.00 },
    { p: 0.45, c: [255, 246, 226], a: 0.00, n: 0.00 },
    { p: 0.68, c: [255, 198, 134], a: 0.13, n: 0.00 },
    { p: 0.84, c: [255, 148, 96], a: 0.30, n: 0.24 },
    { p: 0.96, c: [32, 40, 80], a: 0.60, n: 0.95 },
    { p: 1.00, c: [26, 34, 70], a: 0.58, n: 1.00 },
];
function dayTint(g: Game): { color: string; alpha: number; night: number } {
    const p = Math.max(0, Math.min(1, g.progress));
    let i = 0;
    while (i < LIGHT_STOPS.length - 2 && p > LIGHT_STOPS[i + 1].p) i++;
    const a0 = LIGHT_STOPS[i], a1 = LIGHT_STOPS[i + 1];
    const k = Math.max(0, Math.min(1, (p - a0.p) / Math.max(0.0001, a1.p - a0.p)));
    const col = [0, 1, 2].map((j) => Math.round(a0.c[j] + (a1.c[j] - a0.c[j]) * k));
    return {
        color: col[0] + ',' + col[1] + ',' + col[2],
        alpha: a0.a + (a1.a - a0.a) * k,
        night: a0.n + (a1.n - a0.n) * k,
    };
}
let nightNow = 0;
function drawNightLights(ctx: CanvasRenderingContext2D, d: number) {
    const night = nightNow;
    if (night < 0.04 || BG_W < 40) return;
    const pair = BG_W * 2;
    const off = (((d * 0.22) % pair) + pair) % pair;
    const fr = [0.16, 0.44, 0.74];
    for (let k = -1; k < 3; k++) {
        const base = k * pair - off;
        for (let j = 0; j < fr.length; j++) {
            const x = base + BG_W * fr[j];
            if (x < -60 || x > VW + 60) continue;
            // نور بيطل من المحلات على الرصيف
            const g1 = ctx.createRadialGradient(x, ROAD_TOP - 4, 0, x, ROAD_TOP - 4, 34);
            g1.addColorStop(0, 'rgba(255,214,140,' + (0.52 * night).toFixed(3) + ')');
            g1.addColorStop(1, 'rgba(255,214,140,0)');
            ctx.fillStyle = g1;
            ctx.beginPath();
            ctx.arc(x, ROAD_TOP - 4, 34, 0, Math.PI * 2);
            ctx.fill();
            // لمبة اللافتة
            const g2 = ctx.createRadialGradient(x, ROAD_TOP - 44, 0, x, ROAD_TOP - 44, 22);
            g2.addColorStop(0, 'rgba(255,236,190,' + (0.68 * night).toFixed(3) + ')');
            g2.addColorStop(1, 'rgba(255,236,190,0)');
            ctx.fillStyle = g2;
            ctx.beginPath();
            ctx.arc(x, ROAD_TOP - 44, 22, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    // انعكاس النور على الأسفلت
    const wet = ctx.createLinearGradient(0, ROAD_TOP + 4, 0, ROAD_TOP + 40);
    wet.addColorStop(0, 'rgba(255,206,132,' + (0.20 * night).toFixed(3) + ')');
    wet.addColorStop(1, 'rgba(255,206,132,0)');
    ctx.fillStyle = wet;
    ctx.fillRect(0, ROAD_TOP + 4, Math.max(0, BUSX - BUS_W * 0.58), 40);
}

function hash01(n: number) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
}

function drawRoadside(ctx: CanvasRenderingContext2D, d: number) {
    const farStep = 235;
    const i0 = Math.floor((d - 90) / farStep);
    for (let i = i0; i < i0 + 4; i++) {
        const h = hash01(i * 2.3);
        const pos = i * farStep + h * 70;
        const sx = BUSX - (pos - d);
        if (sx < -80 || sx > VW + 80) continue;
        const bottom = ROAD_TOP + 2;
        ctx.fillStyle = 'rgba(37,31,33,0.16)';
        ctx.beginPath();
        ctx.ellipse(sx, bottom, 22, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        if (h < 0.40) {
            if (ready('car')) sprite(ctx, 'car', sx, bottom, 34, true);
        } else if (h < 0.62) {
            if (ready('tuktuk')) sprite(ctx, 'tuktuk', sx, bottom, 27, true);
        } else if (h < 0.74) {
            ctx.fillStyle = '#a9855c';
            rr(ctx, sx - 16, bottom - 15, 32, 13, 3);
            ctx.fill();
            ctx.fillStyle = '#d8a13c';
            ctx.beginPath();
            ctx.arc(sx - 6, bottom - 16, 5, 0, Math.PI * 2);
            ctx.arc(sx + 5, bottom - 17, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#6f8f4e';
            ctx.beginPath();
            ctx.arc(sx + 11, bottom - 15, 3.6, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.fillStyle = '#cfc4b4';
    ctx.fillRect(0, 258, VW, VH - 258);
    ctx.fillStyle = '#a99d8d';
    ctx.fillRect(0, 258, VW, 2);
    const nearStep = 145;
    const j0 = Math.floor((d - 60) / nearStep);
    for (let j = j0; j < j0 + 4; j++) {
        const h = hash01(j * 5.1 + 7);
        if (h > 0.5) continue;
        const pos = j * nearStep + h * 120;
        const sx = BUSX - (pos - d);
        if (sx < -30 || sx > VW + 30) continue;
        drawPerson(ctx, sx, 270, Math.round(h * 10), 19);
    }
}


function drawBridge(ctx: CanvasRenderingContext2D, d: number) {
    // الكوبري: سور حجر بدرابزين على حافة الرصيف، بيظهر وبيختفي بنعومة على أطراف المقطع
    const into = (d % 2600) - 2100;
    const a = Math.min(1, Math.max(0, Math.min(into, 500 - into) / 55));
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    const top = WALK_Y - 20;
    const bot = WALK_Y + 3;
    // ضباب فوق السور: الضفة التانية بعيدة مش محل ورا سور
    const haze = ctx.createLinearGradient(0, top - 34, 0, top);
    haze.addColorStop(0, 'rgba(236,229,213,0)');
    haze.addColorStop(1, 'rgba(236,229,213,0.62)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, top - 34, VW, 34);
    // جسم الحجر
    ctx.fillStyle = '#a3957f';
    ctx.fillRect(0, top, VW, bot - top);
    // ضل تحت الكسوة
    ctx.fillStyle = 'rgba(40,33,30,0.22)';
    ctx.fillRect(0, top + 7, VW, 2);
    ctx.fillStyle = 'rgba(30,25,22,0.20)';
    ctx.fillRect(0, bot, VW, 3);
    // الكسوة
    ctx.fillStyle = '#ded1ba';
    ctx.fillRect(0, top - 3, VW, 3);
    ctx.fillStyle = 'rgba(255,252,244,0.45)';
    ctx.fillRect(0, top - 3, VW, 1);
    // فواصل الحجر
    ctx.strokeStyle = 'rgba(60,50,40,0.40)';
    ctx.lineWidth = 1;
    const step = 34;
    const off = d % step;
    for (let x = -step - off; x < VW + step; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, bot);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + step / 2, top + 7);
        ctx.lineTo(x + step / 2, bot);
        ctx.stroke();
    }
    // درابزين حديد فوق السور
    ctx.strokeStyle = '#39443e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, top - 7);
    ctx.lineTo(VW, top - 7);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    for (let x = -step - off; x < VW + step; x += step / 2) {
        ctx.beginPath();
        ctx.moveTo(x, top - 7);
        ctx.lineTo(x, top - 3);
        ctx.stroke();
    }
    ctx.restore();
}

let dprCap = 0;
let slowFrames = 0;
function draw(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, g: Game, t: number) {
    const cssW = canvas.clientWidth || 320;
    const cssH = (cssW * VH_VIEW) / VW;
    if (!dprCap) {
        dprCap = Math.min(3, window.devicePixelRatio || 1);
        (window as any).__dpr = dprCap;
    }
    const dpr = dprCap;
    const pw = Math.round(cssW * dpr);
    const ph = Math.round(cssH * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
        const hudEl = document.getElementById('hud');
        if (hudEl) {
            hudEl.style.width = Math.round(cssW) + 'px';
            hudEl.style.left = canvas.offsetLeft + 'px';
            hudEl.style.right = 'auto';
        }
    }
    const s = (cssW / VW) * dpr;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.clearRect(0, 0, VW, VH_VIEW);

    // سماء أعلى ومسطحات بعيدة: الشاشة بقت أطول من غير ما العربية تصغر
    const up = ctx.createLinearGradient(0, 0, 0, ROAD_TOP + YOFF);
    up.addColorStop(0, '#c9dfe9');
    up.addColorStop(0.5, '#dbe9ef');
    up.addColorStop(1, '#f8f1e5');
    ctx.fillStyle = up;
    ctx.fillRect(0, 0, VW, ROAD_TOP + YOFF);
    // ضباب خفيف عند حد السما عشان مفيش خط فاصل
    const seam = ctx.createLinearGradient(0, YOFF - 26, 0, YOFF + 14);
    seam.addColorStop(0, 'rgba(232,238,236,0)');
    seam.addColorStop(0.6, 'rgba(232,238,236,0.55)');
    seam.addColorStop(1, 'rgba(232,238,236,0)');
    ctx.fillStyle = seam;
    ctx.fillRect(0, YOFF - 26, VW, 40);
    ctx.save();
    ctx.translate(0, YOFF);
    const sky = ctx.createLinearGradient(0, 0, 0, ROAD_TOP);
    sky.addColorStop(0, '#dbe9ef');
    sky.addColorStop(1, '#f8f1e5');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VW, ROAD_TOP);

    drawStreet(ctx, g.d);


    ctx.fillStyle = '#d9d0c3';
    ctx.fillRect(0, WALK_Y, VW, ROAD_TOP - WALK_Y);
    // بلاط الرصيف بيمشي مع العربية
    ctx.strokeStyle = 'rgba(140,126,112,0.35)';
    ctx.lineWidth = 1;
    const tile = g.d % 26;
    for (let x = -26 + tile; x < VW + 26; x += 26) {
        ctx.beginPath();
        ctx.moveTo(x, WALK_Y + 1);
        ctx.lineTo(x - 4, ROAD_TOP - 2);
        ctx.stroke();
    }
    // حافة الرصيف: وش مضيء وضل تحته
    ctx.fillStyle = '#c9bdad';
    ctx.fillRect(0, ROAD_TOP - 5, VW, 3);
    ctx.fillStyle = 'rgba(40,33,30,0.28)';
    ctx.fillRect(0, ROAD_TOP - 1, VW, 3);
    ctx.fillStyle = '#b5a89a';
    ctx.fillRect(0, ROAD_TOP - 2, VW, 2);
    ctx.fillStyle = C.road;
    ctx.fillRect(0, ROAD_TOP, VW, VH - ROAD_TOP);
    ctx.fillStyle = 'rgba(243,234,216,0.9)';
    ctx.fillRect(0, 211, VW, 2.5);
    ctx.fillStyle = 'rgba(243,234,216,0.4)';
    ctx.fillRect(0, 216, VW, 1.5);
    const patchOff = g.d % 240;
    ctx.fillStyle = 'rgba(38,33,31,0.12)';
    for (let x = -240 + patchOff; x < VW + 240; x += 240) ctx.fillRect(x, 226, 54, 9);
    for (let x = -240 + patchOff + 120; x < VW + 240; x += 240) ctx.fillRect(x, 204, 40, 7);
    drawRoadside(ctx, g.d);
    if (g.bridge > 0) drawBridge(ctx, g.d);

    // آثار الفرملة
    for (const sk of g.skids) {
        const sx = BUSX - (sk - g.d);
        if (sx < -30 || sx > VW + 30) continue;
        ctx.fillStyle = 'rgba(28,24,24,0.35)';
        ctx.fillRect(sx - 18, 228, 36, 3);
        ctx.fillRect(sx - 18, 240, 36, 3);
    }

    const zoneX = BUSX - (g.nextPos - g.d);
    if ((g.phase === 'road' || g.phase === 'stand') && zoneX > -60 && zoneX < VW + 60) {
        ctx.fillStyle = 'rgba(115,168,154,0.30)';
        ctx.fillRect(zoneX - 46, ROAD_TOP + 4, 92, 52);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.strokeRect(zoneX - 46, ROAD_TOP + 4, 92, 52);
        ctx.setLineDash([]);
        if (!save.shifts) {
            ctx.fillStyle = '#1f8071';
            rr(ctx, zoneX - 21, ROAD_TOP + 9, 42, 15, 5);
            ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.font = '800 9.5px "Cairo", Tahoma, sans-serif';
            ctx.textAlign = 'center';
            ctx.direction = 'rtl';
            ctx.fillText('وقف', zoneX, ROAD_TOP + 20.5);
        }
    }

    for (const h of g.hazards) {
        const sx = BUSX - (h.pos - g.d);
        if (sx < -40 || sx > VW + 40) continue;
        if (h.kind === 'checkpoint') {
            const y = 226 - (h.lane === 1 ? LANE_UP : 0);
            ctx.fillStyle = '#f7f1e4';
            rr(ctx, sx - 26, y - 8, 52, 16, 3);
            ctx.fill();
            ctx.fillStyle = '#d8382f';
            for (let i = 0; i < 5; i++) ctx.fillRect(sx - 24 + i * 10, y - 8, 5, 16);
            ctx.strokeStyle = 'rgba(37,31,33,0.35)';
            ctx.lineWidth = 1;
            ctx.strokeRect(sx - 26, y - 8, 52, 16);
            streetLabel(ctx, 'لجنة', sx, y - 16, '#251f21');
            continue;
        }
        if (h.kind === 'hole') {
            ctx.fillStyle = '#3a3532';
            ctx.beginPath();
            ctx.ellipse(sx, 226 - (h.lane === 1 ? LANE_UP : 0), 17, 6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#726a63';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        } else {
            ctx.fillStyle = '#e0c257';
            rr(ctx, sx - 20, 222 - (h.lane === 1 ? LANE_UP : 0), 40, 9, 4);
            ctx.fill();
            ctx.fillStyle = 'rgba(37,31,33,0.55)';
            for (let i = 0; i < 4; i++) ctx.fillRect(sx - 16 + i * 10, 222 - (h.lane === 1 ? LANE_UP : 0), 4, 9);
        }
    }

    for (let k = 0; k < 4; k++) {
        const pos = g.nextPos + k * 700;
        const idx = (g.nextIdx + k) % lineOf(g).stops.length;
        const sx = BUSX - (pos - g.d);
        if (sx < -50 || sx > VW + 50) continue;
        const queue = k === 0 ? g.waiting[idx].length : g.waiting[idx].length > 0 ? 1 : 0;
        // المعلم جنب الوقفة مش فوقها: بعيد عنها 72 بكسل في اتجاه الطريق الجاي
        if (g.line === 0) drawLandmark(ctx, sx + 96, idx, t);
        drawStop(ctx, sx, lineOf(g).stops[idx].short, queue, k === 0);
    }

    for (const o of g.obstacles) {
        const sx = BUSX - (o.pos - g.d);
        if (sx < -70 || sx > VW + 70) continue;
        drawObstacle(ctx, sx, o, t);
    }

    // الراكب اللي نزل بيمشي
    for (const p of g.leaving) {
        const age = g.time - p.born;
        const x = BUSX + 34 + age * 26;
        ctx.globalAlpha = Math.max(0, 1 - age / 3);
        drawPerson(ctx, x, WALK_Y + 8, Math.round(p.at) + 1, 26);
        ctx.globalAlpha = 1;
    }
    // اللي بيجري ورا الميكروباص
    for (const r of g.runners) {
        const age = g.time - r.born;
        const x = BUSX + 70 + Math.sin(age * 9) * 3 + age * 6;
        ctx.globalAlpha = Math.max(0, 1 - age / 3.4);
        drawPerson(ctx, x, WALK_Y + 8, 2, 26);
        ctx.globalAlpha = 1;
    }
    // اللي بيطلع واحد واحد
    for (let i = 0; i < Math.min(3, g.boarding.length); i++) {
        const x = BUSX + 22 + i * 13;
        drawPerson(ctx, x, BUS_BOTTOM - 4, i + 1, 26);
    }

    for (let i = 0; i < 2; i++) {
        const active = Math.abs(g.laneT - i) < 0.5;
        ctx.fillStyle = active ? (i === 1 ? '#f2b53c' : '#73a89a') : 'rgba(255,255,255,0.4)';
        rr(ctx, 12, 240 + i * 12, active ? 20 : 13, 7, 3);
        ctx.fill();
    }
    if (g.phase === 'stand' && ready('bus')) {
        ctx.globalAlpha = 0.55;
        sprite(ctx, 'bus', BUSX - 132, BUS_BOTTOM - 6, 44);
        ctx.globalAlpha = 1;
        streetLabel(ctx, 'منافس', BUSX - 132, BUS_BOTTOM + 6, '#f8f1e4');
    }
    if (g.phase === 'stand') {
        ctx.strokeStyle = '#8a8078';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(74, WALK_Y + 6);
        ctx.lineTo(74, 112);
        ctx.stroke();
        rr(ctx, 36, 92, 76, 21, 6);
        ctx.fillStyle = C.tealDark;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11px "Cairo", Tahoma, sans-serif';
        ctx.textAlign = 'center';
        ctx.direction = 'rtl';
        ctx.fillText('الموقف', 74, 107);
        const q = Math.max(1, Math.min(4, g.standPool));
        for (let i = 0; i < q; i++) drawPerson(ctx, 110 + i * 12, WALK_Y + 8, i + 5, 27);
    }
    ctx.save();
    ctx.translate(0, -g.laneT * LANE_UP);
    const lk = 1 - g.laneT * 0.08;
    ctx.translate(BUSX, BUS_BOTTOM);
    ctx.scale(lk, lk);
    ctx.translate(-BUSX, -BUS_BOTTOM);
    drawBus(ctx, g, t);
    ctx.restore();

    // غبار ورا الميكروباص: أكتر لما يدوس أو يفرمل
    if (ready('street')) {
        const hard = (input.gas && g.speed < 70) || (input.brake && g.speed > 30) || g.jolt > 0;
        const n = g.speed > 40 || hard ? 6 : 0;
        for (let i = 0; i < n; i++) {
            const age = (t * (hard ? 2.1 : 1.4) + i * 0.17) % 1;
            const x = BUSX + 30 + age * (hard ? 78 : 58) + Math.sin(i * 2.1) * 4;
            const y = BUS_BOTTOM - 4 - age * (hard ? 22 : 14);
            ctx.globalAlpha = (hard ? 0.26 : 0.15) * (1 - age);
            ctx.fillStyle = i % 3 === 0 ? '#c9b491' : '#ded0b4';
            ctx.beginPath();
            ctx.arc(x, y, 3 + age * (hard ? 13 : 9), 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
    }
    // إحساس السرعة: خطوط بتمشي على الأسفلت
    if (g.speed > 100) {
        const a = Math.min(0.34, (g.speed - 100) / 210);
        ctx.strokeStyle = 'rgba(255,250,235,' + a.toFixed(3) + ')';
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 9; i++) {
            const yy = 196 + ((i * 13 + g.d * 0.05) % 54);
            const len = 44 + (i % 4) * 26;
            const xx = 4 + ((i * 71 + g.d * 2.6) % 340);
            ctx.beginPath();
            ctx.moveTo(xx, yy);
            ctx.lineTo(xx + len, yy);
            ctx.stroke();
        }
    }
    // نفضة الحفرة والمطب: غبار في مكانها
    if (g.jolt > lastJolt + 0.2) {
        for (let i = 0; i < 7; i++) {
            const age = i / 7;
            ctx.globalAlpha = 0.3 * (1 - age);
            ctx.fillStyle = '#b9a888';
            ctx.beginPath();
            ctx.arc(BUSX + 6 + age * 26, BUS_BOTTOM - 6 - age * 16, 3 + age * 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
    }
    lastJolt = g.jolt;

    for (const f of g.floats) {
        const age = g.time - f.born;
        const y = 186 - age * 34;
        ctx.globalAlpha = Math.max(0, 1 - age / 1.4);
        ctx.font = '800 14px "Segoe UI", Tahoma, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.direction = 'rtl';
        ctx.fillStyle = f.tone === 'good' ? C.tealDark : C.red;
        const fx = Math.max(34, Math.min(VW - 34, BUSX - 6));
        ctx.fillText(f.text, fx, y);
        ctx.globalAlpha = 1;
    }

    if (g.shout) {
        ctx.globalAlpha = Math.min(1, (g.shout.until - g.time) * 3);
        bubble(ctx, BUSX - 40, 118, g.shout.text, 'teal');
        ctx.globalAlpha = 1;
    }

    if (g.story) {
        ctx.globalAlpha = Math.min(1, (g.story.until - g.time) * 3);
        bubble(ctx, BUSX - 60, 166, g.story.text, 'ink');
        ctx.globalAlpha = 1;
    }

    const tint = dayTint(g);
    nightNow = tint.night;
    if (tint.alpha > 0.001) {
        ctx.fillStyle = 'rgba(' + tint.color + ',' + tint.alpha.toFixed(3) + ')';
        ctx.fillRect(0, -YOFF, VW, VH + YOFF);
    }
    // تدريج لوني خفيف: دفا فوق، عمق تحت، وفينييت على الحواف
    const warm = ctx.createLinearGradient(0, ROAD_TOP - 150, 0, ROAD_TOP + 30);
    warm.addColorStop(0, 'rgba(255,224,164,' + (0.16 * (1 - tint.night * 0.7)).toFixed(3) + ')');
    warm.addColorStop(1, 'rgba(255,224,164,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, ROAD_TOP - 150, VW, 180);
    const cool = ctx.createLinearGradient(0, ROAD_TOP + 10, 0, VH);
    cool.addColorStop(0, 'rgba(24,40,52,0)');
    cool.addColorStop(1, 'rgba(24,40,52,' + (0.14 + tint.night * 0.12).toFixed(3) + ')');
    ctx.fillStyle = cool;
    ctx.fillRect(0, ROAD_TOP + 10, VW, VH - ROAD_TOP - 10);
    const vig = ctx.createRadialGradient(VW * 0.52, VH * 0.5, VH * 0.34, VW * 0.52, VH * 0.5, VH * 0.95);
    vig.addColorStop(0, 'rgba(20,16,14,0)');
    vig.addColorStop(1, 'rgba(20,16,14,0.30)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, -YOFF, VW, VH + YOFF);

    if (tint.night > 0.05) {
        // النور الأمامي
        const grd = ctx.createLinearGradient(BUSX - 60, BUS_BOTTOM - 20, BUSX - 170, BUS_BOTTOM - 10);
        grd.addColorStop(0, 'rgba(255,240,190,' + (0.32 * tint.night).toFixed(3) + ')');
        grd.addColorStop(1, 'rgba(255,240,190,0)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(BUSX - 48, BUS_BOTTOM - 22);
        ctx.lineTo(BUSX - 190, BUS_BOTTOM - 46);
        ctx.lineTo(BUSX - 190, BUS_BOTTOM + 6);
        ctx.closePath();
        ctx.fill();
    }


    if (g.toast) {
        ctx.globalAlpha = Math.min(1, (g.toast.until - g.time) * 3);
        const bad = /فات|المنافس|خبطة|فرملة|باظت|قطع/.test(g.toast.text);
        bubble(ctx, VW / 2, 142, g.toast.text, bad ? 'red' : 'ink');
        ctx.globalAlpha = 1;
    }
    drawNightLights(ctx, g.d);
    drawCrashFx(ctx, g, t);
    ctx.restore();
}

/* ---------- الواجهة ---------- */

const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
const veil = document.getElementById('veil') as HTMLDivElement;
const pad = document.getElementById('pad') as HTMLDivElement;
const horns = document.getElementById('horns') as HTMLDivElement;
const strip = document.getElementById('strip') as HTMLDivElement;
const hud = document.getElementById('hud') as HTMLDivElement;
const muteBtn = document.getElementById('mute') as HTMLButtonElement;
const game = createGame(0, save.upgrades, 100 - save.condition);
(window as any).__mb = game;
(window as any).__fxAt = (age: number | null) => { fxFreeze = age; return fxFreeze; };
let swipeFrom = 0;
let swipeX = 0;
let swipeDone = false;
function bindSwipe(el: HTMLElement) {
    el.addEventListener('pointerdown', (e) => {
        swipeFrom = e.clientY;
        swipeX = e.clientX;
        swipeDone = false;
    });
    el.addEventListener('pointermove', (e) => {
        if (swipeDone) return;
        if (Math.abs(e.clientY - swipeFrom) > 26) {
            swipeDone = true;
            changeLane(game);
        }
    });
    el.addEventListener('pointerup', (e) => {
        if (swipeDone) return;
        if (Math.abs(e.clientY - swipeFrom) > 24) {
            swipeDone = true;
            changeLane(game);
        }
    });
}
bindSwipe(canvas);
bindSwipe(pad);
const input = { gas: false, brake: false };
let phase: Game['phase'] = 'menu';
let lastCrash = 0;
const warnedAt = new Set<number>();
function buzz(pattern: number | number[]) {
    if (save.vibe === false) return;
    try {
        const nav = navigator as Navigator & { vibrate?: (p: number | number[]) => boolean };
        if (typeof nav.vibrate === 'function') nav.vibrate(pattern);
    } catch {
        /* مش كل الأجهزة بتدعم الاهتزاز */
    }
}
const spoken = new Set<number>();
let muted = save.muted === true;

function egp(n: number): string {
    const v = Math.round((Number(n) || 0) * 10) / 10;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function bestLabel(): string {
    return save.best > 0 ? 'أعلى نتيجة: ' + egp(save.best) + ' جنيه' : '';
}

function renderPad() {
    if (phase === 'road') {
        horns.className = 'horns';
        horns.innerHTML =
            '<button id="klaxon" class="klaxon" type="button">كلاكس</button>' +
            '<button id="lane" class="klaxon lane" type="button">غيّر حارة</button>';
        pad.className = 'pad';
        pad.innerHTML =
            '<button id="brake" class="pedal brake" type="button">فرامل<small>سيب البنزين</small></button>' +
            '<button id="gas" class="pedal gas" type="button">بنزين<small>' + (save.shifts ? 'دوس تمشي' : 'امسك مش دوسة') + '</small></button>';
        bindHold('gas', 'gas');
        bindHold('brake', 'brake');
        (document.getElementById('klaxon') as HTMLButtonElement).addEventListener('click', () => { sfx.horn(game.upgrades.horn); honk(game); });
        (document.getElementById('lane') as HTMLButtonElement).addEventListener('click', () => changeLane(game));
    } else if (phase === 'stand') {
        horns.className = 'horns';
        horns.innerHTML = '<button id="klaxon" class="klaxon stand" type="button">كلاكس<small>لمّ الركاب المستنيين</small></button>';
        pad.className = 'pad stand';
        pad.innerHTML = '<button id="go" class="pedal go" type="button">اتحرك<small>دوس لما تكون جاهز</small></button>';
const goBtn = document.getElementById('go') as HTMLButtonElement;
        const goNow = () => {
            const full = game.riders.length >= capacityOf(game);
            if (full) sayPool('driver', 'driver', 0.5);
            else {
                sayPool('runner', 'rider', 0.4);
                game.runners.push({ born: game.time, side: 1 });
            }
            depart(game);
            if (!save.shifts) game.toast = { text: 'اسحب على الشاشة تغيّر الحارة', until: game.time + 3.2 };
        };
        goBtn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            goNow();
        });
        (document.getElementById('klaxon') as HTMLButtonElement).addEventListener('click', () => { sfx.horn(game.upgrades.horn); honk(game); });
    } else {
        horns.className = 'horns hide';
        horns.innerHTML = '';
        pad.className = 'pad hide';
        pad.innerHTML = '';
    }
}

function toggleMute() {
    if (muted) sfx.click();
    muted = !muted;
    save.muted = muted;
    writeSave(save);
    setMuted(muted);
    muteBtn.innerHTML = muted ? MUTE_OFF : MUTE_ON;
    muteBtn.title = muted ? 'الصوت مكتوم' : 'الصوت شغّال';
    muteBtn.setAttribute('aria-label', muted ? 'الصوت مكتوم' : 'الصوت شغّال');
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.classList.toggle('off', muted);
}

function bindHold(id: string, which: 'gas' | 'brake') {
    const el = document.getElementById(id) as HTMLButtonElement;
    const on = (e: Event) => {
        e.preventDefault();
        input[which] = true;
        el.classList.add('is-down');
        try {
            el.setPointerCapture((e as PointerEvent).pointerId);
        } catch {
            /* pointer مش حقيقي */
        }
    };
    const off = () => {
        input[which] = false;
        el.classList.remove('is-down');
    };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
}

/* ---------- شريط الوقوف ---------- */

let hudKey = '';
/* أول شيفتين أهدا شوية: الشيفت الأول مدرسة، والتاني نص الطريق */
function calmForShift(shifts: number): number {
    if (shifts <= 0) return 1;
    if (shifts === 1) return 0.5;
    return 0;
}

function coachLine(): string {
    if (game.phase === 'stand') {
        if (save.shifts) return '';
        if (game.honksCleared === 0 && game.standPool > 0) return 'فيه ناس مستنية على الرصيف — دوس «كلاكس» يركبوا';
        return game.riders.length >= 3 ? 'دوس «اتحرك» وابدأ الشيفت' : 'استنى الركاب يركبوا، وبعدين دوس «اتحرك»';
    }
    if (game.phase !== 'road') return '';
    const dist = game.nextPos - game.d;
    const stop = lineOf(game).stops[game.nextIdx].short;
    const wants = game.riders.some((r) => r.dest === game.nextIdx && !r.missed);
    if (wants && dist <= 70) return 'فرامل! الراكب نازل هنا';
    const danger = game.obstacles.some((o) => !o.hit && (o.lane < 0 || Math.abs(o.lane - game.laneT) < 0.5) && o.pos - game.d > 20 && o.pos - game.d < 190);
    if (danger && game.speed > 30) return save.shifts ? 'قدامك حاجة في حارتك — دوس «غيّر حارة»' : 'قدامك عربية واقفة في حارتك — دوس «غيّر حارة»';
    if (game.missed > 0 && dist > 430) return 'فات الوقف! افرمل قبل العلامة الخضرا على الطريق';
    if (!save.shifts && dist > 430) return 'الوقف الجاي ' + stop + ' — العلامة الخضرا على الطريق';
    if (wants && dist > 70 && dist < 320) return 'قربت من ' + stop + ': سيب البنزين واضغط فرامل';
    return '';
}

function streetLabel(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, color: string) {
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.font = '800 11px "Cairo", Tahoma, sans-serif';
    const w = ctx.measureText(text).width + 14;
    ctx.fillStyle = 'rgba(16,31,39,0.82)';
    roundPath(ctx, cx - w / 2, cy - 12, w, 17, 6);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy + 1);
    ctx.restore();
}

let hudFares = -1;
function renderHud() {
    if (game.phase !== 'road' && game.phase !== 'stand') {
        if (hudKey !== 'off') {
            hudKey = 'off';
            hud.className = 'hud hide';
            hud.innerHTML = '';
        }
        return;
    }
    const secs = Math.max(0, Math.ceil(game.left));
    const wants = game.riders.filter((r) => r.dest === game.nextIdx && !r.missed).length;
    const stopName = game.phase === 'stand' ? 'الموقف' : lineOf(game).stops[game.nextIdx].short;
    const mood = game.complaints > game.happyStops + 1 ? '😠' : game.complaints > game.happyStops ? '😐' : '🙂';
    const coach = coachLine();
    const hasty = game.riders.filter((r) => r.trait === 'hasty').length;
    const elder = game.riders.filter((r) => r.trait === 'elder').length;
    const key = [game.fares, game.money, game.riders.length, capacityOf(game), secs, stopName, wants, Math.round(game.damage), game.targetLane, goalInfo(game).progress, goalInfo(game).done, mood, game.streak, coach, hasty, elder].join('|');
    if (key === hudKey) return;
    hudKey = key;
    const punch = game.fares > hudFares && hudFares >= 0;
    hudFares = game.fares;
    hud.className = 'hud';
    hud.innerHTML =
        '<div class="hrow">' +
        '<div class="chip' + (punch ? ' punch' : '') + '"><i>أجرة الشيفت</i><b>' + egp(game.fares) + '</b></div>' +
        '<div class="chip"><i>الركاب</i><b>' + game.riders.length + '/' + capacityOf(game) + '</b></div>' +
        '<div class="chip' + (game.left < 15 ? ' warn' : '') + (game.lastLap ? ' lastlap' : '') + '"><i>الوقت</i><b>' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') + '</b></div>' +
        '</div>' +
        '<div class="hrow2">' +
        '<span>الوقف الجاي: <b>' + stopName + '</b></span>' +
        (wants > 0 ? '<span class="wants">' + wants + ' نازل</span>' : '') +
        (hasty > 0 ? '<span class="streak">مستعجل ' + hasty + '</span>' : '') +
        (elder > 0 ? '<span class="wants">كبير ' + elder + '</span>' : '') +
        (game.streak >= 2 ? '<span class="streak">سلسلة ×' + game.streak + '</span>' : '') +
        '<span class="lanetag">' + (game.targetLane === 1 ? 'الحارة التانية' : 'الحارة الأولى') + '</span>' +
        '</div>' +
        (coach ? '<div class="coach">' + coach + '</div>' : '<div class="hrow2 goal' + (goalInfo(game).done ? ' done' : '') + '"><span>المهمة: <b>' + goalInfo(game).text + '</b></span><span class="lanetag">' + goalInfo(game).progress + '</span></div>');
}

let laneKey = -1;
function renderLane() {
    const el = document.getElementById('laneChip');
    if (!el) return;
    if (laneKey === game.targetLane) return;
    laneKey = game.targetLane;
    el.textContent = game.targetLane === 1 ? 'الحارة التانية' : 'الحارة الأولى';
    el.className = 'lanechip' + (game.targetLane === 1 ? ' far' : '');
}

let stripKey = '';
function renderStrip() {
    if (phase !== 'road' && phase !== 'stand') {
        if (stripKey !== 'off') {
            stripKey = 'off';
            strip.className = 'strip hide';
            strip.innerHTML = '';
        }
        return;
    }
    const key = game.line + ':' + game.nextIdx + ':' + Math.round(game.damage) + ':' + game.reputation;
    if (key === stripKey) return;
    stripKey = key;
    const line = lineOf(game);
    strip.className = 'strip';
    const shown: string[] = [];
    for (let k = 0; k < 3; k++) {
        const i = (game.nextIdx + k) % line.stops.length;
        shown.push('<span class="stop' + (k === 0 ? ' now' : '') + '">' + line.stops[i].short + '</span>');
    }
    const rest = line.stops.length - 3;
    const dmg = Math.round(game.damage);
    strip.innerHTML = shown.join('') + (rest > 0 ? '<span class="stop more">و ' + rest + ' كمان</span>' : '') +
        '<span class="stop dmgchip' + (dmg >= 65 ? ' crit' : '') + '">' + (dmg >= 85 ? 'هتسيبك · ' : '') + 'سمكرة ' + egp(repairCost(game)) + ' جنيه' + '</span>' +
        '<span class="stop repchip">سمعة ' + (game.reputation >= 0 ? '+' : '') + game.reputation + '</span>';
    const now = strip.querySelector('.now') as HTMLElement | null;
    if (now) strip.scrollLeft = now.offsetLeft - strip.clientWidth / 2 + now.clientWidth / 2;
}

const LINE_COLOR = ['#2f9c8a', '#e0a12c', '#7aa7d8', '#d8785f'];
const AR_NUM = ['1', '2', '3', '4'];

let settled = false;
let repairDeferred = false;
function settle() {
    if (settled) return;
    settled = true;
    const r = result(game);
    save.wallet = Math.max(0, save.wallet + r.total);
    bumpPeak();
    save.pending = 0;
    const isBest = r.total > save.best;
    if (isBest) save.best = r.total;
    save.shifts = (save.shifts || 0) + 1;
    save.condition = 100;
    writeSave(save);
    sayPool('bye', 'manadi', 0.5);
    sfx.endcard();
    if (isBest) setTimeout(() => sfx.newbest(), 700);
}

/* أجّل الصيانة: الفلوس ترجع في جيبك، لكن العربية تفضل مخبوطة */
function deferRepair() {
    if (repairDeferred) return;
    const r = result(game);
    if (r.repairs <= 0) return;
    repairDeferred = true;
    save.wallet = Math.max(0, save.wallet + r.repairs);
    bumpPeak();
    save.condition = Math.max(5, 100 - Math.round(game.damage));
    writeSave(save);
    renderVeil();
}


/* ---------- كارت النتيجة للمشاركة ---------- */

const CARD_URL = 'https://mostafaelmalkey.github.io/mahalla-microbus/';
const VERSION = 'mb-v22';
(window as unknown as { __qr?: string[] }).__qr = QR_ROWS;
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function arPlural(n: number, one: string, two: string, few: string, many: string): string {
    if (n <= 0) return 'مفيش';
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return n + ' ' + few;
    return n + ' ' + many;
}
const pCrash = (n: number) => arPlural(n, 'خبطة واحدة', 'خبطتين', 'خبطات', 'خبطة');
const pRider = (n: number) => arPlural(n, 'راكب واحد', 'راكبين', 'ركاب', 'راكب');
const pStop = (n: number) => arPlural(n, 'وقفة واحدة', 'وقفتين', 'وقفات', 'وقفة');
const pMissed = (n: number) => (n <= 0 ? 'مفيش' : n === 1 ? 'راكب واحد فات وقفه' : arPlural(n, '', 'راكبين فاتوا وقفهم', 'ركاب فاتوا وقفهم', 'راكب فاتوا وقفهم'));

function cardDate(): string {
    const d = new Date();
    return d.getDate() + ' ' + MONTHS_AR[d.getMonth()] + ' ' + d.getFullYear();
}

function shareText(): string {
    const r = result(game);
    return rating(game).title + ' — ' + egp(r.total) + ' جنيه في شيفت واحد على خط ' + lineOf(game).short + '. العب: ' + CARD_URL;
}

const busImg = (() => {
    const im = new Image();
    if (ART.bus) im.src = ART.bus;
    return im;
})();

function busReady(): Promise<HTMLImageElement | null> {
    if (!ART.bus) return Promise.resolve(null);
    if (busImg.complete && busImg.naturalWidth > 0) return Promise.resolve(busImg);
    return new Promise((res) => {
        let done = false;
        const fin = () => {
            if (done) return;
            done = true;
            res(busImg.complete && busImg.naturalWidth > 0 ? busImg : null);
        };
        busImg.addEventListener('load', fin);
        busImg.addEventListener('error', fin);
        setTimeout(fin, 900);
    });
}

function roundPath(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, rad: number) {
    const rr = Math.min(rad, h / 2, w / 2);
    x.beginPath();
    x.moveTo(l + rr, t);
    x.lineTo(l + w - rr, t);
    x.quadraticCurveTo(l + w, t, l + w, t + rr);
    x.lineTo(l + w, t + h - rr);
    x.quadraticCurveTo(l + w, t + h, l + w - rr, t + h);
    x.lineTo(l + rr, t + h);
    x.quadraticCurveTo(l, t + h, l, t + h - rr);
    x.lineTo(l, t + rr);
    x.quadraticCurveTo(l, t, l + rr, t);
    x.closePath();
}

/* بيرسم محتوى الكارت على أي عرض، وبيرجّع الطول اللي اترسم */
function paintCard(x: CanvasRenderingContext2D, W: number, bus: HTMLImageElement | null): number {
    const r = result(game);
    const rate = rating(game);
    const gi = goalInfo(game);
    const S = W / 720;
    const px = (n: number) => Math.round(n * S);
    const font = (w: number, size: number) => w + ' ' + px(size) + 'px Cairo, Tahoma, sans-serif';
    x.direction = 'rtl';
    x.textBaseline = 'alphabetic';

    x.fillStyle = '#ffd479';
    x.fillRect(0, 0, W, px(10));

    if (bus && bus.naturalWidth > 0) {
        const bh = px(88);
        const bw = Math.min(px(240), bh * (bus.naturalWidth / Math.max(1, bus.naturalHeight)));
        x.drawImage(bus, (W - bw) / 2, px(24), bw, bh);
    }
    x.textAlign = 'center';
    x.fillStyle = '#ffd479';
    x.font = font(900, 36);
    x.fillText('لعبة ميكروباص المحلة', W / 2, px(146));
    x.fillStyle = '#9fb0b6';
    let accSize = 25;
    const acc = 'شيفت ' + Math.max(1, save.shifts || 1) + ' · ' + cardDate() + ' · الأسطى مصطفى';
    x.font = font(700, accSize);
    while (x.measureText(acc).width > W - px(60) && accSize > 16) {
        accSize -= 1;
        x.font = font(700, accSize);
    }
    x.fillText(acc, W / 2, px(180));

    let y = px(250);
    const badge = 'دي لعبة على الموبايل، مش شغل حقيقي';
    x.font = font(800, 26);
    const badgeW = x.measureText(badge).width + px(40);
    x.fillStyle = 'rgba(255,212,121,0.13)';
    roundPath(x, (W - badgeW) / 2, y - px(30), badgeW, px(46), px(23));
    x.fill();
    x.fillStyle = '#ffd479';
    x.textAlign = 'center';
    x.fillText(badge, W / 2, y);

    y += px(76);
    x.fillStyle = '#f8f1e4';
    x.font = font(900, 48);
    x.fillText(rate.title, W / 2, y);

    y += px(132);
    x.fillStyle = '#ffd479';
    x.font = font(900, 132);
    x.fillText(String(r.total), W / 2, y);

    y += px(44);
    x.fillStyle = '#9fb0b6';
    x.font = font(700, 32);
    x.fillText('نتيجة الشيفت', W / 2, y);

    y += px(38);
    x.fillStyle = '#8ba0a8';
    x.font = font(700, 23);
    x.fillText('أجرة ' + egp(r.fares) + ' + بدل ' + egp(r.lap) + ' + بقشيش ' + egp(r.tips) + ' + مهمة ' + egp(r.goalBonus) + ' + سمعة ' + egp(r.repMoney) + ' − غرامات ' + egp(r.fines) + ' − سمكرة ' + egp(r.repairs), W / 2, y);

    y += px(60);
    x.fillStyle = '#f8f1e4';
    x.font = font(900, 42);
    x.fillText(pRider(r.served) + ' وصّلتهم', W / 2, y);

    y += px(34);
    x.strokeStyle = 'rgba(255,255,255,0.16)';
    x.lineWidth = Math.max(1, px(2));
    x.beginPath();
    x.moveTo(px(70), y);
    x.lineTo(W - px(70), y);
    x.stroke();

    const rows: [string, string][] = [
        ['خبطات', pCrash(r.crashes)],
        ['وقفات فاتت', pStop(r.missed)],
        ['بقشيش', egp(r.tips) + ' جنيه'],
        ['أطول سلسلة', '×' + r.streak],
    ];
    y += px(54);
    x.font = font(700, 30);
    for (const row of rows) {
        x.textAlign = 'right';
        x.fillStyle = '#9fb0b6';
        x.fillText(row[0], W - px(86), y);
        x.textAlign = 'left';
        x.fillStyle = row[0] === 'خبطات' && r.crashes > 0 ? '#e0533f' : '#f8f1e4';
        x.fillText(row[1], px(86), y);
        y += px(52);
    }

    const wrap = (text: string, max: number, lines = 2): string[] => {
        const words = text.split(' ');
        const out: string[] = [];
        let cur = '';
        for (const w of words) {
            const t = cur ? cur + ' ' + w : w;
            if (x.measureText(t).width > max && cur) {
                out.push(cur);
                cur = w;
            } else cur = t;
        }
        if (cur) out.push(cur);
        return out.slice(0, lines);
    };

    y += px(14);
    const best = bestMoment(r);
    if (best) {
        x.textAlign = 'center';
        x.fillStyle = '#67c3b1';
        x.font = font(800, 29);
        for (const line of wrap(best, W - px(150))) {
            x.fillText(line, W / 2, y);
            y += px(40);
        }
        y += px(6);
    }

    x.textAlign = 'center';
    x.fillStyle = gi.done ? '#67c3b1' : '#e0a12c';
    x.font = font(900, 32);
    for (const line of wrap('المهمة: ' + gi.text + ' · ' + (gi.done ? 'تمت +' + gi.bonus : 'ما تمتش'), W - px(140))) {
        x.fillText(line, W / 2, y);
        y += px(42);
    }

    x.fillStyle = '#9fb0b6';
    x.font = font(700, 27);
    x.fillText(lineOf(game).name, W / 2, y);
    y += px(30);

    const loss = biggestLoss(r);
    x.font = font(800, 30);
    const lossLines = wrap(loss.loss, W - px(150));
    x.font = font(800, 27);
    const nextLines = wrap('المرة الجاية: ' + loss.next, W - px(150));
    const boxH = px(30) + lossLines.length * px(38) + nextLines.length * px(34);
    x.fillStyle = 'rgba(224,83,63,0.12)';
    roundPath(x, px(48), y, W - px(96), boxH, px(16));
    x.fill();
    x.fillStyle = '#e0533f';
    x.font = font(800, 30);
    lossLines.forEach((line, i) => x.fillText(line, W / 2, y + px(40) + i * px(38)));
    x.fillStyle = '#ffd479';
    x.font = font(800, 27);
    nextLines.forEach((line, i) => x.fillText(line, W / 2, y + px(40) + lossLines.length * px(38) + i * px(34)));
    y += boxH + px(38);

    if (save.best > 0) {
        x.fillStyle = '#f8f1e4';
        x.font = font(800, 30);
        x.fillText('أعلى نتيجة عندي: ' + egp(save.best) + ' جنيه · تكسبني؟', W / 2, y);
        y += px(40);
    }

    /* كود QR في الركن، واللينك جنبه */
    const qn = QR_ROWS.length;
    const qs = px(146);
    const pad = Math.ceil((qs / qn) * 4.2);
    const qx = px(44);
    const qy = y + px(6);
    x.fillStyle = '#ffffff';
    roundPath(x, qx - pad, qy - pad, qs + pad * 2, qs + pad * 2, px(10));
    x.fill();
    const cell = qs / qn;
    x.fillStyle = '#0b171d';
    for (let qrow = 0; qrow < qn; qrow++) {
        const rowStr = QR_ROWS[qrow];
        for (let cc = 0; cc < qn; cc++) {
            if (rowStr.charCodeAt(cc) === 49) x.fillRect(qx + cc * cell, qy + qrow * cell, Math.ceil(cell), Math.ceil(cell));
        }
    }
    const textRight = W - px(44);
    const textMax = W - px(44) - qs - px(44) - pad * 2;
    x.textAlign = 'right';
    x.fillStyle = '#9fb0b6';
    x.font = font(700, 24);
    x.fillText('امسح الكود أو اكتب اللينك', textRight, y + px(56));
    y += px(36);
    x.fillStyle = '#ffd479';
    let linkSize = 28;
    const linkText = 'mostafaelmalkey.github.io/mahalla-microbus';
    x.font = font(800, linkSize);
    while (x.measureText(linkText).width > textMax && linkSize > 15) {
        linkSize -= 1;
        x.font = font(800, linkSize);
    }
    x.fillText(linkText, textRight, y + px(92));
    y += px(30);
    x.fillStyle = '#5f747d';
    x.font = font(700, 20);
    x.fillText(VERSION, textRight, y + px(126));
    y = Math.max(y + px(140), qy + qs + pad + px(18));
    return y;
}

function cardCanvas(square: boolean): HTMLCanvasElement {
    const designW = square ? 1080 : 720;
    const tmp = document.createElement('canvas');
    tmp.width = designW;
    tmp.height = 2400;
    const tx = tmp.getContext('2d');
    if (!tx) return tmp;
    const bus = busImg.complete && busImg.naturalWidth > 0 ? busImg : null;
    const usedH = paintCard(tx, designW, bus);
    const out = document.createElement('canvas');
    out.width = square ? 1080 : 720;
    out.height = square ? 1080 : 1120;
    const x = out.getContext('2d');
    if (!x) return out;
    const grd = x.createLinearGradient(0, 0, 0, out.height);
    grd.addColorStop(0, '#24414e');
    grd.addColorStop(0.55, '#12222a');
    grd.addColorStop(1, '#0b171d');
    x.fillStyle = grd;
    x.fillRect(0, 0, out.width, out.height);
    const scale = Math.min(1, (out.height - 12) / usedH);
    const drawW = designW * scale;
    const drawH = usedH * scale;
    x.drawImage(tmp, 0, 0, designW, usedH, (out.width - drawW) / 2, Math.max(0, (out.height - drawH) / 2), drawW, drawH);
    return out;
}

async function shareCardData(square = false): Promise<string> {
    await busReady();
    return cardCanvas(square).toDataURL('image/png');
}

function bestMoment(r: ReturnType<typeof result>): string {
    if (r.streak >= 3) return 'أحسن حاجة: ' + pStop(r.streak) + ' ورا بعض من غير خبطة';
    if (r.happyStops >= 3) return 'أحسن حاجة: ' + pStop(r.happyStops) + ' هادية والركاب مبسوطين';
    if (r.reputation >= 3) return 'أحسن حاجة: سمعة +' + r.reputation + ' على الطريق';
    if (r.served >= 8) return 'أحسن حاجة: وصّلت ' + pRider(r.served);
    return '';
}

function biggestLoss(r: ReturnType<typeof result>): { loss: string; next: string } {
    if (r.crashes >= 3) {
        return { loss: 'أكبر خسارة: ' + pCrash(r.crashes) + ' وسمكرة ' + egp(r.repairs) + ' جنيه', next: 'خلي مسافة ورا التوك توك واستخدم الكلاكس قبل ما تعدي' };
    }
    if (r.missed >= 3) {
        return { loss: 'أكبر خسارة: ' + pMissed(r.missed), next: 'اهدي قبل الوقف واقف في نص الشارع' };
    }
    if (r.repairs >= 20 && r.repairs >= r.missed * 5) {
        return { loss: 'أكبر خسارة: سمكرة ' + egp(r.repairs) + ' جنيه', next: 'جرّب من غير خبطة، العربية بتاكل فلوس' };
    }
    if (r.missed > 0) {
        return { loss: 'أكبر خسارة: ' + pMissed(r.missed), next: 'خد بالك من الوقف الجاي ووقّف قبله بشوية' };
    }
    if (r.tips < 6) {
        return { loss: 'أكبر خسارة: بقشيش قليل (' + egp(r.tips) + ' جنيه)', next: 'اهدي قبل الوقف عشان يدوك بقشيش' };
    }
    return { loss: 'مفيش خسارة كبيرة', next: 'جرّب خط أبعد أو مهمة أصعب' };
}

function renderVeil() {
    if (phase === 'menu') {
        veil.className = 'veil show';
        const routes = LINES.map((l, i) => {
            const held = heldMoney();
            const locked = held < l.unlock;
            return (
                '<button class="route' + (locked ? ' locked' : '') + '" type="button" data-line="' + i + '"' + (locked ? ' disabled' : '') + '>' +
                '<span class="badge" style="--c:' + (LINE_COLOR[i] || '#2f9c8a') + '">' + (AR_NUM[i] || i + 1) + '</span>' +
                '<span class="rb"><b>' + l.name + '</b><i>' + (locked ? 'محتاج ' + egp(l.unlock - held) + ' جنيه كمان' : l.note) + '</i>' +
                '<em class="econ">' + (locked ? 'لما توصل ' + egp(l.unlock) + ' جنيه، الخط بيفضل مفتوح على طول' : l.econ) + '</em></span>' +
                '<span class="chev">' + (locked ? '🔒' : '←') + '</span></button>'
            );
        }).join('');
        veil.innerHTML =
            '<div class="sheet">' +
            '<div class="hero">' +
            (ART.bus ? '<img class="art" src="' + ART.bus + '" alt="">' : '') +
            '<div><p class="kick">المحلة الكبرى · لعبة</p><h1 class="t">ميكروباص المحلة</h1>' +
            '<p class="tag">لمّ الركاب من الموقف، وقّف في وقفهم، وخد الأجرة والبقشيش. الشيفت 5 دقايق.</p></div>' +
            '</div>' +
            '<div class="stats">' +
            '<div class="st"><i>أفضل شيفت</i><b class="gold">' + egp(save.best) + ' جنيه</b></div>' +
            '<div class="st"><i>الفلوس اللي في جيبك</i><b>' + egp(save.wallet) + ' جنيه</b></div>' +
            '<div class="st"><i>حالة العربية</i><b class="' + (save.condition < 60 ? 'red' : '') + '">' + Math.round(save.condition) + '%</b></div>' +
            '</div>' +
            (interruptedShift > 0 ? '<p class="fine">الشيفت اللي فات اتقطع قبل ما يخلص، والـ' + egp(interruptedShift) + ' جنيه اللي كانوا فيه ضاعوا. الفلوس بتتحسب لما الشيفت يخلص بس.</p>' : '') +
            '<p class="label">اختار خطك</p>' +
            '<div class="routes">' + routes + '</div>' +
            '<div class="controls">' +
            '<span><b>بنزين</b> دوس وامشي</span><span><b>فرامل</b> تقف</span><span><b>غيّر حارة</b> تعدّي</span><span><b>كلاكس</b> نبّه واكسب سمعة</span>' +
            '</div>' +
            '<details class="more"' + (save.shifts ? '' : ' open') + '>' +
            '<summary>إزاي تلعب</summary>' +
            '<div class="steps">' +
            '<div><b>1</b><span>لمّ الركاب من الموقف، وبعدين دوس اتحرك.</span></div>' +
            '<div><b>2</b><span>وقّف عند الوقف اللي راكبه نازل فيه، ونزّله وخد الأجرة.</span></div>' +
            '<div><b>3</b><span>خلي بالك من التكاتك والحفر، والوقفة الهادية بتاخد بقشيش.</span></div>' +
            '<div><b>4</b><span>الحارة الأولى فيها فرش وتكاتك واقفة، والتانية أسرع بس فيها عربيات جاية في وشك.</span></div>' +
            '<div><b>5</b><span>المنافس واقف معاك في الموقف — لو سبقك بياخد الراكب.</span></div>' +
            '<div><b>6</b><span>اللجنة بتغرّمك 15 جنيه لو عدّيت عليها بسرعة، والزفة واخدة نص الشارع.</span></div>' +
            '<div><b>7</b><span>الراكب الزعلان (من خبطة أو كلاكس في وشه) مش بيديك بقشيش، والوقفة الهادية بتجيب بقشيش وسلسلة.</span></div>' +
            '<div><b>8</b><span>آخر دقيقة في الشيفت الأجرة بتبقى ونص.</span></div>' +
            '</div>' +
            '</details>' +
            '<details class="more">' +
            '<summary>عن الخط والأرقام</summary>' +
            '<p class="fine">خط البحر مأخوذ من جوجل ماب: ميدان الشون ← شارع البحر (1.4 كم) ← شارع شكري القوتلي ← شارع الفريق رضا حافظ (اللي كان اسمه الجلاء) ← شارع السيد أبو راضي ← المشحمة، 2.6 كم. خط الميناء البري على القرى (عياش، شبرا ملكان، الهياتم، صفط تراب، بلقينا) وخط طنطا من مصادر محلية، وترتيب وقوفهم تقريبي. الأجرة والأرقام تقديرية، ومفيش فلوس حقيقية.</p>' +
            '</details>' +
            '</div>';
        for (const b of Array.from(veil.querySelectorAll('.route'))) {
            b.addEventListener('click', () => {
                const i = Number((b as HTMLElement).dataset.line);
                settled = false;
                repairDeferred = false;
                interruptedShift = 0;
                startShift(game, i, save.upgrades, 100 - save.condition, calmForShift(save.shifts || 0));
                warnedDamage = false;
                warnedAt.clear();
                initAudio();
                startAmbience();
                startBed();
            });
        }
    } else if (phase === 'over') {
        settle();
        const r = result(game);
        const rate = rating(game);
        veil.className = 'veil show';
        const shop = (Object.keys(UPGRADE_MAX) as (keyof Upgrades)[]).map((k) => {
            const level = save.upgrades[k];
            const max = UPGRADE_MAX[k];
            const cost = UPGRADE_COST[k] * (level + 1);
            const can = level < max && save.wallet >= cost;
            const dots = Array.from({ length: max }, (_, i) => '<span class="dot' + (i < level ? ' on' : '') + '"></span>').join('');
            return '<button class="up' + (can ? '' : ' off') + '" type="button" data-up="' + k + '"' + (can ? '' : ' disabled') + '>' +
                '<b>' + UPGRADE_LABEL[k] + '</b><span class="lvl">' + dots + '</span>' +
                '<span class="eff">' + (level >= max ? 'وصل لآخره' : upgradeEffect(k, level)) + '</span>' +
                '<em>' + (level >= max ? 'مكتمل' : egp(cost) + ' جنيه') + '</em></button>';
        }).join('');
        veil.innerHTML =
            '<div class="sheet">' +
            '<p class="kick">الشيفت #' + Math.max(1, save.shifts) + ' · ' + lineOf(game).name + '</p>' +
            '<h1 class="t">' + rate.title + '</h1>' +
            '<div class="purse"><b>' + r.total + '</b><i>نتيجة الشيفت</i></div>' +
            '<p class="fine">الشيفت: +' + egp(r.fares + r.lap + r.tips + r.goalBonus + r.repMoney) + ' · غرامات: -' + egp(r.fines) + ' · صيانة: -' + egp(r.repairs) + ' · في جيبك: ' + egp(save.wallet) + ' جنيه</p>' +
            '<div class="bd">' +
            '<div><i>أجرة</i><b class="pos">' + egp(r.fares) + '</b></div>' +
            (r.lap > 0 ? '<div><i>بدل آخر لفة</i><b class="pos">+' + egp(r.lap) + '</b></div>' : '') +
            '<div><i>بقشيش</i><b class="pos">' + r.tips + '</b></div>' +
            '<div><i>غرامات وتعويضات</i><b class="' + (r.fines > 0 ? 'neg' : '') + '">' + (r.fines > 0 ? '-' : '') + r.fines + '</b></div>' +
            '<div><i>سمكرة وحفر</i><b class="' + (r.repairs > 0 ? 'neg' : '') + '">' + (r.repairs > 0 ? '-' : '') + r.repairs + '</b></div>' +
            '<div><i>ركاب نزّلوا</i><b>' + r.served + '</b></div>' +
            '<div><i>وقفات فاتت</i><b class="' + (r.missed > 0 ? 'neg' : '') + '">' + pMissed(r.missed) + '</b></div>' +
            '<div><i>سمعة</i><b class="pos">+' + r.reputation + '</b></div>' +
            '<div><i>فلوس السمعة</i><b class="pos">+' + r.repMoney + '</b></div>' +
            '<p class="fine">كل نقطة سمعة = 2 جنيه في آخر الشيفت.</p>' +
            '<div><i>وقوف هادية</i><b>' + r.happyStops + '</b></div>' +
            '<div><i>أطول سلسلة</i><b class="pos">×' + r.streak + '</b></div>' +
            '<div><i>أحسن وقف</i><b class="pos">' + (r.bestStop || 'مفيش') + '</b></div>' +
            '<div><i>المهمة</i><b class="' + (r.goalBonus > 0 ? 'pos' : 'neg') + '">' + (r.goalBonus > 0 ? '✓ ' : '✗ ') + r.goal + '</b></div>' +
            '<div><i>خبطات</i><b class="' + (r.crashes > 0 ? 'neg' : '') + '">' + pCrash(r.crashes) + '</b></div>' +
            '</div>' +
            '<div class="fixbox">' +
            '<p class="label">العربية مخبوطة ' + Math.round(game.damage) + '% · السمكرة ' + egp(r.repairs) + ' جنيه</p>' +
            (r.repairs > 0
                ? repairDeferred
                    ? '<p class="fine">أجّلت الصيانة وخدت ' + egp(r.repairs) + ' جنيه في جيبك. الشيفت الجاي هتبدأ والسمكرة ' + Math.round(game.damage) + '% والعربية أضعف.</p>'
                    : '<button id="defer" class="cta ghost" type="button">أجّل الصيانة وخد ' + egp(r.repairs) + ' جنيه</button><p class="fine">لو أجّلت، الـ' + egp(r.repairs) + ' جنيه هتفضل في جيبك، بس العربية هتفضل مخبوطة وهتجري أبطأ في الشيفت الجاي.</p>'
                : '<p class="fine">العربية سليمة، مفيش صيانة.</p>') +
            '</div>' +
            '<p class="label">طوّر العربية · في جيبك ' + egp(save.wallet) + ' جنيه</p>' +
            '<div class="shop">' + shop + '</div>' +
            '<p class="fine">كل جنيه في الترقية مش في الصيانة. الزرار الرمادي معناه إن معاكش فلوس كفاية.</p>' +
            '<p class="fine">' + biggestLoss(r).loss + ' · المرة الجاية: ' + biggestLoss(r).next + '</p>' +
            '<div class="stickybar"><button id="share" class="cta ghost" type="button">شارك النتيجة</button><button id="again" class="cta" type="button">شيفت تاني</button></div>' +
            '<div id="cardbox" class="cardbox"></div>' +
            '<p class="fine">أعلى نتيجة: ' + egp(save.best) + ' جنيه. التقدم محفوظ على الجهاز. · ' + VERSION + '</p>' +
            '</div>';
        for (const b of Array.from(veil.querySelectorAll('.up'))) {
            b.addEventListener('click', () => {
                const k = (b as HTMLElement).dataset.up as keyof Upgrades;
                const level = save.upgrades[k];
                const cost = UPGRADE_COST[k] * (level + 1);
                if (level >= UPGRADE_MAX[k] || save.wallet < cost) return;
                const before = heldMoney();
                const openedBefore = LINES.filter((l) => l.unlock > 0 && before >= l.unlock).length;
                save.wallet -= cost;
                save.upgrades[k] = level + 1;
                bumpPeak();
                const openedAfter = LINES.filter((l) => l.unlock > 0 && heldMoney() >= l.unlock).length;
                if (openedAfter > openedBefore) sfx.unlock();
                else sfx.buy();
                writeSave(save);
                game.upgrades = save.upgrades;
                renderVeil();
            });
        }
        const deferBtn = document.getElementById('defer') as HTMLButtonElement | null;
        if (deferBtn) deferBtn.addEventListener('click', deferRepair);
        (document.getElementById('again') as HTMLButtonElement).addEventListener('click', () => {
            settled = false;
            repairDeferred = false;
            game.phase = 'menu';
        });
        (document.getElementById('share') as HTMLButtonElement).addEventListener('click', () => {
            void doShare();
        });
    } else {
        veil.className = 'veil';
        veil.innerHTML = '';
    }
}

async function doShare() {
    const box = document.getElementById('cardbox') as HTMLDivElement | null;
    if (!box) return;
    const data = await shareCardData(false);
    if (!data) return;
    const txt = shareText();
    box.innerHTML =
        '<img class="cardimg" src="' + data + '" alt="كارت النتيجة">' +
        '<div class="sharerow">' +
        '<button id="copyshare" class="cta ghost" type="button">انسخ الكلام</button>' +
        '<a class="cta ghost" id="washare" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(txt) + '">ابعتها واتساب</a>' +
        '<a class="cta ghost" id="dlshare" download="mahalla-microbus.png" href="' + data + '">نزّل الصورة</a>' +
        '<button id="sqshare" class="cta ghost" type="button">نسخة مربعة 1080</button>' +
        '</div>' +
        '<p class="fine">' + txt + '</p>';
    box.classList.add('show');

    const openNow = LINES.filter((l) => l.unlock > 0 && heldMoney() >= l.unlock).length;
    if (openNow > unlockedSeen) {
        unlockedSeen = openNow;
        sfx.unlock();
    }
    const copyBtn = document.getElementById('copyshare') as HTMLButtonElement | null;
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            sfx.click();
            const done = () => {
                copyBtn.textContent = 'اتنسخ ✓';
            };
            const fallback = () => {
                const ta = document.createElement('textarea');
                ta.value = txt;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                try {
                    document.execCommand('copy');
                    done();
                } catch {
                    /* مفيش نسخ */
                }
                ta.remove();
            };
            const nav = navigator as unknown as { clipboard?: { writeText?: (t: string) => Promise<void> } };
            if (nav.clipboard && nav.clipboard.writeText) {
                nav.clipboard.writeText(txt).then(done).catch(fallback);
            } else fallback();
        });
    }
    const sqBtn = document.getElementById('sqshare') as HTMLButtonElement | null;
    if (sqBtn) sqBtn.addEventListener('click', () => sfx.click());
    const dlBtn = document.getElementById('dlshare') as HTMLAnchorElement | null;
    if (dlBtn) dlBtn.addEventListener('click', () => sfx.click());
    if (sqBtn) {
        sqBtn.addEventListener('click', () => {
            void (async () => {
                const sq = await shareCardData(true);
                if (!sq) return;
                sqBtn.textContent = 'النسخة المربعة ✓';
                box.insertAdjacentHTML('beforeend', '<p class="fine">نسخة 1080×1080 للفيد:</p><img class="cardimg" src="' + sq + '" alt="نسخة مربعة">');
            })();
        });
    }
    try {
        const bin = atob(data.split(',')[1]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], 'mahalla-microbus.png', { type: 'image/png' });
        const nav = navigator as unknown as { canShare?: (d: unknown) => boolean; share?: (d: unknown) => Promise<void> };
        if (nav.share && nav.canShare && nav.canShare({ files: [file] })) {
            void nav.share({ files: [file], text: txt });
        }
    } catch {
        /* المتصفح مش بيدعم المشاركة */
    }
}

function clearHeld() {
    input.gas = false;
    input.brake = false;
    for (const id of ['gas', 'brake']) {
        const el = document.getElementById(id);
        if (el) el.classList.remove('is-down');
    }
}

let paused = false;
let unlockedSeen = LINES.filter((l) => l.unlock > 0 && heldMoney() >= l.unlock).length;
let lastBrakeSfx = 0;
let lastThud = 0;
const pauseBtn = document.getElementById('pauseBtn') as HTMLButtonElement | null;
const pauseBox = document.getElementById('pausebox') as HTMLDivElement | null;
const pauseGo = document.getElementById('pausego') as HTMLButtonElement | null;
const pauseExit = document.getElementById('pauseexit') as HTMLButtonElement | null;
function duckAll(on: boolean) {
    if (!kit) return;
    try {
        kit.master.gain.setTargetAtTime(on || muted ? 0 : baseGain(), kit.ctx.currentTime, 0.05);
    } catch {
        /* مفيش صوت */
    }
}

function openPause() {
    if (!pauseBox) return;
    paused = true;
    duckAll(true);
    sfx.pauseOpen();
    pauseBox.classList.add('show');
}
function closePause() {
    if (!pauseBox) return;
    paused = false;
    duckAll(false);
    sfx.pauseClose();
    pauseBox.classList.remove('show');
}
const vibeBtn = document.getElementById('vibeBtn') as HTMLButtonElement | null;
const volBtn = document.getElementById('volBtn') as HTMLButtonElement | null;
function renderTogs() {
    if (vibeBtn) {
        vibeBtn.textContent = 'الاهتزاز: ' + (save.vibe === false ? 'مقفول' : 'شغّال');
        vibeBtn.setAttribute('aria-pressed', save.vibe === false ? 'false' : 'true');
    }
    if (volBtn) {
        const label = save.vol === 0.3 ? 'واطي' : save.vol === 0.6 ? 'متوسط' : 'عالي';
        volBtn.textContent = 'الصوت: ' + label;
        volBtn.setAttribute('aria-pressed', save.vol === 1 ? 'true' : 'false');
    }
}
if (vibeBtn) {
    vibeBtn.addEventListener('click', () => {
        save.vibe = save.vibe === false;
        writeSave(save);
        renderTogs();
        if (save.vibe !== false) buzz(40);
        sfx.click();
    });
}
if (volBtn) {
    volBtn.addEventListener('click', () => {
        save.vol = save.vol === 1 ? 0.6 : save.vol === 0.6 ? 0.3 : 1;
        writeSave(save);
        renderTogs();
        if (!muted) duckAll(false);
        sfx.click();
    });
}
renderTogs();
if (pauseBtn) pauseBtn.addEventListener('click', openPause);
if (pauseGo) pauseGo.addEventListener('click', closePause);
if (pauseExit) {
    pauseExit.addEventListener('click', () => {
        closePause();
        game.started = true;
        game.left = 0.001;
    });
}

document.addEventListener('visibilitychange', () => {
    clearHeld();
    if (kit) {
        if (document.hidden) void kit.ctx.suspend();
        else if (!kit.muted) void kit.ctx.resume();
    }
    if (document.hidden && (game.phase === 'road' || game.phase === 'stand')) openPause();
});
window.addEventListener('blur', () => {
    clearHeld();
    if (game.phase === 'road' || game.phase === 'stand') openPause();
});
window.addEventListener('pagehide', clearHeld);

let last = performance.now();
let lastFrameAt = performance.now();
let farHornAt = 4;
let warnedDamage = false;
let frameErrors = 0;
let frameGate = 0;
let booted = false;
function frame(now: number) {
    if ((game.phase === 'menu' || game.phase === 'over') && now - frameGate < 32) {
        requestAnimationFrame(frame);
        return;
    }
    frameGate = now;
    // لو الجهاز مش ماسك الإطار بنخفّض دقة الرسم درجة درجة بدل ما اللعب يتقطّع
    const span = now - lastFrameAt;
    lastFrameAt = now;
    if (game.phase === 'road' || game.phase === 'stand') {
        if (span > 21.5) slowFrames++;
        else if (slowFrames > 0) slowFrames--;
        // الهبوط درجة واحدة بس ومفيش رجوع تاني في نفس الجلسة، عشان مفيش تذبذب
        if (slowFrames > 120 && dprCap > 1) {
            dprCap = Math.max(1, dprCap - 1);
            (window as any).__dpr = dprCap;
            console.info('dpr cap ->', dprCap);
            slowFrames = 0;
            const cv = document.getElementById('c') as HTMLCanvasElement | null;
            if (cv) cv.width = 0;
        }
    }
    if (!booted) {
        booted = true;
        const b = document.getElementById('boot');
        if (b) b.classList.add('gone');
    }
    try {
        tick(now);
    } catch (e) {
        frameErrors++;
        const msg = e instanceof Error ? e.message : String(e);
        console.error('frame error', e);
        (window as any).__fe = msg + ' | ' + (e instanceof Error ? (e.stack || '').split('\n').slice(0, 3).join(' ~ ') : '');
        if (frameErrors <= 2) {
            game.toast = { text: 'حصل خطأ في اللعبة، اعمل تحديث للصفحة وكمّل', until: game.time + 6 };
        }
    }
    requestAnimationFrame(frame);
}

function tick(now: number) {
    const realDt = Math.min(1.5, Math.max(0, (now - last) / 1000));
    const dt = Math.min(0.05, realDt);
    last = now;
    if (paused) return;
    if (game.started && realDt > dt && (game.phase === 'road' || game.phase === 'stand')) {
        game.left = Math.max(0, game.left - (realDt - dt));
    }
    const t = now / 1000;
    const crashesBefore = game.crashes;
    const damageBefore = game.damage;
    const servedBefore = game.stops;
    const tipsBefore = result(game).tips;
    const doorBefore = game.doorHold;
    const streakBefore = game.streak;
    step(game, dt, input);
    if (game.streak > streakBefore && game.streak >= 2) {
        sfx.streak();
        buzz(20);
    }
    if (!warnedDamage && game.damage >= 30 && game.phase === 'road' && game.started) {
        warnedDamage = true;
        game.toast = { text: 'العربية مخبوطة ' + Math.round(game.damage) + '% من الشيفت اللي فات، هتبقى أبطأ', until: game.time + 3 };
    }
    if (game.crashes > crashesBefore && now - lastCrash > 300) {
        lastCrash = now;
        sfx.crash();
        buzz(90);
        if (Math.random() < 0.5) sayPool('complain', 'rider', 1.1);
    }
    if (game.doorHold > doorBefore + 0.4) {
        sfx.door();
        if (Math.random() < 0.6) sfx.murmur();
        sayPool('stopCall', 'manadi', 0.5);
        if (Math.random() < 0.7) sayPool('board', 'rider', 1.8);
    }
    if (game.damage > damageBefore && game.crashes === crashesBefore && now - lastThud > 420) {
        lastThud = now;
        sfx.thud();
        buzz(35);
    }
    /* تحذير قبل ما العربية تبوظ */
    for (const th of [65, 85, 95]) {
        if (game.damage >= th && damageBefore < th && !warnedAt.has(th)) {
            warnedAt.add(th);
            game.toast = {
                text: th >= 95 ? 'العربية هتبوظ! خلاص، مفيش سمكرة تنفع' : th >= 85 ? 'العربية على آخر نفس، السمكرة ' + th + '، أي خبطة توديها' : 'السمكرة وصلت ' + th + '، خفّ الخبطات',
                until: game.time + 2.8,
            };
            sfx.warn();
            buzz(th >= 95 ? [80, 60, 80, 60, 80] : [60, 60, 60]);
        }
    }
    if (game.stops > servedBefore && game.money > 0) {
        sfx.coin();
        if (result(game).tips > tipsBefore) sfx.tip();
        save.pending = Math.max(0, result(game).total);
        writeSave(save);
        if (Math.random() < 0.55) sayPool('getOff', 'rider', 0.7);
    }
    if (game.hardBrake > 2.4 && now - lastBrakeSfx > 500) {
        lastBrakeSfx = now;
        sfx.brake();
        if (Math.random() < 0.45) sayPool('complain', 'rider', 1.4);
    }
    if (game.shout && !spoken.has(game.shout.until)) {
        spoken.add(game.shout.until);
        if (game.phase === 'road' && game.shout.text.indexOf('على اليمين') >= 0) sayPool('getOff', 'rider', 0.8);
    }
    if ((game.phase === 'road' || game.phase === 'stand') && t > farHornAt) {
        farHornAt = t + 26 + Math.random() * 26;
        sfx.farHorn();
    }
    if (game.phase !== phase) {
        phase = game.phase;
        if (phase !== 'road') {
            input.gas = false;
            input.brake = false;
        }
        renderVeil();
        renderPad();
    }
    renderStrip();
    renderLane();
    renderHud();
    engineUpdate(game.speed, game.phase === 'road' || game.phase === 'stand');
    bedUpdate(game.riders.length / capacityOf(game), game.phase === 'road' || game.phase === 'stand');
    draw(ctx, canvas, game, t);
}

window.addEventListener('keydown', (e) => {
    initAudio();
    if (game.phase !== 'road') return;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        input.gas = true;
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        input.brake = true;
    } else if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        changeLane(game);
    } else if (e.code === 'KeyH') {
        sfx.horn(game.upgrades.horn);
        honk(game);
    } else if (e.code === 'KeyM') {
        toggleMute();
    }
});
window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') input.gas = false;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') input.brake = false;
});
window.addEventListener('pointerdown', () => {
    initAudio();
    startAmbience();
}, { once: true });

muteBtn.addEventListener('click', toggleMute);
muteBtn.innerHTML = muted ? MUTE_OFF : MUTE_ON;
muteBtn.title = muted ? 'الصوت مكتوم' : 'الصوت شغّال';
    muteBtn.setAttribute('aria-label', muted ? 'الصوت مكتوم' : 'الصوت شغّال');
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.classList.toggle('off', muted);
renderVeil();
renderPad();
requestAnimationFrame(frame);
