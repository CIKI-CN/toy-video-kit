# -*- coding: utf-8 -*-
"""
make_bed.py —— 生成免版权 BGM 铺底

    python make_bed.py --duration 60 --mood calm  --out bed.wav
    python make_bed.py --duration 100 --mood drive --out bed.wav

mood:
  calm   八段和弦 + 稀疏琶音，适合介绍类
  drive  加低音脉冲与十六分琶音，适合快节奏混剪
  dark   小调和弦、更慢，适合悬疑/挑战类玩法

全部用正弦波合成，没有任何外部素材，发 B 站不存在版权风险。
"""
import argparse
import wave
import numpy as np

SR = 44100

MOODS = {
    "calm": {
        "chords": [
            [174.61, 220.00, 261.63, 329.63],
            [146.83, 174.61, 220.00, 261.63],
            [116.54, 146.83, 174.61, 220.00],
            [130.81, 164.81, 196.00, 261.63],
        ],
        "arp_step": 1.45, "arp_gain": 0.085, "pulse": 0.0,
    },
    "drive": {
        "chords": [
            [220.00, 261.63, 329.63, 392.00],
            [196.00, 246.94, 293.66, 349.23],
            [174.61, 220.00, 261.63, 329.63],
            [196.00, 246.94, 293.66, 392.00],
        ],
        "arp_step": 0.62, "arp_gain": 0.10, "pulse": 0.12,
    },
    "dark": {
        "chords": [
            [110.00, 130.81, 164.81, 196.00],
            [98.00, 116.54, 146.83, 174.61],
            [87.31, 110.00, 130.81, 164.81],
            [98.00, 123.47, 146.83, 196.00],
        ],
        "arp_step": 2.0, "arp_gain": 0.05, "pulse": 0.08,
    },
}


def seg_env(n, start, length, attack, release):
    e = np.zeros(n)
    a, b = int(max(0, start) * SR), int(min(n, (start + length) * SR))
    if b <= a:
        return e
    x = np.linspace(0, 1, b - a)
    up = np.clip(x / max(1e-6, attack / length), 0, 1)
    up = up * up * (3 - 2 * up)
    dn = np.clip((1 - x) / max(1e-6, release / length), 0, 1)
    dn = dn * dn * (3 - 2 * dn)
    e[a:b] = np.minimum(up, dn)
    return e


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--duration", type=float, default=60.0)
    ap.add_argument("--mood", default="calm", choices=list(MOODS))
    ap.add_argument("--out", default="bed.wav")
    args = ap.parse_args()

    dur = args.duration
    mood = MOODS[args.mood]
    n = int(SR * dur)
    t = np.arange(n) / SR

    chords = mood["chords"]
    seg = dur / len(chords)
    xf = 2.6

    pad = np.zeros(n)
    for i, ch in enumerate(chords):
        start = i * seg - (xf if i else 0)
        env = seg_env(n, start, seg + (xf * 2 if i else xf), 2.0, 2.8)
        pad += env * 0.22 * np.sin(2 * np.pi * (ch[0] / 2) * t)
        for f in ch:
            vib = 1 + 0.0016 * np.sin(2 * np.pi * 0.17 * t + f)
            pad += env * (0.26 * np.sin(2 * np.pi * f * t * vib) + 0.09 * np.sin(2 * np.pi * f * 2 * t * vib))

    notes = [c[1] for c in chords] + [c[2] for c in chords]
    arp = np.zeros(n)
    step, k, tt = mood["arp_step"], 0, 1.0
    while tt < dur - 2:
        arp += seg_env(n, tt, 1.1, 0.02, 0.95) * mood["arp_gain"] * np.sin(2 * np.pi * notes[k % len(notes)] * 2 * t)
        tt += step
        k += 1

    pulse = np.zeros(n)
    if mood["pulse"] > 0:
        beat, bt = 0.5, 0.0
        while bt < dur:
            pulse += seg_env(n, bt, 0.22, 0.005, 0.2) * mood["pulse"] * np.sin(2 * np.pi * 55 * t)
            bt += beat

    mix = pad + arp + pulse

    # 简易混响：两个延迟叠加
    def delay(sig, sec, gain):
        d = int(sec * SR)
        out = sig.copy()
        out[d:] += sig[:-d] * gain
        return out

    mix = mix + delay(mix, 0.083, 0.30) + delay(mix, 0.137, 0.18)

    fade_in = np.clip(t / 3.0, 0, 1) ** 2
    fade_out = np.clip((dur - t) / 4.0, 0, 1) ** 2
    mix *= fade_in * fade_out
    mix = np.convolve(mix, np.ones(9) / 9, mode="same")  # 高频滚降
    mix = mix / (np.max(np.abs(mix)) or 1.0) * 0.72

    stereo = np.stack([mix, np.roll(mix, int(0.012 * SR))], axis=1)
    pcm = (stereo * 32767).astype(np.int16)
    with wave.open(args.out, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print(f"{args.out}  {dur:.1f}s  {args.mood}  {pcm.shape}")


if __name__ == "__main__":
    main()
