"""Speaks every line in lines.json with Kokoro. Usage: python gen.py <folder holding k.onnx and v.bin>"""
import sys, os, json, soundfile as sf
from kokoro_onnx import Kokoro
R = os.path.dirname(os.path.abspath(__file__)); M = sys.argv[1] if len(sys.argv) > 1 else '.'
k = Kokoro(f'{M}/k.onnx', f'{M}/v.bin')
for l in json.load(open(f'{R}/lines.json')):
    a, sr = k.create(l['text'], voice=l['voice'], speed=l['speed'], lang='en-gb' if l['voice'][0] == 'b' else 'en-us')
    sf.write(f"{R}/../audio/narration/{l['id']}.wav", a, sr); print(l['id'], round(len(a) / sr, 2), l['text'])
