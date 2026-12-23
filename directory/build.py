"""Build the skills-only Codex package from an explicit file list."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PLUGIN = ROOT / 'plugins/agent-receipts'
SKILL = 'skills/verify-receipt'
LIBS = ('cheats', 'claim', 'detect', 'evaluate', 'git', 'parse', 'receipt', 'runner', 'test-files', 'version')


def build():
    manifest = json.loads((PLUGIN / '.codex-plugin/plugin.json').read_text())
    manifest.pop('displayName', None)
    manifest['description'] = 'Check a completion claim against a fresh test run and a Git diff on request.'
    manifest['keywords'] = ['testing', 'verification', 'git', 'code review']
    manifest['skills'] = './skills/'
    manifest['interface'] = {
        'displayName': 'Agent Receipts',
        'shortDescription': 'Verify test claims on demand',
        'longDescription': (
            'Check a coding agent’s completion claim against a fresh test run. '
            'Get a receipt with the command, exit status, available test counts and Git changes '
            'that may have skipped tests, removed assertions or weakened checks. '
            'Requires a trusted Git workspace with shell access, Node.js 18+ and a supported test runner. '
            'Tests run project code and can have side effects. Results depend on the chosen suite and '
            'recognizable test output. This edition runs on request and cannot block a turn or retry fixes.'
        ),
        'developerName': manifest['author']['name'],
        'category': 'Developer Tools',
        'capabilities': ['Run project tests', 'Check for weakened tests', 'Compare test results with a claim'],
        'websiteURL': manifest['homepage'],
        'supportURL': manifest['homepage'] + '/issues',
        'defaultPrompt': [
            'Check the claim that all tests pass in this project and show me the receipt.',
            'Run the tests and check my uncommitted changes for newly skipped tests.',
        ],
        'brandColor': '#14532D',
        'composerIcon': './assets/icon.svg',
        'logo': './assets/icon.svg',
    }
    output = ROOT / 'dist' / ('agent-receipts-' + manifest['version'] + '.zip')
    output.parent.mkdir(exist_ok=True)
    with ZipFile(output, 'w', compression=ZIP_DEFLATED) as z:
        z.writestr('.codex-plugin/plugin.json', json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
        for name in ('LICENSE', 'assets/icon.svg'):
            z.write(PLUGIN / name, name)
        for name in ('SKILL.md', 'scripts/check.js'):
            z.write(HERE / SKILL / name, SKILL + '/' + name)
        for module in LIBS:
            name = module + '.js'
            z.write(PLUGIN / 'lib' / name, SKILL + '/scripts/lib/' + name)
    return output


if __name__ == '__main__':
    print(build())
