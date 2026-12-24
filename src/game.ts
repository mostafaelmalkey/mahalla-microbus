// منطق لعبة ميكروباص المحلة - النسخة التالتة.
// ركاب بيركبوا واحد واحد، باب بيتفتح، عربيات بتقطع الطريق، شيفت بيعدّي من الصبح للمغرب، وأبجريد.

export type Stop = { name: string; short: string };
export type Line = { name: string; short: string; stops: Stop[]; note: string; unlock: number; fareBase: number; fareHop: number; flat?: number; gap: number; queueMin: number; queueMax: number; density: number; econ: string };

export const LINES: Line[] = [
    {
        name: 'خط البحر',
        short: 'البحر',
        stops: [
            { name: 'ميدان الشون', short: 'الشون' },
            { name: 'شارع البحر', short: 'البحر' },
            { name: 'شارع شكري القوتلي', short: 'القوتلي' },
            { name: 'شارع الفريق رضا حافظ', short: 'رضا حافظ' },
            { name: 'شارع السيد أبو راضي', short: 'أبو راضي' },
            { name: 'المشحمة', short: 'المشحمة' },
        ],
        note: 'الشون ← البحر ← القوتلي ← رضا حافظ ← أبو راضي ← المشحمة',
        unlock: 0,
        fareBase: 6.5, fareHop: 0, flat: 6.5, gap: 700, queueMin: 1, queueMax: 3, density: 1,
        econ: 'أجرة 6.5 ثابتة · وقف قريب · ركاب 1–3',
    },
    {
        name: 'خط الميناء البري',
        short: 'الميناء',
        stops: [
            { name: 'الميناء البري', short: 'الميناء' },
            { name: 'عياش', short: 'عياش' },
            { name: 'شبرا ملكان', short: 'شبرا' },
            { name: 'الهياتم', short: 'الهياتم' },
            { name: 'صفط تراب', short: 'صفط' },
            { name: 'بلقينا', short: 'بلقينا' },
        ],
        note: 'الميناء ← عياش ← شبرا ← الهياتم ← صفط ← بلقينا',
        unlock: 900,
        fareBase: 9, fareHop: 3, gap: 900, queueMin: 2, queueMax: 4, density: 1.25,
        econ: 'أجرة 9–21 · ركاب 2–4 · زحمة أخف',
    },
    {
        name: 'خط طنطا',
        short: 'طنطا',
        stops: [
            { name: 'ميدان الشون', short: 'الشون' },
            { name: 'شارع البحر', short: 'البحر' },
            { name: 'سكة طنطا', short: 'سكة طنطا' },
            { name: 'مدخل طنطا', short: 'المدخل' },
            { name: 'جامعة طنطا', short: 'الجامعة' },
        ],
        note: 'الشون ← البحر ← سكة طنطا ← المدخل ← الجامعة',
        unlock: 2400,
        fareBase: 15, fareHop: 4, gap: 820, queueMin: 2, queueMax: 4, density: 0.82,
        econ: 'أجرة 15–27 · ركاب 2–4 · زحمة أشد',
    },
];

export const DAY = 300;
export const GAP = 700;
export const ZONE = 46;
export const CREEP = 150;
export const MAX_SPEED = 185;

/* حكاية راكب قصيرة - من غير اختراع أماكن */
export const RIDER_STORY = [
    'رايح المشحمة يجيب لحمة',
    'معاه شنطة من السوق',
    'مستعجل، وراه ميعاد',
    'رايح يزور والدته',
    'شايل كتب ابنه',
    'رايح يخلص ورقة',
    'عنده شغل في البحر',
    'من الفجر صاحي',
    'رايح يستلم حاجة',
    'قاعد يحسب مصاريف الشهر',
];
export const BASE_FARE = 5;

export function upgradeEffect(key: keyof Upgrades, level: number): string {
    const next = Math.min(level + 1, UPGRADE_MAX[key]);
    if (key === 'engine') return 'قوة السحب ' + (230 + level * 30) + ' من 300 ← ' + (230 + next * 30) + ' من 300';
    if (key === 'brakes') return 'قوة الفرملة ' + (540 + level * 70) + ' من 750 ← ' + (540 + next * 70) + ' من 750';
    if (key === 'capacity') return (12 + level * 2) + ' راكب ← ' + (12 + next * 2) + ' راكب';
    if (key === 'door') return 'وقت الركوب ' + Math.round((1 - 0.18 * level) * 100) + '% ← ' + Math.round((1 - 0.18 * next) * 100) + '% من الوقت';
    return level === 0 ? 'بيلمّ راكب واحد ← اتنين، ويفتح الطريق أبعد' : 'لمّ اتنين من الموقف وطريق أوسع';
}

export type RiderTrait = 'elder' | 'hasty' | 'calm';
export type Rider = { dest: number; from: number; fare: number; missed: boolean; trait: RiderTrait; grumpy: boolean; hasty: boolean };
export const TRAIT_STORY: Record<RiderTrait, string> = {
    elder: 'أنا على مهلي يا ابني، مش لاحق حاجة',
    hasty: 'لاحق المشحمة قبل ما تقفل',
    calm: '',
};
function rollTrait(): RiderTrait {
    const r = Math.random();
    return r < 0.3 ? 'elder' : r < 0.55 ? 'hasty' : 'calm';
}
export type Obstacle = { pos: number; kind: 'car' | 'toktok' | 'cart' | 'lorry' | 'zaffa' | 'pedestrian' | 'oncoming'; speed: number; w: number; hit: boolean; lane: number; cutting: number; honked?: boolean; };
export type Hazard = { pos: number; kind: 'hole' | 'bump' | 'checkpoint'; hit: boolean; lane: number };
export type Float = { text: string; born: number; tone: 'good' | 'bad' };
export type Phase = 'menu' | 'stand' | 'road' | 'over';
export type Input = { gas: boolean; brake: boolean };
export type Upgrades = { engine: number; brakes: number; capacity: number; horn: number; door: number };

export const UPGRADE_MAX = { engine: 3, brakes: 3, capacity: 2, horn: 1, door: 2 };
export const UPGRADE_COST = { engine: 240, brakes: 220, capacity: 520, horn: 180, door: 280 };
export const UPGRADE_LABEL: Record<keyof Upgrades, string> = {
    engine: 'موتور أقوى',
    brakes: 'فرامل أحسن',
    capacity: 'ميكروباص أوسع',
    horn: 'كلاكس جدع',
    door: 'باب أسرع',
};

export type Game = {
    phase: Phase;
    line: number;
    time: number;
    left: number;
    money: number;
    lapBonus: number;
    fares: number;
    fines: number;
    crashGrace: number;
    honkCd: number;
    honkRep: number;
    tips: number;
    served: number;
    missed: number;
    lost: number;
    complaints: number;
    damage: number;
    crashes: number;
    cuts: number;
    full: boolean;
    riders: Rider[];
    waiting: number[][];
    boarding: { dest: number; fare: number; trait: RiderTrait }[];
    lastBoard: { at: number; trait: RiderTrait } | null;
    leaving: { at: number; born: number }[];
    runners: { born: number; side: number }[];
    door: number;
    doorHold: number;
    d: number;
    speed: number;
    targetLane: number;
    laneT: number;
    nextIdx: number;
    nextPos: number;
    stopDone: number;
    stops: number;
    standWait: number;
    shout: { text: string; until: number } | null;
    toast: { text: string; until: number } | null;
    story: { text: string; until: number } | null;
    floats: Float[];
    obstacles: Obstacle[];
    hazards: Hazard[];
    skids: number[];
    nextSpawn: number;
    nextHazard: number;
    nextOncoming: number;
    calm: number;
    hardBrake: number;
    started: boolean;
    arriveSpeed: number;
    standPool: number;
    wrecked: boolean;
    goal: string;
    bridge: number;
    rivalWait: number;
    reputation: number;
    honkClean: number;
    happyStops: number;
    stopEarn: number[];
    honksCleared: number;
    streak: number;
    maxStreak: number;
    jolt: number;
    hint: boolean;
    progress: number;
    lastLap: boolean;
    lastPush: boolean;
    stage: number;
    upgrades: Upgrades;
};

export function lineOf(g: Game): Line {
    return LINES[g.line];
}

export function capacityOf(g: Game): number {
    return 12 + g.upgrades.capacity * 2;
}

export function accelOf(g: Game): number {
    return 230 + g.upgrades.engine * 30;
}

export function brakeOf(g: Game): number {
    return 540 + g.upgrades.brakes * 70;
}

function pickDest(from: number, n: number): number {
    const ahead = 1 + Math.floor(Math.random() * Math.max(1, Math.min(4, n - 1)));
    return (from + ahead) % n;
}

function freshQueue(line: number, at: number, n: number): number[] {
    const L = LINES[line] || LINES[0];
    const count = L.queueMin + Math.floor(Math.random() * (L.queueMax - L.queueMin + 1));
    const queue: number[] = [];
    for (let i = 0; i < count; i++) queue.push(pickDest(at, n));
    return queue;
}

export function fareFor(line: number, from: number, dest: number, n: number): number {
    const L = LINES[line] || LINES[0];
    // خط السرفيس الداخلي أجرة واحدة ثابتة مهما بعد المشوار
    if (L.flat !== undefined) return L.flat;
    const hops = ((dest - from + n) % n) || 1;
    return L.fareBase + L.fareHop * (hops - 1);
}

export function gapOf(g: Game): number {
    return lineOf(g).gap;
}

export function createGame(line = 0, upgrades: Upgrades = { engine: 0, brakes: 0, capacity: 0, horn: 0, door: 0 }, startDamage = 0, calm = 0): Game {
    const n = LINES[line].stops.length;
    return {
        phase: 'menu',
        line,
        time: 0,
        left: DAY,
        money: 0,
        lapBonus: 0,
        fares: 0,
        fines: 0,
        crashGrace: 0,
        honkCd: 0,
        honkRep: 0,
        tips: 0,
        served: 0,
        missed: 0,
        lost: 0,
        complaints: 0,
        damage: Math.min(96, Math.max(0, Math.round(startDamage))),
        crashes: 0,
        cuts: 0,
        full: false,
        riders: [],
        waiting: LINES[line].stops.map((_, i) => freshQueue(line, i, n)),
        boarding: [],
        lastBoard: null,
        leaving: [],
        runners: [],
        door: 0,
        doorHold: 0,
        d: 0,
        speed: 0,
        targetLane: 0,
        laneT: 0,
        nextIdx: 0,
        nextPos: 0,
        stopDone: -1,
        stops: 0,
        standWait: 0.35,
        shout: null,
        toast: null,
        story: null,
        floats: [],
        obstacles: [],
        hazards: [],
        skids: [],
        nextSpawn: (520 + calm * 900) * LINES[line].density,
        nextHazard: 340,
        nextOncoming: (700 + calm * 700) * LINES[line].density,
        calm,
        hardBrake: 0,
        started: false,
        arriveSpeed: 0,
        standPool: 0,
        wrecked: false,
        goal: 'serve',
        bridge: 0,
        rivalWait: 2.4,
        reputation: 0,
        honkClean: 0,
        happyStops: 0,
        stopEarn: LINES[line].stops.map(() => 0),
        honksCleared: 0,
        streak: 0,
        maxStreak: 0,
        jolt: 0,
        hint: true,
        progress: 0,
        lastLap: false,
        lastPush: false,
        stage: 0,
        upgrades,
    };
}

export function startShift(g: Game, line: number, upgrades: Upgrades, startDamage = 0, calm = 0) {
    const fresh = createGame(line, upgrades, startDamage, calm);
    Object.assign(g, fresh);
    g.phase = 'stand';
    const n = LINES[line].stops.length;
    const d1 = pickDest(0, n);
    const d2 = pickDest(0, n);
    g.riders = [
        { dest: d1, from: 0, fare: fareFor(line, 0, d1, n), missed: false },
        { dest: d2, from: 0, fare: fareFor(line, 0, d2, n), missed: false },
    ];
    g.standWait = 0.5;
    g.standPool = 5 + Math.floor(Math.random() * 3);
    g.rivalWait = 2.6;
    g.goal = ['serve', 'clean', 'stops'][Math.floor(Math.random() * 3)];
    g.door = 1;
    const short = LINES[line].stops[d1].short;
    g.shout = { text: `${short}... يا أسطى ${short}`, until: 1.6 };
}

export function depart(g: Game) {
    if (g.phase !== 'stand') return;
    g.phase = 'road';
    g.nextIdx = 1 % lineOf(g).stops.length;
    g.nextPos = gapOf(g);
    g.stopDone = 0;
    g.speed = 0;
    g.targetLane = 0;
    g.laneT = 0;
    g.door = 0;
    g.boarding = [];
    g.toast = { text: 'على بركة الله، دوس بنزين', until: g.time + 2.4 };
}

export function changeLane(g: Game) {
    if (g.phase !== 'road') return;
    if (g.bridge > 0) {
        g.toast = { text: 'الكوبري ضيق، مفيش تعدية', until: g.time + 1.2 };
        return;
    }
    g.targetLane = g.targetLane === 0 ? 1 : 0;
    g.toast = { text: g.targetLane === 1 ? 'الحارة المقابلة، خد بالك من الجاي' : 'رجعت لحارتك', until: g.time + 1.2 };
}

export function honk(g: Game) {
    if (g.honkCd > 0) {
        g.toast = { text: 'استنى شوية قبل الكلاكس التاني', until: g.time + 1.2 };
        return 0;
    }
    g.honkCd = 2.6;
    if (g.phase === 'stand') {
        const cap = capacityOf(g);
        if (g.standPool > 0 && g.riders.length < cap) {
            const n = lineOf(g).stops.length;
            const pulls = Math.min(1 + g.upgrades.horn, g.standPool, cap - g.riders.length);
            for (let k = 0; k < pulls; k++) {
                g.standPool--;
                const dest = pickDest(0, n);
                g.riders.push({ dest, from: 0, fare: fareFor(g.line, 0, dest, n), missed: false, trait: rollTrait(), grumpy: false, hasty: false });
            }
            g.doorHold = 0.6 + 0.25 * (pulls - 1);
            g.honksCleared += pulls;
            if (g.honkRep < 12) {
                g.honkRep++;
                g.reputation += 1;
            }
            g.floats.push({ text: 'الكلاكس لمّ +' + pulls + ' سمعة', born: g.time, tone: 'good' });
            g.toast = { text: pulls > 1 ? 'الكلاكس لمّ ' + pulls + ' ركاب' : 'الكلاكس لمّ راكب زيادة', until: g.time + 1.6 };
            return pulls;
        }
        g.toast = { text: g.riders.length >= cap ? 'كامل يا أسطى، اتحرك' : 'مفيش حد مستني، اتحرك', until: g.time + 1.6 };
        return 0;
    }
    if (g.phase !== 'road') return 0;
    if (g.doorHold > 0 && g.boarding.length > 0) {
        const last = g.lastBoard;
        const near = last && g.time - last.at < 2.5;
        if (near && last.trait === 'elder') {
            const old = g.riders.filter((r) => r.trait === 'elder' && !r.grumpy).pop();
            if (old) old.grumpy = true;
            g.doorHold = Math.max(0.2, g.doorHold - 0.55);
            g.reputation = Math.max(0, g.reputation - 1);
            g.floats.push({ text: '-1 سمعة', born: g.time, tone: 'bad' });
            g.toast = { text: 'الكلاكس ضايق الراكب الكبير، مفيش بقشيش', until: g.time + 1.6 };
            return 1;
        }
        if (near && last.trait === 'hasty') {
            const rush = g.riders.filter((r) => r.trait === 'hasty' && !r.hasty).pop();
            if (rush) rush.hasty = true;
        }
        g.doorHold = Math.max(0.2, g.doorHold - 0.55);
        if (g.honkRep < 12) {
            g.honkRep++;
            g.reputation += 1;
        }
        g.honksCleared += 1;
        g.floats.push({ text: 'الكلاكس عجّلهم +1 سمعة', born: g.time, tone: 'good' });
        g.toast = { text: near && last.trait === 'hasty' ? 'الكلاكس عجّل الراكب المستعجل' : 'الكلاكس عجّل الركاب', until: g.time + 1.3 };
        return 1;
    }
    let moved = 0;
    for (const o of g.obstacles) {
        if (moved >= 1 + g.upgrades.horn) break;
        const gap = o.pos - g.d;
        const reach = 270 + 60 * g.upgrades.horn;
        if (gap > 30 && gap < reach && Math.abs(o.lane - g.targetLane) < 0.6) {
            if (o.kind === 'pedestrian') {
                o.hit = true;
                o.honked = true;
                g.floats.push({ text: 'الست بعدت', born: g.time, tone: 'good' });
                moved++;
                continue;
            }
            if (o.kind === 'zaffa') continue;
            o.lane = o.lane === 0 ? 1 : 0;
            o.speed = Math.max(28, o.speed * 0.85);
            o.honked = true;
            moved++;
        }
    }
    if (moved > 0) {
        g.honksCleared += moved;
        g.toast = { text: moved > 1 ? 'الكلاكس فتحلك الطريق، ' + moved + ' عدّوا' : 'الكلاكس فتحلك الطريق', until: g.time + 1.4 };
        if (g.honkRep < 12) {
            g.honkRep++;
            g.reputation += 1;
            g.floats.push({ text: '+1 سمعة', born: g.time, tone: 'good' });
        }
    }
    return moved;
}

function pCrashCount(n: number): string {
    return n === 1 ? 'خبطة واحدة' : n === 2 ? 'خبطتين' : n <= 10 ? n + ' خبطات' : n + ' خبطة';
}

export function goalInfo(g: Game): { text: string; done: boolean; bonus: number; progress: string; tier?: number } {
    const n = lineOf(g).stops.length;
    const mult = lineOf(g).fareBase / 5;
    const bonus = Math.round(40 * mult);
    if (g.goal === 'clean') {
        const done = g.crashes === 0 && g.damage < 40;
        return { text: 'من غير خبطة ولا حفرة', done, bonus, progress: g.crashes === 0 ? 'مفيش خبطات' : pCrashCount(g.crashes) };
    }
    if (g.goal === 'stops') {
        const done = g.stops >= n;
        return { text: 'كل الوقفات', done, bonus, progress: '<i>' + Math.min(g.stops, n) + '</i><u>من</u><i>' + n + '</i>' };
    }
    const tier = g.served >= 18 ? 3 : g.served >= 14 ? 2 : g.served >= 10 ? 1 : 0;
    const tierGoal = tier === 3 ? 18 : tier === 2 ? 14 : 10;
    return { text: 'وصّل ' + tierGoal + ' راكب', done: tier > 0, bonus: bonus * tier, progress: '<i>' + g.served + '</i><u>من</u><i>' + tierGoal + '</i>', tier };
}

export function step(g: Game, dt: number, input: Input) {
    if (g.phase !== 'stand' && g.phase !== 'road') return;
    g.time += dt;
    g.crashGrace = Math.max(0, g.crashGrace - dt);
    g.honkCd = Math.max(0, g.honkCd - dt);
    if (g.phase === 'road' && (input.gas || g.speed > 3)) g.started = true;
    if (g.started) g.left = Math.max(0, g.left - dt);
    g.progress = 1 - g.left / DAY;
    // إيقاع الشيفت: بداية هادية، ذروة، هدوء، ذروة أخيرة
    const stage = g.progress < 0.2 ? 0 : g.progress < 0.45 ? 1 : g.progress < 0.7 ? 2 : g.progress < 0.85 ? 3 : 4;
    if (g.started && stage !== g.stage) {
        g.stage = stage;
        if (stage === 2) g.toast = { text: 'ذروة! الشارع اتقل والركاب كتير', until: g.time + 3 };
        if (stage === 3) g.toast = { text: 'الزحمة خفت شوية، خد نفسك', until: g.time + 2.4 };
        if (stage === 4) g.toast = { text: 'الزحمة رجعت تاني، الشارع اتقل', until: g.time + 2.6 };
    }
    if (g.started && !g.lastPush && g.left <= 90) {
        g.lastPush = true;
        for (let i = 0; i < g.waiting.length; i++) {
            if (g.waiting[i].length < 5) g.waiting[i].push(g.waiting[i][0] ?? 1, (g.waiting[i][0] ?? 1) + 1);
        }
        g.toast = { text: 'آخر دقيقة ونص: الركاب اتكتروا في الوقوف', until: g.time + 3 };
    }
    if (g.started && !g.lastLap && g.left <= 60) {
        g.lastLap = true;
        g.toast = { text: 'آخر لفة! الأجرة بقت ونص', until: g.time + 3 };
        for (let i = 0; i < g.waiting.length; i++) {
            if (g.waiting[i].length < 3) g.waiting[i].push(g.waiting[i][0] ?? 1);
        }
    }
    if (g.started && g.left <= 0) {
        finish(g, 'خلص الشيفت');
        return;
    }
    if (g.phase === 'stand') stepStand(g, dt);
    else stepRoad(g, dt, input);
    stepDoor(g, dt);
    g.floats = g.floats.filter((f) => g.time - f.born < 1.4);
    g.leaving = g.leaving.filter((p) => g.time - p.born < 3.2);
    g.runners = g.runners.filter((p) => g.time - p.born < 3.4);
    if (g.shout && g.shout.until <= g.time) g.shout = null;
    if (g.toast && g.toast.until <= g.time) g.toast = null;
    if (g.story && g.story.until <= g.time) g.story = null;
    if (g.jolt > 0) g.jolt = Math.max(0, g.jolt - dt * 2.4);
    if (g.hardBrake > 0) g.hardBrake = Math.max(0, g.hardBrake - dt);
}

function finish(g: Game, text: string) {
    g.phase = 'over';
    g.speed = 0;
    g.targetLane = 0;
    g.laneT = 0;
    g.door = 0;
    g.toast = { text, until: g.time + 2 };
}

// الباب بيتفتح ويقفل، والركاب بيطلعوا واحد واحد
function stepDoor(g: Game, dt: number) {
    if (g.phase === 'road' && g.speed > 14) g.doorHold = Math.max(0, g.doorHold - dt);
    if (g.doorHold > 0) {
        g.door = Math.min(1, g.door + dt * 3.2);
    } else {
        g.door = Math.max(0, g.door - dt * 3.2);
    }
    if (g.door > 0.65 && g.boarding.length > 0 && g.riders.length < capacityOf(g)) {
        const b = g.boarding.shift() as { dest: number; fare: number; trait: RiderTrait };
        g.riders.push({ dest: b.dest, from: g.nextIdx, fare: b.fare, missed: false, trait: b.trait, grumpy: false, hasty: false });
        g.lastBoard = { at: g.time, trait: b.trait };
        g.floats.push({ text: '+1 راكب', born: g.time, tone: 'good' });
        g.doorHold = Math.max(g.doorHold, 0.45);
    }
}

function stepStand(g: Game, dt: number) {
    // المنافس بيلمّ من نفس الطابور
    g.rivalWait -= dt;
    if (g.rivalWait <= 0) {
        g.rivalWait = 1.6 + Math.random() * 1.2;
        if (g.standPool > 0 && Math.random() < 0.75) {
            g.standPool--;
            g.toast = { text: 'المنافس خد راكب قبلك', until: g.time + 1.3 };
        } else if (g.standPool <= 0) {
            g.toast = { text: 'المنافس مشي قبلك، اتحرك', until: g.time + 2 };
        }
    }
    g.standWait -= dt;
    if (g.standWait > 0) return;
    g.standWait = 0.55 + Math.random() * 0.6;
    const n = lineOf(g).stops.length;
    if (g.riders.length < capacityOf(g) && g.standPool > 0) {
        g.standPool--;
        const dest = pickDest(0, n);
        g.riders.push({ dest, from: 0, fare: fareFor(g.line, 0, dest, n), missed: false, trait: rollTrait(), grumpy: false, hasty: false });
        const lastStop = lineOf(g).stops[n - 1].short;
        g.shout = { text: `${lastStop}... ${lastStop} يا راكب`, until: g.time + 1.1 };
        g.floats.push({ text: '+1 راكب', born: g.time, tone: 'good' });
        g.doorHold = 0.6;
    } else if (g.riders.length >= capacityOf(g)) {
        g.full = true;
        g.toast = { text: 'كامل يا أسطى، اتحرك', until: g.time + 2.2 };
    } else {
        g.toast = { text: 'مفيش حد تاني مستني، اتحرك', until: g.time + 2.2 };
    }
}

function stepRoad(g: Game, dt: number, input: Input) {
    const before = g.speed;
    if (input.gas) g.speed += accelOf(g) * (g.wrecked ? 0.45 : 1) * dt;
    if (input.brake) g.speed -= brakeOf(g) * dt;
    if (!input.gas && !input.brake) g.speed -= 75 * dt;
    if (g.speed < 0) g.speed = 0;
    const cap = g.wrecked ? 92 : Math.max(96, MAX_SPEED - Math.round(g.damage * 0.6));
    if (g.speed > cap) g.speed = cap;
    const dropRate = dt > 0 ? (before - g.speed) / dt : 0;
    if (dropRate > 320 && before > 40) {
        if (g.skids.length < 26) g.skids.push(g.d);
        g.hardBrake = 2.5;
        if (g.riders.length > 0) {
            g.complaints++;
            g.toast = { text: 'فرملة قوية! الركاب اتخضوا', until: g.time + 1.8 };
        }
    }
    if (g.phase === 'road') {
        g.laneT += (g.targetLane - g.laneT) * Math.min(1, dt * 20);
        if (Math.abs(g.targetLane - g.laneT) < 0.08) g.laneT = g.targetLane;
    }
    g.d += g.speed * dt;

    // زحمة الصبح والعصر أكتر
    const rush = g.stage === 0 ? 1.3 : g.stage === 1 ? 1.0 : g.stage === 2 ? 0.7 : g.stage === 3 ? 1.05 : 0.75;
    while (g.d + 900 > g.nextSpawn) {
        g.nextSpawn += (480 + Math.random() * 520) * rush * lineOf(g).density * (1 + 0.55 * g.calm);
        const roll = Math.random();
        const kind: Obstacle['kind'] = roll < 0.45 ? 'toktok' : roll < 0.8 ? 'cart' : 'car';
        const speed = kind === 'cart' ? 40 + Math.random() * 25 : kind === 'toktok' ? 65 + Math.random() * 35 : 95 + Math.random() * 40;
        const laneBias = Math.random();
        const lane = kind === 'cart' || kind === 'pedestrian' ? (laneBias < 0.85 ? 0 : 1) : laneBias < 0.75 ? 0 : 1;
        g.obstacles.push({ pos: g.d + 560 + Math.random() * 260, kind, speed, w: kind === 'car' ? 76 : kind === 'cart' ? 60 : 46, hit: false, lane, cutting: 0 });
        if (Math.random() < 0.22) {
            g.obstacles.push({ pos: g.d + 760 + Math.random() * 320, kind: 'lorry', speed: 0, w: 104, hit: false, lane: Math.random() < 0.7 ? 1 : 0, cutting: 0 });
        }
        if (Math.random() < 0.08) {
            g.obstacles.push({ pos: g.d + 900 + Math.random() * 300, kind: 'zaffa', speed: 34, w: 130, hit: false, lane: -1, cutting: 0 });
        }
        if (Math.random() < 0.16) {
            g.obstacles.push({ pos: g.d + 620 + Math.random() * 260, kind: 'pedestrian', speed: 0, w: 30, hit: false, lane: Math.random() < 0.5 ? 0 : 1, cutting: 0 });
        }
        if (Math.random() < 0.3 - 0.2 * g.calm) {
            g.obstacles.push({ pos: g.d + 900 + Math.random() * 500, kind: 'oncoming', speed: -150, w: 80, hit: false, lane: 1, cutting: 0 });
        }
    }
    // عربيات جاية في الاتجاه التاني، على طول الشارع
    while (g.d + 1300 > g.nextOncoming) {
        g.nextOncoming += (560 + Math.random() * 380) * lineOf(g).density * (1 + 0.8 * g.calm);
        g.obstacles.push({ pos: g.d + 1250 + Math.random() * 300, kind: 'oncoming', speed: -150, w: 80, hit: false, lane: 1, cutting: 0 });
        if (Math.random() < 0.25) {
            g.obstacles.push({ pos: g.d + 1750 + Math.random() * 300, kind: 'oncoming', speed: -135, w: 80, hit: false, lane: 1, cutting: 0 });
        }
    }
    while (g.d + 900 > g.nextHazard) {
        g.nextHazard += 260 + Math.random() * 380;
        const hroll = Math.random();
        const hk: 'hole' | 'bump' | 'checkpoint' = hroll < 0.45 ? 'hole' : hroll < 0.8 ? 'bump' : 'checkpoint';
        g.hazards.push({ pos: g.d + 500 + Math.random() * 400, kind: hk, hit: false, lane: Math.random() < 0.5 ? 0 : 1 });
    }

    for (const o of g.obstacles) {
        o.pos += o.speed * dt;
        const gap = o.pos - g.d;
        // عربية في الحارة التانية بتقرر تقطع عليك
        if (o.lane !== g.targetLane && o.cutting === 0 && gap > 180 && gap < 420 && Math.random() < 0.7 * dt) {
            o.cutting = 1;
            o.lane = g.targetLane;
            g.cuts++;
            g.shout = { text: 'خد بالك، حد بيقطع!', until: g.time + 1.4 };
        }
        if (o.cutting === 1) {
            o.speed = Math.max(o.speed - 60 * dt, 30);
            if (gap < 120) o.cutting = 2;
        }
        const sameLane = o.lane < 0 || Math.abs(g.laneT - o.lane) < 0.5;
        if (sameLane && !o.hit && g.crashGrace <= 0 && gap < 30 + o.w / 2 && gap > -34 - o.w / 2) {
            g.crashGrace = 1.6;
            o.hit = true;
            g.crashes++;
            g.streak = 0;
            g.damage = Math.min(100, g.damage + Math.round(16 - 7 * g.calm));
            g.complaints++;
            g.speed = Math.min(g.speed, o.speed * 0.4);
            g.jolt = 1;
            const comp = Math.min(22, Math.round(6 + g.speed * 0.07));
            g.money = Math.max(0, g.money - comp);
            g.fines += comp;
            if (g.started) g.left = Math.max(0, g.left - 4);
            g.floats.push({ text: 'تعويض -' + comp, born: g.time, tone: 'bad' });
            g.toast = { text: 'خبطة! تعويض ' + comp + ' جنيه و4 ثواني ضايعين', until: g.time + 2.4 };
            if (g.damage >= 100 && !g.wrecked) {
                g.wrecked = true;
                g.toast = { text: 'العربية باظت! بتمشي بالعافية لحد آخر الشيفت', until: g.time + 3 };
            }
        }
    }
    for (const o of g.obstacles) {
        if (o.honked && !o.hit && o.pos < g.d - 40) {
            o.honked = false;
            g.honkClean++;
        }
    }
    g.obstacles = g.obstacles.filter((o) => o.pos > g.d - 260 && o.pos < g.d + 2600);
    g.bridge = g.d % 2600 > 2100 ? 1 : 0;
    if (g.phase === 'road' && g.nextPos - g.d < 130 && g.arriveSpeed === 0) g.arriveSpeed = g.speed;
    if (g.phase === 'road' && Math.abs(g.nextPos - g.d) < 150) {
        g.obstacles = g.obstacles.filter((o) => Math.abs(o.pos - g.nextPos) > 140);
    }

    for (const h of g.hazards) {
        if (h.hit) continue;
        if (Math.abs(g.laneT - h.lane) > 0.5) continue;
        if (Math.abs(h.pos - g.d) < 26) {
            h.hit = true;
            if (h.kind === 'checkpoint') {
                if (g.speed > 55) {
                    g.money = Math.max(0, g.money - 15);
                    g.fines += 15;
                    g.complaints++;
                    g.toast = { text: 'لجنة! غرامة 15 جنيه على السرعة', until: g.time + 2 };
                    g.floats.push({ text: '-15', born: g.time, tone: 'bad' });
                } else {
                    g.toast = { text: 'عدّيت اللجنة بهدوء', until: g.time + 1.4 };
                }
            } else if (h.kind === 'hole' && g.speed > 95) {
                g.damage = Math.min(100, g.damage + 8);
                g.jolt = 1;
                g.floats.push({ text: 'حفرة!', born: g.time, tone: 'bad' });
            } else if (h.kind === 'bump' && g.speed > 70) {
                g.damage = Math.min(100, g.damage + 5);
                g.jolt = 1;
                g.floats.push({ text: 'مطب', born: g.time, tone: 'bad' });
            }
            if (g.damage >= 100 && !g.wrecked) {
                g.wrecked = true;
                g.toast = { text: 'العربية باظت! بتمشي بالعافية لحد آخر الشيفت', until: g.time + 3 };
            }
        }
    }
    g.hazards = g.hazards.filter((h) => h.pos > g.d - 200 && h.pos < g.d + 2600);
    g.skids = g.skids.filter((s) => s > g.d - 400 && s < g.d + 300);

    const dist = g.nextPos - g.d;
    if (g.speed < 10 && dist <= CREEP && dist > -ZONE) {
        g.d = Math.min(g.nextPos, g.d + 130 * dt);
        g.speed = 0;
    g.targetLane = 0;
    g.laneT = 0;
        if (g.nextPos - g.d <= 1.5) {
            g.d = g.nextPos;
            serveStop(g);
            return;
        }
    }
    if (g.nextPos - g.d < -ZONE) passStop(g);

    if (!g.shout && g.riders.some((r) => r.dest === g.nextIdx && !r.missed) && g.nextPos - g.d < 300 && g.nextPos - g.d > 40) {
        g.shout = { text: 'على اليمين يا أسطى!', until: g.time + 1.5 };
    }
}

function serveStop(g: Game) {
    const idx = g.nextIdx;
    const n = lineOf(g).stops.length;
    let off = 0;
    let grumpy = 0;
    let tip = 0;
    let earned = 0;
    const smooth = g.hardBrake <= 0 && g.arriveSpeed < 50;
    if (smooth) {
        g.happyStops++;
        g.streak++;
        if (g.streak > g.maxStreak) g.maxStreak = g.streak;
    } else {
        g.streak = 0;
    }
    const keep: Rider[] = [];
    for (const r of g.riders) {
        if (r.dest === idx) {
            if (r.missed) grumpy++;
            else {
                off++;
                const lapBonus = g.left <= 60 ? Math.round(r.fare * 0.5) : 0;
                earned += r.fare + lapBonus;
                g.money += r.fare + lapBonus;
                g.lapBonus += lapBonus;
                g.fares += r.fare;
                g.served++;
                if (r.grumpy) {
                    grumpy++;
                    g.complaints++;
                    g.floats.push({ text: 'راكب زعلان، مفيش بقشيش', born: g.time, tone: 'bad' });
                } else if (smooth) {
                    tip += r.fare >= 7 ? 2 : 1;
                }
                if (r.hasty) tip += 2;
                g.leaving.push({ at: idx, born: g.time });
            }
        } else if (r.missed) {
            grumpy++;
        } else {
            keep.push(r);
        }
    }
    g.riders = keep;
    if (smooth && g.streak >= 2) {
        const bonus = Math.min(4, g.streak - 1);
        g.tips += bonus;
        g.floats.push({ text: `سلسلة ×${g.streak}`, born: g.time, tone: 'good' });
    }
    if (tip > 0) {
        g.tips += tip;
        g.floats.push({ text: `بقشيش +${tip}`, born: g.time, tone: 'good' });
    }
    const queue = g.waiting[idx];
    const room = capacityOf(g) - g.riders.length;
    let taken = 0;
    while (queue.length > 0 && taken < room) {
        const dest = queue.shift() as number;
        g.boarding.push({ dest, fare: fareFor(g.line, idx, dest, n), trait: rollTrait() });
        taken++;
    }
    g.waiting[idx] = freshQueue(g.line, idx, n).slice(0, 4);
    if (taken > 0) {
        const first = g.boarding[0];
        const traitLine = first ? TRAIT_STORY[first.trait] : '';
        const line = traitLine || RIDER_STORY[Math.floor(Math.random() * RIDER_STORY.length)];
        g.story = { text: line, until: g.time + 2.8 };
        if (first && first.trait === 'hasty') g.toast = { text: 'راكب مستعجل: الكلاكس بيزوّد بقشيشه', until: g.time + 2.6 };
        else if (first && first.trait === 'elder') g.toast = { text: 'راكب كبير: الكلاكس بيضايقه ومش هيديك بقشيش', until: g.time + 2.6 };
    }
    g.doorHold = Math.max(1.1, taken * 0.42 + 0.7) * (1 - 0.18 * g.upgrades.door);
    if (g.riders.length + g.boarding.length >= capacityOf(g)) g.full = true;
    g.stopDone = g.nextPos;
    g.stops++;
    if (g.stops === 1) g.hint = false;
    if (earned > 0) g.floats.push({ text: `+${earned}`, born: g.time, tone: 'good' });
    g.stopEarn[idx] = (g.stopEarn[idx] || 0) + earned + tip;
    if (grumpy > 0) g.floats.push({ text: `${grumpy} زعلان`, born: g.time, tone: 'bad' });
    const parts: string[] = [];
    if (off > 0) parts.push(`نزل ${off}`);
    if (grumpy > 0) parts.push(`${grumpy} مشي زعلان`);
    if (taken > 0) parts.push(`طلع ${taken}`);
    if (parts.length === 0) parts.push('مفيش حد هنا');
    parts.push(smooth ? (tip > 0 ? 'وقف نضيف، بقشيش +' + tip : 'الركاب مبسوطين') : 'الركاب اتخضوا');
    if (earned + tip > 0) parts.push('+' + (earned + tip) + ' جنيه');
    g.toast = { text: parts.join('، '), until: g.time + 1.8 };
    advance(g);
}

function passStop(g: Game) {
    const idx = g.nextIdx;
    g.streak = 0;
    const n = lineOf(g).stops.length;
    let sore = 0;
    for (const r of g.riders) {
        if (r.dest === idx && !r.missed) {
            r.missed = true;
            sore++;
        }
    }
    if (sore > 0) {
        g.missed += sore;
        g.complaints += sore;
        g.jolt = 1;
        g.toast = { text: 'فات الوقف! الراكب زعل', until: g.time + 2 };
    }
    if (g.waiting[idx].length > 0) {
        g.lost += g.waiting[idx].length;
        if (sore === 0) {
            g.jolt = 0.6;
            g.toast = { text: 'المنافس خد الركاب', until: g.time + 2 };
        }
    }
    g.waiting[idx] = freshQueue(g.line, idx, n);
    advance(g);
}

function advance(g: Game) {
    g.nextPos += gapOf(g);
    g.nextIdx = (g.nextIdx + 1) % lineOf(g).stops.length;
    g.arriveSpeed = 0;
}

export function repairCost(g: Game): number {
    const d = Math.max(0, Math.min(100, g.damage));
    if (d <= 30) return Math.round(d * 0.8);
    if (d <= 65) return Math.round(24 + (d - 30) * 1.7);
    if (d <= 85) return Math.round(83 + (d - 65) * 2.9);
    return Math.round(141 + (d - 85) * 5.2);
}

export function result(g: Game) {
    const repairs = repairCost(g);
    const gi = goalInfo(g);
    const goalBonus = gi.done ? gi.bonus : 0;
    const total = g.money + g.tips - repairs + goalBonus + g.reputation * 2;
    let bestIdx = 0;
    for (let i = 1; i < g.stopEarn.length; i++) if (g.stopEarn[i] > g.stopEarn[bestIdx]) bestIdx = i;
    const bestStop = g.stopEarn[bestIdx] > 0 ? lineOf(g).stops[bestIdx].short + ' · ' + g.stopEarn[bestIdx] + ' جنيه' : '';
    return { money: g.money, fares: g.fares, lap: g.lapBonus, fines: g.fines, tips: g.tips, repairs, total, goalBonus, goal: gi.text, reputation: g.reputation, repMoney: g.reputation * 2, happyStops: g.happyStops, streak: g.maxStreak, served: g.served, missed: g.missed, complaints: g.complaints, damage: g.damage, crashes: g.crashes, cuts: g.cuts, bestStop };
}

export function rating(g: Game): { title: string; note: string } {
    const t = result(g).total;
    const m = lineOf(g).fareBase / 5;
    if (!goalInfo(g).done || g.missed >= 4 || g.crashes > 4) {
        if (t >= 170 * m) return { title: 'سواق شاطر', note: 'الفلوس كويسة، بس المهمة والوقفات لسه محتاجة شغل.' };
        return { title: 'لسه بتتعلم', note: 'قلل الخبطات ووقّف عند كل وقف.' };
    }
    if (t >= 260 * m) return { title: 'أسطى المحلة', note: 'شيفت نضيف، والخط بيقول عليك كلام حلو.' };
    if (t >= 170 * m) return { title: 'سواق شاطر', note: 'عرفت تلم وتنزّل من غير خبطات.' };
    if (t >= 80 * m) return { title: 'لسه بتتعلم', note: 'قلل الخبطات ووقّف عند كل وقف.' };
    return { title: 'بلاش سرفيس', note: 'الشيفت عدّي خسارة، جرّب تاني.' };
}
