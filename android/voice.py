"""Записывает фразы тренера мужским голосом Piper (ru_RU-dmitri-medium, лицензия голоса CC0).
Запуск: python android/voice.py модель.onnx фразы.json папка"""
import json, os, subprocess, sys, tempfile, wave
from piper_tts import PiperVoice, SynthesisConfig

model, phrases, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
voice = PiperVoice.load(model)
# У голоса высокий тон (около 184 Гц). Записываем быстрее, потом замедляем вместе с тоном:
# выходит ниже, около 150 Гц, и без искажений. 1.05 — чуть медленнее обычного, чтобы слова были разборчивыми.
LOW = 0.82
calm = SynthesisConfig(length_scale=1.05 * LOW)
rate = voice.config.sample_rate
files = {}
for n, text in enumerate(json.load(open(phrases, encoding='utf-8'))):
    name = f'{n:02d}.mp3'
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, 'a.wav')
        with wave.open(wav, 'wb') as f:
            voice.synthesize_wav(text + '.', f, syn_config=calm)
        # немного баса и ровная громкость
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-af', f'asetrate={round(rate * LOW)},aresample=44100,bass=g=2:f=120,loudnorm=I=-14:TP=-1', '-ar', '44100', '-b:a', '64k', os.path.join(out, name)], check=True)
    files[text] = name
json.dump(files, open(os.path.join(out, 'list.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('Записано фраз:', len(files))
