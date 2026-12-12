"""Render original mono tea-house loops and short cues for the local WeChat build."""
from pathlib import Path
import subprocess
import tempfile
import wave
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "client" / "wechat-audio"
RATE = 24000
rng = np.random.default_rng(20261202)


def hit(seconds, pitch, decay, partials=(1, .25, .12)):
    t = np.arange(int(RATE * seconds)) / RATE
    env = np.minimum(t / .013, 1) * np.exp(-t * decay) * np.minimum((seconds - t) / .04, 1)
    return sum(a * np.sin(2 * np.pi * pitch * (i + 1) * t) for i, a in enumerate(partials)) * env


def brush(duration, rate=3200):
    t = np.arange(int(RATE * duration)) / RATE
    noise = np.interp(t, np.arange(int(rate * duration) + 2) / rate, rng.normal(0, .35, int(rate * duration) + 2))
    return (noise - np.roll(noise, 4)) * np.sin(np.pi * t / duration) ** 2


def write(name, signals, length, music=False):
    a = np.zeros(int(length * RATE))
    for when, sample, level in signals:
        start = round(when * RATE)
        count = min(len(sample), len(a) - start)
        if count > 0:
            a[start:start+count] += sample[:count] * level
    a[:240] *= np.linspace(0, 1, 240)
    a[-480:] *= np.linspace(1, 0, 480)
    assert np.max(np.abs(a)) < .8
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "audio.wav" if music else OUT / (name + ".wav")
        with wave.open(str(wav), "wb") as f:
            f.setparams((1, 2, RATE, len(a), "NONE", ""))
            f.writeframes((a * 32767).astype("<i2").tobytes())
        if music:
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-b:a", "64k",
                            str(OUT / (name + ".mp3"))], check=True)


def melody(name, bpm, notes, density, wood=False):
    beat = 60 / bpm
    sounds = []
    for bar in range(8):
        root = (50, 55, 52, 57)[bar % 4]
        sounds.append((bar * 4 * beat, hit(1.8, 440 * 2 ** ((root-69)/12), 2.8), .14))
        for i in range(density):
            n = notes[(bar * 3 + i) % len(notes)]
            sounds.append(((bar * 4 + i * 4/density) * beat,
                           hit(1.2, 440 * 2 ** ((n-69)/12), 3.4, (1,.32,.13,.035)), .13))
        if wood:
            sounds.append(((bar * 4 + 2.5) * beat, hit(.14, 270, 24, (1,.15)), .07))
    write(name, sounds, 32 * beat, True)


def sliding_cards():
    # Six overlapping paper strokes, each narrower and quieter towards the stack.
    strokes = [(i * .034, brush(.105 - i * .007, 2400 + i * 180), .28 - i * .018) for i in range(6)]
    strokes.append((.17, hit(.10, 184, 31, (1, .12)), .085))
    write("slide", strokes, .295)


def mahjong_chimes():
    # A small porcelain interval for listening, felt-piano cadence to close the table.
    write("ready-chime", [(0,hit(.36,523,8,(1,.22,.06)),.21),(.13,hit(.35,659,9,(1,.18)),.15)], .50)
    write("end-chime", [(0,hit(.53,392,6,(1,.16)),.21),(.23,hit(.62,294,5.5,(1,.18)),.18)], .88)


def material_cues():
    # Inharmonic modes decay independently: timber damps quickly, stone rings longer.
    def contact(length, modes):
        t = np.arange(round(length * RATE)) / RATE
        attack = np.minimum(t / .002, 1)
        return attack * sum(gain * np.sin(2*np.pi*hz*t) * np.exp(-damp*t)
                            for hz, gain, damp in modes)

    wood = contact(.19, [(194, .73, 30), (425, .38, 49), (1024, .15, 88)])
    jade = contact(.33, [(995, .60, 19), (1532, .34, 25), (2721, .16, 41)])
    tile = contact(.16, [(507, .63, 33), (1174, .40, 51), (2110, .18, 83)])
    write("wood-place", [(.006, wood, .40), (.003, brush(.029, 3800), .30),
                         (.028, wood, .094)], .23)
    write("glass-place", [(.005, jade, .39), (.002, brush(.021, 4100), .21)], .35)
    write("tile", [(.004, tile, .39), (.036, tile, .15),
                   (.002, brush(.025, 3100), .22)], .21)
    for name, offsets, duration in [("tile-sort", [.008,.059,.145], .33),
                                    ("wash", [.016,.084,.111,.203,.269,.322], .52)]:
        contacts = [(offset, tile, (.18,.12,.22)[i%3]) for i,offset in enumerate(offsets)]
        friction = [(offset, brush(.11, 2100+i*110), .17) for i,offset in enumerate(offsets[::2])]
        write(name, contacts + friction, duration)


def table_cues():
    sliding_cards()
    mahjong_chimes()
    material_cues()
    write("select", [(0,brush(.060,2100),.17),(.013,hit(.083,485,29),.09)], .105)
    write("submit", [(0,hit(.11,255,32,(1,.18)),.17)], .125)
    write("flight", [(0,brush(.16,2300),.19)], .18)
    write("tick", [(0,hit(.105,372,37,(1,.12)),.14)], .12)
    write("gouji-shuffle", [(i*.085,brush(.17,2400),.29) for i in range(4)], .45)
    write("team-play", [(0,brush(.085,2100),.27),(.005,hit(.14,128,28),.20)],.18)
    write("team-sort", [(i*.056,brush(.11,2400),.21) for i in range(4)],.32)
    write("tribute", [(0,hit(.29,300,19,(1,.42,.08)),.20),(.025,brush(.055,1600),.10)],.31)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    table_cues()
    melody("lobby", 100, [62,66,69,71,69,66,64,62], 3, True)
    melody("short", 106, [69,71,74,71,69,66,64,66], 4, True)
    melody("long", 78, [62,64,66,69,66,62], 2)
    melody("mahjong", 88, [67,69,74,72,69,67,64], 3, True)
    write("deal", [(0,brush(.14),.30),(.12,brush(.12),.21)], .26)
    write("sort", [(i*.08,brush(.12),.20) for i in range(3)], .31)
    write("play", [(0,brush(.08),.25),(0,hit(.15,142,26),.19)], .16)
    write("drum", [(0,hit(.43,96,10,(1,.16)),.23),(0,brush(.065),.13)], .45)
    for name, pitch, decay in [("burn",430,14),("guard",610,14),("win",660,5),("lose",220,6),
                               ("credit",520,15),("bubble",350,16)]:
        write(name, [(0,hit(.75,pitch,decay,(1,.12,.04)),.20)], .75)
    write("rest", [(0,hit(1.9,392,2.5),.14),(.7,hit(1.7,494,2.3),.12)],2.5)
    write("ribbon", [(0,brush(.36,1400),.16)],.4)
    write("deal-long", [(i*.075,brush(.14),.20) for i in range(4)], .39)
