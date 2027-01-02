#!/usr/bin/env python3
"""Generate crisp, physically inspired acoustic WAV audio files for NIGHTFALL: DEAD CITY.
Pure Python stdlib (wave/struct/math/random) — zero external dependencies.
Gunshots follow real transient + mid-body + mechanical clack + urban slapback tail acoustics
(fast <25ms peak-to--20dB decay, strong 250-1200 Hz gas-port energy, no cheesy sine thumps).
"""
import math
import os
import random
import struct
import wave

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "audio")
os.makedirs(OUT, exist_ok=True)


def clamp(v):
    return -1.0 if v < -1.0 else (1.0 if v > 1.0 else v)


def save_wav(name, samples, sr=SR):
    peak = max((abs(s) for s in samples), default=1.0)
    scale = 0.92 / peak if peak > 0.92 else 1.0
    path = os.path.join(OUT, name)
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        frames = bytearray()
        for s in samples:
            val = int(clamp(s * scale) * 32767.0)
            frames += struct.pack("<h", val)
        wf.writeframes(frames)
    print(f"wrote {name} ({len(samples)/sr:.2f}s, {os.path.getsize(path)//1024} KB)")


class Biquad:
    def __init__(self, kind, freq, q=0.707, sr=SR):
        w0 = 2.0 * math.pi * min(freq, sr * 0.48) / sr
        cw = math.cos(w0)
        sw = math.sin(w0)
        alpha = sw / (2.0 * q)
        if kind == "lp":
            b0 = (1 - cw) / 2
            b1 = 1 - cw
            b2 = (1 - cw) / 2
            a0 = 1 + alpha
            a1 = -2 * cw
            a2 = 1 - alpha
        elif kind == "hp":
            b0 = (1 + cw) / 2
            b1 = -(1 + cw)
            b2 = (1 + cw) / 2
            a0 = 1 + alpha
            a1 = -2 * cw
            a2 = 1 - alpha
        else:  # bp
            b0 = alpha
            b1 = 0.0
            b2 = -alpha
            a0 = 1 + alpha
            a1 = -2 * cw
            a2 = 1 - alpha
        self.b0, self.b1, self.b2 = b0 / a0, b1 / a0, b2 / a0
        self.a1, self.a2 = a1 / a0, a2 / a0
        self.x1 = self.x2 = self.y1 = self.y2 = 0.0

    def step(self, x):
        y = self.b0 * x + self.b1 * self.x1 + self.b2 * self.x2 - self.a1 * self.y1 - self.a2 * self.y2
        self.x2, self.x1 = self.x1, x
        self.y2, self.y1 = self.y1, y
        return y


def soft_sat(x, drive=2.2):
    return math.tanh(x * drive) / math.tanh(drive)


def add_urban_tail(buf, seed, decay_s=0.65, wet=0.32, lp_hz=2100):
    rng = random.Random(seed)
    taps = [
        (0.032, 0.36), (0.067, 0.28), (0.114, 0.24),
        (0.178, 0.19), (0.265, 0.15), (0.375, 0.11),
        (0.515, 0.07), (0.690, 0.04),
    ]
    lp = Biquad("lp", lp_hz, 0.7)
    hp = Biquad("hp", 160, 0.7)
    n = len(buf)
    tail = [0.0] * n
    for delay_s, g in taps:
        d = int(delay_s * SR) + rng.randint(-120, 120)
        if d <= 0:
            continue
        for i in range(d, n):
            tail[i] += buf[i - d] * g
    # diffuse wash
    lp2 = Biquad("lp", lp_hz * 0.75, 0.6)
    for i in range(int(0.015 * SR), n):
        t = i / SR
        noise = rng.uniform(-1.0, 1.0)
        env = (1.0 - math.exp(-t * 45.0)) * math.exp(-t / decay_s)
        tail[i] += lp2.step(noise) * env * 0.22
    for i in range(n):
        buf[i] += hp.step(lp.step(tail[i])) * wet


def gen_akm(seed):
    """7.62x39mm AKM: razor muzzle crack + authoritative 350-950Hz bark + bolt clack + city slapback."""
    rng = random.Random(seed)
    dur = 0.85
    n = int(dur * SR)
    buf = [0.0] * n
    bp_body = Biquad("bp", rng.uniform(480, 620), 0.75)
    bp_chest = Biquad("bp", rng.uniform(220, 290), 1.0)
    hp_crack = Biquad("hp", 1650, 0.7)
    lp_body = Biquad("lp", 3400, 0.8)
    bp_bolt = Biquad("bp", rng.uniform(2100, 2800), 2.4)
    bp_carrier = Biquad("bp", 920, 1.8)

    for i in range(n):
        t = i / SR
        wn = rng.uniform(-1.0, 1.0)
        # Supersonic muzzle crack (sub-2ms attack, super fast 14ms decay)
        crack_env = (t / 0.0009 if t < 0.0009 else 1.0) * math.exp(-t / rng.uniform(0.009, 0.013))
        crack = hp_crack.step(wn) * crack_env * 1.45

        # Dominant 250-1200 Hz AKM gas-port bark (~24ms decay to -20dB)
        body_env = (t / 0.0018 if t < 0.0018 else 1.0) * math.exp(-t / rng.uniform(0.022, 0.029))
        body = bp_body.step(wn) * body_env * 2.15 + lp_body.step(wn) * math.exp(-t / 0.018) * 0.65

        # Tight chest punch (NOT a slow sine boom)
        punch_env = math.exp(-t / 0.032)
        chest = bp_chest.step(wn) * punch_env * 1.1 + math.sin(2 * math.pi * (145 * math.exp(-t * 36) + 52) * t) * math.exp(-t / 0.016) * 0.35

        # Metallic AK bolt carrier cycling clack ~42ms after ignition
        bolt = 0.0
        if 0.035 <= t <= 0.095:
            tb = t - 0.035
            bolt = (bp_bolt.step(wn) * math.exp(-tb / 0.007) * 0.55 +
                    bp_carrier.step(wn) * math.exp(-max(0, tb - 0.018) / 0.006) * (0.35 if tb > 0.018 else 0.0))

        buf[i] = soft_sat(crack + body + chest + bolt, 2.35)

    add_urban_tail(buf, seed + 17, decay_s=0.45, wet=0.38, lp_hz=2300)
    return buf


def gen_shotgun(seed):
    """12-gauge pump shotgun: huge broad pressure wave + heavy slam + gritty street roar."""
    rng = random.Random(seed)
    dur = 1.05
    n = int(dur * SR)
    buf = [0.0] * n
    hp_snap = Biquad("hp", 1300, 0.7)
    bp_mid = Biquad("bp", 420, 0.65)
    lp_boom = Biquad("lp", 190, 0.9)
    for i in range(n):
        t = i / SR
        wn = rng.uniform(-1.0, 1.0)
        snap = hp_snap.step(wn) * math.exp(-t / 0.018) * 1.35
        mid = bp_mid.step(wn) * math.exp(-t / 0.068) * 2.4
        sub = lp_boom.step(wn) * math.exp(-t / 0.085) * 1.8 + math.sin(2 * math.pi * (115 * math.exp(-t * 20) + 38) * t) * math.exp(-t / 0.055) * 0.75
        buf[i] = soft_sat(snap + mid + sub, 2.6)
    add_urban_tail(buf, seed + 33, decay_s=0.65, wet=0.46, lp_hz=1900)
    return buf


def gen_pump_rack(seed=71):
    """Iconic two-part shotgun pump: chk (pull back) ... chk (push forward)."""
    rng = random.Random(seed)
    dur = 0.56
    n = int(dur * SR)
    buf = [0.0] * n
    bp1 = Biquad("bp", 1750, 2.0)
    bp2 = Biquad("bp", 680, 1.6)
    bp3 = Biquad("bp", 2300, 2.3)
    for i in range(n):
        t = i / SR
        wn = rng.uniform(-1.0, 1.0)
        s = 0.0
        # Back stroke (0.04s - 0.16s)
        if 0.04 <= t <= 0.19:
            tb = t - 0.04
            s += bp1.step(wn) * math.exp(-tb / 0.025) * 0.85
            s += bp2.step(wn) * math.exp(-max(0, tb - 0.055) / 0.012) * (0.9 if tb > 0.055 else 0)
        # Forward lock (0.26s - 0.44s)
        if 0.26 <= t <= 0.46:
            tf = t - 0.26
            s += bp3.step(wn) * math.exp(-tf / 0.020) * 0.8
            s += bp2.step(wn) * math.exp(-max(0, tf - 0.075) / 0.014) * (1.05 if tf > 0.075 else 0)
        buf[i] = soft_sat(s, 1.8)
    return buf


def gen_pistol(seed):
    """9mm pistol: crisp bright pop + tight metallic slide snap."""
    rng = random.Random(seed)
    dur = 0.52
    n = int(dur * SR)
    buf = [0.0] * n
    hp = Biquad("hp", 2000, 0.7)
    bp = Biquad("bp", rng.uniform(760, 920), 0.9)
    bp_slide = Biquad("bp", 3100, 2.6)
    for i in range(n):
        t = i / SR
        wn = rng.uniform(-1.0, 1.0)
        crack = hp.step(wn) * math.exp(-t / 0.0085) * 1.4
        body = bp.step(wn) * math.exp(-t / 0.018) * 1.9
        slide = 0.0
        if 0.028 <= t <= 0.068:
            slide = bp_slide.step(wn) * math.exp(-(t - 0.028) / 0.005) * 0.65
        buf[i] = soft_sat(crack + body + slide, 2.0)
    add_urban_tail(buf, seed + 55, decay_s=0.28, wet=0.30, lp_hz=2600)
    return buf


def gen_reload_click(seed, mode):
    rng = random.Random(seed)
    dur = 0.24 if mode != "bolt" else 0.36
    n = int(dur * SR)
    buf = [0.0] * n
    f1 = 2200 if mode == "out" else (1450 if mode == "in" else 1900)
    f2 = 760 if mode == "out" else (580 if mode == "in" else 2800)
    bp1 = Biquad("bp", f1, 2.6)
    bp2 = Biquad("bp", f2, 1.9)
    for i in range(n):
        t = i / SR
        wn = rng.uniform(-1.0, 1.0)
        s = bp1.step(wn) * math.exp(-t / 0.012) * 0.85
        d2 = 0.065 if mode != "bolt" else 0.14
        if t >= d2:
            s += bp2.step(wn) * math.exp(-(t - d2) / 0.015) * 0.95
        if mode == "bolt" and t < 0.12:
            s += bp1.step(wn) * 0.25 * (1.0 - t / 0.12)
        buf[i] = soft_sat(s, 1.5)
    return buf


def gen_shell_clink(seed=91):
    rng = random.Random(seed)
    dur = 0.28
    n = int(dur * SR)
    buf = [0.0] * n
    freqs = [4250, 6120, 8850]
    for i in range(n):
        t = i / SR
        s = 0.0
        for off, amp in [(0.0, 0.7), (0.075, 0.38), (0.125, 0.2)]:
            if t >= off:
                tt = t - off
                for f in freqs:
                    s += math.sin(2 * math.pi * f * tt) * math.exp(-tt / 0.018) * amp * 0.22
        buf[i] = s
    return buf


def gen_footstep(seed, surface="asphalt"):
    rng = random.Random(seed)
    dur = 0.19
    n = int(dur * SR)
    buf = [0.0] * n
    if surface == "asphalt":
        bp = Biquad("bp", rng.uniform(500, 760), 1.0)
        lp = Biquad("lp", 180, 0.9)
        grit_amp = 0.65
    elif surface == "concrete":
        bp = Biquad("bp", rng.uniform(820, 1100), 1.2)
        lp = Biquad("lp", 240, 1.0)
        grit_amp = 0.45
    else:  # metal
        bp = Biquad("bp", 1600, 4.0)
        lp = Biquad("lp", 420, 1.5)
        grit_amp = 0.35
    for i in range(n):
        t = i / SR
        wn = rng.uniform(-1.0, 1.0)
        heel = lp.step(wn) * math.exp(-t / 0.028) * 1.15
        scuff = bp.step(wn) * math.exp(-max(0, t - 0.018) / 0.024) * grit_amp
        if surface == "metal":
            scuff += math.sin(2 * math.pi * 640 * t) * math.exp(-t / 0.045) * 0.18
        buf[i] = soft_sat(heel + scuff, 1.3)
    return buf


def gen_zombie(seed, kind="growl"):
    rng = random.Random(seed)
    dur = {"growl": 1.15, "attack": 0.62, "death": 1.25}[kind]
    n = int(dur * SR)
    buf = [0.0] * n
    f_base = {"growl": rng.uniform(76, 98), "attack": rng.uniform(118, 148), "death": 92}[kind]
    f1 = Biquad("bp", 420 if kind != "attack" else 680, 3.0)
    f2 = Biquad("bp", 980 if kind != "attack" else 1350, 3.2)
    lp = Biquad("lp", 1700, 0.8)
    phase = 0.0
    for i in range(n):
        t = i / SR
        p = t / dur
        if kind == "growl":
            pitch = f_base * (1.0 - 0.18 * p + 0.08 * math.sin(2 * math.pi * 5.2 * t))
            env = math.sin(math.pi * min(1.0, p / 0.25) * 0.5) * (1.0 - p * 0.72)
        elif kind == "attack":
            pitch = f_base * (1.28 - 0.55 * p)
            env = min(1.0, t / 0.04) * math.exp(-t / 0.34)
        else:
            pitch = f_base * (1.0 - 0.62 * p)
            env = min(1.0, t / 0.05) * (1.0 - p) ** 1.35
        phase += 2 * math.pi * max(28.0, pitch) / SR
        # Raspy vocal cord pulse + breath grit
        buzz = math.sin(phase) + 0.55 * math.sin(2 * phase) + 0.35 * math.sin(3 * phase)
        am = 0.65 + 0.35 * math.sin(2 * math.pi * rng.uniform(22, 26) * t)
        rasp = rng.uniform(-1.0, 1.0) * 0.52
        raw = (buzz * 0.36 + rasp) * am
        out = (f1.step(raw) * 1.6 + f2.step(raw) * 0.85)
        buf[i] = soft_sat(lp.step(out) * env * 1.4, 2.0)
    return buf


def gen_explosion(seed=131):
    rng = random.Random(seed)
    dur = 2.4
    n = int(dur * SR)
    buf = [0.0] * n
    lp_sub = Biquad("lp", 130, 0.85)
    bp_debris = Biquad("bp", 480, 0.7)
    hp_crack = Biquad("hp", 1800, 0.7)
    for i in range(n):
        t = i / SR
        wn = rng.uniform(-1.0, 1.0)
        crack = hp_crack.step(wn) * math.exp(-t / 0.025) * 1.25
        sub = lp_sub.step(wn) * math.exp(-t / 0.55) * 2.9 + math.sin(2 * math.pi * (82 * math.exp(-t * 6) + 26) * t) * math.exp(-t / 0.42) * 0.9
        roar = bp_debris.step(wn) * (1.0 - math.exp(-t * 35)) * math.exp(-t / 0.48) * 1.9
        buf[i] = soft_sat(crack + sub + roar, 2.6)
    return buf


def gen_distant_ambience():
    """Seamless 10-second loop of overcast wind, distant rumble, occasional muffled automatic fire."""
    rng = random.Random(404)
    dur = 10.0
    n = int(dur * SR)
    buf = [0.0] * n
    wind_lp = Biquad("lp", 340, 0.9)
    wind_bp = Biquad("bp", 210, 1.8)
    rumble_lp = Biquad("lp", 92, 0.8)
    fire_bp = Biquad("bp", 420, 0.85)

    # Scheduled distant bursts
    bursts = [1.2, 1.32, 1.44, 4.6, 4.71, 4.83, 4.95, 7.8, 7.91]
    far_boom = 6.2
    for i in range(n):
        t = i / SR
        wn = rng.uniform(-1.0, 1.0)
        gust = 0.55 + 0.45 * math.sin(2 * math.pi * 0.1 * t) * math.cos(2 * math.pi * 0.2 * t)
        wind = (wind_lp.step(wn) * 0.22 + wind_bp.step(wn) * 0.16) * gust
        rumble = rumble_lp.step(wn) * 0.26

        dist_fire = 0.0
        for bt in bursts:
            if bt <= t < bt + 0.25:
                dist_fire += math.exp(-(t - bt) / 0.032) * 0.34
        df_sig = fire_bp.step(wn) * dist_fire

        boom = 0.0
        if far_boom <= t < far_boom + 1.6:
            tb = t - far_boom
            boom = math.sin(2 * math.pi * (46 * math.exp(-tb * 2.5) + 22) * tb) * math.exp(-tb / 0.5) * 0.18 + rumble_lp.step(wn) * math.exp(-tb / 0.65) * 0.45

        buf[i] = soft_sat(wind + rumble + df_sig + boom, 1.2)

    # Crossfade last 0.8s into start for seamless looping
    xf = int(0.8 * SR)
    for i in range(xf):
        a = i / xf
        buf[i] = buf[i] * a + buf[n - xf + i] * (1.0 - a)
    return buf[: n - xf]


def gen_hitmarker(headshot=False):
    dur = 0.11 if headshot else 0.065
    n = int(dur * SR)
    buf = [0.0] * n
    for i in range(n):
        t = i / SR
        if headshot:
            s = math.sin(2 * math.pi * 1950 * t) * math.exp(-t / 0.032) * 0.55
            s += math.sin(2 * math.pi * 2940 * t) * math.exp(-t / 0.025) * 0.42
        else:
            s = math.sin(2 * math.pi * 1120 * t) * math.exp(-t / 0.015) * 0.55
        buf[i] = s
    return buf


def gen_radio_blip():
    dur = 0.11
    n = int(dur * SR)
    buf = [0.0] * n
    for i in range(n):
        t = i / SR
        f = 1320 if t < 0.045 else 1760
        env = math.sin(math.pi * min(1.0, (t % 0.055) / 0.055))
        buf[i] = math.sin(2 * math.pi * f * t) * env * 0.25
    return buf


if __name__ == "__main__":
    for idx in range(3):
        save_wav(f"akm_{idx}.wav", gen_akm(101 + idx * 19))
    save_wav("shotgun_0.wav", gen_shotgun(201))
    save_wav("shotgun_pump.wav", gen_pump_rack(233))
    save_wav("pistol_0.wav", gen_pistol(301))
    save_wav("pistol_1.wav", gen_pistol(317))
    save_wav("reload_out.wav", gen_reload_click(401, "out"))
    save_wav("reload_in.wav", gen_reload_click(409, "in"))
    save_wav("reload_bolt.wav", gen_reload_click(419, "bolt"))
    save_wav("shell_clink.wav", gen_shell_clink(501))
    save_wav("step_asphalt_0.wav", gen_footstep(601, "asphalt"))
    save_wav("step_asphalt_1.wav", gen_footstep(607, "asphalt"))
    save_wav("step_concrete_0.wav", gen_footstep(613, "concrete"))
    save_wav("step_concrete_1.wav", gen_footstep(619, "concrete"))
    save_wav("zombie_growl_0.wav", gen_zombie(701, "growl"))
    save_wav("zombie_growl_1.wav", gen_zombie(719, "growl"))
    save_wav("zombie_attack.wav", gen_zombie(733, "attack"))
    save_wav("zombie_death.wav", gen_zombie(751, "death"))
    save_wav("explosion.wav", gen_explosion(809))
    save_wav("hit_body.wav", gen_hitmarker(False))
    save_wav("hit_head.wav", gen_hitmarker(True))
    save_wav("radio_blip.wav", gen_radio_blip())
    save_wav("ambience_war.wav", gen_distant_ambience())
