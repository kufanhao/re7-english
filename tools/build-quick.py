"""Rebuild the instant US English clips from public recommendations only.

Run python3 tools/build-quick.py /path/to/model-dir /path/to/deps after editing dialogues.js.
Keep the original Kokoro-82M v1.0 af_heart.bin, model_quantized.onnx and
tokenizer.json together in that directory. The build uses Node with
phonemizer@1.2.1 in the dependencies directory, Python with numpy and onnxruntime,
and ffmpeg with libmp3lame. No build dependencies are needed by the site.
"""

import argparse
import json
from pathlib import Path
import re
import subprocess

import numpy as np
import onnxruntime as ort


ROOT = Path(__file__).resolve().parents[1]

# Use the same source rows and spelling as the website. Pass only the public
# words, never the user's storage, to the local phonemizer.
READ_WORDS = r"""
const fs = require('node:fs'), vm = require('node:vm');
const { phonemize } = require('phonemizer');
const files = ['dialogues.js', 'catalog.js'];
const src = files.map(f => fs.readFileSync(process.argv[1] + '/' + f, 'utf8')).join('\n');
const works = vm.runInNewContext(src + ';works');
const words = works.flatMap(g => g.chapters.flatMap(c => c.rows.map(r => r[1].trim().toLowerCase())));
(async () => {
  const rows = [];
  for (const w of [...new Set(words)].sort()) {
    const phonemes = (await phonemize(w,'en-us')).join(' ').replaceAll('r','ɹ')
      .replaceAll('ʲ','j').replaceAll('x','k').replaceAll('ɬ','l');
    rows.push([w,phonemes]);
  }
  process.stdout.write(JSON.stringify(rows));
})();
"""

# Match the sense and stress of the recommendations, e.g. "particulates"
# is a plural noun, "closer" means nearer and "regenerate" is a verb.
OVERRIDES = {
    'ahead': 'əhˈɛd.', 'raid': 'ɹˈeɪd.',
    'autoclave': 'ˈɔːɾoʊklˌeɪv', 'bioweapons': 'bˈaɪoʊwˌɛpənz',
    'closer': 'klˈoʊsɚ', 'contractor': 'kˈɑːntɹˌæktɚ',
    'covert': 'kˈoʊvɚt', 'decoy': 'dˈiːkɔɪ',
    'dislocate': 'dˈɪsloʊkˌeɪt', 'domain': 'doʊmˈeɪn',
    'draw her out': 'dɹˈɔː hɚɹ ˈaʊt', 'durable': 'dˈʊɹəbəl',
    'dreamt': 'dɹˈɛmt', 'embarrassed': 'ɪmbˈɛɹəst',
    'endanger': 'ɪndˈeɪndʒɚ', 'endangerment': 'ɪndˈeɪndʒɚmənt',
    'escorts': 'ˈɛskɔːɹts', 'handcuff': 'hˈændkˌʌf',
    'horrendous': 'həɹˈɛndəs', 'ice cream': 'ˈaɪs kɹˌiːm',
    'intercom': 'ˈɪntɚkˌɑːm', 'minions': 'mˈɪnjənz',
    'museum': 'mjuːzˈiːəm', 'override': 'ˈoʊvɚɹˌaɪd',
    'mutate': 'mjˈuːtˌeɪt', 'particulates': 'pɑːɹtˈɪkjələts',
    'regenerate': 'ɹɪdʒˈɛnəɹˌeɪt', 'rendezvous': 'ɹˈɑːndəvˌuː',
    'researcher': 'ɹˈiːsɜːtʃɚ', 'swallow': 'swˈɑːloʊ',
    'tenacity': 'tənˈæsᵻɾi',
}


def synthesize(session, style, ids):
    sound = session.run(None, {
        'input_ids': np.array([[0, *ids, 0]], dtype=np.int64),
        'style': style[[len(ids)]],
        'speed': np.array([1.0], np.float32),
    })[0].reshape(-1)
    peak = np.max(np.abs(sound))
    if not np.isfinite(peak) or peak < 0.03:
        raise ValueError('Invalid or silent output')
    # Preserve a short lead-in and longer tail to avoid clipping consonants.
    active = np.flatnonzero(np.abs(sound) > 0.006 * peak)
    sound = sound[max(0, active[0]-2600):active[-1]+4300]
    return (sound * 0.78 / peak * 32767).astype('<i2').tobytes()


def build(model, dependencies, destination):
    words = json.loads(subprocess.check_output(
        ['node', '-e', READ_WORDS, str(ROOT)], cwd=dependencies))
    ort.disable_telemetry_events()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(model / 'model_quantized.onnx'),
                                   sess_options=options, providers=['CPUExecutionProvider'])
    vocab = json.loads((model / 'tokenizer.json').read_text())['model']['vocab']
    style = np.fromfile(model / 'af_heart.bin', dtype='<f4').reshape(-1, 256)
    folder = destination / 'quick'
    folder.mkdir(parents=True, exist_ok=True)
    index = {}
    for term, automatic in words:
        filename = term.replace(' ', '-') + '.mp3'
        url = './voices/quick/' + filename
        if not re.fullmatch(r'[a-z-]+\.mp3', filename) or url in index.values():
            raise ValueError(f'Check output filename for {term}')
        ids = [vocab[ch] for ch in OVERRIDES.get(term, automatic)]
        pcm = synthesize(session, style, ids)
        subprocess.run([
            'ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', '24000',
            '-ac', '1', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-b:a', '96k',
            '-map_metadata', '-1', str(folder / filename),
        ], input=pcm, check=True)
        index[term] = url
    (destination / 'quick.js').write_text(
        '// Locally generated from the public recommendations with Kokoro-82M v1.0, af_heart, speed 1.0.\n'
        'const quickKokoro=' + json.dumps(index, indent=2, ensure_ascii=False) + ';\n')
    print(f'Generated {len(index)} clips in {folder}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model_dir', type=Path)
    parser.add_argument('deps_dir', type=Path, nargs='?', help='Parent of node_modules, defaults to model_dir')
    parser.add_argument('--output', type=Path, default=ROOT / 'voices')
    args = parser.parse_args()
    build(args.model_dir.resolve(), (args.deps_dir or args.model_dir).resolve(), args.output.resolve())
