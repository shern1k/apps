"""Записывает фразы тренера мужским голосом Piper (ru_RU-dmitri-medium, лицензия голоса CC0).
Запуск: python android/voice.py модель.onnx фразы.json папка"""
import json, os, subprocess, sys, tempfile, wave
from piper_tts import PiperVoice, SynthesisConfig

model, phrases, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
voice = PiperVoice.load(model)
# чуть медленнее обычного: телефон стоит далеко, слова должны быть разборчивыми
calm = SynthesisConfig(length_scale=1.05)
files = {}
for n, text in enumerate(json.load(open(phrases, encoding='utf-8'))):
    name = f'{n:02d}.mp3'
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, 'a.wav')
        with wave.open(wav, 'wb') as f:
            voice.synthesize_wav(text + '.', f, syn_config=calm)
        # немного баса и ровная громкость
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-af', 'bass=g=3:f=120,loudnorm=I=-14:TP=-1', '-ar', '44100', '-b:a', '64k', os.path.join(out, name)], check=True)
    files[text] = name
json.dump(files, open(os.path.join(out, 'list.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('Записано фраз:', len(files))
