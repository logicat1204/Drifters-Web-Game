#!/usr/bin/env python3
"""Banco de motores sintetizado (modelo físico simple) para After Hours.

Por cada familia genera bucles sin costura a RPM fijas, con capa ON (acelerador)
y OFF (soltando), más 'pops' de retención y un manifest JSON. Todo en dominio de
frecuencia circular: cada bucle contiene un número entero de ciclos de 720 deg,
así el bucle no tiene salto ni cambio de fase.
Uso: python3 gen_engines.py <carpeta_salida>
"""
import sys, os, json, wave
import numpy as np

SR = 44100

FAMILIES = {
    # ncyl = eventos de combustión por ciclo de 720 deg
    "i4": dict(label="4 cilindros", ncyl=4, idle=850, red=7600, pipe=1.5, c=480, pgain=2.2, pq=5,
               muff=3800, fc_on=1500, p_on=1.6, fc_off=600, jitter=0.010, ampvar=0.08,
               intake=0.35, mech=0.30, rasp=0.12, rumble=1.2),
    "i6": dict(label="6 cilindros", ncyl=6, idle=800, red=7200, pipe=1.9, c=480, pgain=2.0, pq=6,
               muff=3000, fc_on=1300, p_on=1.7, fc_off=520, jitter=0.005, ampvar=0.05,
               intake=0.30, mech=0.18, rasp=0.08, rumble=1.6),
    "rotary": dict(label="rotativo", ncyl=4, idle=950, red=9000, pipe=1.1, c=500, pgain=3.0, pq=8,
                   muff=7500, fc_on=3500, p_on=1.1, fc_off=1200, jitter=0.030, ampvar=0.30,
                   intake=0.20, mech=0.15, rasp=0.70, rumble=0.6),
    "exotic": dict(label="exotico", ncyl=10, idle=1000, red=9000, pipe=1.0, c=500, pgain=3.0, pq=12,
                   muff=9000, fc_on=4000, p_on=1.2, fc_off=1500, jitter=0.004, ampvar=0.05,
                   intake=0.25, mech=0.20, rasp=0.15, rumble=0.5),
}
RPM_FRACS = [None, 0.30, 0.50, 0.70, 0.90]  # None = ralenti
TARGET_LEN = 1.7  # s aprox por bucle


def smooth(f, fc, p):
    return (1.0 + (f / fc) ** 2) ** (-p / 2.0)


def bandpass_mag(f, f0, bw):
    x = np.log2(np.maximum(f, 1.0) / f0)
    return np.exp(-0.5 * (x / bw) ** 2)


def exhaust_H(f, fam, state):
    H = np.ones_like(f, dtype=complex)
    for m in range(6):
        fm = (2 * m + 1) * fam["c"] / (4.0 * fam["pipe"])
        g = fam["pgain"] * (0.72 ** m) * (1.0 if state == "on" else 0.6)
        x = f / fm
        H += g * (1j * x / fam["pq"]) / (1 - x ** 2 + 1j * x / fam["pq"])
    # retumbo de bloque / escape
    x = f / 85.0
    H += fam["rumble"] * (1j * x / 3.0) / (1 - x ** 2 + 1j * x / 3.0)
    H *= 1.0 / (1 + 1j * f / fam["muff"]) ** 2
    s = f / 28.0
    H *= (1j * s) / (1 + 1j * s)
    return H


def events_spectrum(L, k, times, amps):
    E = np.zeros(len(k), dtype=complex)
    for i in range(0, len(times), 48):
        t = times[i:i + 48][:, None]
        a = amps[i:i + 48][:, None]
        E += (a * np.exp(-2j * np.pi * t * k[None, :] / L)).sum(axis=0)
    return E


def rand_noise_spec(rng, n_bins):
    return np.exp(2j * np.pi * rng.random(n_bins))


def make_loop(fam, rpm_target, state, seed):
    rng = np.random.default_rng(seed)
    cyc = int(round(120.0 * SR / rpm_target))           # muestras por ciclo de 720 deg
    N = max(3, int(round(TARGET_LEN * rpm_target / 120.0)))
    L = N * cyc
    rpm = 120.0 * SR / cyc
    frac = np.clip((rpm - fam["idle"]) / (fam["red"] - fam["idle"]), 0, 1)
    k = np.arange(L // 2 + 1)
    f = k * SR / L
    ncyl = fam["ncyl"]
    on = state == "on"

    # --- eventos de combustión ---
    t, a = [], []
    interval = cyc / ncyl
    lump = 1.0 + 1.5 * (1 - frac)  # mas irregular a ralenti
    for n in range(N):
        for j in range(ncyl):
            tt = n * cyc + j * interval + rng.normal(0, fam["jitter"] * interval * lump)
            aa = 1.0 + rng.normal(0, fam["ampvar"] * lump * (1 if on else 2.0))
            if not on:
                aa *= 0.45
                if rng.random() < 0.06:
                    aa *= 0.2  # fallo de encendido en retención
            t.append(tt % L)
            a.append(max(aa, 0.05))
    t, a = np.array(t), np.array(a)
    E = events_spectrum(L, k, t, a)

    fc = fam["fc_on"] * (0.7 + 0.6 * frac) if on else fam["fc_off"] * (0.8 + 0.4 * frac)
    p = fam["p_on"] if on else fam["p_on"] + 0.6
    S = E * smooth(f, fc, p) * exhaust_H(f, fam, state)
    pulse = np.fft.irfft(S, L)
    rms_p = np.sqrt(np.mean(pulse ** 2)) + 1e-12
    x = pulse.copy()

    # --- entrada de aire ---
    nz = np.fft.irfft(rand_noise_spec(rng, len(k)) * bandpass_mag(f, 500 + 900 * frac, 1.1), L)
    tt = np.arange(L) / L
    fire_rate = N * ncyl
    nz *= 1.0 + 0.5 * np.cos(2 * np.pi * fire_rate * tt)
    ratio = fam["intake"] * (0.5 + 0.8 * frac) * (1.0 if on else 1.8)
    x += nz / (np.sqrt(np.mean(nz ** 2)) + 1e-12) * rms_p * ratio

    # --- mecanico (valvulas, tick) ---
    mz = np.fft.irfft(rand_noise_spec(rng, len(k)) * bandpass_mag(f, 3200, 0.9), L)
    mz *= 1.0 + 0.6 * np.cos(2 * np.pi * (N * 2) * tt + rng.random() * 6.28)
    x += mz / (np.sqrt(np.mean(mz ** 2)) + 1e-12) * rms_p * fam["mech"] * (0.3 + 0.9 * frac)

    # --- aspereza sincronizada con los disparos (crepitar / brap) ---
    env = np.fft.irfft(E / (1 + 1j * f / 400.0), L)
    env = np.maximum(env, 0)
    env /= (env.max() + 1e-12)
    rz = np.fft.irfft(rand_noise_spec(rng, len(k)) * bandpass_mag(f, 2600, 1.2), L)
    rz = rz / (np.sqrt(np.mean(rz ** 2)) + 1e-12)
    x += rz * env * rms_p * fam["rasp"] * (1.4 if on else 0.2) * (0.5 + 0.8 * frac)

    # --- respiracion lenta (periodica, sin costura) ---
    br = np.ones(L)
    for kk in (1, 2, 3):
        br += 0.04 * rng.normal() * np.cos(2 * np.pi * kk * tt + rng.random() * 6.28)
    x *= br

    # limite suave + normalizacion RMS
    x = np.tanh(x / (3 * rms_p)) * 3 * rms_p
    x /= np.sqrt(np.mean(x ** 2)) + 1e-12
    x *= 10 ** (-18 / 20)
    pk = np.abs(x).max()
    if pk > 0.95:
        x *= 0.95 / pk
    return x.astype(np.float32), rpm


def make_pop(fam, seed, n_sub):
    rng = np.random.default_rng(seed)
    dur = 0.55
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    pos = 0.0
    for s in range(n_sub):
        i0 = int(pos * SR)
        m = n - i0
        tt = np.arange(m) / SR
        burst = rng.standard_normal(m) * np.exp(-tt / 0.010)
        burst += 0.5 * rng.standard_normal(m) * np.exp(-tt / 0.045)
        burst += 1.2 * np.sin(2 * np.pi * (70 + 20 * rng.random()) * tt) * np.exp(-tt / 0.05)
        sig[i0:] += burst * (1.0 if s == 0 else 0.5 + 0.4 * rng.random())
        pos += 0.025 + 0.07 * rng.random()
    Lp = 1 << int(np.ceil(np.log2(n + SR // 4)))
    f = np.fft.rfftfreq(Lp, 1 / SR)
    S = np.fft.rfft(sig, Lp) * exhaust_H(f, fam, "on") * smooth(f, fam["fc_on"] * 1.3, 1.0)
    y = np.fft.irfft(S, Lp)[:n + SR // 8]
    fade = np.ones(len(y)); m = int(0.05 * SR); fade[-m:] = np.linspace(1, 0, m)
    y *= fade
    y /= np.abs(y).max() + 1e-12
    return (y * 0.9).astype(np.float32)


def write_wav(path, x):
    x16 = np.clip(x, -1, 1)
    x16 = (x16 * 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(x16.tobytes())


def main(out):
    root = os.path.join(out, "engines_v2")
    os.makedirs(root, exist_ok=True)
    top = {"version": 2, "sampleRate": SR, "families": {}}
    for fi, (key, fam) in enumerate(FAMILIES.items()):
        d = os.path.join(root, key)
        os.makedirs(d, exist_ok=True)
        loops = []
        targets = [fam["idle"]] + [fam["red"] * fr for fr in RPM_FRACS[1:]]
        for ri, tr in enumerate(targets):
            for si, state in enumerate(("on", "off")):
                x, rpm = make_loop(fam, tr, state, seed=1000 * fi + 10 * ri + si)
                name = f"{state}_{int(round(rpm)):05d}.wav"
                write_wav(os.path.join(d, name), x)
                frac = (rpm - fam["idle"]) / (fam["red"] - fam["idle"])
                gain = -9 + 9 * frac - (0 if state == "on" else 8)
                loops.append({"file": f"{key}/{name}", "state": state, "rpm": round(rpm, 1),
                              "gain_db": round(float(gain), 1)})
        pops = []
        for pi in range(4):
            p = make_pop(fam, seed=7000 + 10 * fi + pi, n_sub=(1 + pi % 2) if key != "rotary" else (2 + pi))
            name = f"pop_{pi + 1}.wav"
            write_wav(os.path.join(d, name), p)
            pops.append(f"{key}/{name}")
        meta = {"label": fam["label"], "cylinders_events_per_cycle": fam["ncyl"],
                "idle_rpm": fam["idle"], "redline_rpm": fam["red"], "loops": loops, "pops": pops}
        with open(os.path.join(d, "bank.json"), "w") as fh:
            json.dump(meta, fh, indent=1)
        top["families"][key] = f"{key}/bank.json"
    with open(os.path.join(root, "banks.json"), "w") as fh:
        json.dump(top, fh, indent=1)
    print("ok", root)


if __name__ == "__main__":
    main(sys.argv[1])
