"""曲（くり返せるように作った WAV）を、ゲームに置く形（audio/<名前>.m4a）にする。

  python3 tools/bgm.py title=path/to/title.wav yoru=path/to/yoru.wav ...

- 音の大きさを -22 LUFS にそろえる。
- 前後に PAD 秒ずつ、くり返しの続きをつけて書き出す。AAC は頭とおしりに短い無音が入ることがあるので、
  ゲームでは、まんなかの1まわりぶんだけをくり返す（js/bgm.js の loopStart / loopEnd）。
- さいごに出る表を、js/bgm.js の LEN に写す。
ffmpeg / ffprobe が要る。曲の作りかたは tools/bgm.md。
"""
import pathlib, re, subprocess, sys

PAD, LUFS, RATE = 0.5, -22, '72k'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'audio'


def run(*a):
    r = subprocess.run([str(x) for x in a], capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr)
    return r.stdout + r.stderr


OUT.mkdir(exist_ok=True)
for arg in sys.argv[1:]:
    name, src = arg.split('=', 1)
    n = float(run('ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src))
    now = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', run('ffmpeg', '-hide_banner', '-i', src, '-af', 'ebur128', '-f', 'null', '-'))[-1])
    dst = OUT / f'{name}.m4a'
    run('ffmpeg', '-v', 'error', '-y', '-stream_loop', 2, '-i', src, '-map_metadata', -1, '-af',
        f'atrim=start={n - PAD}:end={2 * n + PAD},asetpts=PTS-STARTPTS,volume={LUFS - now:.2f}dB',
        '-c:a', 'aac', '-b:a', RATE, '-movflags', '+faststart', dst)
    print(f"  {name}: {n:.4f}, // {dst.stat().st_size // 1024}KB")
